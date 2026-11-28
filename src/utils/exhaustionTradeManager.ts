/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IndianIndexSymbol, IndianOptionType } from '../types/index.ts';
import { getIndianIndexConfig } from './indianFnoCalculations.ts';
import {
  calculateConfigurableOptionCharges,
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  parseIstTimeToMinutes,
  validateExhaustionReversionConfig,
  type ExhaustionReversionConfig,
} from './exhaustionReversionConfig.ts';
import {
  ExhaustionIndicatorEngine,
  getIstMinutesOfDay,
  type CausalIndicatorSnapshot,
  type OptionContractQuote,
  type SpotTickInput,
} from './exhaustionIndicatorEngine.ts';
import {
  buildExhaustionReversionPresetRules,
  evaluateCompiledConditions,
  type CompiledRuleEvaluationResult,
  type CompiledStrategySpec,
} from './userStrategyEngine.ts';

export type ExhaustionExitReason =
  | 'TP'
  | 'SL'
  | 'TRAIL'
  | 'STAGNATION'
  | 'MAX_HOLD'
  | 'EOD'
  | 'PREMIUM_SL';

export interface ActiveExhaustionPosition {
  id: string;
  symbol: IndianIndexSymbol;
  side: IndianOptionType;
  strike: number;
  expiryType: 'WEEKLY' | 'MONTHLY';
  quantity: number;
  lots: number;
  entryTimeMs: number;
  entrySpot: number;
  entryAtr1m: number;
  effectiveTakeProfitAtr: number;
  entryOptionPrice: number;
  entryLimitPrice: number;
  entryChargesEstimateInr: number;
  deltaApprox: number;
  currentSpot: number;
  currentOptionPrice: number;
  maxFavorableAtr: number;
  breakevenActive: boolean;
  trailingActive: boolean;
  lastTrailAnchorAtr: number;
  /** Stop threshold measured in favorable spot ATR units (starts at -stop_loss_atr, ratchets up to +0.02 and trailing floor) */
  stopLevelAtr: number;
  entryReason: string;
}

export interface ClosedExhaustionTrade {
  id: string;
  symbol: IndianIndexSymbol;
  side: IndianOptionType;
  strike: number;
  expiryType: 'WEEKLY' | 'MONTHLY';
  quantity: number;
  entryTimeMs: number;
  exitTimeMs: number;
  holdSec: number;
  entrySpot: number;
  exitSpot: number;
  entryAtr1m: number;
  entryOptionPrice: number;
  exitOptionPrice: number;
  exitLimitPrice: number;
  exitReason: ExhaustionExitReason;
  grossPnlInr: number;
  chargesInr: number;
  netPnlInr: number;
  entryReason: string;
  executionMode: 'PAPER' | 'LIVE';
}

export interface ExhaustionEvaluationLogEntry {
  timestampMs: number;
  outcome: 'ENTERED' | 'EXITED' | 'REJECTED' | 'HALTED';
  side?: IndianOptionType;
  reasonCode: string;
  detail: string;
}

export interface ExhaustionReplaySummary {
  executionMode: 'PAPER' | 'LIVE';
  symbol: IndianIndexSymbol;
  totalTicksProcessed: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  grossPnlInr: number;
  totalChargesInr: number;
  netPnlInr: number;
  profitFactor: number;
  maxDrawdownInr: number;
  exitReasons: Record<ExhaustionExitReason, number>;
  rejectionCountsByReason: Record<string, number>;
  haltedReason: string | null;
  trades: ClosedExhaustionTrade[];
  logs: ExhaustionEvaluationLogEntry[];
}

export interface TradeManagerOptions {
  symbol?: IndianIndexSymbol;
  capitalInr?: number;
  lots?: number;
  allowLiveExecution?: boolean;
  maxLogEntries?: number;
}

/**
 * Rounds an option price to standard NSE/BSE tick size (0.05 INR).
 */
export function roundToOptionTick(price: number, tickSize = 0.05): number {
  const safe = Math.max(tickSize, price);
  return Number((Math.round(safe / tickSize) * tickSize).toFixed(2));
}

/**
 * Computes a marketable LIMIT price (never raw MARKET) using a small slippage buffer %.
 */
export function computeMarketableLimitPrice(
  orderSide: 'BUY' | 'SELL',
  quote: Pick<OptionContractQuote, 'bid' | 'ask' | 'ltp'>,
  bufferPct: number
): number {
  const frac = Math.max(0, bufferPct) / 100;
  if (orderSide === 'BUY') {
    const base = quote.ask > 0 ? quote.ask : quote.ltp;
    return roundToOptionTick(base * (1 + frac));
  }
  const base = quote.bid > 0 ? quote.bid : quote.ltp;
  return roundToOptionTick(Math.max(0.05, base * (1 - frac)));
}

/**
 * Selects ATM or 1-strike ITM option strike for CE or PE.
 */
export function selectOptionContractStrike(
  spotMid: number,
  strikeInterval: number,
  side: IndianOptionType,
  mode: 'ATM' | 'ITM_1'
): number {
  const atm = Math.round(spotMid / strikeInterval) * strikeInterval;
  if (mode === 'ATM') return atm;
  return side === 'CE' ? atm - strikeInterval : atm + strikeInterval;
}

/**
 * Resolves effective execution mode with Task 7 PAPER safety default.
 * LIVE execution is blocked unless BOTH config.execution_mode === 'LIVE' AND allowLiveExecution === true.
 */
export function resolveSafeExecutionMode(
  config: ExhaustionReversionConfig,
  allowLiveExecution = false
): { mode: 'PAPER' | 'LIVE'; downgradedFromLive: boolean } {
  if (config.execution_mode === 'LIVE') {
    if (!config.require_explicit_live_flag || allowLiveExecution) {
      return { mode: 'LIVE', downgradedFromLive: false };
    }
    return { mode: 'PAPER', downgradedFromLive: true };
  }
  return { mode: 'PAPER', downgradedFromLive: false };
}

/**
 * Deterministic risk, cost-gate, order-rate, and exit manager for the Exhaustion Reversion Strategy.
 */
export class ExhaustionTradeManager {
  private config: ExhaustionReversionConfig;
  private symbol: IndianIndexSymbol;
  private capitalInr: number;
  private lots: number;
  private allowLiveExecution: boolean;
  private maxLogEntries: number;

  private activePosition: ActiveExhaustionPosition | null = null;
  private closedTrades: ClosedExhaustionTrade[] = [];
  private logs: ExhaustionEvaluationLogEntry[] = [];
  private rejectionCounts: Record<string, number> = {};

  private lastEntryOrExitMs = -Infinity;
  private consecutiveLosses = 0;
  private pauseUntilMs = -Infinity;
  private realizedNetPnlInr = 0;
  private orderTimestampsMs: number[] = [];

  private haltedReason: string | null = null;
  private tradeSeq = 0;

  constructor(
    config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    options: TradeManagerOptions = {}
  ) {
    const check = validateExhaustionReversionConfig(config);
    if (!check.valid) {
      throw new Error(`Invalid ExhaustionReversionConfig: ${check.errors.join(' | ')}`);
    }
    this.config = config;
    this.symbol = options.symbol ?? 'NIFTY';
    this.capitalInr = options.capitalInr ?? 200000;
    this.lots = Math.max(1, options.lots ?? 1);
    this.allowLiveExecution = options.allowLiveExecution ?? false;
    this.maxLogEntries = options.maxLogEntries ?? 500;
  }

  public getActivePosition(): ActiveExhaustionPosition | null {
    return this.activePosition;
  }

  public getClosedTrades(): ClosedExhaustionTrade[] {
    return this.closedTrades;
  }

  public getHaltedReason(): string | null {
    return this.haltedReason;
  }

  public getRejectionCounts(): Record<string, number> {
    return { ...this.rejectionCounts };
  }

  public getLogs(): ExhaustionEvaluationLogEntry[] {
    return this.logs;
  }

  public getDailyStats(): {
    tradesToday: number;
    realizedNetPnlInr: number;
    consecutiveLosses: number;
    isPaused: boolean;
    haltedReason: string | null;
    effectiveMode: 'PAPER' | 'LIVE';
  } {
    return {
      tradesToday: this.closedTrades.length + (this.activePosition ? 1 : 0),
      realizedNetPnlInr: Number(this.realizedNetPnlInr.toFixed(2)),
      consecutiveLosses: this.consecutiveLosses,
      isPaused: this.pauseUntilMs > Date.now(),
      haltedReason: this.haltedReason,
      effectiveMode: resolveSafeExecutionMode(this.config, this.allowLiveExecution).mode,
    };
  }

  /**
   * Task 7: If an exit cannot complete cleanly, halt all trading immediately and log critical alert.
   */
  public reportExitFailure(orderId: string, reason: string, timestampMs = Date.now()): void {
    this.haltedReason = `EXIT_FAILURE (${orderId}): ${reason}`;
    this.pushLog({
      timestampMs,
      outcome: 'HALTED',
      reasonCode: 'EXIT_FAILURE_HALT',
      detail: `CRITICAL ALERT: Trading halted immediately because exit failed for ${orderId}: ${reason}`,
    });
  }

  public resetHalt(): void {
    this.haltedReason = null;
  }

  /**
   * Checks broker order-rate cap over rolling 1-second window.
   */
  public canSubmitOrder(timestampMs: number): boolean {
    const cutoff = timestampMs - 1000;
    this.orderTimestampsMs = this.orderTimestampsMs.filter((ts) => ts > cutoff);
    return this.orderTimestampsMs.length < this.config.max_orders_per_second;
  }

  private recordOrderSubmission(timestampMs: number): void {
    const cutoff = timestampMs - 1000;
    this.orderTimestampsMs = this.orderTimestampsMs.filter((ts) => ts > cutoff);
    this.orderTimestampsMs.push(timestampMs);
  }

  private recordRejection(timestampMs: number, reasonCode: string, detail: string): void {
    this.rejectionCounts[reasonCode] = (this.rejectionCounts[reasonCode] || 0) + 1;
    this.pushLog({
      timestampMs,
      outcome: 'REJECTED',
      reasonCode,
      detail,
    });
  }

  private pushLog(entry: ExhaustionEvaluationLogEntry): void {
    this.logs.push(entry);
    if (this.logs.length > this.maxLogEntries) {
      this.logs.shift();
    }
  }

  /**
   * Evaluates a single tick + causal snapshot against exit rules (if position open) or entry rules & risk/cost gates.
   */
  public onTick(
    tick: SpotTickInput,
    snapshot: CausalIndicatorSnapshot,
    compiledSpec: CompiledStrategySpec,
    exitBrokerHandler?: (pos: ActiveExhaustionPosition, limitPrice: number, reason: ExhaustionExitReason) => boolean
  ): {
    entered?: ActiveExhaustionPosition;
    exited?: ClosedExhaustionTrade;
    rejectedReason?: string;
    limitPriceUsed?: number;
  } {
    if (this.haltedReason) {
      return { rejectedReason: this.haltedReason };
    }

    // 1. Evaluate open position exit management FIRST (Task 3)
    if (this.activePosition) {
      const closed = this.evaluateOpenPositionExit(tick, snapshot, exitBrokerHandler);
      if (closed) {
        return { exited: closed, limitPriceUsed: closed.exitLimitPrice };
      }
      // Task 4: One open position at a time
      if (this.config.max_open_positions <= 1) {
        return {};
      }
    }

    // 2. Do not open new trades at or past EOD square-off time
    const sqOffMin = parseIstTimeToMinutes(this.config.square_off_time_ist) ?? 915;
    if (snapshot.time_of_day >= sqOffMin) {
      this.recordRejection(tick.timestampMs, 'EOD_CUTOFF', `Past square-off window (${snapshot.time_of_day}m >= ${sqOffMin}m)`);
      return { rejectedReason: 'EOD_CUTOFF' };
    }

    // 3. Risk gate: max trades per day
    const totalToday = this.closedTrades.length + (this.activePosition ? 1 : 0);
    if (totalToday >= this.config.max_trades_per_day) {
      this.recordRejection(tick.timestampMs, 'MAX_TRADES_PER_DAY', `Reached max_trades_per_day (${totalToday}/${this.config.max_trades_per_day})`);
      return { rejectedReason: 'MAX_TRADES_PER_DAY' };
    }

    // 4. Risk gate: daily loss limit (% of capital)
    const maxDailyLossInr = (this.capitalInr * this.config.daily_loss_limit_pct) / 100;
    if (this.realizedNetPnlInr <= -maxDailyLossInr) {
      this.recordRejection(
        tick.timestampMs,
        'DAILY_LOSS_LIMIT',
        `Daily net P&L ₹${this.realizedNetPnlInr.toFixed(0)} breached -${this.config.daily_loss_limit_pct}% limit (-₹${maxDailyLossInr.toFixed(0)})`
      );
      return { rejectedReason: 'DAILY_LOSS_LIMIT' };
    }

    // 5. Risk gate: consecutive loss pause
    if (tick.timestampMs < this.pauseUntilMs) {
      const remSec = Math.ceil((this.pauseUntilMs - tick.timestampMs) / 1000);
      this.recordRejection(
        tick.timestampMs,
        'CONSECUTIVE_LOSS_PAUSE',
        `Paused for ${remSec}s after ${this.config.consecutive_loss_pause_count} consecutive losses`
      );
      return { rejectedReason: 'CONSECUTIVE_LOSS_PAUSE' };
    }

    // 6. Risk gate: cooldown between entries
    const elapsedSinceTradeSec = (tick.timestampMs - this.lastEntryOrExitMs) / 1000;
    if (elapsedSinceTradeSec < this.config.cooldown_sec) {
      this.recordRejection(
        tick.timestampMs,
        'COOLDOWN_ACTIVE',
        `Cooldown active (${elapsedSinceTradeSec.toFixed(1)}s < ${this.config.cooldown_sec}s)`
      );
      return { rejectedReason: 'COOLDOWN_ACTIVE' };
    }

    // 7. Evaluate strategy conditions strictly without fabricating missing telemetry
    const indexCfgForEval = getIndianIndexConfig(this.symbol);
    const evalRes: CompiledRuleEvaluationResult = evaluateCompiledConditions(compiledSpec, {
      spotPrice: snapshot.spotMid,
      referenceSpot: snapshot.spotMid,
      vwap: snapshot.vwap,
      ema9: snapshot.liveEma9,
      rsi14: snapshot.rsi14,
      volumeRatio: snapshot.volumeRatio,
      pcr: snapshot.pcr,
      oiRatio: snapshot.oiRatio,
      indiaVix: snapshot.indiaVix,
      lotSize: indexCfgForEval.lotSize,
      lots: this.lots,
      targetPts: compiledSpec.parameters.targetPts,
      causal: snapshot,
    });

    if (evalRes.matchedSide === 'HOLD') {
      const fail = evalRes.firstCeFailure || evalRes.firstPeFailure;
      if (fail) {
        this.recordRejection(
          tick.timestampMs,
          `FILTER:${fail.indicator}`,
          `First failing filter "${fail.label}" -> actual: ${fail.actual}`
        );
      } else {
        this.recordRejection(tick.timestampMs, 'NO_RULE_MATCH', 'No active condition set matched.');
      }
      return { rejectedReason: fail ? `FILTER:${fail.indicator}` : 'NO_RULE_MATCH' };
    }

    // Duplicate-entry lock: prevent re-entry on same timestamp or while activePosition exists
    if (this.activePosition || tick.timestampMs === this.lastEntryOrExitMs) {
      this.recordRejection(tick.timestampMs, 'DUPLICATE_ENTRY_LOCK', 'Active position or same-tick entry lock prevented duplicate order.');
      return { rejectedReason: 'DUPLICATE_ENTRY_LOCK' };
    }

    const side: IndianOptionType = evalRes.matchedSide === 'BUY_CE' ? 'CE' : 'PE';
    const rawQuote = side === 'CE' ? tick.ceQuote : tick.peQuote;
    if (
      !rawQuote ||
      !Number.isFinite(rawQuote.bid) ||
      !Number.isFinite(rawQuote.ask) ||
      !Number.isFinite(rawQuote.ltp) ||
      rawQuote.bid <= 0 ||
      rawQuote.ask < rawQuote.bid ||
      rawQuote.ltp <= 0
    ) {
      this.recordRejection(tick.timestampMs, 'MISSING_OPTION_QUOTE', `Live ${side} bid/ask/ltp quote unavailable; entry blocked.`);
      return { rejectedReason: 'MISSING_OPTION_QUOTE' };
    }

    if (snapshot.atr_1m === null || !Number.isFinite(snapshot.atr_1m) || snapshot.atr_1m <= 0) {
      this.recordRejection(tick.timestampMs, 'WARMING_UP_ATR', '1m Wilder ATR(14) is warming up; entry blocked.');
      return { rejectedReason: 'WARMING_UP_ATR' };
    }

    if (typeof rawQuote.delta !== 'number' || !Number.isFinite(rawQuote.delta) || Math.abs(rawQuote.delta) <= 0) {
      this.recordRejection(tick.timestampMs, 'MISSING_OPTION_DELTA', `Option ${side} delta unavailable; cannot size risk.`);
      return { rejectedReason: 'MISSING_OPTION_DELTA' };
    }

    const spreadPts = Number((rawQuote.ask - rawQuote.bid).toFixed(4));
    const slippageCapPts = Number.isFinite(this.config.slippage_cap_pts) ? this.config.slippage_cap_pts : 2.5;
    if (spreadPts > slippageCapPts) {
      this.recordRejection(
        tick.timestampMs,
        'SLIPPAGE_CAP',
        `${side} option spread ${spreadPts.toFixed(2)} pts exceeds ${slippageCapPts.toFixed(2)} pts cap`
      );
      return { rejectedReason: 'SLIPPAGE_CAP' };
    }

    const indexCfg = getIndianIndexConfig(this.symbol);
    const chosenStrike = selectOptionContractStrike(
      snapshot.spotMid,
      indexCfg.strikeInterval,
      side,
      this.config.strike_selection
    );
    const entryAtr1m = snapshot.atr_1m;
    const deltaApprox = Math.abs(rawQuote.delta);

    // Strict risk-based Math.floor() integer lot sizing (never round < 1 lot up to 1)
    const riskPct = Number.isFinite(this.config.risk_per_trade_pct) ? this.config.risk_per_trade_pct : 1.0;
    const riskBudgetInr = (this.capitalInr * riskPct) / 100;
    const slOptionPts = Math.max(indexCfg.tickSize, this.config.stop_loss_atr * entryAtr1m * deltaApprox);
    const slRiskPerLotInr = slOptionPts * indexCfg.lotSize;
    const riskMaxLots = slRiskPerLotInr > 0 ? Math.floor(riskBudgetInr / slRiskPerLotInr) : 0;
    if (riskMaxLots < 1) {
      this.recordRejection(
        tick.timestampMs,
        'UNDER_MIN_LOT',
        `Risk budget ₹${riskBudgetInr.toFixed(0)} < 1 lot SL risk ₹${slRiskPerLotInr.toFixed(0)} (floor=0, rejected without rounding up)`
      );
      return { rejectedReason: 'UNDER_MIN_LOT' };
    }

    const effectiveLots = Math.min(this.lots, riskMaxLots);
    const quantity = effectiveLots * indexCfg.lotSize;
    const entryLimitPrice = computeMarketableLimitPrice('BUY', rawQuote, this.config.limit_order_buffer_pct);

    // Enforce TP-to-spread floor: max(TP_ATR * ATR, MinTPSpreadRatio * Spread)
    const minTpSpreadRatio = Number.isFinite(this.config.min_tp_spread_ratio) ? this.config.min_tp_spread_ratio : 2.0;
    const atrTpOptionPts = this.config.take_profit_atr * entryAtr1m * deltaApprox;
    const minSpreadFloorOptionPts = minTpSpreadRatio * spreadPts;
    const expectedOptionPointsAtTarget = roundToOptionTick(
      Math.max(atrTpOptionPts, minSpreadFloorOptionPts),
      indexCfg.tickSize
    );
    const effectiveTakeProfitAtr =
      entryAtr1m > 0 && deltaApprox > 0
        ? Math.max(this.config.take_profit_atr, expectedOptionPointsAtTarget / (entryAtr1m * deltaApprox))
        : this.config.take_profit_atr;

    // 8. Task 4 Cost Gate: Skip if expected gross profit at target < 2x round-trip charges
    const expectedGrossProfitInr = expectedOptionPointsAtTarget * quantity;
    const estExitPriceAtTarget = roundToOptionTick(Math.max(indexCfg.tickSize, entryLimitPrice + expectedOptionPointsAtTarget), indexCfg.tickSize);
    const estCharges = calculateConfigurableOptionCharges(
      entryLimitPrice,
      estExitPriceAtTarget,
      quantity,
      this.config.charges
    );

    if (expectedGrossProfitInr < this.config.cost_gate_min_profit_multiple * estCharges.totalCharges) {
      this.recordRejection(
        tick.timestampMs,
        'COST_GATE',
        `Expected gross ₹${expectedGrossProfitInr.toFixed(1)} < ${this.config.cost_gate_min_profit_multiple}x est charges ₹${estCharges.totalCharges.toFixed(1)}`
      );
      return { rejectedReason: 'COST_GATE' };
    }

    // 9. Broker order rate-limit check
    if (!this.canSubmitOrder(tick.timestampMs)) {
      this.recordRejection(
        tick.timestampMs,
        'ORDER_RATE_LIMIT',
        `Broker rate limit reached (${this.config.max_orders_per_second} orders/sec)`
      );
      return { rejectedReason: 'ORDER_RATE_LIMIT' };
    }

    this.recordOrderSubmission(tick.timestampMs);
    this.tradeSeq++;
    const position: ActiveExhaustionPosition = {
      id: `EXH_${this.symbol}_${this.tradeSeq}`,
      symbol: this.symbol,
      side,
      strike: chosenStrike,
      expiryType: this.config.expiry_selection,
      quantity,
      lots: effectiveLots,
      entryTimeMs: tick.timestampMs,
      entrySpot: snapshot.spotMid,
      entryAtr1m,
      effectiveTakeProfitAtr,
      entryOptionPrice: rawQuote.ltp,
      entryLimitPrice,
      entryChargesEstimateInr: estCharges.totalCharges,
      deltaApprox,
      currentSpot: snapshot.spotMid,
      currentOptionPrice: rawQuote.ltp,
      maxFavorableAtr: 0,
      breakevenActive: false,
      trailingActive: false,
      lastTrailAnchorAtr: 0,
      stopLevelAtr: -this.config.stop_loss_atr,
      entryReason: evalRes.reasons[0] || `BUY_${side} Exhaustion Reversion`,
    };

    this.activePosition = position;
    this.lastEntryOrExitMs = tick.timestampMs;

    const { mode } = resolveSafeExecutionMode(this.config, this.allowLiveExecution);
    this.pushLog({
      timestampMs: tick.timestampMs,
      outcome: 'ENTERED',
      side,
      reasonCode: 'ENTRY',
      detail: `[${mode}] BUY_${side} ${this.symbol} ${chosenStrike} (${this.config.expiry_selection}) Limit ₹${entryLimitPrice} (LTP ₹${rawQuote.ltp}) | spot ${snapshot.spotMid.toFixed(2)}, atr_1m ${entryAtr1m.toFixed(2)}, tpAtr ${effectiveTakeProfitAtr.toFixed(3)}, ${effectiveLots}L (${quantity} qty)`,
    });

    return { entered: position, limitPriceUsed: entryLimitPrice };
  }

  private evaluateOpenPositionExit(
    tick: SpotTickInput,
    snapshot: CausalIndicatorSnapshot,
    exitBrokerHandler?: (pos: ActiveExhaustionPosition, limitPrice: number, reason: ExhaustionExitReason) => boolean
  ): ClosedExhaustionTrade | null {
    const pos = this.activePosition;
    if (!pos) return null;

    pos.currentSpot = snapshot.spotMid;
    const optionQuote = pos.side === 'CE' ? tick.ceQuote : tick.peQuote;
    if (
      !optionQuote ||
      !Number.isFinite(optionQuote.bid) ||
      !Number.isFinite(optionQuote.ask) ||
      !Number.isFinite(optionQuote.ltp) ||
      optionQuote.ltp <= 0
    ) {
      this.recordRejection(tick.timestampMs, 'MISSING_EXIT_QUOTE', `Missing live ${pos.side} quote while monitoring open position.`);
      return null;
    }
    pos.currentOptionPrice = optionQuote.ltp;

    const spotMoveSigned = pos.side === 'CE' ? snapshot.spotMid - pos.entrySpot : pos.entrySpot - snapshot.spotMid;
    const favorableAtr = spotMoveSigned / pos.entryAtr1m;
    const holdSec = (tick.timestampMs - pos.entryTimeMs) / 1000;

    if (favorableAtr > pos.maxFavorableAtr) {
      pos.maxFavorableAtr = favorableAtr;
    }

    // Update break-even lock monotonically (+0.12x ATR -> lock +0.02x ATR)
    if (!pos.breakevenActive && pos.maxFavorableAtr >= this.config.breakeven_trigger_atr) {
      pos.breakevenActive = true;
      pos.stopLevelAtr = Math.max(pos.stopLevelAtr, this.config.breakeven_lock_atr);
    }

    // Update trailing stop monotonically (+0.18x ATR start, 0.10x distance, min step 0.02x)
    if (pos.maxFavorableAtr >= this.config.trailing_start_atr) {
      if (!pos.trailingActive) {
        pos.trailingActive = true;
        pos.lastTrailAnchorAtr = pos.maxFavorableAtr;
        pos.stopLevelAtr = Math.max(pos.stopLevelAtr, pos.maxFavorableAtr - this.config.trailing_distance_atr);
      } else if (pos.maxFavorableAtr - pos.lastTrailAnchorAtr >= this.config.trailing_step_atr) {
        pos.lastTrailAnchorAtr = pos.maxFavorableAtr;
        pos.stopLevelAtr = Math.max(pos.stopLevelAtr, pos.maxFavorableAtr - this.config.trailing_distance_atr);
      }
    }

    // Evaluate exit triggers in priority order using TP-to-spread floor effectiveTakeProfitAtr
    let exitReason: ExhaustionExitReason | null = null;
    const sqOffMin = parseIstTimeToMinutes(this.config.square_off_time_ist) ?? 915;

    if (snapshot.time_of_day >= sqOffMin) {
      exitReason = 'EOD';
    } else if (favorableAtr >= pos.effectiveTakeProfitAtr) {
      exitReason = 'TP';
    } else if (
      this.config.hard_premium_stop_pct > 0 &&
      pos.currentOptionPrice <= pos.entryOptionPrice * (1 - this.config.hard_premium_stop_pct / 100)
    ) {
      exitReason = 'PREMIUM_SL';
    } else if ((pos.trailingActive || pos.breakevenActive) && favorableAtr <= pos.stopLevelAtr) {
      exitReason = 'TRAIL';
    } else if (favorableAtr <= -this.config.stop_loss_atr) {
      exitReason = 'SL';
    } else if (holdSec >= this.config.max_hold_sec) {
      exitReason = 'MAX_HOLD';
    } else if (holdSec >= this.config.stagnation_sec && pos.maxFavorableAtr < this.config.stagnation_min_progress_atr) {
      exitReason = 'STAGNATION';
    }

    if (!exitReason) {
      return null;
    }

    const exitLimitPrice = computeMarketableLimitPrice('SELL', optionQuote, this.config.limit_order_buffer_pct);

    if (!this.canSubmitOrder(tick.timestampMs)) {
      return null;
    }

    if (exitBrokerHandler) {
      const ok = exitBrokerHandler(pos, exitLimitPrice, exitReason);
      if (!ok) {
        this.reportExitFailure(pos.id, `Broker rejected ${exitReason} exit limit ₹${exitLimitPrice}`, tick.timestampMs);
        return null;
      }
    }

    this.recordOrderSubmission(tick.timestampMs);
    const execPrice = roundToOptionTick(
      Math.max(0.05, optionQuote.bid > 0 ? Math.max(exitLimitPrice, optionQuote.bid) : optionQuote.ltp)
    );
    const grossPnlInr = Number(((execPrice - pos.entryOptionPrice) * pos.quantity).toFixed(2));
    const charges = calculateConfigurableOptionCharges(
      pos.entryOptionPrice,
      execPrice,
      pos.quantity,
      this.config.charges
    ).totalCharges;
    const netPnlInr = Number((grossPnlInr - charges).toFixed(2));

    this.realizedNetPnlInr = Number((this.realizedNetPnlInr + netPnlInr).toFixed(2));
    if (netPnlInr < 0) {
      this.consecutiveLosses++;
      if (this.consecutiveLosses >= this.config.consecutive_loss_pause_count) {
        this.pauseUntilMs = tick.timestampMs + this.config.consecutive_loss_pause_minutes * 60_000;
      }
    } else {
      this.consecutiveLosses = 0;
    }

    const { mode } = resolveSafeExecutionMode(this.config, this.allowLiveExecution);
    const closed: ClosedExhaustionTrade = {
      id: pos.id,
      symbol: pos.symbol,
      side: pos.side,
      strike: pos.strike,
      expiryType: pos.expiryType,
      quantity: pos.quantity,
      entryTimeMs: pos.entryTimeMs,
      exitTimeMs: tick.timestampMs,
      holdSec: Number(holdSec.toFixed(1)),
      entrySpot: pos.entrySpot,
      exitSpot: snapshot.spotMid,
      entryAtr1m: pos.entryAtr1m,
      entryOptionPrice: pos.entryOptionPrice,
      exitOptionPrice: execPrice,
      exitLimitPrice,
      exitReason,
      grossPnlInr,
      chargesInr: charges,
      netPnlInr,
      entryReason: pos.entryReason,
      executionMode: mode,
    };

    this.closedTrades.push(closed);
    this.activePosition = null;
    this.lastEntryOrExitMs = tick.timestampMs;

    this.pushLog({
      timestampMs: tick.timestampMs,
      outcome: 'EXITED',
      side: closed.side,
      reasonCode: exitReason,
      detail: `[${mode}] EXIT_${exitReason} ${closed.symbol} ${closed.strike} ${closed.side} | Limit ₹${exitLimitPrice}, Fill ₹${execPrice}, Net P&L ₹${netPnlInr >= 0 ? '+' : ''}${netPnlInr} (${holdSec.toFixed(0)}s)`,
    });

    return closed;
  }
}

/**
 * Acceptance Test 4 & Step 1 Verification Runner:
 * Replays a chronological sequence of SpotTickInput ticks causally through ExhaustionIndicatorEngine + ExhaustionTradeManager.
 */
export function runExhaustionTickReplay(
  ticks: SpotTickInput[],
  compiledSpec?: CompiledStrategySpec,
  config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  options: TradeManagerOptions = {}
): ExhaustionReplaySummary {
  const symbol = options.symbol ?? compiledSpec?.indexSymbol ?? 'NIFTY';
  const indexCfg = getIndianIndexConfig(symbol);
  const engine = new ExhaustionIndicatorEngine(config, {
    lotSize: indexCfg.lotSize,
    lots: options.lots ?? 1,
    expiryWeekday: symbol === 'SENSEX' ? 2 : 4,
    targetPtsFallback: compiledSpec?.exhaustionConfig ? undefined : compiledSpec?.parameters?.targetPts,
  });
  const manager = new ExhaustionTradeManager(config, options);
  const spec: CompiledStrategySpec = compiledSpec ?? {
    id: 'exhaustion-default-replay',
    name: `${symbol} Exhaustion Mean-Reversion`,
    engineUsed: 'Direct Non-AI Exhaustion Compiler',
    usedAi: false,
    inputKind: 'conditions',
    targetAsset: symbol,
    indexSymbol: symbol,
    directionalMode: 'AUTO_DUAL',
    timeframe: '1s Tick',
    ceConditions: buildExhaustionReversionPresetRules(config).filter((r) => r.enabled !== false && (r.side === 'CE' || r.side === 'BOTH')),
    peConditions: buildExhaustionReversionPresetRules(config).filter((r) => r.enabled !== false && (r.side === 'PE' || r.side === 'BOTH')),
    exhaustionConfig: config,
    parameters: {
      targetPts: 12,
      slPts: 20,
      trailingStopPts: 4,
      riskPercent: 1.5,
      atrPeriod: config.atr_period,
      atrSlMultiplier: config.stop_loss_atr,
      atrTpMultiplier: config.take_profit_atr,
      maxOpenPositions: config.max_open_positions,
      cooldownSeconds: config.cooldown_sec,
    },
    sourceCode: '',
  };

  for (const tick of ticks) {
    const snap = engine.pushTick(tick);
    manager.onTick(tick, snap, spec);
  }

  const trades = manager.getClosedTrades();
  const exitReasons: Record<ExhaustionExitReason, number> = {
    TP: 0,
    SL: 0,
    TRAIL: 0,
    STAGNATION: 0,
    MAX_HOLD: 0,
    EOD: 0,
    PREMIUM_SL: 0,
  };

  let wins = 0;
  let losses = 0;
  let grossPnlInr = 0;
  let totalChargesInr = 0;
  let netPnlInr = 0;
  let grossWinInr = 0;
  let grossLossInr = 0;
  let equity = 0;
  let peak = 0;
  let maxDrawdownInr = 0;

  for (const t of trades) {
    exitReasons[t.exitReason] = (exitReasons[t.exitReason] || 0) + 1;
    grossPnlInr += t.grossPnlInr;
    totalChargesInr += t.chargesInr;
    netPnlInr += t.netPnlInr;
    if (t.netPnlInr > 0) {
      wins++;
      grossWinInr += t.netPnlInr;
    } else {
      losses++;
      grossLossInr += Math.abs(t.netPnlInr);
    }
    equity += t.netPnlInr;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdownInr) maxDrawdownInr = dd;
  }

  const totalTrades = trades.length;
  const winRate = totalTrades > 0 ? Number(((wins / totalTrades) * 100).toFixed(1)) : 0;
  const profitFactor =
    grossLossInr > 0 ? Number((grossWinInr / grossLossInr).toFixed(2)) : grossWinInr > 0 ? 3.5 : 0;

  return {
    executionMode: resolveSafeExecutionMode(config, options.allowLiveExecution).mode,
    symbol,
    totalTicksProcessed: ticks.length,
    totalTrades,
    wins,
    losses,
    winRate,
    grossPnlInr: Number(grossPnlInr.toFixed(2)),
    totalChargesInr: Number(totalChargesInr.toFixed(2)),
    netPnlInr: Number(netPnlInr.toFixed(2)),
    profitFactor,
    maxDrawdownInr: Number(maxDrawdownInr.toFixed(2)),
    exitReasons,
    rejectionCountsByReason: manager.getRejectionCounts(),
    haltedReason: manager.getHaltedReason(),
    trades,
    logs: manager.getLogs(),
  };
}

/**
 * Generates a realistic deterministic 1-second intraday spot + CE/PE option tick stream
 * starting 09:15 IST with warmup bars followed by sharp exhaustion drops/spikes + micro-reversions.
 */
export function generateExhaustionReplayTicks(
  baseSpot = 24000,
  totalSeconds = 2600,
  lotSize = 65
): SpotTickInput[] {
  // 2026-11-16 09:15:00 IST == 03:45:00 UTC
  const startMs = Date.UTC(2026, 10, 16, 3, 45, 0);
  const ticks: SpotTickInput[] = [];
  let spot = baseSpot;

  for (let s = 0; s < totalSeconds; s++) {
    const timestampMs = startMs + s * 1000;
    // Realistic NIFTY 1m bar noise (~16-20 pt ATR(14)) with moderate 10s baseline std (~5 pts)
    let delta = Math.sin(s * 0.19) * 2.2 + (((s * 19) % 7) - 3) * 0.65;

    // Periodic extreme 7s exhaustion impulse -> 3-tick snapback within 10s window -> follow-through reversion
    const cycle = s >= 1500 ? (s - 1500) % 180 : -1;
    if (cycle >= 0) {
      if (cycle < 7) {
        // Sharp 7s drop exhaustion (~ -49 pts => burst_z <= -3.2)
        delta = -7.0;
      } else if (cycle >= 7 && cycle <= 10) {
        // 3-tick snapback inside the 10s window (+6.6 pts => retrace_pct ~ 15%, last_k_ticks_dir == +1)
        delta = +2.2;
      } else if (cycle > 10 && cycle <= 32) {
        // Mean reversion toward TP / TRAIL (+0.30x ATR)
        delta = +0.6;
      } else if (cycle >= 90 && cycle < 97) {
        // Sharp 7s upside spike exhaustion (~ +49 pts => burst_z >= +3.2)
        delta = +7.0;
      } else if (cycle >= 97 && cycle <= 100) {
        // 3-tick pullback inside the 10s window (last_k_ticks_dir == -1)
        delta = -2.2;
      } else if (cycle > 100 && cycle <= 122) {
        // Mean reversion down toward TP
        delta = -0.6;
      } else if (cycle >= 140 && cycle <= 165) {
        delta = Math.sin(cycle) * 0.4;
      }
    }

    spot = Number((spot + delta).toFixed(2));
    const offset = spot - baseSpot;
    const ceMid = Math.max(35, Number((125 + offset * 0.54).toFixed(2)));
    const peMid = Math.max(35, Number((122 - offset * 0.52).toFixed(2)));
    const halfSpread = 0.25; // ~0.4% spread (well inside 1.0% cap)

    const strike = Math.round(spot / 50) * 50;
    ticks.push({
      timestampMs,
      spotTimestampMs: timestampMs,
      tickAgeMs: 250,
      spotOptionLagMs: 60,
      eventBlackout: false,
      optionIvPercentile: 38,
      spotMid: spot,
      indiaVix: 14.2,
      pcr: Number((1.03 - offset * 0.002).toFixed(2)),
      oiRatio: 1.04,
      volumeRatio: cycle >= 0 && cycle < 15 ? 2.1 : 1.2,
      vwap: Number((baseSpot + offset * 0.35).toFixed(2)),
      rsi14: Math.max(18, Math.min(82, Number((50 + delta * 4.5).toFixed(1)))),
      ceQuote: {
        strike,
        optionType: 'CE',
        bid: Number((ceMid - halfSpread).toFixed(2)),
        ask: Number((ceMid + halfSpread).toFixed(2)),
        ltp: ceMid,
        delta: 0.54,
        bidQty: 8 * lotSize,
        askQty: 7 * lotSize,
        iv: 14.2,
        ivPercentile: 38,
        timestampMs: timestampMs - 60,
      },
      peQuote: {
        strike,
        optionType: 'PE',
        bid: Number((peMid - halfSpread).toFixed(2)),
        ask: Number((peMid + halfSpread).toFixed(2)),
        ltp: peMid,
        delta: -0.52,
        bidQty: 8 * lotSize,
        askQty: 7 * lotSize,
        iv: 14.2,
        ivPercentile: 38,
        timestampMs: timestampMs - 60,
      },
    });
  }

  return ticks;
}
