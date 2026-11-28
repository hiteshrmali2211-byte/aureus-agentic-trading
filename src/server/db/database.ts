/**
 * Local-First SQLite Database & Authentication Persistence Engine.
 *
 * Implements:
 * 1. Persistent relational storage for Users, Sessions, Verification Tokens, and Rate Limits.
 * 2. NIST/OWASP-compliant password hashing via Node.js crypto.scrypt with individual cryptographic salts.
 * 3. Constant-time equality checks for hashes to prevent timing attacks.
 * 4. Atomic single-use token consumption with brute-force attempt throttling (max 5 attempts).
 * 5. Strict 30-minute token expiration and 60-second dispatch cooldowns.
 * 6. Cryptographically random session tokens for HttpOnly cookie sessions.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  passwordSalt: string;
  emailVerified: boolean;
  verifiedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface VerificationTokenRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  pinHash: string;
  expiresAt: number;
  consumedAt: number | null;
  attempts: number;
  createdAt: number;
}

export interface SessionRecord {
  id: string;
  userId: string;
  expiresAt: number;
  createdAt: number;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

export type TokenVerificationResult =
  | { success: true; user: AuthenticatedUser; message: string; state: 'VERIFIED' }
  | { success: false; message: string; state: 'INVALID' | 'EXPIRED' | 'ALREADY_USED'; attemptsRemaining?: number };

export class DatabaseService {
  private static instance: DatabaseService | null = null;
  private db: DatabaseSync;
  private dbPathResolved: string;
  private cachedVaultKey: Buffer | null = null;

  private constructor(dbPath?: string) {
    const resolvedPath = dbPath || process.env.SQLITE_DB_PATH || path.join(process.cwd(), 'data', 'aureus.db');
    this.dbPathResolved = resolvedPath;
    if (resolvedPath !== ':memory:') {
      const dbDir = path.dirname(resolvedPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(resolvedPath);
    this.initSchema();
  }

  public static getInstance(dbPath?: string): DatabaseService {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService(dbPath);
    }
    return DatabaseService.instance;
  }

  /**
   * For testing with in-memory database
   */
  public static createInMemory(): DatabaseService {
    return new DatabaseService(':memory:');
  }

  public static createForTesting(dbPath: string): DatabaseService {
    return new DatabaseService(dbPath);
  }

  private initSchema(): void {
    // Enable WAL mode and busy_timeout for concurrent performance and lock resilience
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL COLLATE NOCASE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 0,
        verified_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

      CREATE TABLE IF NOT EXISTS verification_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL COLLATE NOCASE,
        token_hash TEXT NOT NULL,
        pin_hash TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        consumed_at INTEGER,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_verification_email ON verification_tokens(email);
      CREATE INDEX IF NOT EXISTS idx_verification_token_hash ON verification_tokens(token_hash);

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS rate_limits (
        email TEXT PRIMARY KEY COLLATE NOCASE,
        last_dispatch_at INTEGER NOT NULL,
        hourly_count INTEGER NOT NULL,
        window_start_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scalper_workspaces (
        user_id TEXT PRIMARY KEY,
        workspace_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS broker_configs (
        id TEXT PRIMARY KEY,
        encrypted_payload TEXT NOT NULL,
        iv_hex TEXT NOT NULL,
        auth_tag_hex TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  // --- CRYPTO HELPERS ---

  public static hashPassword(password: string, providedSalt?: string): { hash: string; salt: string } {
    const salt = providedSalt || crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash, salt };
  }

  public static verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
    const computedHash = crypto.scryptSync(password, storedSalt, 64).toString('hex');
    const bufA = Buffer.from(computedHash, 'hex');
    const bufB = Buffer.from(storedHash, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  public static sha256(data: string): string {
    return crypto.createHash('sha256').update(data.trim()).digest('hex');
  }

  public static safeTimingMatch(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  // --- USER REPOSITORY ---

  public createUser(params: {
    email: string;
    name: string;
    password: string;
  }): UserRecord {
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanName = params.name.trim();
    const id = `usr_${crypto.randomBytes(12).toString('hex')}`;
    const { hash, salt } = DatabaseService.hashPassword(params.password);
    const now = Date.now();

    const insertStmt = this.db.prepare(`
      INSERT INTO users (id, email, name, password_hash, password_salt, email_verified, verified_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?)
    `);

    insertStmt.run(id, cleanEmail, cleanName, hash, salt, now, now);

    return {
      id,
      email: cleanEmail,
      name: cleanName,
      passwordHash: hash,
      passwordSalt: salt,
      emailVerified: false,
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  public getUserByEmail(email: string): UserRecord | null {
    const cleanEmail = email.trim().toLowerCase();
    const stmt = this.db.prepare(`
      SELECT id, email, name, password_hash as passwordHash, password_salt as passwordSalt,
             email_verified as emailVerified, verified_at as verifiedAt, created_at as createdAt, updated_at as updatedAt
      FROM users WHERE email = ?
    `);
    const row = stmt.get(cleanEmail) as any;
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.passwordHash,
      passwordSalt: row.passwordSalt,
      emailVerified: Boolean(row.emailVerified),
      verifiedAt: row.verifiedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  public getUserById(id: string): UserRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, email, name, password_hash as passwordHash, password_salt as passwordSalt,
             email_verified as emailVerified, verified_at as verifiedAt, created_at as createdAt, updated_at as updatedAt
      FROM users WHERE id = ?
    `);
    const row = stmt.get(id) as any;
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.passwordHash,
      passwordSalt: row.passwordSalt,
      emailVerified: Boolean(row.emailVerified),
      verifiedAt: row.verifiedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  public updateUserPassword(userId: string, newPassword: string): void {
    const { hash, salt } = DatabaseService.hashPassword(newPassword);
    const now = Date.now();
    const stmt = this.db.prepare(`
      UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?
    `);
    stmt.run(hash, salt, now, userId);
  }

  public markEmailVerified(userId: string): void {
    const now = Date.now();
    const stmt = this.db.prepare(`
      UPDATE users SET email_verified = 1, verified_at = ?, updated_at = ? WHERE id = ?
    `);
    stmt.run(now, now, userId);
  }

  // --- RATE LIMITS ---

  public checkAndIncrementRateLimit(email: string): { allowed: boolean; retryAfterSeconds?: number; reason?: string } {
    const cleanEmail = email.trim().toLowerCase();
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;

    const row = this.db.prepare(`SELECT last_dispatch_at, hourly_count, window_start_at FROM rate_limits WHERE email = ?`).get(cleanEmail) as any;

    if (!row) {
      this.db.prepare(`
        INSERT INTO rate_limits (email, last_dispatch_at, hourly_count, window_start_at)
        VALUES (?, ?, 1, ?)
      `).run(cleanEmail, now, now);
      return { allowed: true };
    }

    // 60-second cooldown check
    const elapsedSinceLast = now - row.last_dispatch_at;
    if (elapsedSinceLast < 60 * 1000) {
      const waitSec = Math.ceil((60 * 1000 - elapsedSinceLast) / 1000);
      return {
        allowed: false,
        retryAfterSeconds: waitSec,
        reason: `Please wait ${waitSec}s before requesting another verification email.`,
      };
    }

    // Hourly window check (max 5 per rolling hour)
    if (now - row.window_start_at > oneHour) {
      // Reset hourly window
      this.db.prepare(`
        UPDATE rate_limits SET last_dispatch_at = ?, hourly_count = 1, window_start_at = ? WHERE email = ?
      `).run(now, now, cleanEmail);
      return { allowed: true };
    }

    if (row.hourly_count >= 5) {
      const remainingWindowSec = Math.ceil((oneHour - (now - row.window_start_at)) / 1000);
      return {
        allowed: false,
        retryAfterSeconds: remainingWindowSec,
        reason: 'Too many verification requests for this address. Please try again later.',
      };
    }

    this.db.prepare(`
      UPDATE rate_limits SET last_dispatch_at = ?, hourly_count = hourly_count + 1 WHERE email = ?
    `).run(now, cleanEmail);
    return { allowed: true };
  }

  // --- VERIFICATION TOKENS ---

  public issueVerificationToken(params: {
    userId: string;
    email: string;
    expiryMinutes?: number;
  }): { rawToken: string; rawPin: string; expiresAt: number } {
    const cleanEmail = params.email.trim().toLowerCase();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const rawPin = crypto.randomInt(100000, 999999).toString();
    const tokenHash = DatabaseService.sha256(rawToken);
    const pinHash = DatabaseService.sha256(rawPin);
    const now = Date.now();
    const expiryDuration = (params.expiryMinutes || 30) * 60 * 1000;
    const expiresAt = now + expiryDuration;
    const tokenId = `vtok_${crypto.randomBytes(12).toString('hex')}`;

    // Atomically invalidate previous unconsumed tokens for this user
    this.db.prepare(`
      UPDATE verification_tokens SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL
    `).run(now, params.userId);

    // Insert new token
    this.db.prepare(`
      INSERT INTO verification_tokens (id, user_id, email, token_hash, pin_hash, expires_at, consumed_at, attempts, created_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?)
    `).run(tokenId, params.userId, cleanEmail, tokenHash, pinHash, expiresAt, now);

    return { rawToken, rawPin, expiresAt };
  }

  public verifyTokenOrPin(cleanEmail: string, inputCodeOrToken: string): TokenVerificationResult {
    const inputClean = inputCodeOrToken.trim();
    if (!inputClean) {
      return { success: false, state: 'INVALID', message: 'Verification code or token is required.' };
    }

    const inputHash = DatabaseService.sha256(inputClean);
    const now = Date.now();

    // Query token by email if provided, or search by token hash across all active tokens
    let tokenRow: any;
    if (cleanEmail) {
      tokenRow = this.db.prepare(`
        SELECT id, user_id as userId, email, token_hash as tokenHash, pin_hash as pinHash,
               expires_at as expiresAt, consumed_at as consumedAt, attempts, created_at as createdAt
        FROM verification_tokens
        WHERE email = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(cleanEmail.toLowerCase());
    } else {
      tokenRow = this.db.prepare(`
        SELECT id, user_id as userId, email, token_hash as tokenHash, pin_hash as pinHash,
               expires_at as expiresAt, consumed_at as consumedAt, attempts, created_at as createdAt
        FROM verification_tokens
        WHERE token_hash = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(inputHash);
    }

    if (!tokenRow) {
      return { success: false, state: 'INVALID', message: 'No verification record found for this request.' };
    }

    // 1. Check if already consumed
    if (tokenRow.consumedAt !== null) {
      return {
        success: false,
        state: 'ALREADY_USED',
        message: 'This verification code has already been used. Please log in or request a new one.',
      };
    }

    // 2. Check if expired (>30 minutes)
    if (now > tokenRow.expiresAt) {
      return {
        success: false,
        state: 'EXPIRED',
        message: 'This verification code has expired. Please request a fresh one.',
      };
    }

    // 3. Check attempts threshold (max 5)
    if (tokenRow.attempts >= 5) {
      return {
        success: false,
        state: 'INVALID',
        message: 'Too many incorrect attempts. This code has been invalidated for security. Please request a new one.',
        attemptsRemaining: 0,
      };
    }

    // 4. Timing-safe comparison of input hash against tokenHash or pinHash
    const isTokenMatch = DatabaseService.safeTimingMatch(inputHash, tokenRow.tokenHash);
    const isPinMatch = DatabaseService.safeTimingMatch(inputHash, tokenRow.pinHash);

    if (isTokenMatch || isPinMatch) {
      // ATOMIC CONSUMPTION: mark consumed in database and mark user verified
      this.db.exec('BEGIN TRANSACTION');
      try {
        this.db.prepare(`UPDATE verification_tokens SET consumed_at = ? WHERE id = ?`).run(now, tokenRow.id);
        this.db.prepare(`UPDATE users SET email_verified = 1, verified_at = ?, updated_at = ? WHERE id = ?`).run(now, now, tokenRow.userId);
        this.db.exec('COMMIT');
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      }

      const user = this.getUserById(tokenRow.userId);
      return {
        success: true,
        state: 'VERIFIED',
        message: 'Email address verified successfully. Your trading account is activated.',
        user: {
          id: user!.id,
          email: user!.email,
          name: user!.name,
          emailVerified: true,
        },
      };
    }

    // Incorrect code: increment failed attempts
    this.db.prepare(`UPDATE verification_tokens SET attempts = attempts + 1 WHERE id = ?`).run(tokenRow.id);
    const remaining = 5 - (tokenRow.attempts + 1);

    return {
      success: false,
      state: 'INVALID',
      message: `Incorrect verification code. ${remaining > 0 ? `${remaining} attempt(s) remaining.` : 'Code invalidated.'}`,
      attemptsRemaining: Math.max(0, remaining),
    };
  }

  // --- SESSIONS ---

  public createSession(userId: string, ttlDays = 7): string {
    const sessionId = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const expiresAt = now + ttlDays * 24 * 60 * 60 * 1000;

    this.db.prepare(`
      INSERT INTO sessions (id, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
    `).run(sessionId, userId, expiresAt, now);

    return sessionId;
  }

  public getSessionUser(sessionId: string): AuthenticatedUser | null {
    if (!sessionId) return null;
    const now = Date.now();

    const row = this.db.prepare(`
      SELECT s.id as sessionId, s.expires_at as expiresAt, u.id as userId, u.email, u.name, u.email_verified as emailVerified
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.id = ? AND s.expires_at > ?
    `).get(sessionId, now) as any;

    if (!row) return null;

    return {
      id: row.userId,
      email: row.email,
      name: row.name,
      emailVerified: Boolean(row.emailVerified),
    };
  }

  public deleteSession(sessionId: string): void {
    if (!sessionId) return;
    this.db.prepare(`DELETE FROM sessions WHERE id = ?`).run(sessionId);
  }

  public deleteUserSessions(userId: string): void {
    this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
  }

  public cleanExpiredSessions(): void {
    const now = Date.now();
    this.db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(now);
  }

  // --- SCALPER WORKSPACE PERSISTENCE ---

  public getScalperWorkspace(userId: string): { workspace: any; updatedAt: number } | null {
    if (!userId) return null;
    const row = this.db
      .prepare(`SELECT workspace_json as workspaceJson, updated_at as updatedAt FROM scalper_workspaces WHERE user_id = ?`)
      .get(userId) as { workspaceJson?: string; updatedAt?: number } | undefined;
    if (!row?.workspaceJson) return null;
    try {
      return {
        workspace: JSON.parse(row.workspaceJson),
        updatedAt: Number(row.updatedAt || 0),
      };
    } catch {
      return null;
    }
  }

  public saveScalperWorkspace(userId: string, workspace: unknown): { updatedAt: number } {
    const now = Date.now();
    const json = JSON.stringify(workspace ?? {});
    this.db
      .prepare(`
        INSERT INTO scalper_workspaces (user_id, workspace_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          workspace_json = excluded.workspace_json,
          updated_at = excluded.updated_at
      `)
      .run(userId, json, now);
    return { updatedAt: now };
  }

  // --- ENCRYPTED BROKER CONFIGURATION VAULT (DOCKER-PERSISTENT) ---

  private getVaultEncryptionKey(): Buffer {
    const envSecret = (process.env.BROKER_VAULT_ENCRYPTION_KEY || '').trim();
    if (envSecret.length >= 16) {
      return crypto.createHash('sha256').update(envSecret).digest();
    }
    if (this.cachedVaultKey) {
      return this.cachedVaultKey;
    }

    if (this.dbPathResolved !== ':memory:') {
      const keyFilePath = path.join(path.dirname(this.dbPathResolved), '.vault.key');
      try {
        if (fs.existsSync(keyFilePath)) {
          const hex = fs.readFileSync(keyFilePath, 'utf8').trim();
          const buf = Buffer.from(hex, 'hex');
          if (buf.length === 32) {
            this.cachedVaultKey = buf;
            return buf;
          }
        }
        const generated = crypto.randomBytes(32);
        fs.writeFileSync(keyFilePath, generated.toString('hex'), { mode: 0o600 });
        this.cachedVaultKey = generated;
        return generated;
      } catch {
        // Fallback to deterministic machine/db-path secret if keyfile unwritable
      }
    }

    this.cachedVaultKey = crypto.randomBytes(32);
    return this.cachedVaultKey;
  }

  public saveEncryptedBrokerConfig<T extends object>(config: T, configId: string = 'default'): void {
    const key = this.getVaultEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const plaintext = JSON.stringify(config);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const now = Date.now();

    this.db
      .prepare(`
        INSERT INTO broker_configs (id, encrypted_payload, iv_hex, auth_tag_hex, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          encrypted_payload = excluded.encrypted_payload,
          iv_hex = excluded.iv_hex,
          auth_tag_hex = excluded.auth_tag_hex,
          updated_at = excluded.updated_at
      `)
      .run(configId, encrypted.toString('hex'), iv.toString('hex'), authTag.toString('hex'), now);
  }

  public loadEncryptedBrokerConfig<T = Record<string, any>>(configId: string = 'default'): T | null {
    const row = this.db
      .prepare(`SELECT encrypted_payload as enc, iv_hex as ivHex, auth_tag_hex as tagHex FROM broker_configs WHERE id = ?`)
      .get(configId) as { enc?: string; ivHex?: string; tagHex?: string } | undefined;

    if (!row?.enc || !row?.ivHex || !row?.tagHex) return null;

    try {
      const key = this.getVaultEncryptionKey();
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(row.ivHex, 'hex')
      );
      decipher.setAuthTag(Buffer.from(row.tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(row.enc, 'hex')),
        decipher.final(),
      ]).toString('utf8');
      return JSON.parse(decrypted) as T;
    } catch {
      return null;
    }
  }

  public clearEncryptedBrokerConfig(configId: string = 'default'): void {
    this.db.prepare(`DELETE FROM broker_configs WHERE id = ?`).run(configId);
  }
}

export const dbService = DatabaseService.getInstance();
