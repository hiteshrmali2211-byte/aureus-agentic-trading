/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ExecutionMode = 'PAPER' | 'LIVE';
export type StrikeSelectionMode = 'ATM' | 'ITM_1';
export type ExpirySelectionMode = 'WEEKLY' | 'MONTHLY';

export interface OptionChargeRatesConfig {
  /** Flat brokerage per executed order leg in INR (e.g. Rs 20 buy + Rs 20 sell = Rs 40 round trip) */
  brokeragePerOrderInr: number;
  /** STT rate on sell option premium value (e.g. 0.001 = 0.1% post-Oct 2024 NSE options STT) */
  sttSellRate: number;
  /** NSE/BSE exchange transaction charge on option premium turnover (both legs) */
  exchangeTxnRate: number;
  /** SEBI turnover fee rate on option premium turnover */
  sebiTurnoverRate: number;
  /** Stamp duty rate on buy option premium value */
  stampDutyBuyRate: number;
  /** GST rate applied to (brokerage + exchangeTxn + sebi) */
  gstRate: number;
}

export interface ExhaustionReversionConfig {
  /** Safety default is PAPER; LIVE requires explicit live opt-in */
  execution_mode: ExecutionMode;
  require_explicit_live_flag: boolean;

  /** Task 1: Indicator parameters */
  N_sec: number;
  burst_fast_sec: number;
  k_ticks: number;
  burst_window_max_samples: number;
  burst_min_samples: number;
  atr_period: number;
  ema_fast_period: number;
  ema_mid_period: number;
  ema_slow_period: number;
  rsi_period: number;
  ema_slope_lookback_bars: number;

  /** Task 2: Entry thresholds & caps */
  z_threshold: number;
  min_burst_atr: number;
  min_ema9_dist_atr: number;
  max_ema50_dist_atr: number;
  min_retrace_pct: number;
  option_spread_pct_cap: number;
  slippage_cap_pts: number;
  option_premium_min: number;
  option_premium_max: number;
  india_vix_cap: number;
  entry_window_start_ist: string; // HH:MM IST
  entry_window_end_ist: string; // HH:MM IST

  /** Task 3: Exit & trade management (evaluated on spot vs entry_spot using entry atr_1m) */
  take_profit_atr: number;
  stop_loss_atr: number;
  min_tp_spread_ratio: number;
  breakeven_trigger_atr: number;
  breakeven_lock_atr: number;
  trailing_start_atr: number;
  trailing_distance_atr: number;
  trailing_step_atr: number;
  max_hold_sec: number;
  stagnation_sec: number;
  stagnation_min_progress_atr: number;
  square_off_time_ist: string; // HH:MM IST
  hard_premium_stop_pct: number; // 0 disables; default 25 (% loss on entry option premium)
  limit_order_buffer_pct: number; // Marketable limit price buffer %
  max_orders_per_second: number;

  /** Task 4: Risk & cost controls */
  risk_per_trade_pct: number;
  cooldown_sec: number;
  max_trades_per_day: number;
  daily_loss_limit_pct: number;
  consecutive_loss_pause_count: number;
  consecutive_loss_pause_minutes: number;
  max_open_positions: number;
  cost_gate_min_profit_multiple: number;
  strike_selection: StrikeSelectionMode;
  expiry_selection: ExpirySelectionMode;
  charges: OptionChargeRatesConfig;

  /** Task 6: Maximum allowed interval between live telemetry updates before flagging degraded feed */
  max_feed_interval_ms: number;
}

export const DEFAULT_EXHAUSTION_REVERSION_CONFIG: ExhaustionReversionConfig = {
  execution_mode: 'PAPER',
  require_explicit_live_flag: true,

  N_sec: 10,
  burst_fast_sec: 2,
  k_ticks: 3,
  burst_window_max_samples: 240,
  burst_min_samples: 30,
  atr_period: 14,
  ema_fast_period: 9,
  ema_mid_period: 25,
  ema_slow_period: 50,
  rsi_period: 14,
  ema_slope_lookback_bars: 5,

  z_threshold: 2.4,
  min_burst_atr: 0.10,
  min_ema9_dist_atr: 0.10,
  max_ema50_dist_atr: 4.5,
  min_retrace_pct: 0.05,
  option_spread_pct_cap: 1.0,
  slippage_cap_pts: 2.5,
  option_premium_min: 20,
  option_premium_max: 450,
  india_vix_cap: 22.0,
  entry_window_start_ist: '09:20',
  entry_window_end_ist: '15:00',

  take_profit_atr: 0.30,
  stop_loss_atr: 0.50,
  min_tp_spread_ratio: 2.0,
  breakeven_trigger_atr: 0.12,
  breakeven_lock_atr: 0.02,
  trailing_start_atr: 0.18,
  trailing_distance_atr: 0.10,
  trailing_step_atr: 0.02,
  max_hold_sec: 90,
  stagnation_sec: 30,
  stagnation_min_progress_atr: 0.03,
  square_off_time_ist: '15:15',
  hard_premium_stop_pct: 25,
  limit_order_buffer_pct: 0.35,
  max_orders_per_second: 5,

  risk_per_trade_pct: 1.0,
  cooldown_sec: 3,
  max_trades_per_day: 40,
  daily_loss_limit_pct: 1.5,
  consecutive_loss_pause_count: 4,
  consecutive_loss_pause_minutes: 5,
  max_open_positions: 1,
  cost_gate_min_profit_multiple: 2.0,
  strike_selection: 'ATM',
  expiry_selection: 'WEEKLY',
  charges: {
    brokeragePerOrderInr: 20,
    sttSellRate: 0.001,
    exchangeTxnRate: 0.0003503,
    sebiTurnoverRate: 0.000001,
    stampDutyBuyRate: 0.00003,
    gstRate: 0.18,
  },

  max_feed_interval_ms: 1000,
};

/**
 * ZETA ULTRA SCALPER V3 — MEAN REVERSION
 * MQL5-adapted low-latency burst-exhaustion mean reversion configuration with
 * 2s + N-sec burst floors, EMA25/EMA50 ATR corridor, TP-to-spread floor, and strict risk sizing.
 */
export const DEFAULT_ZETA_ULTRA_SCALPER_V3_CONFIG: ExhaustionReversionConfig = {
  ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  execution_mode: 'PAPER',
  require_explicit_live_flag: true,
  N_sec: 10,
  burst_fast_sec: 2,
  k_ticks: 3,
  burst_window_max_samples: 240,
  burst_min_samples: 30,
  atr_period: 14,
  ema_fast_period: 9,
  ema_mid_period: 25,
  ema_slow_period: 50,
  rsi_period: 14,
  ema_slope_lookback_bars: 5,
  z_threshold: 2.4,
  min_burst_atr: 0.10,
  min_ema9_dist_atr: 0.10,
  max_ema50_dist_atr: 4.5,
  min_retrace_pct: 0.05,
  option_spread_pct_cap: 1.0,
  slippage_cap_pts: 2.0,
  option_premium_min: 20,
  option_premium_max: 450,
  india_vix_cap: 22.0,
  entry_window_start_ist: '09:20',
  entry_window_end_ist: '15:00',
  take_profit_atr: 0.30,
  stop_loss_atr: 0.50,
  min_tp_spread_ratio: 2.5,
  breakeven_trigger_atr: 0.12,
  breakeven_lock_atr: 0.02,
  trailing_start_atr: 0.18,
  trailing_distance_atr: 0.10,
  trailing_step_atr: 0.02,
  max_hold_sec: 90,
  stagnation_sec: 30,
  stagnation_min_progress_atr: 0.03,
  square_off_time_ist: '15:15',
  hard_premium_stop_pct: 25,
  limit_order_buffer_pct: 0.35,
  max_orders_per_second: 5,
  risk_per_trade_pct: 1.0,
  cooldown_sec: 3,
  max_trades_per_day: 40,
  daily_loss_limit_pct: 1.5,
  consecutive_loss_pause_count: 4,
  consecutive_loss_pause_minutes: 5,
  max_open_positions: 1,
  cost_gate_min_profit_multiple: 2.0,
  strike_selection: 'ATM',
  expiry_selection: 'WEEKLY',
  max_feed_interval_ms: 1000,
};

/**
 * Parses "HH:MM" into minutes since 00:00. Returns null if invalid.
 */
export function parseIstTimeToMinutes(hhmm: string): number | null {
  if (typeof hhmm !== 'string') return null;
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(mins) || hours < 0 || hours > 23 || mins < 0 || mins > 59) {
    return null;
  }
  return hours * 60 + mins;
}

export interface ConfigValidationResult {
  valid: boolean;
  errors: string[];
  config?: ExhaustionReversionConfig;
}

/**
 * Strictly validates every field of an ExhaustionReversionConfig object.
 * Rejects missing fields, wrong types, non-finite numbers, invalid ratios, or inverted SL/TP.
 */
export function validateExhaustionReversionConfig(raw: unknown): ConfigValidationResult {
  const errors: string[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Config must be a non-null JSON object.'] };
  }

  const inputObj = raw as Record<string, unknown>;
  // Backfill newly introduced optional-on-legacy-payload parameters only if omitted from older saved payloads
  const obj: Record<string, unknown> = {
    ...inputObj,
  };

  const requiredKeys = Object.keys(DEFAULT_EXHAUSTION_REVERSION_CONFIG) as (keyof ExhaustionReversionConfig)[];

  for (const key of requiredKeys) {
    if (!(key in obj) || obj[key] === undefined || obj[key] === null) {
      errors.push(`Missing required config field "${key}".`);
    }
  }

  const num = (key: keyof ExhaustionReversionConfig, min: number, max: number, integerOnly = false): number => {
    const val = obj[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      errors.push(`Field "${key}" must be a finite number.`);
      return NaN;
    }
    if (integerOnly && !Number.isInteger(val)) {
      errors.push(`Field "${key}" must be an integer.`);
    }
    if (val < min || val > max) {
      errors.push(`Field "${key}" (${val}) must be between ${min} and ${max}.`);
    }
    return val;
  };

  if (obj.execution_mode !== 'PAPER' && obj.execution_mode !== 'LIVE') {
    errors.push('Field "execution_mode" must be "PAPER" or "LIVE".');
  }
  if (typeof obj.require_explicit_live_flag !== 'boolean') {
    errors.push('Field "require_explicit_live_flag" must be a boolean.');
  }

  const nSec = num('N_sec', 1, 300, true);
  num('burst_fast_sec', 1, 60, true);
  num('k_ticks', 1, 50, true);
  const maxSamples = num('burst_window_max_samples', 30, 5000, true);
  const minSamples = num('burst_min_samples', 5, 1000, true);
  if (Number.isFinite(minSamples) && Number.isFinite(maxSamples) && minSamples > maxSamples) {
    errors.push(`Field "burst_min_samples" (${minSamples}) cannot exceed "burst_window_max_samples" (${maxSamples}).`);
  }

  num('atr_period', 2, 100, true);
  num('ema_fast_period', 2, 100, true);
  num('ema_mid_period', 5, 200, true);
  num('ema_slow_period', 5, 500, true);
  num('rsi_period', 2, 50, true);
  num('ema_slope_lookback_bars', 1, 50, true);

  num('z_threshold', 0.5, 10);
  num('min_burst_atr', 0.01, 5);
  num('min_ema9_dist_atr', 0.01, 5);
  num('max_ema50_dist_atr', 0.5, 20);
  num('min_retrace_pct', 0, 1);
  num('option_spread_pct_cap', 0.05, 20);
  num('slippage_cap_pts', 0.05, 25);

  const premMin = num('option_premium_min', 0.5, 10000);
  const premMax = num('option_premium_max', 1, 50000);
  if (Number.isFinite(premMin) && Number.isFinite(premMax) && premMin >= premMax) {
    errors.push(`Field "option_premium_min" (${premMin}) must be strictly less than "option_premium_max" (${premMax}).`);
  }

  num('india_vix_cap', 5, 100);

  const winStart = parseIstTimeToMinutes(obj.entry_window_start_ist as string);
  const winEnd = parseIstTimeToMinutes(obj.entry_window_end_ist as string);
  const sqOff = parseIstTimeToMinutes(obj.square_off_time_ist as string);
  if (winStart === null) errors.push('Field "entry_window_start_ist" must be valid "HH:MM" (24h IST).');
  if (winEnd === null) errors.push('Field "entry_window_end_ist" must be valid "HH:MM" (24h IST).');
  if (sqOff === null) errors.push('Field "square_off_time_ist" must be valid "HH:MM" (24h IST).');
  if (winStart !== null && winEnd !== null && winStart >= winEnd) {
    errors.push('Field "entry_window_start_ist" must be earlier than "entry_window_end_ist".');
  }
  if (winEnd !== null && sqOff !== null && sqOff < winEnd) {
    errors.push('Field "square_off_time_ist" must be at or after "entry_window_end_ist".');
  }

  const tpAtr = num('take_profit_atr', 0.02, 10);
  const slAtr = num('stop_loss_atr', 0.02, 10);
  if (Number.isFinite(tpAtr) && Number.isFinite(slAtr) && slAtr < tpAtr) {
    errors.push(`Field "stop_loss_atr" (${slAtr}) must be at least as wide as "take_profit_atr" (${tpAtr}).`);
  }
  num('min_tp_spread_ratio', 1, 20);

  const beTrigger = num('breakeven_trigger_atr', 0.01, 5);
  const beLock = num('breakeven_lock_atr', 0, 5);
  if (Number.isFinite(beTrigger) && Number.isFinite(beLock) && beLock >= beTrigger) {
    errors.push(`Field "breakeven_lock_atr" (${beLock}) must be less than "breakeven_trigger_atr" (${beTrigger}).`);
  }

  num('trailing_start_atr', 0.02, 5);
  num('trailing_distance_atr', 0.01, 5);
  num('trailing_step_atr', 0.005, 1);

  const maxHold = num('max_hold_sec', 5, 3600, true);
  const stagSec = num('stagnation_sec', 3, 3600, true);
  if (Number.isFinite(maxHold) && Number.isFinite(stagSec) && stagSec > maxHold) {
    errors.push(`Field "stagnation_sec" (${stagSec}) cannot exceed "max_hold_sec" (${maxHold}).`);
  }
  num('stagnation_min_progress_atr', 0, 2);
  num('hard_premium_stop_pct', 0, 95);
  num('limit_order_buffer_pct', 0, 5);
  num('max_orders_per_second', 1, 100, true);

  num('risk_per_trade_pct', 0.1, 10);
  num('cooldown_sec', 0, 3600);
  num('max_trades_per_day', 1, 500, true);
  num('daily_loss_limit_pct', 0.1, 25);
  num('consecutive_loss_pause_count', 1, 50, true);
  num('consecutive_loss_pause_minutes', 0, 240);
  num('max_open_positions', 1, 10, true);
  num('cost_gate_min_profit_multiple', 0, 20);
  num('max_feed_interval_ms', 100, 10000, true);

  if (obj.strike_selection !== 'ATM' && obj.strike_selection !== 'ITM_1') {
    errors.push('Field "strike_selection" must be "ATM" or "ITM_1".');
  }
  if (obj.expiry_selection !== 'WEEKLY' && obj.expiry_selection !== 'MONTHLY') {
    errors.push('Field "expiry_selection" must be "WEEKLY" or "MONTHLY".');
  }

  const charges = obj.charges as Record<string, unknown> | undefined;
  if (!charges || typeof charges !== 'object' || Array.isArray(charges)) {
    errors.push('Field "charges" must be an object with brokerage and statutory fee rates.');
  } else {
    const chargeKeys: (keyof OptionChargeRatesConfig)[] = [
      'brokeragePerOrderInr',
      'sttSellRate',
      'exchangeTxnRate',
      'sebiTurnoverRate',
      'stampDutyBuyRate',
      'gstRate',
    ];
    for (const ck of chargeKeys) {
      const val = charges[ck];
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        errors.push(`Field "charges.${ck}" must be a non-negative finite number.`);
      }
    }
  }

  void nSec;

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    config: raw as ExhaustionReversionConfig,
  };
}

/**
 * Computes configurable round-trip statutory + brokerage charges in INR for buying and selling options.
 */
export function calculateConfigurableOptionCharges(
  entryPrice: number,
  exitPrice: number,
  quantity: number,
  rates: OptionChargeRatesConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG.charges
): {
  brokerage: number;
  stt: number;
  exchangeTxn: number;
  sebiFees: number;
  stampDuty: number;
  gst: number;
  totalCharges: number;
} {
  const buyTurnover = Math.max(0, entryPrice) * Math.max(0, quantity);
  const sellTurnover = Math.max(0, exitPrice) * Math.max(0, quantity);
  const totalTurnover = buyTurnover + sellTurnover;

  // Brokerage charged on entry BUY leg + exit SELL leg
  const brokerage = Number((rates.brokeragePerOrderInr * 2).toFixed(2));
  const stt = Number((sellTurnover * rates.sttSellRate).toFixed(2));
  const exchangeTxn = Number((totalTurnover * rates.exchangeTxnRate).toFixed(2));
  const sebiFees = Number((totalTurnover * rates.sebiTurnoverRate).toFixed(2));
  const stampDuty = Number((buyTurnover * rates.stampDutyBuyRate).toFixed(2));
  const gst = Number(((brokerage + exchangeTxn + sebiFees) * rates.gstRate).toFixed(2));
  const totalCharges = Number((brokerage + stt + exchangeTxn + sebiFees + stampDuty + gst).toFixed(2));

  return {
    brokerage,
    stt,
    exchangeTxn,
    sebiFees,
    stampDuty,
    gst,
    totalCharges,
  };
}
