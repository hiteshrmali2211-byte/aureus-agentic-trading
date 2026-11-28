/**
 * Encrypted Broker Credential Vault & Session Manager.
 *
 * Security & Persistence Invariants:
 * - Credentials & OAuth tokens are encrypted at rest via AES-256-GCM inside `/app/data/aureus.db`
 *   (`broker_configs`) so configuration survives Docker container recreation.
 * - Encryption key is read from `BROKER_VAULT_ENCRYPTION_KEY` or auto-provisioned at `0o600` in
 *   `/app/data/.vault.key`.
 * - Plaintext secrets are NEVER returned over HTTP or WebSocket routes (only masked summaries).
 * - Handles OAuth / redirect callbacks from Flattrade Pi and Zerodha Kite Connect.
 */

import type { BrokerType, ExecutionMode } from '../types/broker.ts';
import { exchangeLiveTokenWithBroker, extractBrokerAuthCode } from './liveBrokerClient.ts';
import { dbService } from './db/database.ts';

export interface VaultEntry {
  brokerType: BrokerType;
  mode: ExecutionMode;
  apiKey: string;
  apiSecret: string;
  clientId: string;
  totpSecret?: string;
  requestCode?: string;
  sessionToken?: string;
  sessionExpiry?: number;
  segments: string[];
  redirectUrl: string;
  updatedAt: number;
}

const DEFAULT_VAULT_ENTRY = (): VaultEntry => ({
  brokerType: 'FLATTRADE',
  mode: 'PAPER',
  apiKey: '',
  apiSecret: '',
  clientId: 'FT_PAPER',
  segments: ['NSE_EQ', 'NSE_FNO'],
  redirectUrl: 'http://127.0.0.1:3000/api/broker/callback',
  updatedAt: Date.now(),
});

class BrokerCredentialVault {
  private static instance: BrokerCredentialVault | null = null;
  private currentEntry: VaultEntry = DEFAULT_VAULT_ENTRY();
  private persistedLoaded = false;

  private constructor() {
    this.hydrateFromStorage();
  }

  public static getInstance(): BrokerCredentialVault {
    if (!BrokerCredentialVault.instance) {
      BrokerCredentialVault.instance = new BrokerCredentialVault();
    }
    return BrokerCredentialVault.instance;
  }

  private hydrateFromStorage(): void {
    try {
      const saved = dbService.loadEncryptedBrokerConfig<Partial<VaultEntry>>('default');
      if (saved && typeof saved === 'object') {
        this.currentEntry = {
          ...DEFAULT_VAULT_ENTRY(),
          ...saved,
        };
        this.persistedLoaded = true;
      }
    } catch {
      // ignore hydration failures on startup
    }
  }

  private persistToStorage(): void {
    try {
      dbService.saveEncryptedBrokerConfig(this.currentEntry, 'default');
      this.persistedLoaded = true;
    } catch {
      // ignore persistence errors on read-only FS
    }
  }

  public setCredentials(payload: Partial<VaultEntry>): void {
    this.currentEntry = {
      ...this.currentEntry,
      ...payload,
      updatedAt: Date.now(),
    };
    this.persistToStorage();
  }

  public clearCredentials(): void {
    this.currentEntry = DEFAULT_VAULT_ENTRY();
    this.persistedLoaded = false;
    try {
      dbService.clearEncryptedBrokerConfig('default');
    } catch {
      // ignore
    }
  }

  public getRawCredentials(): VaultEntry {
    return { ...this.currentEntry };
  }

  /**
   * True when real broker OAuth session (jKey / access_token) is loaded for live quotes,
   * even if order routing remains in PAPER mode.
   */
  public hasLiveMarketDataSession(): { ready: boolean; reason?: string } {
    if (!this.currentEntry.apiKey || !this.currentEntry.apiSecret) {
      return {
        ready: false,
        reason: 'Broker API Key and Secret are not configured yet.',
      };
    }
    if (!this.currentEntry.sessionToken || this.currentEntry.sessionToken.startsWith('sess_paper_')) {
      return {
        ready: false,
        reason:
          'Broker API Key saved, but OAuth login step is pending. Open Broker Settings -> "Get Flattrade OAuth Login Link" to generate your daily session token.',
      };
    }
    if (this.currentEntry.sessionExpiry && Date.now() > this.currentEntry.sessionExpiry) {
      return {
        ready: false,
        reason: 'Broker OAuth session token expired. Re-authenticate via Flattrade login.',
      };
    }
    return { ready: true };
  }

  public isLiveSessionReady(): { ready: boolean; reason?: string } {
    if (this.currentEntry.mode !== 'LIVE') {
      return { ready: false, reason: 'Broker gateway is currently in PAPER mode.' };
    }
    if (!this.currentEntry.apiKey || !this.currentEntry.apiSecret) {
      return { ready: false, reason: 'Live API key and API secret are not configured.' };
    }
    if (!this.currentEntry.sessionToken || this.currentEntry.sessionToken.startsWith('sess_paper_')) {
      return { ready: false, reason: 'Live broker OAuth session token is missing. Authenticate via Broker login first.' };
    }
    if (this.currentEntry.sessionExpiry && Date.now() > this.currentEntry.sessionExpiry) {
      return { ready: false, reason: 'Live broker session has expired. Re-authenticate before trading.' };
    }
    return { ready: true };
  }

  /**
   * Returns safe, masked credentials for frontend consumption.
   * NEVER sends plaintext secrets over the wire.
   */
  public getRedactedConfig() {
    const rawKey = this.currentEntry.apiKey || '';
    const rawSecret = this.currentEntry.apiSecret || '';

    const maskedKey = rawKey.length > 4
      ? '•'.repeat(Math.min(8, rawKey.length - 4)) + rawKey.slice(-4)
      : rawKey ? '••••••••' : '';

    const maskedSecret = rawSecret.length > 0
      ? '••••••••••••••••'
      : '';

    const hasSession = !!this.currentEntry.sessionToken;
    const isExpired = this.currentEntry.sessionExpiry ? Date.now() > this.currentEntry.sessionExpiry : false;
    const marketDataCheck = this.hasLiveMarketDataSession();

    return {
      brokerType: this.currentEntry.brokerType,
      mode: this.currentEntry.mode,
      clientId: this.currentEntry.clientId || (this.currentEntry.mode === 'PAPER' ? 'PAPER_TRADER' : 'NOT_LOGGED_IN'),
      maskedApiKey: maskedKey,
      hasApiKey: !!rawKey,
      maskedApiSecret: maskedSecret,
      hasApiSecret: !!rawSecret,
      redirectUrl: this.currentEntry.redirectUrl,
      segments: this.currentEntry.segments,
      hasSessionToken: hasSession,
      feedAuthenticated: marketDataCheck.ready,
      liveFeedReason: marketDataCheck.reason,
      persistedEncrypted: this.persistedLoaded,
      sessionStatus: hasSession ? (isExpired ? 'EXPIRED' : 'ACTIVE') : 'DISCONNECTED',
      sessionExpiry: this.currentEntry.sessionExpiry ? new Date(this.currentEntry.sessionExpiry).toISOString() : null,
      updatedAt: this.currentEntry.updatedAt,
    };
  }

  /**
   * Exchanges authorization code/request_token for a real broker session token.
   * When forceOAuthExchange is true (or mode === 'LIVE'), performs live broker REST OAuth exchange
   * even if order routing stays PAPER (enables live Flattrade market prices + safe paper orders).
   */
  public async exchangeAuthCode(
    code: string,
    forceOAuthExchange: boolean = false
  ): Promise<{ success: boolean; sessionToken?: string; error?: string }> {
    const extracted = extractBrokerAuthCode(code);
    const cleanCode = extracted.code;
    this.currentEntry.requestCode = cleanCode;

    if (extracted.clientId) {
      this.currentEntry.clientId = extracted.clientId;
    }

    if (this.currentEntry.mode === 'PAPER' && !forceOAuthExchange) {
      const dummyToken = `sess_paper_${Date.now().toString(36)}`;
      this.currentEntry.sessionToken = dummyToken;
      this.currentEntry.sessionExpiry = Date.now() + 24 * 3600 * 1000;
      this.currentEntry.updatedAt = Date.now();
      this.persistToStorage();
      return { success: true, sessionToken: dummyToken };
    }

    const { apiKey, apiSecret, brokerType } = this.currentEntry;
    if (!apiKey || !apiSecret) {
      return { success: false, error: 'API Key and Secret must be configured in vault before exchanging token' };
    }

    const result = await exchangeLiveTokenWithBroker({
      brokerType,
      apiKey,
      apiSecret,
      requestCode: cleanCode,
    });

    if (!result.success || !result.sessionToken) {
      return {
        success: false,
        error: result.error || 'Broker token exchange rejected.',
      };
    }

    this.currentEntry.sessionToken = result.sessionToken;
    if (result.clientId) {
      this.currentEntry.clientId = result.clientId;
    }
    this.currentEntry.sessionExpiry = Date.now() + 18 * 3600 * 1000;
    this.currentEntry.updatedAt = Date.now();
    this.persistToStorage();
    return { success: true, sessionToken: result.sessionToken };
  }
}

export const brokerVault = BrokerCredentialVault.getInstance();
