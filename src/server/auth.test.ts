import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseService } from './db/database.ts';

test('DatabaseService: In-memory initialization and user creation', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'trader@aureus.in',
    name: 'Aureus Trader',
    password: 'SuperSecretPassword123!',
  });

  assert.ok(user.id.startsWith('usr_'));
  assert.equal(user.email, 'trader@aureus.in');
  assert.equal(user.name, 'Aureus Trader');
  assert.equal(user.emailVerified, false);

  // Check getUserByEmail
  const fetched = db.getUserByEmail('trader@aureus.in');
  assert.ok(fetched);
  assert.equal(fetched?.id, user.id);
  assert.equal(fetched?.emailVerified, false);
});

test('DatabaseService: Password hashing with salt and verification', () => {
  const pwd = 'TradingTerminalPassword#99';
  const { hash, salt } = DatabaseService.hashPassword(pwd);

  assert.ok(hash && hash.length > 32);
  assert.ok(salt && salt.length > 16);

  // Valid password matches
  assert.equal(DatabaseService.verifyPassword(pwd, hash, salt), true);

  // Invalid password rejected
  assert.equal(DatabaseService.verifyPassword('WrongPassword123', hash, salt), false);
  assert.equal(DatabaseService.verifyPassword('', hash, salt), false);
});

test('DatabaseService: Verification token issue, SHA-256 hash storage, and single-use atomic consumption', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'quant@broker.in',
    name: 'Quant Operator',
    password: 'Password987654!',
  });

  const { rawToken, rawPin, expiresAt } = db.issueVerificationToken({
    userId: user.id,
    email: user.email,
    expiryMinutes: 30,
  });

  assert.equal(rawToken.length, 64); // 32 bytes hex
  assert.equal(rawPin.length, 6);     // 6-digit PIN
  assert.ok(expiresAt > Date.now());

  // 1. Invalid verification code fails
  const invalidRes = db.verifyTokenOrPin(user.email, '000000');
  assert.equal(invalidRes.success, false);
  assert.equal(invalidRes.state, 'INVALID');

  // 2. Correct PIN marks verified
  const successRes = db.verifyTokenOrPin(user.email, rawPin);
  assert.equal(successRes.success, true);
  assert.equal(successRes.state, 'VERIFIED');
  assert.equal(successRes.user.emailVerified, true);

  // User in database is now emailVerified = true
  const updatedUser = db.getUserById(user.id);
  assert.equal(updatedUser?.emailVerified, true);
  assert.ok(updatedUser?.verifiedAt !== null);

  // 3. Second redemption fails with ALREADY_USED (single-use invariant)
  const reuseRes = db.verifyTokenOrPin(user.email, rawPin);
  assert.equal(reuseRes.success, false);
  assert.equal(reuseRes.state, 'ALREADY_USED');

  // Token is also unusable
  const tokenReuseRes = db.verifyTokenOrPin(user.email, rawToken);
  assert.equal(tokenReuseRes.success, false);
  assert.equal(tokenReuseRes.state, 'ALREADY_USED');
});

test('DatabaseService: Direct link verification using raw token', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'magic@link.in',
    name: 'Magic User',
    password: 'MagicPassword123!',
  });

  const { rawToken } = db.issueVerificationToken({
    userId: user.id,
    email: user.email,
  });

  // Direct verification by token without email parameter
  const res = db.verifyTokenOrPin('', rawToken);
  assert.equal(res.success, true);
  assert.equal(res.state, 'VERIFIED');
  assert.equal(res.user.email, 'magic@link.in');
  assert.equal(res.user.emailVerified, true);
});

test('DatabaseService: Token expiration enforcement (>30 minutes)', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'expired@token.in',
    name: 'Expired Tester',
    password: 'Password12345!',
  });

  // Issue expired token (-1 minute)
  const { rawPin } = db.issueVerificationToken({
    userId: user.id,
    email: user.email,
    expiryMinutes: -1,
  });

  const res = db.verifyTokenOrPin(user.email, rawPin);
  assert.equal(res.success, false);
  assert.equal(res.state, 'EXPIRED');
});

test('DatabaseService: Rate limiting with 60s cooldown and max 5 per hour', () => {
  const db = DatabaseService.createInMemory();
  const email = 'rate@limit.in';

  // 1st dispatch: allowed
  const r1 = db.checkAndIncrementRateLimit(email);
  assert.equal(r1.allowed, true);

  // Immediate 2nd dispatch: blocked by 60s cooldown
  const r2 = db.checkAndIncrementRateLimit(email);
  assert.equal(r2.allowed, false);
  assert.ok((r2.retryAfterSeconds || 0) > 0);
  assert.ok(r2.reason?.includes('wait'));
});

test('DatabaseService: Sessions lifecycle (create, fetch, delete)', () => {
  const db = DatabaseService.createInMemory();
  const user = db.createUser({
    email: 'session@test.in',
    name: 'Session User',
    password: 'SessionPassword123!',
  });

  // Create session
  const sessionId = db.createSession(user.id, 7);
  assert.ok(sessionId && sessionId.length === 64);

  // Fetch session user
  const sessionUser = db.getSessionUser(sessionId);
  assert.ok(sessionUser);
  assert.equal(sessionUser?.id, user.id);
  assert.equal(sessionUser?.email, 'session@test.in');

  // Delete session (logout)
  db.deleteSession(sessionId);
  const loggedOutUser = db.getSessionUser(sessionId);
  assert.equal(loggedOutUser, null);
});

test('Auth Module: parseCookies correctly extracts and unquotes cookies', async () => {
  const { parseCookies } = await import('./auth.ts');
  const parsed = parseCookies('aureus_session="abc123xyz"; other_cookie=simple; theme=dark');
  assert.equal(parsed['aureus_session'], 'abc123xyz');
  assert.equal(parsed['other_cookie'], 'simple');
  assert.equal(parsed['theme'], 'dark');
});

test('Auth Module: sessionMiddleware resolves session from x-session-id header and cookie', async () => {
  const { sessionMiddleware, dbService } = await import('./auth.ts');
  const uniqueEmail = `dual_auth_${Date.now()}_${Math.random().toString(36).substring(2, 7)}@aureus.in`;
  const user = dbService.createUser({
    email: uniqueEmail,
    name: 'Dual Auth User',
    password: 'DualPassword123!',
  });
  const sessionId = dbService.createSession(user.id, 7);

  // 1. Resolve via header
  const reqHeader: any = { headers: { 'x-session-id': sessionId } };
  sessionMiddleware(reqHeader, {} as any, () => {});
  assert.ok(reqHeader.user);
  assert.equal(reqHeader.user.email, uniqueEmail);

  // 2. Resolve via cookie
  const reqCookie: any = { headers: { cookie: `aureus_session=${sessionId}` } };
  sessionMiddleware(reqCookie, {} as any, () => {});
  assert.ok(reqCookie.user);
  assert.equal(reqCookie.user.email, uniqueEmail);
});

test('Auth Module: setSessionCookie configures SameSite=None and Secure on HTTPS', async () => {
  const { setSessionCookie } = await import('./auth.ts');
  let setHeaderVal = '';
  const mockRes: any = {
    setHeader: (_k: string, v: string) => {
      setHeaderVal = v;
    },
  };
  const mockReq: any = { headers: { 'x-forwarded-proto': 'https' } };
  setSessionCookie(mockRes, 'test_session_id', mockReq);
  assert.match(setHeaderVal, /SameSite=None/);
  assert.match(setHeaderVal, /Secure/);
  assert.match(setHeaderVal, /Partitioned/);
});

test('Auth Module: setSessionCookie uses SameSite=Lax on plain HTTP localhost even when NODE_ENV=production', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevBaseUrl = process.env.APP_BASE_URL;
  process.env.NODE_ENV = 'production';
  process.env.APP_BASE_URL = 'http://localhost:3000';
  try {
    const { setSessionCookie } = await import('./auth.ts');
    let setHeaderVal = '';
    const mockRes: any = {
      setHeader: (_k: string, v: string) => {
        setHeaderVal = v;
      },
    };
    const mockReq: any = { headers: { host: 'localhost:3000' }, secure: false };
    setSessionCookie(mockRes, 'docker_local_session', mockReq);
    assert.match(setHeaderVal, /SameSite=Lax/);
    assert.doesNotMatch(setHeaderVal, /;\s*Secure/);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevBaseUrl === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevBaseUrl;
  }
});

