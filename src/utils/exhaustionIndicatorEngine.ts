/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  calculateConfigurableOptionCharges,
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  type ExhaustionReversionConfig,
} from './exhaustionReversionConfig.ts';

export interface OptionContractQuote {
  strike: number;
  optionType: 'CE' | 'PE';
  bid: number;
  ask: number;
  ltp: number;
  delta?: number;
  bidQty?: number;
  askQty?: number;
  iv?: number;
  ivPercentile?: number;
  timestampMs?: number;
}

export interface SpotTickInput {
  timestampMs: number;
  spotMid: number;
  spotTimestampMs?: number;
  tickAgeMs?: number;
  spotOptionLagMs?: number;
  minutesToExpiry?: number;
  isExpiryDay?: boolean;
  eventBlackout?: boolean;
  optionIvPercentile?: number;
  indiaVix?: number;
  pcr?: number;
  oiRatio?: number;
  volumeRatio?: number;
  vwap?: number;
  rsi14?: number;
  ceQuote?: OptionContractQuote;
  peQuote?: OptionContractQuote;
}

export interface CompletedCandle1m {
  minuteBucket: number;
  open: number;
  high: number;
  low: number;
  close: number;
  atr14: number | null;
  ema9: number;
  ema25: number;
  ema50: number;
  rsi14: number | null;
}

export interface FormingCandle1m {
  minuteBucket: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface CausalIndicatorSnapshot {
  timestampMs: number;
  spotMid: number;
  /** 1. spot now minus spot N seconds ago (points) */
  move_N_sec: number | null;
  /** Fast 2-second burst move (points) */
  move_2s: number | null;
  /** Absolute burst move magnitude over burst window (points) */
  minimum_burst_move: number | null;
  /** 2. (move_N_sec - mean) / std over last 240 non-overlapping N-sec windows (null until 30 samples or if std < 1e-9) */
  burst_z: number | null;
  /** Absolute magnitude |burst_z| */
  abs_burst_z: number | null;
  /** Number of completed non-overlapping N-sec samples accumulated so far */
  burstSamplesCount: number;
  /** Number of ticks currently buffered inside the causal tick buffer */
  tickBufferCount: number;
  /** 3. Wilder ATR(14) on 1-minute spot candles including live forming TR causally */
  atr_1m: number | null;
  /** 4. abs(move_N_sec) / atr_1m */
  burst_atr: number | null;
  /** 5. (spot - live 9-EMA of 1m closes) / atr_1m */
  ema9_dist_atr: number | null;
  /** (spot - live 25-EMA of 1m closes) / atr_1m */
  ema25_dist_atr: number | null;
  /** abs(spot - live 25-EMA) / atr_1m */
  ema25_abs_dist_atr: number | null;
  /** 6. (spot - live 50-EMA of 1m closes) / atr_1m */
  ema50_dist_atr: number | null;
  /** abs(spot - live 50-EMA) / atr_1m */
  ema50_abs_dist_atr: number | null;
  /** 7. (EMA50 now - EMA50 5 completed bars ago) / atr_1m */
  ema50_slope_atr: number | null;
  /** 8. Move over last k ticks against burst direction / abs(move_N_sec); 0 if same direction */
  retrace_pct: number | null;
  /** 9. sign of (spot now - spot k ticks ago): -1, 0, or +1 */
  last_k_ticks_dir: -1 | 0 | 1 | null;
  /** Signed spot move over last k ticks (points) */
  recent_tick_move: number | null;
  /** 10. (ask - bid) / mid * 100 for CE and PE selected options */
  option_spread_pct_ce: number | null;
  option_spread_pct_pe: number | null;
  /** Option bid-ask spread in raw points (ask - bid) */
  max_spread_points_ce: number | null;
  max_spread_points_pe: number | null;
  /** 11. LTP of selected CE and PE contracts */
  option_premium_ce: number | null;
  option_premium_pe: number | null;
  /** 12. Minutes since 00:00 IST (e.g. 09:20 -> 560, 15:00 -> 900, 15:15 -> 915) */
  time_of_day: number;
  /** 13-22: Institutional depth, Greeks, expiry, RV ratio, feed lag, blackout, IV percentile, TP/cost */
  option_bid_qty_ce: number | null;
  option_ask_qty_ce: number | null;
  option_bid_qty_pe: number | null;
  option_ask_qty_pe: number | null;
  option_min_depth_lots_ce: number | null;
  option_min_depth_lots_pe: number | null;
  option_delta_ce: number | null;
  option_delta_pe: number | null;
  minutes_to_expiry: number;
  is_expiry_day: 0 | 1;
  rv_ratio: number | null;
  tick_age_ms: number | null;
  spot_option_lag_ms_ce: number | null;
  spot_option_lag_ms_pe: number | null;
  event_blackout: 0 | 1;
  option_iv_percentile_ce: number | null;
  option_iv_percentile_pe: number | null;
  tp_over_cost_ce: number | null;
  tp_over_cost_pe: number | null;
  lotSizeUsed: number;
  /** Live EMAs and contextual telemetry */
  liveEma9: number;
  liveEma25: number;
  liveEma50: number;
  completedBarsCount: number;
  indiaVix: number | null;
  pcr: number | null;
  oiRatio: number | null;
  volumeRatio: number | null;
  vwap: number | null;
  rsi14: number | null;
  outOfOrderTickRejected?: boolean;
}

export interface FeedCadenceStatus {
  healthy: boolean;
  sampleCount: number;
  latestIntervalMs: number;
  avgIntervalMs: number;
  maxIntervalMs: number;
  message: string;
}

export interface ExhaustionEngineContext {
  lotSize?: number;
  lots?: number;
  expiryWeekday?: number; // 0=Sun..6=Sat (default 4 = Thursday NSE weekly expiry)
  targetPtsFallback?: number;
}

/**
 * Converts UTC epoch milliseconds to Indian Standard Time minutes since 00:00 IST.
 */
export function getIstMinutesOfDay(timestampMs: number): number {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const d = new Date(timestampMs + istOffsetMs);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * Computes NSE/BSE trading minutes until 15:30 IST expiry close and whether today is expiry day.
 */
export function computeIndianMinutesToExpiry(
  timestampMs: number,
  expiryWeekday = 4
): { minutesToExpiry: number; isExpiryDay: 0 | 1 } {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const d = new Date(timestampMs + istOffsetMs);
  const weekday = d.getUTCDay(); // 0=Sun..6=Sat
  const timeOfDay = d.getUTCHours() * 60 + d.getUTCMinutes();
  const isExpiryDay: 0 | 1 = weekday === expiryWeekday ? 1 : 0;

  if (isExpiryDay === 1) {
    return {
      minutesToExpiry: Math.max(0, 930 - timeOfDay),
      isExpiryDay: 1,
    };
  }

  // Count Mon..Fri sessions strictly ahead until expiryWeekday
  let tradingDaysAhead = 0;
  for (let offset = 1; offset <= 7; offset++) {
    const wd = (weekday + offset) % 7;
    if (wd >= 1 && wd <= 5) {
      tradingDaysAhead++;
    }
    if (wd === expiryWeekday) break;
  }

  const remainingToday = weekday >= 1 && weekday <= 5 ? Math.max(0, 930 - timeOfDay) : 0;
  return {
    minutesToExpiry: tradingDaysAhead * 375 + remainingToday,
    isExpiryDay: 0,
  };
}

/**
 * Computes option bid-ask spread in points (ask - bid). Returns null if invalid/unquoted.
 */
export function computeOptionSpreadPoints(quote?: OptionContractQuote | null): number | null {
  if (!quote) return null;
  const bid = quote.bid;
  const ask = quote.ask;
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) return null;
  return Number((ask - bid).toFixed(4));
}

/**
 * Computes option bid-ask spread percentage: ((ask - bid) / mid) * 100.
 */
export function computeOptionSpreadPct(quote?: OptionContractQuote | null): number | null {
  if (!quote) return null;
  const bid = quote.bid;
  const ask = quote.ask;
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) return null;
  const mid = (bid + ask) / 2;
  if (mid <= 0) return null;
  return Number((((ask - bid) / mid) * 100).toFixed(4));
}

/**
 * Computes minimum order-book depth expressed as multiples of exchange lot size:
 * min(bidQty, askQty) / lotSize. Value >= 3 guarantees BOTH bid_qty and ask_qty >= 3 * lotSize.
 */
export function computeOptionMinDepthLots(
  quote: OptionContractQuote | null | undefined,
  lotSize: number
): number | null {
  if (!quote || !Number.isFinite(lotSize) || lotSize <= 0) return null;
  const bidQty = quote.bidQty;
  const askQty = quote.askQty;
  if (
    typeof bidQty !== 'number' ||
    typeof askQty !== 'number' ||
    !Number.isFinite(bidQty) ||
    !Number.isFinite(askQty) ||
    bidQty < 0 ||
    askQty < 0
  ) {
    return null;
  }
  return Number((Math.min(bidQty, askQty) / lotSize).toFixed(3));
}

/**
 * Computes target in option premium / (round-trip statutory cost per unit + bid-ask spread).
 * Returns null if genuine delta or valid quote is unavailable (no fabricated 0.52 delta fallback).
 */
export function computeTpOverCost(params: {
  quote?: OptionContractQuote | null;
  atr1m: number | null;
  config: ExhaustionReversionConfig;
  lotSize: number;
  lots: number;
  targetPtsFallback?: number;
}): number | null {
  const { quote, atr1m, config, lotSize, lots, targetPtsFallback } = params;
  if (!quote || !Number.isFinite(quote.ltp) || quote.ltp <= 0 || lotSize <= 0) return null;

  if (typeof quote.delta !== 'number' || !Number.isFinite(quote.delta) || Math.abs(quote.delta) <= 0) {
    return null;
  }
  const absDelta = Math.abs(quote.delta);

  const estTpPts =
    typeof targetPtsFallback === 'number' && targetPtsFallback > 0
      ? targetPtsFallback
      : atr1m !== null && atr1m > 0
      ? config.take_profit_atr * atr1m * absDelta
      : null;

  if (estTpPts === null || !Number.isFinite(estTpPts) || estTpPts <= 0) return null;

  const qty = Math.max(1, lots) * lotSize;
  const spreadPts =
    Number.isFinite(quote.ask) && Number.isFinite(quote.bid) && quote.ask >= quote.bid
      ? quote.ask - quote.bid
      : 0;
  const roundTripCostInr = calculateConfigurableOptionCharges(
    quote.ltp,
    quote.ltp + estTpPts,
    qty,
    config.charges
  ).totalCharges;
  const costPerUnit = roundTripCostInr / qty + spreadPts;
  if (!Number.isFinite(costPerUnit) || costPerUnit <= 0) return null;
  return Number((estTpPts / costPerUnit).toFixed(2));
}

/**
 * Strictly causal IV percentile estimation using explicit IV percentile OR empirical percentile rank
 * once >= 30 genuine IV history samples have accumulated. Returns null if unheated/unavailable.
 */
function estimateCausalIvPercentile(
  quote: OptionContractQuote | undefined,
  tickIvPercentile: number | undefined,
  indiaVix: number | undefined,
  ivHistory: number[]
): number | null {
  if (typeof quote?.ivPercentile === 'number' && Number.isFinite(quote.ivPercentile)) {
    return Number(Math.max(0, Math.min(100, quote.ivPercentile)).toFixed(1));
  }
  if (typeof tickIvPercentile === 'number' && Number.isFinite(tickIvPercentile)) {
    return Number(Math.max(0, Math.min(100, tickIvPercentile)).toFixed(1));
  }

  const obsIv =
    typeof quote?.iv === 'number' && Number.isFinite(quote.iv) && quote.iv > 0
      ? quote.iv
      : typeof indiaVix === 'number' && Number.isFinite(indiaVix) && indiaVix > 0
      ? indiaVix
      : null;
  if (obsIv === null || ivHistory.length < 30) return null;

  const minHist = Math.min(...ivHistory);
  const maxHist = Math.max(...ivHistory);
  if (maxHist - minHist < 1e-6) return null;

  let less = 0;
  let equal = 0;
  for (const h of ivHistory) {
    if (h < obsIv) less++;
    else if (Math.abs(h - obsIv) < 1e-6) equal++;
  }
  const rankPct = ((less + 0.5 * equal) / ivHistory.length) * 100;
  return Number(Math.max(0, Math.min(100, rankPct)).toFixed(1));
}

/**
 * Checks whether incoming ticks satisfy Task 6 real-time update cadence (<= max_feed_interval_ms).
 * Flags missing capability instead of silently degrading.
 */
export function assessFeedTickCadence(
  tickTimestampsMs: number[],
  maxAllowedIntervalMs: number = DEFAULT_EXHAUSTION_REVERSION_CONFIG.max_feed_interval_ms
): FeedCadenceStatus {
  if (tickTimestampsMs.length < 2) {
    return {
      healthy: true,
      sampleCount: tickTimestampsMs.length,
      latestIntervalMs: 0,
      avgIntervalMs: 0,
      maxIntervalMs: 0,
      message: 'Awaiting second tick to measure spot feed cadence.',
    };
  }

  const deltas: number[] = [];
  for (let i = 1; i < tickTimestampsMs.length; i++) {
    deltas.push(Math.max(0, tickTimestampsMs[i] - tickTimestampsMs[i - 1]));
  }
  const latestIntervalMs = deltas[deltas.length - 1];
  const avgIntervalMs = Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length);
  const maxIntervalMs = Math.max(...deltas);

  if (avgIntervalMs > maxAllowedIntervalMs || latestIntervalMs > maxAllowedIntervalMs * 1.5) {
    return {
      healthy: false,
      sampleCount: tickTimestampsMs.length,
      latestIntervalMs,
      avgIntervalMs,
      maxIntervalMs,
      message: `Feed cadence degraded (avg ${avgIntervalMs}ms, latest ${latestIntervalMs}ms > ${maxAllowedIntervalMs}ms target). Connect a <=1s WebSocket/tick feed for indicators 1,2,4,5,6,8,9.`,
    };
  }

  return {
    healthy: true,
    sampleCount: tickTimestampsMs.length,
    latestIntervalMs,
    avgIntervalMs,
    maxIntervalMs,
    message: `Tick cadence healthy (${avgIntervalMs}ms avg <= ${maxAllowedIntervalMs}ms). All intraday tick indicators updating live.`,
  };
}

/**
 * Strictly causal tick-by-tick indicator processor (Zero look-ahead).
 * Guarantees that any snapshot emitted at tick t uses ONLY data with timestamp <= t.
 */
export class ExhaustionIndicatorEngine {
  private readonly config: ExhaustionReversionConfig;
  private lotSize: number;
  private lots: number;
  private expiryWeekday: number;
  private targetPtsFallback?: number;

  /** Circular buffer of recent ticks (stored at least 320s for 300s RV + N-sec lookback) */
  private tickBuffer: { timestampMs: number; spotMid: number }[] = [];
  private recentTickTimestamps: number[] = [];
  private ivHistory: number[] = [];
  private prevTickTimestampMs: number | null = null;

  /** Non-overlapping N-second window tracking for burst_z */
  private activeWindowStartMs: number | null = null;
  private activeWindowStartSpot: number | null = null;
  private windowMoves: number[] = [];

  /** Forming and completed 1-minute candles for Wilder ATR(14), RSI(14), live EMA9/25/50 */
  private formingBar: FormingCandle1m | null = null;
  private completedBars: CompletedCandle1m[] = [];
  private trValues: number[] = [];
  private prevCompletedClose: number | null = null;
  private currentAtr: number | null = null;
  private completedEma9: number | null = null;
  private completedEma25: number | null = null;
  private completedEma50: number | null = null;
  private ema50History: number[] = [];

  /** Wilder RSI(14) state on 1m closes */
  private rsiSeedGains: number[] = [];
  private rsiSeedLosses: number[] = [];
  private rsiAvgGain: number | null = null;
  private rsiAvgLoss: number | null = null;
  private completedRsi14: number | null = null;

  private lastSnapshot: CausalIndicatorSnapshot | null = null;

  constructor(
    config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    context: ExhaustionEngineContext = {}
  ) {
    this.config = config;
    this.lotSize = context.lotSize && context.lotSize > 0 ? context.lotSize : 65;
    this.lots = context.lots && context.lots > 0 ? context.lots : 1;
    this.expiryWeekday = typeof context.expiryWeekday === 'number' ? context.expiryWeekday : 4;
    this.targetPtsFallback = context.targetPtsFallback;
  }

  public updateContext(context: ExhaustionEngineContext): void {
    if (context.lotSize && context.lotSize > 0) this.lotSize = context.lotSize;
    if (context.lots && context.lots > 0) this.lots = context.lots;
    if (typeof context.expiryWeekday === 'number') this.expiryWeekday = context.expiryWeekday;
    if (context.targetPtsFallback !== undefined) this.targetPtsFallback = context.targetPtsFallback;
  }

  public getConfig(): ExhaustionReversionConfig {
    return this.config;
  }

  public reset(): void {
    this.tickBuffer = [];
    this.recentTickTimestamps = [];
    this.ivHistory = [];
    this.prevTickTimestampMs = null;
    this.activeWindowStartMs = null;
    this.activeWindowStartSpot = null;
    this.windowMoves = [];
    this.formingBar = null;
    this.completedBars = [];
    this.trValues = [];
    this.prevCompletedClose = null;
    this.currentAtr = null;
    this.completedEma9 = null;
    this.completedEma25 = null;
    this.completedEma50 = null;
    this.ema50History = [];
    this.rsiSeedGains = [];
    this.rsiSeedLosses = [];
    this.rsiAvgGain = null;
    this.rsiAvgLoss = null;
    this.completedRsi14 = null;
    this.lastSnapshot = null;
  }

  public getFeedCadenceStatus(): FeedCadenceStatus {
    return assessFeedTickCadence(this.recentTickTimestamps, this.config.max_feed_interval_ms);
  }

  public getLastSnapshot(): CausalIndicatorSnapshot | null {
    return this.lastSnapshot;
  }

  public getCompletedBars(): CompletedCandle1m[] {
    return this.completedBars;
  }

  public getFormingBar(): FormingCandle1m | null {
    return this.formingBar;
  }

  /**
   * Process one incoming spot tick strictly causally and compute all indicators.
   * Rejects out-of-order timestamps deterministically without mutating causal buffers.
   */
  public pushTick(tick: SpotTickInput): CausalIndicatorSnapshot {
    const { timestampMs, spotMid } = tick;

    if (!Number.isFinite(timestampMs) || !Number.isFinite(spotMid) || spotMid <= 0) {
      if (this.lastSnapshot) {
        return { ...this.lastSnapshot, outOfOrderTickRejected: true };
      }
      throw new Error('ExhaustionIndicatorEngine.pushTick received invalid non-finite tick.');
    }

    // Exact duplicate timestamp with identical spot price: idempotent return without duplicating k_ticks buffer entries
    if (
      this.prevTickTimestampMs !== null &&
      timestampMs === this.prevTickTimestampMs &&
      this.lastSnapshot &&
      Math.abs(spotMid - this.lastSnapshot.spotMid) < 1e-9
    ) {
      return this.lastSnapshot;
    }

    // Out-of-order or conflicting duplicate timestamp guard: strictly protect monotonic tick windows & M1 candle state
    if (this.prevTickTimestampMs !== null && timestampMs <= this.prevTickTimestampMs && this.lastSnapshot) {
      return {
        ...this.lastSnapshot,
        outOfOrderTickRejected: true,
      };
    }

    // Track tick age (explicit tickAgeMs if provided, else ms elapsed since previous tick, null on very first tick)
    const tick_age_ms =
      typeof tick.tickAgeMs === 'number' && Number.isFinite(tick.tickAgeMs)
        ? Math.max(0, Math.round(tick.tickAgeMs))
        : this.prevTickTimestampMs !== null
        ? Math.max(0, Math.round(timestampMs - this.prevTickTimestampMs))
        : null;
    this.prevTickTimestampMs = timestampMs;

    // Track cadence on last 30 ticks
    this.recentTickTimestamps.push(timestampMs);
    if (this.recentTickTimestamps.length > 30) {
      this.recentTickTimestamps.shift();
    }

    // Append to causal tick buffer and retain at least 320 seconds for 300s RV + N-sec lookback
    this.tickBuffer.push({ timestampMs, spotMid });
    const retentionCutoff = timestampMs - Math.max(320_000, this.config.N_sec * 4000);
    while (this.tickBuffer.length > this.config.k_ticks + 5 && this.tickBuffer[0].timestampMs < retentionCutoff) {
      this.tickBuffer.shift();
    }

    // --- Indicator 1: move_N_sec = spot now - spot N seconds ago ---
    const targetTimeMs = timestampMs - this.config.N_sec * 1000;
    let move_N_sec: number | null = null;
    for (let i = this.tickBuffer.length - 1; i >= 0; i--) {
      if (this.tickBuffer[i].timestampMs <= targetTimeMs) {
        move_N_sec = Number((spotMid - this.tickBuffer[i].spotMid).toFixed(6));
        break;
      }
    }

    // --- Fast 2-second (configured burst_fast_sec) burst move ---
    const fastSec = Math.max(1, this.config.burst_fast_sec || 2);
    const fastTargetMs = timestampMs - fastSec * 1000;
    let move_2s: number | null = null;
    for (let i = this.tickBuffer.length - 1; i >= 0; i--) {
      if (this.tickBuffer[i].timestampMs <= fastTargetMs) {
        move_2s = Number((spotMid - this.tickBuffer[i].spotMid).toFixed(6));
        break;
      }
    }
    const minimum_burst_move = move_N_sec !== null ? Number(Math.abs(move_N_sec).toFixed(6)) : null;

    // --- Indicator 2: burst_z over last 240 non-overlapping N-second windows ---
    // Note: returns null (NEVER 0) when std < 1e-9 or samples < burst_min_samples
    let burst_z: number | null = null;
    if (move_N_sec !== null && this.windowMoves.length >= this.config.burst_min_samples) {
      const n = this.windowMoves.length;
      const mean = this.windowMoves.reduce((sum, v) => sum + v, 0) / n;
      const variance = this.windowMoves.reduce((sum, v) => sum + (v - mean) * (v - mean), 0) / n;
      const std = Math.sqrt(variance);
      burst_z = std < 1e-9 ? null : Number(((move_N_sec - mean) / std).toFixed(6));
    }
    const abs_burst_z = burst_z !== null ? Number(Math.abs(burst_z).toFixed(6)) : null;

    // Advance non-overlapping N-second window state causally
    const nMs = this.config.N_sec * 1000;
    if (this.activeWindowStartMs === null || this.activeWindowStartSpot === null) {
      this.activeWindowStartMs = timestampMs;
      this.activeWindowStartSpot = spotMid;
    } else if (timestampMs - this.activeWindowStartMs >= nMs) {
      const windowMove = Number((spotMid - this.activeWindowStartSpot).toFixed(6));
      this.windowMoves.push(windowMove);
      if (this.windowMoves.length > this.config.burst_window_max_samples) {
        this.windowMoves.shift();
      }
      this.activeWindowStartMs = timestampMs;
      this.activeWindowStartSpot = spotMid;
    }

    // --- Causal Realized Volatility Ratio: 10-second vs 300-second RMS per-second move ---
    let rv_ratio: number | null = null;
    const cutoff300 = timestampMs - 300_000;
    const cutoff10 = timestampMs - 10_000;
    let sumSq10 = 0;
    let cnt10 = 0;
    let sumSq300 = 0;
    let cnt300 = 0;
    let oldest300Ms = timestampMs;

    for (let i = this.tickBuffer.length - 1; i >= 1; i--) {
      const p1 = this.tickBuffer[i];
      const p0 = this.tickBuffer[i - 1];
      if (p1.timestampMs < cutoff300) break;
      oldest300Ms = p0.timestampMs;
      const dtSec = (p1.timestampMs - p0.timestampMs) / 1000;
      if (dtSec <= 0) continue;
      const diff = p1.spotMid - p0.spotMid;
      const varPerSec = (diff * diff) / dtSec;
      sumSq300 += varPerSec;
      cnt300++;
      if (p1.timestampMs >= cutoff10) {
        sumSq10 += varPerSec;
        cnt10++;
      }
    }
    if (cnt10 >= 3 && cnt300 >= 30 && timestampMs - oldest300Ms >= 60_000) {
      const rv10 = Math.sqrt(sumSq10 / cnt10);
      const rv300 = Math.sqrt(sumSq300 / cnt300);
      if (rv300 > 1e-9) {
        rv_ratio = Number((rv10 / rv300).toFixed(4));
      }
    }

    // --- 1-Minute Candle Builder + Wilder ATR(14) + Wilder RSI(14) + Completed EMA9/25/50 ---
    const minuteBucket = Math.floor(timestampMs / 60000);
    if (!this.formingBar) {
      this.formingBar = {
        minuteBucket,
        open: spotMid,
        high: spotMid,
        low: spotMid,
        close: spotMid,
      };
    } else if (minuteBucket > this.formingBar.minuteBucket) {
      this.finalizeMinuteBar(this.formingBar);
      this.formingBar = {
        minuteBucket,
        open: spotMid,
        high: spotMid,
        low: spotMid,
        close: spotMid,
      };
    } else {
      if (spotMid > this.formingBar.high) this.formingBar.high = spotMid;
      if (spotMid < this.formingBar.low) this.formingBar.low = spotMid;
      this.formingBar.close = spotMid;
    }

    // --- Indicator 3: atr_1m (Wilder ATR(14) including live forming M1 candle TR without mutating completed ATR) ---
    let atr_1m: number | null = this.currentAtr;
    if (this.currentAtr !== null && this.formingBar) {
      const pAtr = this.config.atr_period;
      const formingTr =
        this.prevCompletedClose === null
          ? this.formingBar.high - this.formingBar.low
          : Math.max(
              this.formingBar.high - this.formingBar.low,
              Math.abs(this.formingBar.high - this.prevCompletedClose),
              Math.abs(this.formingBar.low - this.prevCompletedClose)
            );
      if (formingTr > 1e-9) {
        atr_1m = Number(((this.currentAtr * (pAtr - 1) + formingTr) / pAtr).toFixed(6));
      }
    }

    // --- Live Causal Wilder RSI(14) on 1m bars ---
    let computedRsi14: number | null = this.completedRsi14;
    if (this.rsiAvgGain !== null && this.rsiAvgLoss !== null && this.prevCompletedClose !== null) {
      const rsiP = Math.max(2, this.config.rsi_period || 14);
      const liveDelta = spotMid - this.prevCompletedClose;
      const liveGain = liveDelta > 0 ? liveDelta : 0;
      const liveLoss = liveDelta < 0 ? -liveDelta : 0;
      const liveAvgGain = (this.rsiAvgGain * (rsiP - 1) + liveGain) / rsiP;
      const liveAvgLoss = (this.rsiAvgLoss * (rsiP - 1) + liveLoss) / rsiP;
      if (liveAvgLoss <= 1e-12 && liveAvgGain <= 1e-12) {
        computedRsi14 = 50;
      } else if (liveAvgLoss <= 1e-12) {
        computedRsi14 = 100;
      } else {
        const rs = liveAvgGain / liveAvgLoss;
        computedRsi14 = Number((100 - 100 / (1 + rs)).toFixed(2));
      }
    }

    // --- Indicator 4: burst_atr = abs(move_N_sec) / atr_1m ---
    const burst_atr =
      move_N_sec !== null && atr_1m !== null && atr_1m > 0
        ? Number((Math.abs(move_N_sec) / atr_1m).toFixed(6))
        : null;

    // --- Indicators 5 & 6: Live EMA9, EMA25, and EMA50 normalized by atr_1m ---
    const k9 = 2 / (this.config.ema_fast_period + 1);
    const k25 = 2 / ((this.config.ema_mid_period || 25) + 1);
    const k50 = 2 / (this.config.ema_slow_period + 1);
    const liveEma9 =
      this.completedEma9 === null
        ? spotMid
        : Number((spotMid * k9 + this.completedEma9 * (1 - k9)).toFixed(6));
    const liveEma25 =
      this.completedEma25 === null
        ? spotMid
        : Number((spotMid * k25 + this.completedEma25 * (1 - k25)).toFixed(6));
    const liveEma50 =
      this.completedEma50 === null
        ? spotMid
        : Number((spotMid * k50 + this.completedEma50 * (1 - k50)).toFixed(6));

    const ema9_dist_atr =
      atr_1m !== null && atr_1m > 0 && this.completedEma9 !== null
        ? Number(((spotMid - liveEma9) / atr_1m).toFixed(6))
        : null;

    const ema25_dist_atr =
      atr_1m !== null && atr_1m > 0 && this.completedEma25 !== null
        ? Number(((spotMid - liveEma25) / atr_1m).toFixed(6))
        : null;
    const ema25_abs_dist_atr =
      ema25_dist_atr !== null ? Number(Math.abs(ema25_dist_atr).toFixed(6)) : null;

    const ema50_dist_atr =
      atr_1m !== null && atr_1m > 0 && this.completedEma50 !== null
        ? Number(((spotMid - liveEma50) / atr_1m).toFixed(6))
        : null;
    const ema50_abs_dist_atr =
      ema50_dist_atr !== null ? Number(Math.abs(ema50_dist_atr).toFixed(6)) : null;

    // --- Indicator 7: ema50_slope_atr = (EMA50 now - EMA50 5 completed bars ago) / atr_1m ---
    const lookback = this.config.ema_slope_lookback_bars;
    let ema50_slope_atr: number | null = null;
    if (atr_1m !== null && atr_1m > 0 && this.ema50History.length > lookback) {
      const emaNow = this.ema50History[this.ema50History.length - 1];
      const emaPrev = this.ema50History[this.ema50History.length - 1 - lookback];
      ema50_slope_atr = Number(((emaNow - emaPrev) / atr_1m).toFixed(6));
    }

    // --- Indicators 8 & 9: retrace_pct, last_k_ticks_dir & recent_tick_move ---
    const k = this.config.k_ticks;
    let last_k_ticks_dir: -1 | 0 | 1 | null = null;
    let recent_tick_move: number | null = null;
    let retrace_pct: number | null = null;

    if (this.tickBuffer.length >= k + 1) {
      const kTickAgoSpot = this.tickBuffer[this.tickBuffer.length - 1 - k].spotMid;
      const tickMove = Number((spotMid - kTickAgoSpot).toFixed(6));
      recent_tick_move = tickMove;
      last_k_ticks_dir = tickMove > 1e-9 ? 1 : tickMove < -1e-9 ? -1 : 0;

      if (move_N_sec !== null) {
        const absBurst = Math.abs(move_N_sec);
        if (absBurst < 1e-9) {
          retrace_pct = 0;
        } else {
          const burstDir = Math.sign(move_N_sec);
          const againstBurstMove = -burstDir * tickMove;
          retrace_pct = againstBurstMove <= 0 ? 0 : Number((againstBurstMove / absBurst).toFixed(6));
        }
      }
    }

    // --- Indicators 10 & 11: Option spreads & premiums ---
    const option_spread_pct_ce = computeOptionSpreadPct(tick.ceQuote);
    const option_spread_pct_pe = computeOptionSpreadPct(tick.peQuote);
    const max_spread_points_ce = computeOptionSpreadPoints(tick.ceQuote);
    const max_spread_points_pe = computeOptionSpreadPoints(tick.peQuote);
    const option_premium_ce = tick.ceQuote?.ltp ?? null;
    const option_premium_pe = tick.peQuote?.ltp ?? null;

    // --- Indicator 12: time_of_day (minutes since 00:00 IST) ---
    const time_of_day = getIstMinutesOfDay(timestampMs);

    // --- Institutional depth, delta, expiry, lag, blackout, IV percentile, TP/cost ---
    const option_bid_qty_ce = typeof tick.ceQuote?.bidQty === 'number' ? tick.ceQuote.bidQty : null;
    const option_ask_qty_ce = typeof tick.ceQuote?.askQty === 'number' ? tick.ceQuote.askQty : null;
    const option_bid_qty_pe = typeof tick.peQuote?.bidQty === 'number' ? tick.peQuote.bidQty : null;
    const option_ask_qty_pe = typeof tick.peQuote?.askQty === 'number' ? tick.peQuote.askQty : null;
    const option_min_depth_lots_ce = computeOptionMinDepthLots(tick.ceQuote, this.lotSize);
    const option_min_depth_lots_pe = computeOptionMinDepthLots(tick.peQuote, this.lotSize);

    const option_delta_ce =
      typeof tick.ceQuote?.delta === 'number' && Number.isFinite(tick.ceQuote.delta)
        ? Number(Math.abs(tick.ceQuote.delta).toFixed(3))
        : null;
    const option_delta_pe =
      typeof tick.peQuote?.delta === 'number' && Number.isFinite(tick.peQuote.delta)
        ? Number(Math.abs(tick.peQuote.delta).toFixed(3))
        : null;

    const expiryCalc = computeIndianMinutesToExpiry(timestampMs, this.expiryWeekday);
    const minutes_to_expiry =
      typeof tick.minutesToExpiry === 'number' && Number.isFinite(tick.minutesToExpiry)
        ? Math.max(0, Math.round(tick.minutesToExpiry))
        : expiryCalc.minutesToExpiry;
    const is_expiry_day: 0 | 1 =
      typeof tick.isExpiryDay === 'boolean' ? (tick.isExpiryDay ? 1 : 0) : expiryCalc.isExpiryDay;

    const spotRefTs = tick.spotTimestampMs ?? timestampMs;
    const computeLag = (quote?: OptionContractQuote): number | null => {
      if (!quote) return null;
      if (typeof tick.spotOptionLagMs === 'number' && Number.isFinite(tick.spotOptionLagMs)) {
        return Math.max(0, Math.round(tick.spotOptionLagMs));
      }
      if (typeof quote.timestampMs === 'number' && Number.isFinite(quote.timestampMs)) {
        return Math.max(0, Math.round(Math.abs(spotRefTs - quote.timestampMs)));
      }
      return null;
    };
    const spot_option_lag_ms_ce = computeLag(tick.ceQuote);
    const spot_option_lag_ms_pe = computeLag(tick.peQuote);

    const event_blackout: 0 | 1 = tick.eventBlackout ? 1 : 0;

    const ivSample = tick.ceQuote?.iv ?? tick.peQuote?.iv ?? tick.indiaVix;
    if (typeof ivSample === 'number' && Number.isFinite(ivSample) && ivSample > 0) {
      this.ivHistory.push(ivSample);
      if (this.ivHistory.length > 500) this.ivHistory.shift();
    }
    const option_iv_percentile_ce = estimateCausalIvPercentile(
      tick.ceQuote,
      tick.optionIvPercentile,
      tick.indiaVix,
      this.ivHistory
    );
    const option_iv_percentile_pe = estimateCausalIvPercentile(
      tick.peQuote,
      tick.optionIvPercentile,
      tick.indiaVix,
      this.ivHistory
    );

    const tp_over_cost_ce = computeTpOverCost({
      quote: tick.ceQuote,
      atr1m: atr_1m,
      config: this.config,
      lotSize: this.lotSize,
      lots: this.lots,
      targetPtsFallback: this.targetPtsFallback,
    });
    const tp_over_cost_pe = computeTpOverCost({
      quote: tick.peQuote,
      atr1m: atr_1m,
      config: this.config,
      lotSize: this.lotSize,
      lots: this.lots,
      targetPtsFallback: this.targetPtsFallback,
    });

    const snapshot: CausalIndicatorSnapshot = {
      timestampMs,
      spotMid,
      move_N_sec,
      move_2s,
      minimum_burst_move,
      burst_z,
      abs_burst_z,
      burstSamplesCount: this.windowMoves.length,
      tickBufferCount: this.tickBuffer.length,
      atr_1m,
      burst_atr,
      ema9_dist_atr,
      ema25_dist_atr,
      ema25_abs_dist_atr,
      ema50_dist_atr,
      ema50_abs_dist_atr,
      ema50_slope_atr,
      retrace_pct,
      last_k_ticks_dir,
      recent_tick_move,
      option_spread_pct_ce,
      option_spread_pct_pe,
      max_spread_points_ce,
      max_spread_points_pe,
      option_premium_ce,
      option_premium_pe,
      time_of_day,
      option_bid_qty_ce,
      option_ask_qty_ce,
      option_bid_qty_pe,
      option_ask_qty_pe,
      option_min_depth_lots_ce,
      option_min_depth_lots_pe,
      option_delta_ce,
      option_delta_pe,
      minutes_to_expiry,
      is_expiry_day,
      rv_ratio,
      tick_age_ms,
      spot_option_lag_ms_ce,
      spot_option_lag_ms_pe,
      event_blackout,
      option_iv_percentile_ce,
      option_iv_percentile_pe,
      tp_over_cost_ce,
      tp_over_cost_pe,
      lotSizeUsed: this.lotSize,
      liveEma9,
      liveEma25,
      liveEma50,
      completedBarsCount: this.completedBars.length,
      indiaVix: tick.indiaVix ?? null,
      pcr: tick.pcr ?? null,
      oiRatio: tick.oiRatio ?? null,
      volumeRatio: tick.volumeRatio ?? null,
      vwap: tick.vwap ?? null,
      rsi14:
        typeof tick.rsi14 === 'number' && Number.isFinite(tick.rsi14)
          ? tick.rsi14
          : computedRsi14,
      outOfOrderTickRejected: false,
    };

    this.lastSnapshot = snapshot;
    return snapshot;
  }

  private finalizeMinuteBar(bar: FormingCandle1m): void {
    const tr =
      this.prevCompletedClose === null
        ? bar.high - bar.low
        : Math.max(
            bar.high - bar.low,
            Math.abs(bar.high - this.prevCompletedClose),
            Math.abs(bar.low - this.prevCompletedClose)
          );
    this.trValues.push(tr);

    const pAtr = this.config.atr_period;
    if (this.trValues.length === pAtr) {
      const initialAtr = this.trValues.reduce((sum, v) => sum + v, 0) / pAtr;
      this.currentAtr = Number(initialAtr.toFixed(6));
    } else if (this.trValues.length > pAtr && this.currentAtr !== null) {
      this.currentAtr = Number(((this.currentAtr * (pAtr - 1) + tr) / pAtr).toFixed(6));
    }

    // Exact Wilder RSI(14) on completed 1-minute closes
    const rsiP = Math.max(2, this.config.rsi_period || 14);
    if (this.prevCompletedClose !== null) {
      const change = bar.close - this.prevCompletedClose;
      const gain = change > 0 ? change : 0;
      const loss = change < 0 ? -change : 0;
      if (this.rsiAvgGain === null || this.rsiAvgLoss === null) {
        this.rsiSeedGains.push(gain);
        this.rsiSeedLosses.push(loss);
        if (this.rsiSeedGains.length === rsiP) {
          this.rsiAvgGain = this.rsiSeedGains.reduce((s, v) => s + v, 0) / rsiP;
          this.rsiAvgLoss = this.rsiSeedLosses.reduce((s, v) => s + v, 0) / rsiP;
        }
      } else {
        this.rsiAvgGain = (this.rsiAvgGain * (rsiP - 1) + gain) / rsiP;
        this.rsiAvgLoss = (this.rsiAvgLoss * (rsiP - 1) + loss) / rsiP;
      }
      if (this.rsiAvgGain !== null && this.rsiAvgLoss !== null) {
        if (this.rsiAvgLoss <= 1e-12 && this.rsiAvgGain <= 1e-12) {
          this.completedRsi14 = 50;
        } else if (this.rsiAvgLoss <= 1e-12) {
          this.completedRsi14 = 100;
        } else {
          const rs = this.rsiAvgGain / this.rsiAvgLoss;
          this.completedRsi14 = Number((100 - 100 / (1 + rs)).toFixed(2));
        }
      }
    }

    const k9 = 2 / (this.config.ema_fast_period + 1);
    const k25 = 2 / ((this.config.ema_mid_period || 25) + 1);
    const k50 = 2 / (this.config.ema_slow_period + 1);
    this.completedEma9 =
      this.completedEma9 === null
        ? bar.close
        : Number((bar.close * k9 + this.completedEma9 * (1 - k9)).toFixed(6));
    this.completedEma25 =
      this.completedEma25 === null
        ? bar.close
        : Number((bar.close * k25 + this.completedEma25 * (1 - k25)).toFixed(6));
    this.completedEma50 =
      this.completedEma50 === null
        ? bar.close
        : Number((bar.close * k50 + this.completedEma50 * (1 - k50)).toFixed(6));

    this.ema50History.push(this.completedEma50);
    if (this.ema50History.length > 500) {
      this.ema50History.shift();
    }

    this.prevCompletedClose = bar.close;
    this.completedBars.push({
      ...bar,
      atr14: this.currentAtr,
      ema9: this.completedEma9,
      ema25: this.completedEma25,
      ema50: this.completedEma50,
      rsi14: this.completedRsi14,
    });
    if (this.completedBars.length > 500) {
      this.completedBars.shift();
    }
  }
}
