/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Normalized Type Definitions for Indian Algorithmic Trading Systems.
 * Supports Flattrade Pi, Zerodha Kite Connect, and Paper Execution.
 */

export type BrokerType = 'FLATTRADE' | 'ZERODHA' | 'PAPER' | 'flattrade' | 'zerodha' | 'paper';

export type ExecutionMode = 'PAPER' | 'LIVE';

export type SegmentType = 'NSE_EQ' | 'NSE_FNO' | 'BSE_FNO' | 'MCX_FUT';

export type OrderSide = 'BUY' | 'SELL';

export type OrderType = 'MARKET' | 'LIMIT' | 'SL' | 'SL-M';

export type ProductType = 'MIS' | 'NRML' | 'CNC';

export type OrderStatus =
  | 'PENDING'
  | 'OPEN'
  | 'COMPLETE'
  | 'FILLED'
  | 'CANCELLED'
  | 'REJECTED'
  | 'ACKNOWLEDGED'
  | 'NEW'
  | 'UNKNOWN';

export interface Instrument {
  token: string;
  symbol?: string;
  tradingSymbol: string;
  name?: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'NFO' | 'BFO';
  segment: SegmentType | string;
  lotSize: number;
  tickSize: number;
  instrumentType?: 'EQ' | 'FUT' | 'CE' | 'PE' | 'INDEX' | 'OPTIDX';
  strikePrice?: number;
  expiryDate?: string;
  optionType?: 'CE' | 'PE';
}

export interface Quote {
  symbol: string;
  instrumentToken?: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'NFO' | 'BFO' | string;
  lastPrice: number;
  ltp?: number; // alias
  bid?: number;
  bidPrice?: number;
  bidQty?: number;
  ask?: number;
  askPrice?: number;
  askQty?: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  openInterest?: number;
  changePercent?: number;
  timestampExchange?: number; // Epoch ms from exchange
  timestampLocalReceived: number; // Local receive timestamp ms
  localReceiptTimestamp?: number;
  quoteAgeMs?: number;
  isStale?: boolean;
  feedState?: 'FRESH' | 'STALE' | 'DISCONNECTED';
  provider?: string;
}

export interface OrderRequest {
  clientOrderId?: string;
  correlationId?: string; // Idempotent local ID
  symbol: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'NFO' | 'BFO' | string;
  segment?: SegmentType | string;
  orderType: OrderType;
  side: OrderSide;
  quantity: number;
  price?: number;
  triggerPrice?: number;
  product?: ProductType;
  productType?: ProductType;
  mode: ExecutionMode;
  targetPoints?: number;
  slPoints?: number;
  trailingSl?: boolean;
  notes?: string;
}

export interface OrderAcknowledgement {
  clientOrderId?: string;
  correlationId?: string;
  brokerOrderId: string;
  status: OrderStatus | 'SUBMITTED' | 'REJECTED' | 'ACKNOWLEDGED' | 'UNKNOWN';
  message?: string;
  remarks?: string;
  timestamp?: number;
  receivedTime?: number;
  isPaper?: boolean;
  mode?: ExecutionMode;
  exchange?: string;
  symbol?: string;
  executedPrice?: number;
  marginBlocked?: number;
}

export interface OrderUpdate {
  clientOrderId?: string;
  correlationId?: string;
  brokerOrderId: string;
  symbol: string;
  side: OrderSide;
  orderType?: OrderType;
  product?: ProductType;
  status: OrderStatus;
  filledQty: number;
  pendingQty: number;
  totalQty?: number;
  requestedQty?: number;
  averagePrice?: number;
  avgPrice?: number;
  statusMessage?: string;
  updatedTime?: number;
  updatedAt?: number;
  exchangeTimestamp?: number;
  mode?: ExecutionMode;
}

export interface Fill {
  fillId: string;
  brokerOrderId: string;
  correlationId: string;
  symbol: string;
  side: OrderSide;
  quantity: number;
  price: number;
  timestamp: number;
  brokerageEstimate: number;
  exchangeChargesEstimate: number;
}

export interface Position {
  symbol: string;
  exchange: 'NSE' | 'BSE' | 'MCX' | 'NFO' | 'BFO' | string;
  product?: ProductType;
  productType?: ProductType;
  quantity?: number; // Net quantity
  netQty: number;
  buyQty: number;
  sellQty: number;
  buyAvgPrice: number;
  sellAvgPrice: number;
  currentLtp: number;
  unrealizedPnl: number;
  realizedPnl: number;
  isPaper?: boolean;
  mode?: ExecutionMode;
}

export class BrokerError extends Error {
  code: string;
  broker: string;
  isRetryable: boolean;
  correlationId?: string;
  timestamp: number;

  constructor(
    message: string,
    code: string = 'BROKER_ERROR',
    broker: string = 'BROKER',
    isRetryable: boolean = false,
    correlationId?: string
  ) {
    super(message);
    this.name = 'BrokerError';
    this.code = code;
    this.broker = broker;
    this.isRetryable = isRetryable;
    this.correlationId = correlationId;
    this.timestamp = Date.now();
  }
}

export interface AccountProfile {
  brokerUserId?: string;
  clientId?: string;
  clientName?: string;
  accountName?: string;
  email?: string;
  broker?: string;
  brokerName?: string;
  brokerType?: BrokerType;
  exchanges?: string[];
  allowedSegments?: string[];
  products?: ProductType[];
  accountStatus?: 'ACTIVE' | 'SUSPENDED' | 'UNVERIFIED';
  sessionStatus?: 'ACTIVE' | 'EXPIRED' | 'DISCONNECTED';
  sessionExpiry?: string;
  sessionExpiresAt?: string;
  availableCash?: number;
  balance?: number;
  marginAvailable?: number;
  marginUsed: number;
  collateralMargin?: number;
  totalNetWorth?: number;
  lastLoginTime?: string;
  liveOrderArmed?: boolean;
}

export interface BrokerCapabilities {
  name?: string;
  brokerId?: BrokerType;
  supportsPaperMode: boolean;
  supportsLiveMode?: boolean;
  supportsWebsocketFeed?: boolean;
  supportsLiveWebsocket?: boolean;
  supportsHistoricalData?: boolean;
  supportedSegments: (SegmentType | string)[];
  supportedOrderTypes: OrderType[];
  supportedProductTypes?: ProductType[];
  supportedProducts?: ProductType[];
  maxOrdersPerSecond?: number;
  rateLimitPerSecond?: number;
  requiresTotp?: boolean;
  requiresDailyReauth?: boolean;
  documentationUrl?: string;
  officialDocumentationUrl?: string;
  knownLimitations?: string[];
}

export interface RiskLimitsConfig {
  maxOrderQty: number;
  maxOrderNotional?: number;
  maxPositionExposure: number;
  maxOpenPositions: number;
  maxDailyLoss: number;
  orderRateLimitPer10Sec: number;
  maxOrderFrequencyPer10s?: number;
  staleDataCutoffMs: number;
  staleMarketDataCutoffMs?: number;
  allowedSegments?: string[];
  instrumentAllowlist?: string[];
  isLiveTradingArmed?: boolean;
  liveModeArmed?: boolean;
  autoHaltOnDrawdown?: boolean;
  haltNewOrders?: boolean;
  haltReason?: string;
  profitLockEnabled?: boolean;
  profitLockActivationPct?: number;
  profitLockTripped?: boolean;
  profitLockFloorInr?: number | null;
}

export interface RiskCheckResult {
  passed: boolean;
  rejectionReason?: string;
  timestamp: number;
}

export interface BrokerConnectionConfig {
  brokerType: BrokerType;
  mode: ExecutionMode;
  apiKey: string;
  apiSecret: string;
  clientId?: string;
  requestCode?: string;
  sessionToken?: string;
  redirectUrl?: string;
  segments?: string[];
  enabledSegments?: SegmentType[];
  autoReconnect?: boolean;
  maxReconnectAttempts?: number;
  mcpEnabled?: boolean;
  mcpEndpoint?: string;
  mcpReadOnly?: boolean;
}

export interface IBrokerAdapter {
  readonly brokerType: BrokerType;
  readonly capabilities: BrokerCapabilities;
  getExecutionMode(): ExecutionMode;
  setExecutionMode(mode: ExecutionMode): void;
  getAuthUrl(config: BrokerConnectionConfig): string;
  connect(config: BrokerConnectionConfig): Promise<{ success: boolean; sessionToken?: string; error?: string }>;
  testConnection(): Promise<{ success: boolean; latencyMs: number; message: string }>;
  disconnect(): Promise<void>;
  getAccountProfile(): Promise<AccountProfile>;
  searchInstruments(query: string, segment?: string): Promise<Instrument[]>;
  getQuote(symbol: string): Promise<Quote>;
  getQuotes(symbols: string[]): Promise<Map<string, Quote>>;
  placeOrder(req: OrderRequest): Promise<OrderAcknowledgement>;
  modifyOrder(
    brokerOrderId: string,
    updates: Partial<Pick<OrderRequest, 'quantity' | 'price' | 'triggerPrice' | 'orderType'>>
  ): Promise<OrderAcknowledgement>;
  cancelOrder(brokerOrderId: string): Promise<OrderAcknowledgement>;
  getOrder(brokerOrderId: string): Promise<OrderUpdate>;
  getOpenOrders(): Promise<OrderUpdate[]>;
  getPositions(): Promise<Position[]>;
  subscribeMarketData(symbols: string[]): Promise<void>;
  unsubscribeMarketData(symbols: string[]): Promise<void>;
  connectMarketDataFeed(): Promise<void>;
  disconnectMarketDataFeed(): Promise<void>;
  isFeedActive(): boolean;
  getLastTickTime(): number;
}
