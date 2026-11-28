export interface Strategy {
  id: string;
  userId: string;
  title: string;
  description?: string;
  category: string;
  timeframe: string;
  mql5Snippet: string;
  winRate?: number;
  profitFactor?: number;
  sharpeRatio?: number;
  maxDrawdown?: number;
  createdAt: any;
  updatedAt: any;
}

export interface ResearchReport {
  id: string;
  userId: string;
  topic: string;
  modelUsed: string;
  summary: string;
  fullReport: string;
  sourcesScanned?: number;
  createdAt: any;
  updatedAt: any;
}

export interface ChatMessage {
  id: string;
  userId: string;
  role: 'user' | 'model';
  content: string;
  model?: string;
  createdAt: any;
  updatedAt: any;
}

export interface MT5Account {
  id: string;
  userId: string;
  accountName: string;
  accountNumber: string;
  brokerServer: string;
  accountType: 'Demo' | 'Live' | 'Prop Firm (FTMO/MFF)';
  leverage?: string;
  currency?: string;
  balance?: number;
  equity?: number;
  isAlgoActive?: boolean;
  spreadGuardPips?: number;
  maxDailyLossPercent?: number;
  bridgeUrl?: string;
  createdAt: any;
  updatedAt: any;
}

export type ActiveTab =
  | 'flagship'
  | 'research'
  | 'mql5'
  | 'simulator'
  | 'markets'
  | 'chat'
  | 'mt5'
  | 'swarm'
  | 'indian-fno'
  | 'order-flow-blasts'
  | 'strategy-synthesizer'
  | 'rl-simulator';

export type IndianIndexSymbol = 'NIFTY' | 'BANKNIFTY' | 'SENSEX' | 'FINNIFTY';
export type IndianOptionType = 'CE' | 'PE';

export interface OptionStrikeData {
  strikePrice: number;
  ceTradingSymbol?: string;
  peTradingSymbol?: string;
  ceToken?: string;
  peToken?: string;
  ceLtp: number | null;
  ceBid?: number | null;
  ceAsk?: number | null;
  ceChange: number | null;
  ceOi: number | null;
  ceOiChange: number | null;
  ceVolume: number | null;
  ceIv: number | null;
  ceDelta: number | null;
  ceGamma?: number | null;
  ceTheta?: number | null;
  ceVega?: number | null;
  peLtp: number | null;
  peBid?: number | null;
  peAsk?: number | null;
  peChange: number | null;
  peOi: number | null;
  peOiChange: number | null;
  peVolume: number | null;
  peIv: number | null;
  peDelta: number | null;
  peGamma?: number | null;
  peTheta?: number | null;
  peVega?: number | null;
  isAtm: boolean;
  isItmCe: boolean;
  isItmPe: boolean;
}

export interface IndianOptionChainData {
  symbol: IndianIndexSymbol;
  spotPrice: number | null;
  futuresPrice: number | null;
  futuresTradingSymbol?: string;
  futuresToken?: string;
  futuresChangePct?: number | null;
  expiryDate: string;
  expiryIso?: string | null;
  daysToExpiry?: number | null;
  lotSize: number;
  pcr: number | null;
  maxPain: number | null;
  totalCeOi: number | null;
  totalPeOi: number | null;
  strikes: OptionStrikeData[];
  isLiveFeed?: boolean;
  feedProvider?: string;
  feedStatus?: 'LIVE_WS' | 'REST_SNAPSHOT' | 'STALE' | 'DISCONNECTED' | 'SYNTHETIC';
  unavailableReason?: string;
  indiaVix?: number | null;
  lastUpdated?: number;
}

export type MarketDataWsStatus =
  | 'DISCONNECTED'
  | 'CONNECTING'
  | 'AUTHENTICATING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'AUTH_FAILED';

export interface MarketDataDiagnostics {
  wsStatus: MarketDataWsStatus;
  provider: string;
  tickRatePerSec: number;
  totalTicksProcessed: number;
  subscriptionCount: number;
  feedLatencyMs: number | null;
  cacheLatencyMs: {
    sampleCount: number;
    p50Ms: number;
    p95Ms: number;
    p99Ms: number;
    maxMs: number;
    avgMs: number;
  };
  lastTickAt: number | null;
  lastTickAgeMs: number | null;
  lastHeartbeatAt: number | null;
  staleThresholdMs: number;
  staleCount: number;
  staleInstruments: Array<{
    key: string;
    tradingSymbol: string;
    ageMs: number | null;
    reason: string;
  }>;
  reconnectCount: number;
  restCallsCount: number;
  activeChainSymbol: IndianIndexSymbol;
  activeExpiryIso: string | null;
  discoveredFutures: Partial<
    Record<
      IndianIndexSymbol,
      { tradingSymbol: string; token: string; exchange: string; ltp: number | null }
    >
  >;
  lastError: string | null;
  serverTimestamp: number;
  oauthAuthenticated?: boolean;
  wsAuthenticated?: boolean;
  confirmedSubscriptionCount?: number;
  liveTickReceived?: boolean;
  feedOperational?: boolean;
  lastParseLatencyMs?: number | null;
}

export interface IndianScalpOrder {
  id: string;
  broker: string;
  symbol: IndianIndexSymbol;
  strike: number;
  optionType: IndianOptionType;
  action: 'BUY' | 'SELL';
  lots: number;
  quantity: number;
  entryPrice: number;
  currentPrice: number;
  targetPoints: number;
  slPoints: number;
  targetPrice: number;
  slPrice: number;
  trailingSl: boolean;
  trailingTriggerPts?: number;
  trailingDistancePts?: number;
  trailedPrice?: number;
  triggerPrice?: number;
  pnl: number;
  status: 'OPEN' | 'PENDING' | 'TARGET_HIT' | 'SL_HIT' | 'SQUARED_OFF' | 'CANCELLED';
  timestamp: number;
  exchangeOrderId: string;
  tradingSymbol?: string;
  liveRouted?: boolean;
  strategyName?: string;
  executionMode?: 'AUTO_ALGO' | 'MANUAL';
}



