/**
 * BrokerManager - Central Broker Orchestrator & Execution Pipeline Coordinator.
 *
 * Coordinates:
 * - Active Broker Adapter (Flattrade Pi as primary, Zerodha Kite Connect as secondary, PaperExecutionAdapter as default)
 * - Deterministic Risk Manager pre-trade evaluation
 * - Correlation ID generation and tracking (corr_id)
 * - Unknown order state reconciliation (never double-places upon network timeouts)
 * - Quote feed registry with staleness detection (>3000ms)
 * - Emergency safety sweeps: Halt New Orders, Cancel Pending Orders, Square-off Positions
 */

import {
  IBrokerAdapter,
  BrokerType,
  ExecutionMode,
  BrokerConnectionConfig,
  OrderRequest,
  OrderAcknowledgement,
  OrderUpdate,
  Position,
  Quote,
  Instrument,
  RiskLimitsConfig,
  BrokerError,
  AccountProfile,
} from '../../types/broker';
import { PaperExecutionAdapter } from './PaperExecutionAdapter';
import { FlattradePiAdapter } from './FlattradePiAdapter';
import { ZerodhaKiteAdapter } from './ZerodhaKiteAdapter';
import { RiskManager, DEFAULT_RISK_LIMITS } from '../risk/RiskManager';

export class BrokerManager {
  private static instance: BrokerManager | null = null;

  private activeBrokerType: BrokerType = 'PAPER';
  private executionMode: ExecutionMode = 'PAPER';
  private adapter: IBrokerAdapter;
  private riskManager: RiskManager;
  private config: BrokerConnectionConfig;

  // Correlation tracking: local clientOrderId -> brokerOrderId
  private correlationMap: Map<string, string> = new Map();
  // Reverse lookup: brokerOrderId -> clientOrderId
  private brokerToClientMap: Map<string, string> = new Map();
  // Signal idempotency: corr_id -> timestamp
  private processedSignals: Map<string, number> = new Map();

  // Local quote registry
  private quotes: Map<string, Quote> = new Map();
  private quoteListeners: Set<(quotes: Map<string, Quote>) => void> = new Set();
  private orderListeners: Set<(orders: OrderUpdate[]) => void> = new Set();
  private positionListeners: Set<(positions: Position[]) => void> = new Set();

  private isConnected: boolean = false;
  private connectionError: string | null = null;
  private tickIntervalId: any = null;

  private constructor() {
    this.adapter = new PaperExecutionAdapter();
    this.riskManager = new RiskManager(DEFAULT_RISK_LIMITS);
    this.config = {
      brokerType: 'FLATTRADE',
      mode: 'PAPER',
      apiKey: '',
      apiSecret: '',
      redirectUrl: 'http://127.0.0.1:3000/api/broker/callback',
      segments: ['NSE_EQ', 'NSE_FNO'],
      autoReconnect: true,
      maxReconnectAttempts: 5,
    };

    this.startLocalFeedLoop();
  }

  public static getInstance(): BrokerManager {
    if (!BrokerManager.instance) {
      BrokerManager.instance = new BrokerManager();
    }
    return BrokerManager.instance;
  }

  public getActiveBrokerType(): BrokerType {
    return this.activeBrokerType;
  }

  public getExecutionMode(): ExecutionMode {
    return this.executionMode;
  }

  public getAdapter(): IBrokerAdapter {
    return this.adapter;
  }

  public getRiskManager(): RiskManager {
    return this.riskManager;
  }

  public getConfig(): BrokerConnectionConfig {
    return { ...this.config };
  }

  public isFeedConnected(): boolean {
    return this.adapter.isFeedActive();
  }

  public getLastTickTime(): number {
    return this.adapter.getLastTickTime();
  }

  public getQuoteAgeMs(symbol?: string): number {
    const lastTick = symbol && this.quotes.has(symbol)
      ? this.quotes.get(symbol)!.timestampLocalReceived
      : this.adapter.getLastTickTime();
    return Math.max(0, Date.now() - (lastTick || Date.now()));
  }

  /**
   * Switch the active broker and configure credentials/mode.
   */
  public async configureBroker(config: BrokerConnectionConfig): Promise<{ success: boolean; error?: string }> {
    this.config = { ...config };
    this.executionMode = config.mode;
    this.activeBrokerType = config.brokerType;

    // Synchronize arming state with Risk Manager
    this.riskManager.updateLimits({
      isLiveTradingArmed: config.mode === 'LIVE',
      allowedSegments: config.segments,
    });

    try {
      // Disconnect current adapter if switching
      await this.adapter.disconnect();

      // Instantiate new adapter based on broker selection
      if (config.mode === 'PAPER' && !config.apiKey) {
        // Pure paper mode fallback
        this.adapter = new PaperExecutionAdapter();
      } else if (config.brokerType === 'FLATTRADE') {
        this.adapter = new FlattradePiAdapter(config.mode);
      } else if (config.brokerType === 'ZERODHA') {
        this.adapter = new ZerodhaKiteAdapter(config.mode);
      } else {
        this.adapter = new PaperExecutionAdapter();
      }

      const res = await this.adapter.connect(config);
      this.isConnected = res.success;
      this.connectionError = res.error || null;

      // Seed initial quotes
      await this.refreshQuotes();
      await this.notifySubscribers();

      return res;
    } catch (err: any) {
      this.isConnected = false;
      this.connectionError = err.message || 'Broker connection failed';
      return { success: false, error: this.connectionError || 'Connection error' };
    }
  }

  /**
   * Test current connection latency.
   */
  public async testConnection(): Promise<{ success: boolean; latencyMs: number; message: string }> {
    return this.adapter.testConnection();
  }

  /**
   * Disconnect cleanly.
   */
  public async disconnect(): Promise<void> {
    await this.adapter.disconnect();
    this.isConnected = false;
    this.connectionError = null;
  }

  /**
   * Generate an idempotent, traceable client correlation ID for an order.
   * Format: CORR_{TIMESTAMP}_{RANDOM_HEX}
   */
  public generateCorrelationId(prefix: string = 'SCALP'): string {
    const ts = Date.now().toString(36);
    const rand = Math.floor(Math.random() * 0xffff)
      .toString(16)
      .padStart(4, '0');
    return `${prefix}_${ts}_${rand}`.toUpperCase();
  }

  /**
   * Execution Pipeline:
   * 1. Signal Idempotency Check (prevents duplicate execution of identical signal within 2s)
   * 2. Pre-Trade Risk Evaluation (Deterministic rejection if limits breached)
   * 3. Adapter Order Placement
   * 4. Correlation ID Tracking & Unknown State Reconciliation
   */
  public async executeOrder(
    req: OrderRequest,
    correlationId?: string
  ): Promise<{ success: boolean; ack?: OrderAcknowledgement; rejectionReason?: string }> {
    const corrId = correlationId || req.clientOrderId || this.generateCorrelationId();
    req.clientOrderId = corrId;
    req.mode = this.executionMode;

    // 1. Signal idempotency check
    const now = Date.now();
    const lastProcessed = this.processedSignals.get(corrId);
    if (lastProcessed && now - lastProcessed < 2000) {
      return {
        success: false,
        rejectionReason: `Duplicate Signal Suppressed: Order with correlation ID ${corrId} was processed ${now - lastProcessed}ms ago.`,
      };
    }
    this.processedSignals.set(corrId, now);

    // Fetch current market state for risk checks
    const quote = this.quotes.get(req.symbol) || (await this.adapter.getQuote(req.symbol));
    const positions = await this.adapter.getPositions();
    const openOrders = await this.adapter.getOpenOrders();

    // 2. Deterministic Risk Evaluation
    const riskCheck = this.riskManager.evaluateOrder(req, quote, positions, openOrders);
    if (!riskCheck.passed) {
      return {
        success: false,
        rejectionReason: riskCheck.rejectionReason,
      };
    }

    // 3. Adapter Order Placement with Unknown-State Reconciliation
    try {
      const ack = await this.adapter.placeOrder(req);

      // Track mapping
      this.correlationMap.set(corrId, ack.brokerOrderId);
      this.brokerToClientMap.set(ack.brokerOrderId, corrId);

      // Refresh orders & notify listeners
      await this.notifySubscribers();

      return {
        success: true,
        ack,
      };
    } catch (err: any) {
      // In case of timeout or network glitch: DO NOT BLINDLY RESUBMIT!
      // Attempt reconciliation with order book
      const reconciled = await this.reconcileUnknownOrder(corrId, req.symbol);
      if (reconciled) {
        return {
          success: true,
          ack: {
            clientOrderId: corrId,
            brokerOrderId: reconciled.brokerOrderId,
            status: reconciled.status,
            exchange: req.exchange,
            symbol: req.symbol,
            receivedTime: reconciled.updatedTime,
            mode: req.mode,
            remarks: 'Reconciled successfully after network timeout',
          },
        };
      }

      return {
        success: false,
        rejectionReason: err.message || 'Broker rejected order submission',
      };
    }
  }

  /**
   * Reconciles uncertain order state by checking open/recent orders against clientOrderId.
   */
  private async reconcileUnknownOrder(clientOrderId: string, symbol: string): Promise<OrderUpdate | null> {
    try {
      const openOrders = await this.adapter.getOpenOrders();
      const match = openOrders.find((o) => o.clientOrderId === clientOrderId || o.symbol === symbol);
      if (match) {
        this.correlationMap.set(clientOrderId, match.brokerOrderId);
        this.brokerToClientMap.set(match.brokerOrderId, clientOrderId);
        return match;
      }
    } catch {
      // Order book query failed
    }
    return null;
  }

  /**
   * Safety Action 1: Halt new orders immediately
   */
  public haltNewOrders(reason: string = 'User initiated emergency halt'): void {
    this.riskManager.halt(reason);
  }

  /**
   * Safety Action 2: Sweep and cancel all open pending orders
   */
  public async cancelAllPendingOrders(): Promise<{ cancelledCount: number; errors: string[] }> {
    const openOrders = await this.adapter.getOpenOrders();
    let cancelledCount = 0;
    const errors: string[] = [];

    for (const order of openOrders) {
      try {
        await this.adapter.cancelOrder(order.brokerOrderId);
        cancelledCount++;
      } catch (err: any) {
        errors.push(`Failed to cancel order ${order.brokerOrderId}: ${err.message}`);
      }
    }

    await this.notifySubscribers();
    return { cancelledCount, errors };
  }

  /**
   * Safety Action 3: Request orderly position exit (square-off)
   */
  public async requestPositionExit(symbolToExit?: string): Promise<{ exitsPlaced: number; errors: string[] }> {
    const positions = await this.adapter.getPositions();
    let exitsPlaced = 0;
    const errors: string[] = [];

    const targets = symbolToExit
      ? positions.filter((p) => p.symbol === symbolToExit && p.netQty !== 0)
      : positions.filter((p) => p.netQty !== 0);

    for (const pos of targets) {
      try {
        const exitSide = pos.netQty > 0 ? 'SELL' : 'BUY';
        const exitQty = Math.abs(pos.netQty);

        const exitReq: OrderRequest = {
          clientOrderId: this.generateCorrelationId('EXIT'),
          symbol: pos.symbol,
          exchange: pos.exchange,
          side: exitSide,
          orderType: 'MARKET',
          product: pos.product,
          quantity: exitQty,
          mode: this.executionMode,
          notes: 'Emergency safety position square-off',
        };

        const result = await this.executeOrder(exitReq);
        if (result.success) {
          exitsPlaced++;
        } else {
          errors.push(`Exit order rejected for ${pos.symbol}: ${result.rejectionReason}`);
        }
      } catch (err: any) {
        errors.push(`Failed to place exit order for ${pos.symbol}: ${err.message}`);
      }
    }

    await this.notifySubscribers();
    return { exitsPlaced, errors };
  }

  /**
   * Search instruments across supported exchanges
   */
  public async searchInstruments(query: string, segment?: string): Promise<Instrument[]> {
    return this.adapter.searchInstruments(query, segment);
  }

  /**
   * Subscribe to instruments
   */
  public async subscribe(symbols: string[]): Promise<void> {
    await this.adapter.subscribeMarketData(symbols);
    await this.refreshQuotes();
  }

  public async getAccountProfile(): Promise<AccountProfile> {
    return this.adapter.getAccountProfile();
  }

  public async getPositions(): Promise<Position[]> {
    return this.adapter.getPositions();
  }

  public async getOpenOrders(): Promise<OrderUpdate[]> {
    return this.adapter.getOpenOrders();
  }

  public getQuote(symbol: string): Quote | undefined {
    return this.quotes.get(symbol);
  }

  public getAllQuotes(): Map<string, Quote> {
    return new Map(this.quotes);
  }

  // Event subscription methods for React components
  public onQuotesUpdated(cb: (quotes: Map<string, Quote>) => void): () => void {
    this.quoteListeners.add(cb);
    return () => this.quoteListeners.delete(cb);
  }

  public onOrdersUpdated(cb: (orders: OrderUpdate[]) => void): () => void {
    this.orderListeners.add(cb);
    return () => this.orderListeners.delete(cb);
  }

  public onPositionsUpdated(cb: (positions: Position[]) => void): () => void {
    this.positionListeners.add(cb);
    return () => this.positionListeners.delete(cb);
  }

  private async refreshQuotes(): Promise<void> {
    const symbols = [
      'NIFTY 50',
      'NIFTY BANK',
      'NIFTY24DEC24850CE',
      'NIFTY24DEC24850PE',
      'NIFTY24DEC24900CE',
      'NIFTY24DEC24800PE',
      'BANKNIFTY24DEC51200CE',
      'BANKNIFTY24DEC51200PE',
    ];

    try {
      const newQuotes = await this.adapter.getQuotes(symbols);
      const now = Date.now();

      for (const [sym, quote] of newQuotes.entries()) {
        const quoteAge = now - quote.timestampLocalReceived;
        if (quoteAge > 3000) {
          quote.feedState = 'STALE';
        } else {
          quote.feedState = 'FRESH';
        }
        this.quotes.set(sym, quote);
      }
    } catch {
      // Feed error
    }
  }

  private async notifySubscribers(): Promise<void> {
    // Notify quote listeners
    for (const listener of this.quoteListeners) {
      listener(new Map(this.quotes));
    }

    // Notify orders
    try {
      const orders = await this.adapter.getOpenOrders();
      for (const listener of this.orderListeners) {
        listener(orders);
      }
    } catch {
      // ignore
    }

    // Notify positions and update PnL on risk manager
    try {
      const positions = await this.adapter.getPositions();
      let realized = 0;
      let unrealized = 0;
      for (const p of positions) {
        realized += p.realizedPnl;
        unrealized += p.unrealizedPnl;
      }
      this.riskManager.updatePnL(realized, unrealized);

      for (const listener of this.positionListeners) {
        listener(positions);
      }
    } catch {
      // ignore
    }
  }

  private startLocalFeedLoop(): void {
    if (this.tickIntervalId) clearInterval(this.tickIntervalId);
    this.tickIntervalId = setInterval(async () => {
      await this.refreshQuotes();
      await this.notifySubscribers();
    }, 1500);
    if (this.tickIntervalId && typeof this.tickIntervalId.unref === 'function') {
      this.tickIntervalId.unref();
    }
  }

  public destroy(): void {
    if (this.tickIntervalId) {
      clearInterval(this.tickIntervalId);
      this.tickIntervalId = null;
    }
  }
}

export const brokerManager = BrokerManager.getInstance();
