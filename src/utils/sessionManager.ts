/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type MarketType = 'indian' | 'forex';

export interface IndianMarketCredentials {
  broker: string; // e.g. 'Zerodha Kite', 'Angel One', 'Upstox', 'Dhan', 'Groww', 'Kotak Neo', 'Shoonya'
  clientCode: string; // UCC e.g. 'ZR5921'
  password?: string;
  totpPin?: string;
  tradingSegment: string; // e.g. 'NSE_FNO', 'NSE_EQUITY', 'MCX_COMMODITY'
  apiKey?: string;
  apiSecret?: string;
  mcpEndpoint?: string; // e.g. 'http://localhost:8080/mcp/zerodha'
}

export interface ForexMarketCredentials {
  brokerServer: string; // e.g. 'MetaQuotes-Demo', 'ICMarkets-Live01', 'FTMO-Server'
  loginId: string; // e.g. '5092144'
  password?: string;
  accountType: 'demo' | 'live' | 'prop_firm';
  leverage: string; // e.g. '1:100', '1:500'
  bridgeUrl?: string;
}

export interface TradingSession {
  sessionId: string;
  marketType: MarketType;
  accountIdentifier: string; // Client code or MT5 Login ID
  brokerOrServer: string;
  displayName: string;
  createdAt: number;
  lastActiveAt: number;
  isActive: boolean;
  isEmailVerified?: boolean;
  email?: string;
  metadata?: Record<string, any>;
}

export type ActivityAction =
  | 'SESSION_LOGIN'
  | 'SESSION_SWITCH'
  | 'SESSION_LOGOUT'
  | 'MARKET_VENUE_CHANGED'
  | 'STRATEGY_CREATED'
  | 'STRATEGY_DELETED'
  | 'STRATEGY_SELECTED'
  | 'BACKTEST_EXECUTED'
  | 'MT5_BRIDGE_DISPATCH'
  | 'AI_RESEARCH_STARTED'
  | 'AI_RESEARCH_COMPLETED'
  | 'QUICK_CHECK_EXECUTED'
  | 'RISK_PARAMS_UPDATED'
  | 'CIRCUIT_BREAKER_TRIGGERED'
  | 'RISK_LIMIT_BREACHED'
  | 'LIVE_TICKER_VIEWED'
  | 'SETTINGS_UPDATED';

export interface SessionActivityLog {
  id: string;
  sessionId: string;
  marketType: MarketType;
  action: ActivityAction;
  title: string;
  description: string;
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface SavedCredentialsVault {
  indian?: IndianMarketCredentials & { rememberMe: boolean; savedAt: number };
  forex?: ForexMarketCredentials & { rememberMe: boolean; savedAt: number };
}

const STORAGE_KEYS = {
  SESSIONS: 'aureus_trading_sessions_v1',
  ACTIVE_SESSION_ID: 'aureus_active_session_id_v1',
  CREDENTIALS_VAULT: 'aureus_credentials_vault_v1',
  ACTIVITIES: 'aureus_session_activities_v1',
};

// In-memory fallback if localStorage is unavailable
let memSessions: TradingSession[] = [];
let memActiveSessionId: string | null = null;
let memCredentials: SavedCredentialsVault = {};
let memActivities: SessionActivityLog[] = [];

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function safeGetItem(key: string): string | null {
  if (!isBrowser()) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  if (!isBrowser()) return;
  try {
    localStorage.setItem(key, value);
  } catch {}
}

/**
 * Generate a unique session ID tagged by market venue
 */
export function generateSessionId(marketType: MarketType): string {
  const prefix = marketType === 'indian' ? 'in' : 'fx';
  const randomPart = Math.random().toString(36).substring(2, 8);
  const timePart = Date.now().toString(36).slice(-4);
  return `session_${prefix}_${timePart}_${randomPart}`;
}

/**
 * Get all stored sessions
 */
export function getAllSessions(): TradingSession[] {
  const stored = safeGetItem(STORAGE_KEYS.SESSIONS);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return memSessions;
}

/**
 * Save sessions to store
 */
export function saveSessions(sessions: TradingSession[]): void {
  memSessions = sessions;
  safeSetItem(STORAGE_KEYS.SESSIONS, JSON.stringify(sessions));
}

/**
 * Get the currently active session, or null if none
 */
export function getActiveSession(): TradingSession | null {
  const activeId = safeGetItem(STORAGE_KEYS.ACTIVE_SESSION_ID) || memActiveSessionId;
  const sessions = getAllSessions();
  if (activeId) {
    const found = sessions.find((s) => s.sessionId === activeId);
    if (found) return found;
  }
  return sessions.find((s) => s.isActive) || null;
}

/**
 * Set the currently active session ID
 */
export function setActiveSessionId(sessionId: string | null): void {
  memActiveSessionId = sessionId;
  if (sessionId) {
    safeSetItem(STORAGE_KEYS.ACTIVE_SESSION_ID, sessionId);
  } else if (isBrowser()) {
    try {
      localStorage.removeItem(STORAGE_KEYS.ACTIVE_SESSION_ID);
    } catch {}
  }
}

/**
 * Create a new trading session and immediately log the login activity
 */
export function createSession(
  marketType: MarketType,
  identifier: string,
  brokerOrServer: string,
  options?: {
    displayName?: string;
    rememberCredentials?: boolean;
    credentials?: IndianMarketCredentials | ForexMarketCredentials;
    metadata?: Record<string, any>;
  }
): TradingSession {
  const sessionId = generateSessionId(marketType);
  const now = Date.now();
  const displayName =
    options?.displayName ||
    (marketType === 'indian'
      ? `NSE/BSE • ${identifier} (${brokerOrServer})`
      : `MT5 • ${identifier} [${brokerOrServer}]`);

  const newSession: TradingSession = {
    sessionId,
    marketType,
    accountIdentifier: identifier,
    brokerOrServer,
    displayName,
    createdAt: now,
    lastActiveAt: now,
    isActive: true,
    metadata: options?.metadata,
  };

  // Mark all previous sessions as inactive
  const existing = getAllSessions().map((s) => ({ ...s, isActive: false }));
  const updated = [newSession, ...existing];
  saveSessions(updated);
  setActiveSessionId(sessionId);

  // Save credentials if requested
  if (options?.rememberCredentials && options.credentials) {
    saveRememberedCredentials(marketType, options.credentials);
  }

  // Log session login activity
  logSessionActivity({
    sessionId,
    marketType,
    action: 'SESSION_LOGIN',
    title: `Logged into ${marketType === 'indian' ? 'Indian Market (NSE/BSE/MCX)' : 'Forex/Global Market (MT5)'}`,
    description: `Authenticated session #${sessionId.slice(0, 15)} for account ${identifier} on ${brokerOrServer}.`,
    metadata: {
      accountIdentifier: identifier,
      brokerOrServer,
      timestamp: now,
    },
  });

  return newSession;
}

/**
 * Switch active session
 */
export function switchSession(sessionId: string): TradingSession | null {
  const sessions = getAllSessions();
  const target = sessions.find((s) => s.sessionId === sessionId);
  if (!target) return null;

  const now = Date.now();
  const updated = sessions.map((s) =>
    s.sessionId === sessionId
      ? { ...s, isActive: true, lastActiveAt: now }
      : { ...s, isActive: false }
  );

  saveSessions(updated);
  setActiveSessionId(sessionId);

  logSessionActivity({
    sessionId,
    marketType: target.marketType,
    action: 'SESSION_SWITCH',
    title: `Switched to Session ${sessionId.slice(0, 15)}`,
    description: `Restored workspace state for ${target.displayName}.`,
    metadata: { targetSessionId: sessionId, marketType: target.marketType },
  });

  return { ...target, isActive: true, lastActiveAt: now };
}

/**
 * Terminate/Logout a session
 */
export function logoutSession(sessionId: string): void {
  const sessions = getAllSessions();
  const target = sessions.find((s) => s.sessionId === sessionId);

  if (target) {
    logSessionActivity({
      sessionId,
      marketType: target.marketType,
      action: 'SESSION_LOGOUT',
      title: `Logged out of Session ${sessionId.slice(0, 15)}`,
      description: `Session closed for account ${target.accountIdentifier}.`,
      metadata: { sessionId },
    });
  }

  const updated = sessions.filter((s) => s.sessionId !== sessionId);
  saveSessions(updated);

  if (getActiveSession()?.sessionId === sessionId) {
    const nextSession = updated.length > 0 ? updated[0] : null;
    if (nextSession) {
      switchSession(nextSession.sessionId);
    } else {
      setActiveSessionId(null);
    }
  }
}

/**
 * Save remembered credentials
 */
export function saveRememberedCredentials(
  marketType: MarketType,
  creds: IndianMarketCredentials | ForexMarketCredentials
): void {
  const current = getSavedCredentials();
  const now = Date.now();

  if (marketType === 'indian') {
    current.indian = {
      ...(creds as IndianMarketCredentials),
      rememberMe: true,
      savedAt: now,
    };
  } else {
    current.forex = {
      ...(creds as ForexMarketCredentials),
      rememberMe: true,
      savedAt: now,
    };
  }

  memCredentials = current;
  safeSetItem(STORAGE_KEYS.CREDENTIALS_VAULT, JSON.stringify(current));
}

export const saveCredentials = saveRememberedCredentials;

/**
 * Get all remembered credentials
 */
export function getSavedCredentials(): SavedCredentialsVault {
  const stored = safeGetItem(STORAGE_KEYS.CREDENTIALS_VAULT);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {}
  }
  return memCredentials;
}

/**
 * Clear remembered credentials for a market
 */
export function clearRememberedCredentials(marketType: MarketType): void {
  const current = getSavedCredentials();
  if (marketType === 'indian') {
    delete current.indian;
  } else {
    delete current.forex;
  }
  memCredentials = current;
  safeSetItem(STORAGE_KEYS.CREDENTIALS_VAULT, JSON.stringify(current));
}

type ActivitySubscriber = (count: number) => void;
const subscribers: ActivitySubscriber[] = [];

export function subscribeToActivities(callback: ActivitySubscriber): () => void {
  subscribers.push(callback);
  return () => {
    const idx = subscribers.indexOf(callback);
    if (idx !== -1) subscribers.splice(idx, 1);
  };
}

function notifySubscribers(): void {
  setTimeout(() => {
    const count = getAllSessionActivities().length;
    subscribers.forEach((fn) => {
      try {
        fn(count);
      } catch {}
    });
    if (isBrowser()) {
      try {
        window.dispatchEvent(new CustomEvent('aureus_activity_updated', { detail: { count } }));
      } catch {}
    }
  }, 0);
}

/**
 * Log an activity to the audit trail
 */
export function logSessionActivity(entry: {
  sessionId?: string;
  marketType?: MarketType;
  action: ActivityAction;
  title: string;
  description: string;
  metadata?: Record<string, any>;
}): SessionActivityLog {
  const active = getActiveSession();
  const sessionId = entry.sessionId || active?.sessionId || 'guest_unassigned';
  const marketType = entry.marketType || active?.marketType || 'forex';
  const timestamp = Date.now();

  const log: SessionActivityLog = {
    id: `act_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    sessionId,
    marketType,
    action: entry.action,
    title: entry.title,
    description: entry.description,
    timestamp,
    metadata: entry.metadata,
  };

  const currentActivities = getAllSessionActivities();
  const updated = [log, ...currentActivities];
  // Keep last 1,000 activities to prevent infinite growth
  const trimmed = updated.slice(0, 1000);

  memActivities = trimmed;
  safeSetItem(STORAGE_KEYS.ACTIVITIES, JSON.stringify(trimmed));

  // Also update active session lastActiveAt
  if (active && active.sessionId === sessionId) {
    const sessions = getAllSessions().map((s) =>
      s.sessionId === sessionId ? { ...s, lastActiveAt: timestamp } : s
    );
    saveSessions(sessions);
  }

  notifySubscribers();

  return log;
}

/**
 * Get all activity logs
 */
export function getAllSessionActivities(): SessionActivityLog[] {
  const stored = safeGetItem(STORAGE_KEYS.ACTIVITIES);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return memActivities;
}

/**
 * Get activity logs for a specific session
 */
export function getActivitiesForSession(sessionId: string): SessionActivityLog[] {
  return getAllSessionActivities().filter((act) => act.sessionId === sessionId);
}

/**
 * Clear all activities for a session
 */
export function clearSessionActivities(sessionId?: string): void {
  if (sessionId) {
    const filtered = getAllSessionActivities().filter((act) => act.sessionId !== sessionId);
    memActivities = filtered;
    safeSetItem(STORAGE_KEYS.ACTIVITIES, JSON.stringify(filtered));
  } else {
    memActivities = [];
    safeSetItem(STORAGE_KEYS.ACTIVITIES, JSON.stringify([]));
  }
  notifySubscribers();
}

/**
 * Export session activities as formatted CSV
 */
export function exportActivitiesToCsv(activities: SessionActivityLog[]): string {
  const headers = ['Timestamp', 'Date UTC', 'Session ID', 'Market Venue', 'Action', 'Title', 'Description', 'Metadata'];
  const rows = activities.map((act) => {
    const dateStr = new Date(act.timestamp).toISOString();
    const metaStr = act.metadata ? JSON.stringify(act.metadata).replace(/"/g, '""') : '';
    const descSafe = act.description.replace(/"/g, '""');
    const titleSafe = act.title.replace(/"/g, '""');
    return [
      act.timestamp,
      `"${dateStr}"`,
      `"${act.sessionId}"`,
      `"${act.marketType.toUpperCase()}"`,
      `"${act.action}"`,
      `"${titleSafe}"`,
      `"${descSafe}"`,
      `"${metaStr}"`,
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
