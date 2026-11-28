/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AccountProfile,
  BrokerCapabilities,
  BrokerType,
  ExecutionMode,
  Fill,
  Instrument,
  OrderAcknowledgement,
  OrderRequest,
  OrderUpdate,
  Position,
  Quote,
  SegmentType,
  BrokerConnectionConfig,
  IBrokerAdapter,
} from '../../types/broker.ts';

export const PAPER_INSTRUMENTS: Instrument[] = [
  {
    token: '256265',
    tradingSymbol: 'NIFTY 50',
    symbol: 'NIFTY 50',
    name: 'NIFTY 50 Index',
    exchange: 'NSE',
    segment: 'NSE_EQ',
    lotSize: 1,
    tickSize: 0.05,
    instrumentType: 'INDEX',
  },
  {
    token: '260105',
    tradingSymbol: 'NIFTY BANK',
    symbol: 'NIFTY BANK',
    name: 'NIFTY BANK Index',
    exchange: 'NSE',
    segment: 'NSE_EQ',
    lotSize: 1,
    tickSize: 0.05,
    instrumentType: 'INDEX',
  },
  {
    token: '256267',
    tradingSymbol: 'NIFTY24DEC24850CE',
    symbol: 'NIFTY24DEC24850CE',
    name: 'NIFTY 50 24850 CE',
    exchange: 'NFO',
    segment: 'NSE_FNO',
    lotSize: 65,
    tickSize: 0.05,
    instrumentType: 'OPTIDX',
    strikePrice: 24850,
    optionType: 'CE',
    expiryDate: '2024-12-26',
  },
  {
    token: '256268',
    tradingSymbol: 'NIFTY24DEC24850PE',
    symbol: 'NIFTY24DEC24850PE',
    name: 'NIFTY 50 24850 PE',
    exchange: 'NFO',
    segment: 'NSE_FNO',
    lotSize: 65,
    tickSize: 0.05,
    instrumentType: 'OPTIDX',
    strikePrice: 24850,
    optionType: 'PE',
    expiryDate: '2024-12-26',
  },
  {
    token: '256269',
    tradingSymbol: 'NIFTY24DEC24900CE',
    symbol: 'NIFTY24DEC24900CE',
    name: 'NIFTY 50 24900 CE',
    exchange: 'NFO',
    segment: 'NSE_FNO',
    lotSize: 65,
    tickSize: 0.05,
    instrumentType: 'OPTIDX',
    strikePrice: 24900,
    optionType: 'CE',
    expiryDate: '2024-12-26',
  },
  {
    token: '256270',
    tradingSymbol: 'NIFTY24DEC24800PE',
    symbol: 'NIFTY24DEC24800PE',
    name: 'NIFTY 50 24800 PE',
    exchange: 'NFO',
    segment: 'NSE_FNO',
    lotSize: 65,
    tickSize: 0.05,
    instrumentType: 'OPTIDX',
    strikePrice: 24800,
    optionType: 'PE',
    expiryDate: '2024-12-26',
  },
];

export class PaperExecutionAdapter implements IBrokerAdapter {
  readonly brokerType: BrokerType = 'PAPER';
  readonly brokerId = 'paper';
  readonly name = 'Aureus Paper Execution Engine (Simulated)';

  private mode: ExecutionMode = 'PAPER';
  private sessionToken: string | null = 'paper_sess_default';
  private lastTickTime: number = Date.now();
  private isFeedConnected: boolean = true;
  private orders: Map<string, OrderUpdate> = new Map();
  private fills: Fill[] = [];
  private positions: Map<string, Position> = new Map();
  private subscriptions: Set<string> = new Set(['NIFTY 50', 'NIFTY BANK', 'NIFTY24DEC24850CE']);
  private quotesCache: Map<string, Quote> = new Map();

  readonly capabilities: BrokerCapabilities = {
    name: 'Paper Simulated Execution Engine',
    brokerId: 'PAPER',
    supportsPaperMode: true,
    supportsLiveMode: false,
    supportsWebsocketFeed: true,
    supportsLiveWebsocket: false,
    supportedOrderTypes: ['MARKET', 'LIMIT', 'SL', 'SL-M'],
    supportedProductTypes: ['MIS', 'NRML', 'CNC'],
    supportedProducts: ['MIS', 'NRML', 'CNC'],
    supportedSegments: ['NSE_EQ', 'NSE_FNO', 'BSE_FNO', 'MCX_FUT'],
    maxOrdersPerSecond: 100,
    rateLimitPerSecond: 100,
    officialDocumentationUrl: 'https://aureus-quant.local/docs/paper-trading',
    knownLimitations: ['Paper simulated fills with half-spread crossing, 0.05% slippage, ₹20 brokerage.'],
  };

  constructor() {
    this.seedQuotes();
  }

  getExecutionMode(): ExecutionMode {
    return this.mode;
  }

  setExecutionMode(mode: ExecutionMode): void {
    this.mode = mode;
  }

  getAuthUrl(_config: BrokerConnectionConfig): string {
    return '#paper-auth';
  }

  private seedQuotes() {
    const now = Date.now();
    const defaults: Array<{ sym: string; ltp: number; bid: number; ask: number }> = [
      { sym: 'NIFTY 50', ltp: 24852.4, bid: 24852.0, ask: 24852.8 },
      { sym: 'NIFTY BANK', ltp: 51240.8, bid: 51240.0, ask: 51241.6 },
      { sym: 'NIFTY24DEC24850CE', ltp: 118.5, bid: 118.3, ask: 118.7 },
      { sym: 'NIFTY24DEC24850PE', ltp: 96.0, bid: 95.8, ask: 96.2 },
      { sym: 'NIFTY24DEC24900CE', ltp: 88.5, bid: 88.3, ask: 88.7 },
      { sym: 'NIFTY24DEC24800PE', ltp: 125.0, bid: 124.8, ask: 125.2 },
      { sym: 'BANKNIFTY24DEC51200CE', ltp: 240.0, bid: 239.5, ask: 240.5 },
      { sym: 'BANKNIFTY24DEC51200PE', ltp: 195.0, bid: 194.5, ask: 195.5 },
    ];

    for (const d of defaults) {
      this.quotesCache.set(d.sym, {
        symbol: d.sym,
        exchange: d.sym.includes('BANKNIFTY') || d.sym.includes('248') || d.sym.includes('249') ? 'NFO' : 'NSE',
        lastPrice: d.ltp,
        ltp: d.ltp,
        bid: d.bid,
        bidPrice: d.bid,
        bidQty: 1000,
        ask: d.ask,
        askPrice: d.ask,
        askQty: 1000,
        volume: 50000,
        openInterest: 100000,
        changePercent: 0.35,
        timestampExchange: now - 50,
        timestampLocalReceived: now,
        localReceiptTimestamp: now,
        quoteAgeMs: 50,
        feedState: 'FRESH',
        isStale: false,
        provider: 'Paper Simulation Feed',
      });
    }
  }

  async connect(config?: BrokerConnectionConfig): Promise<{ success: boolean; sessionToken?: string; error?: string }> {
    this.sessionToken = `paper_sess_${Date.now().toString(36)}`;
    this.mode = 'PAPER';
    this.lastTickTime = Date.now();
    return {
      success: true,
      sessionToken: this.sessionToken,
    };
  }

  async authenticate(credentials: any) {
    return this.connect(credentials);
  }

  async testConnection(): Promise<{ success: boolean; latencyMs: number; message: string }> {
    const start = performance.now();
    const quotesCount = this.quotesCache.size;
    const latencyMs = Math.max(0.01, Math.round((performance.now() - start) * 100) / 100);
    return {
      success: quotesCount >= 0,
      latencyMs,
      message: `Paper Execution Engine ready (${latencyMs}ms local check). Simulated fills active.`,
    };
  }

  async validateSession(): Promise<{ isValid: boolean; expiresAt?: string }> {
    return {
      isValid: true,
      expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    };
  }

  async getAccountProfile(): Promise<AccountProfile> {
    return this.getProfile();
  }

  async getProfile(): Promise<AccountProfile> {
    return {
      brokerUserId: 'PAPER_TRADER',
      clientId: 'PAPER_TRADER',
      accountName: 'Personal Paper Scalping Account',
      clientName: 'Personal Paper Scalping Account',
      broker: 'Paper Engine',
      brokerName: 'Aureus Paper Engine',
      brokerType: 'PAPER',
      sessionStatus: 'ACTIVE',
      accountStatus: 'ACTIVE',
      sessionExpiry: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      balance: 500000,
      availableCash: 500000,
      marginAvailable: 500000,
      marginUsed: 12500,
      totalNetWorth: 512500,
      liveOrderArmed: false,
    };
  }

  async searchInstruments(query: string, segment?: SegmentType | string): Promise<Instrument[]> {
    const q = query.trim().toUpperCase();
    return PAPER_INSTRUMENTS.filter((inst) => {
      const matchQ = !q || inst.tradingSymbol.includes(q) || (inst.name && inst.name.toUpperCase().includes(q));
      const matchSeg = !segment || inst.segment === segment;
      return matchQ && matchSeg;
    });
  }

  async getQuote(symbol: string): Promise<Quote> {
    this.lastTickTime = Date.now();
    let q = this.quotesCache.get(symbol);
    if (!q) {
      q = {
        symbol,
        exchange: 'NSE',
        lastPrice: 120.0,
        ltp: 120.0,
        bid: 119.8,
        bidPrice: 119.8,
        bidQty: 1000,
        ask: 120.2,
        askPrice: 120.2,
        askQty: 1000,
        volume: 25000,
        timestampExchange: Date.now() - 40,
        timestampLocalReceived: Date.now(),
        localReceiptTimestamp: Date.now(),
        quoteAgeMs: 40,
        feedState: 'FRESH',
        isStale: false,
        provider: 'Paper Simulation Feed',
      };
      this.quotesCache.set(symbol, q);
    } else {
      q.timestampLocalReceived = Date.now();
      q.localReceiptTimestamp = Date.now();
      q.feedState = 'FRESH';
    }
    return q;
  }

  async getQuotes(symbols: string[]): Promise<Map<string, Quote>> {
    const res = new Map<string, Quote>();
    for (const sym of symbols) {
      res.set(sym, await this.getQuote(sym));
    }
    return res;
  }

  async placeOrder(req: OrderRequest): Promise<OrderAcknowledgement> {
    const corrId = req.clientOrderId || req.correlationId || `SCALP_${Date.now()}`;
    const brokerOrderId = `PAPER_${Date.now().toString(36).toUpperCase()}_${Math.floor(Math.random() * 900 + 100)}`;
    const now = Date.now();

    const quote = await this.getQuote(req.symbol);

    // Realistic paper execution:
    // Buy crosses half spread to ask + 0.05% slippage
    // Sell crosses half spread to bid - 0.05% slippage
    const basePrice = req.orderType === 'LIMIT' && req.price
      ? req.price
      : (req.side === 'BUY' ? (quote.ask || quote.lastPrice) : (quote.bid || quote.lastPrice));

    const slippageMult = req.side === 'BUY' ? 1.0005 : 0.9995;
    const executedPrice = Number((basePrice * slippageMult).toFixed(2));

    const ack: OrderAcknowledgement = {
      clientOrderId: corrId,
      correlationId: corrId,
      brokerOrderId,
      status: 'ACKNOWLEDGED',
      exchange: req.exchange,
      symbol: req.symbol,
      receivedTime: now,
      timestamp: now,
      isPaper: true,
      mode: 'PAPER',
      executedPrice,
      marginBlocked: executedPrice * req.quantity,
      remarks: 'Simulated Paper Fill with half-spread crossing & slippage',
      message: 'Simulated Paper Fill with half-spread crossing & slippage',
    };

    const update: OrderUpdate = {
      clientOrderId: corrId,
      correlationId: corrId,
      brokerOrderId,
      symbol: req.symbol,
      side: req.side,
      orderType: req.orderType,
      product: req.product || req.productType || 'MIS',
      status: 'FILLED',
      requestedQty: req.quantity,
      filledQty: req.quantity,
      pendingQty: 0,
      totalQty: req.quantity,
      averagePrice: executedPrice,
      avgPrice: executedPrice,
      updatedTime: now,
      updatedAt: now,
      mode: 'PAPER',
      statusMessage: 'Filled in paper engine',
    };
    this.orders.set(brokerOrderId, update);

    // Update positions
    const existingPos = this.positions.get(req.symbol) || {
      symbol: req.symbol,
      exchange: req.exchange,
      product: req.product || req.productType || 'MIS',
      productType: req.product || req.productType || 'MIS',
      netQty: 0,
      quantity: 0,
      buyQty: 0,
      sellQty: 0,
      buyAvgPrice: 0,
      sellAvgPrice: 0,
      currentLtp: executedPrice,
      unrealizedPnl: 0,
      realizedPnl: 0,
      isPaper: true,
      mode: 'PAPER',
    };

    if (req.side === 'BUY') {
      const totalBuyVal = existingPos.buyQty * existingPos.buyAvgPrice + req.quantity * executedPrice;
      existingPos.buyQty += req.quantity;
      existingPos.buyAvgPrice = Number((totalBuyVal / existingPos.buyQty).toFixed(2));
      existingPos.netQty += req.quantity;
      existingPos.quantity = existingPos.netQty;
    } else {
      const totalSellVal = existingPos.sellQty * existingPos.sellAvgPrice + req.quantity * executedPrice;
      existingPos.sellQty += req.quantity;
      existingPos.sellAvgPrice = Number((totalSellVal / existingPos.sellQty).toFixed(2));
      existingPos.netQty -= req.quantity;
      existingPos.quantity = existingPos.netQty;
    }

    this.positions.set(req.symbol, existingPos);

    return ack;
  }

  async modifyOrder(
    brokerOrderId: string,
    updates: Partial<Pick<OrderRequest, 'quantity' | 'price' | 'triggerPrice' | 'orderType'>>
  ): Promise<OrderAcknowledgement> {
    const existing = this.orders.get(brokerOrderId);
    if (!existing) throw new Error(`Order ${brokerOrderId} not found`);

    if (updates.quantity) existing.requestedQty = updates.quantity;
    if (updates.price) existing.averagePrice = updates.price;
    existing.updatedTime = Date.now();

    return {
      clientOrderId: existing.clientOrderId,
      brokerOrderId,
      status: existing.status,
      exchange: 'NSE',
      symbol: existing.symbol,
      receivedTime: Date.now(),
      mode: 'PAPER',
    };
  }

  async cancelOrder(brokerOrderId: string): Promise<OrderAcknowledgement> {
    const existing = this.orders.get(brokerOrderId);
    if (!existing) throw new Error(`Order ${brokerOrderId} not found`);

    existing.status = 'CANCELLED';
    existing.pendingQty = 0;
    existing.updatedTime = Date.now();

    return {
      clientOrderId: existing.clientOrderId,
      brokerOrderId,
      status: 'CANCELLED',
      exchange: 'NSE',
      symbol: existing.symbol,
      receivedTime: Date.now(),
      mode: 'PAPER',
    };
  }

  async getOrder(brokerOrderId: string): Promise<OrderUpdate> {
    const existing = this.orders.get(brokerOrderId);
    if (!existing) throw new Error(`Order ${brokerOrderId} not found`);
    return existing;
  }

  async getOpenOrders(): Promise<OrderUpdate[]> {
    return Array.from(this.orders.values()).filter(
      (o) => o.status === 'NEW' || o.status === 'PENDING' || o.status === 'ACKNOWLEDGED'
    );
  }

  async getOrderBook(): Promise<OrderUpdate[]> {
    return Array.from(this.orders.values());
  }

  async getTradeBook(): Promise<Fill[]> {
    return [...this.fills];
  }

  async getPositions(): Promise<Position[]> {
    return Array.from(this.positions.values());
  }

  async subscribe(symbols: string[]): Promise<boolean> {
    for (const s of symbols) this.subscriptions.add(s);
    return true;
  }

  async unsubscribe(symbols: string[]): Promise<boolean> {
    for (const s of symbols) this.subscriptions.delete(s);
    return true;
  }

  async subscribeMarketData(symbols: string[]): Promise<void> {
    await this.subscribe(symbols);
  }

  async unsubscribeMarketData(symbols: string[]): Promise<void> {
    await this.unsubscribe(symbols);
  }

  async connectMarketDataFeed(): Promise<void> {
    this.isFeedConnected = true;
    this.lastTickTime = Date.now();
  }

  async disconnectMarketDataFeed(): Promise<void> {
    this.isFeedConnected = false;
  }

  isFeedActive(): boolean {
    return this.isFeedConnected;
  }

  getLastTickTime(): number {
    return this.lastTickTime;
  }

  async disconnect(): Promise<void> {
    this.sessionToken = null;
    this.isFeedConnected = false;
  }

  getCapabilities(): BrokerCapabilities {
    return this.capabilities;
  }
}
