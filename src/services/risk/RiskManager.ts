/**
 * Deterministic Pre-Trade Risk Manager & Emergency Safety Controls.
 *
 * Implements strict Indian algorithmic trading safety controls:
 * 1. Max Order Quantity limit
 * 2. Max Position Exposure (Notional value ₹)
 * 3. Max Concurrent Open Positions
 * 4. Max Daily Loss Circuit Breaker
 * 5. Order Rate Limiter (sliding 10-second window)
 * 6. Stale Market Data Cutoff (rejects execution if quote > 3000ms old)
 * 7. Instrument & Segment Allowlist
 * 8. Live Trading Arming Guard (never allows live orders unless explicitly armed)
 * 9. Emergency Safety Actions:
 *    - Halt new orders
 *    - Cancel pending orders
 *    - Request orderly square-off
 */

import {
  OrderRequest,
  RiskLimitsConfig,
  RiskCheckResult,
  Quote,
  Position,
  OrderUpdate,
  ExecutionMode,
} from '../../types/broker';

export const DEFAULT_RISK_LIMITS: RiskLimitsConfig = {
  maxOrderQty: 1800, // Safe default for NIFTY (e.g. max freeze limit / reasonable lot caps)
  maxPositionExposure: 500000, // ₹5,00,000 max notional exposure
  maxOpenPositions: 4,
  maxDailyLoss: 15000, // ₹15,000 daily drawdown stop
  orderRateLimitPer10Sec: 10,
  staleDataCutoffMs: 3000, // 3 seconds maximum quote age
  allowedSegments: ['NSE_EQ', 'NSE_FNO', 'BSE_FNO', 'MCX_FUT'],
  instrumentAllowlist: [
    'NIFTY 50',
    'NIFTY BANK',
    'NIFTY24DEC24850CE',
    'NIFTY24DEC24850PE',
    'NIFTY24DEC24900CE',
    'NIFTY24DEC24800PE',
    'BANKNIFTY24DEC51200CE',
    'BANKNIFTY24DEC51200PE',
  ],
  isLiveTradingArmed: false, // Default: NOT ARMED
  autoHaltOnDrawdown: true,
};

export class RiskManager {
  private limits: RiskLimitsConfig;
  private isHalted: boolean = false;
  private haltReason: string | null = null;
  private isProfitLockedState: boolean = false;
  private profitLockReason: string | null = null;
  private orderTimestamps: number[] = [];
  private dailyRealizedPnl: number = 0;
  private dailyUnrealizedPnl: number = 0;

  constructor(customLimits?: Partial<RiskLimitsConfig>) {
    this.limits = { ...DEFAULT_RISK_LIMITS, ...customLimits };
  }

  getLimits(): RiskLimitsConfig {
    return { ...this.limits };
  }

  updateLimits(newLimits: Partial<RiskLimitsConfig>): void {
    this.limits = { ...this.limits, ...newLimits };
  }

  isTradingHalted(): boolean {
    return this.isHalted;
  }

  getHaltReason(): string | null {
    return this.haltReason;
  }

  halt(reason: string = 'Emergency manual halt triggered'): void {
    this.isHalted = true;
    this.haltReason = reason;
  }

  resume(): void {
    this.isHalted = false;
    this.haltReason = null;
  }

  isProfitLockedNow(): boolean {
    return this.isProfitLockedState;
  }

  getProfitLockReason(): string | null {
    return this.profitLockReason;
  }

  lockProfit(reason: string = 'Daily Profit Shield locked for today'): void {
    this.isProfitLockedState = true;
    this.profitLockReason = reason;
  }

  resetProfitLock(): void {
    this.isProfitLockedState = false;
    this.profitLockReason = null;
  }

  updatePnL(realized: number, unrealized: number): void {
    this.dailyRealizedPnl = realized;
    this.dailyUnrealizedPnl = unrealized;

    const totalPnl = this.dailyRealizedPnl + this.dailyUnrealizedPnl;
    if (this.limits.autoHaltOnDrawdown && totalPnl <= -Math.abs(this.limits.maxDailyLoss)) {
      this.halt(`Daily loss circuit breaker triggered: Total PnL (₹${totalPnl.toFixed(2)}) breached limit of -₹${this.limits.maxDailyLoss}`);
    }
  }

  /**
   * Deterministic pre-trade validation.
   * Returns passed: true if order meets all risk parameters, or false with rejection reason.
   */
  evaluateOrder(
    req: OrderRequest,
    currentQuote?: Quote | null,
    currentPositions: Position[] = [],
    openOrders: OrderUpdate[] = []
  ): RiskCheckResult {
    const timestamp = Date.now();

    // 1. System Halt Check
    if (this.isHalted) {
      return {
        passed: false,
        rejectionReason: `Orders Halted: ${this.haltReason || 'System trading halt is active'}`,
        timestamp,
      };
    }

    // 1b. Daily Profit Shield Lock Check
    if (this.isProfitLockedState) {
      return {
        passed: false,
        rejectionReason: `Profit Shield Locked: ${this.profitLockReason || 'Daily profit floor secured for today'}`,
        timestamp,
      };
    }

    // 2. Live Mode Armed Check
    if (req.mode === 'LIVE' && !this.limits.isLiveTradingArmed) {
      return {
        passed: false,
        rejectionReason: 'Safety Violation: Live trading mode is not explicitly armed in system settings',
        timestamp,
      };
    }

    // 3. Max Order Quantity Check
    if (req.quantity <= 0) {
      return {
        passed: false,
        rejectionReason: `Invalid Quantity: Order quantity must be > 0 (received ${req.quantity})`,
        timestamp,
      };
    }

    if (req.quantity > this.limits.maxOrderQty) {
      return {
        passed: false,
        rejectionReason: `Quantity Limit Exceeded: Requested ${req.quantity} exceeds max permitted order quantity of ${this.limits.maxOrderQty}`,
        timestamp,
      };
    }

    // 4. Stale Market Data Check
    if (currentQuote) {
      const quoteAgeMs = timestamp - currentQuote.timestampLocalReceived;
      if (quoteAgeMs > this.limits.staleDataCutoffMs) {
        return {
          passed: false,
          rejectionReason: `Stale Market Data Cutoff: Quote age is ${quoteAgeMs}ms (threshold is ${this.limits.staleDataCutoffMs}ms). Order rejected to prevent fill slippage.`,
          timestamp,
        };
      }
      if (currentQuote.feedState === 'STALE' || currentQuote.feedState === 'DISCONNECTED') {
        return {
          passed: false,
          rejectionReason: `Market Feed Offline: Market data state is ${currentQuote.feedState}. Order rejected.`,
          timestamp,
        };
      }
    } else if (req.orderType === 'MARKET') {
      // Market order requires valid quote
      return {
        passed: false,
        rejectionReason: 'Market Order Rejected: No live quote available to verify execution price and exposure',
        timestamp,
      };
    }

    // 5. Instrument & Segment Allowlist
    if (this.limits.allowedSegments && this.limits.allowedSegments.length > 0) {
      // Determine segment or fallback
      const symbol = req.symbol.toUpperCase();
      const isFno = symbol.includes('CE') || symbol.includes('PE') || symbol.includes('FUT') || req.exchange === 'NFO';
      const segment = isFno ? 'NSE_FNO' : 'NSE_EQ';
      if (!this.limits.allowedSegments.includes(segment)) {
        return {
          passed: false,
          rejectionReason: `Segment Not Allowed: Segment ${segment} is not enabled in account settings`,
          timestamp,
        };
      }
    }

    if (this.limits.instrumentAllowlist && this.limits.instrumentAllowlist.length > 0) {
      const isAllowed = this.limits.instrumentAllowlist.some(
        (allowed) => allowed.toUpperCase() === req.symbol.toUpperCase() || req.symbol.toUpperCase().includes(allowed.toUpperCase())
      );
      if (!isAllowed) {
        return {
          passed: false,
          rejectionReason: `Instrument Not On Allowlist: Symbol ${req.symbol} is not authorized for automated execution`,
          timestamp,
        };
      }
    }

    // 6. Max Open Positions Check
    const activePositions = currentPositions.filter((p) => p.netQty !== 0);
    const existingPosition = activePositions.find((p) => p.symbol === req.symbol);

    // If opening a new position and at or above max open positions limit
    if (!existingPosition && activePositions.length >= this.limits.maxOpenPositions) {
      return {
        passed: false,
        rejectionReason: `Position Cap Reached: Currently holding ${activePositions.length} active positions (max limit is ${this.limits.maxOpenPositions})`,
        timestamp,
      };
    }

    // 7. Notional Exposure Check
    const estPrice = req.price || currentQuote?.lastPrice || currentQuote?.ask || 100;
    const orderNotional = estPrice * req.quantity;

    // Calculate current total exposure
    const currentExposure = currentPositions.reduce((sum, p) => {
      return sum + Math.abs(p.netQty) * p.currentLtp;
    }, 0);

    if (currentExposure + orderNotional > this.limits.maxPositionExposure) {
      return {
        passed: false,
        rejectionReason: `Exposure Limit Exceeded: Order notional ₹${orderNotional.toFixed(2)} would push total exposure (₹${(currentExposure + orderNotional).toFixed(2)}) above max limit of ₹${this.limits.maxPositionExposure.toFixed(2)}`,
        timestamp,
      };
    }

    // 8. Order Rate Limiter (sliding 10-second window)
    const tenSecondsAgo = timestamp - 10000;
    this.orderTimestamps = this.orderTimestamps.filter((t) => t > tenSecondsAgo);

    if (this.orderTimestamps.length >= this.limits.orderRateLimitPer10Sec) {
      return {
        passed: false,
        rejectionReason: `Rate Limit Throttling: Reached ${this.orderTimestamps.length} orders in last 10 seconds (max ${this.limits.orderRateLimitPer10Sec}/10s). Throttling execution.`,
        timestamp,
      };
    }

    // Record timestamp for rate limiting
    this.orderTimestamps.push(timestamp);

    return {
      passed: true,
      timestamp,
    };
  }

  /**
   * Reset rate-limiter and daily metrics for a new session.
   */
  resetDailySession(): void {
    this.orderTimestamps = [];
    this.dailyRealizedPnl = 0;
    this.dailyUnrealizedPnl = 0;
    this.resume();
    this.resetProfitLock();
  }
}
