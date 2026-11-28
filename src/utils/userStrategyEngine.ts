/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IndianIndexSymbol, IndianOptionType } from '../types/index.ts';
import {
  ExhaustionIndicatorEngine,
  type CausalIndicatorSnapshot,
} from './exhaustionIndicatorEngine.ts';
import {
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  parseIstTimeToMinutes,
  validateExhaustionReversionConfig,
  type ExhaustionReversionConfig,
} from './exhaustionReversionConfig.ts';

export type ConditionIndicator =
  | 'RSI'
  | 'PRICE_VS_VWAP'
  | 'EMA9_VS_VWAP'
  | 'PRICE_VS_EMA9'
  | 'PCR'
  | 'VOLUME_RATIO'
  | 'SPOT_DELTA_PTS'
  | 'OI_IMBALANCE'
  | 'INDIA_VIX'
  | 'MOVE_N_SEC'
  | 'BURST_Z'
  | 'ABS_BURST_Z'
  | 'MINIMUM_BURST_MOVE'
  | 'BURST_SAMPLE_COUNT'
  | 'TICK_BUFFER_COUNT'
  | 'ATR_1M'
  | 'BURST_ATR'
  | 'EMA9_DIST_ATR'
  | 'EMA25_ABS_DIST_ATR'
  | 'EMA50_DIST_ATR'
  | 'EMA50_ABS_DIST_ATR'
  | 'EMA50_SLOPE_ATR'
  | 'RETRACE_PCT'
  | 'LAST_K_TICKS_DIR'
  | 'RECENT_TICK_MOVE'
  | 'OPTION_SPREAD_PCT'
  | 'MAX_SPREAD_POINTS'
  | 'OPTION_PREMIUM'
  | 'TIME_OF_DAY'
  | 'OPTION_DEPTH_LOTS'
  | 'OPTION_DELTA'
  | 'MINUTES_TO_EXPIRY'
  | 'IS_EXPIRY_DAY'
  | 'RV_RATIO'
  | 'TICK_AGE_MS'
  | 'SPOT_OPTION_LAG_MS'
  | 'EVENT_BLACKOUT'
  | 'OPTION_IV_PERCENTILE'
  | 'TP_OVER_COST';

export type ConditionOperator = '>' | '>=' | '<' | '<=' | '==' | '!=' | 'BETWEEN' | 'CROSS_ABOVE' | 'CROSS_BELOW';

export type ConditionCategory =
  | 'Burst & Z-Score'
  | 'EMA Stretch & Trend'
  | 'Reversal & Micro-Ticks'
  | 'Volatility & ATR'
  | 'Momentum & VWAP'
  | 'Option Microstructure'
  | 'Greeks & Cost Gate'
  | 'Order Flow & Regime'
  | 'Session & Feed Health';

export interface StrategyConditionMetadata {
  value: ConditionIndicator;
  label: string;
  category: ConditionCategory;
  formula: string;
  unit: string;
  lookback: string;
  timeframe: string;
  valueType: 'number' | 'boolean';
  defaultOperator: ConditionOperator;
  defaultValue: number;
  defaultValueMax?: number;
}

export const STRATEGY_CONDITION_CATALOG: StrategyConditionMetadata[] = [
  // 1. Burst & Z-Score
  { value: 'BURST_Z', label: 'Burst Z-Score (Signed)', category: 'Burst & Z-Score', formula: '(move_N_sec - mean) / std', unit: 'σ', lookback: '240 x N-sec windows', timeframe: 'N-sec causal', valueType: 'number', defaultOperator: '<=', defaultValue: -2.4 },
  { value: 'ABS_BURST_Z', label: 'Abs Burst Z-Score (|burst_z|)', category: 'Burst & Z-Score', formula: 'abs((move_N_sec - mean) / std)', unit: 'σ', lookback: '240 x N-sec windows', timeframe: 'N-sec causal', valueType: 'number', defaultOperator: '>=', defaultValue: 2.4 },
  { value: 'MOVE_N_SEC', label: 'Burst Move N-Sec (Points)', category: 'Burst & Z-Score', formula: 'spot(t) - spot(t - N_sec)', unit: 'pts', lookback: 'N_sec (default 10s)', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '<=', defaultValue: -15 },
  { value: 'MINIMUM_BURST_MOVE', label: 'Minimum Burst Move (|Move|)', category: 'Burst & Z-Score', formula: 'abs(spot(t) - spot(t - N_sec))', unit: 'pts', lookback: 'N_sec burst window', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '>=', defaultValue: 8.0 },
  { value: 'BURST_ATR', label: 'Burst Move / ATR_1m', category: 'Burst & Z-Score', formula: 'abs(move_N_sec) / atr_1m', unit: 'x ATR', lookback: 'N_sec / 14m', timeframe: 'Tick + M1', valueType: 'number', defaultOperator: '>=', defaultValue: 0.1 },
  { value: 'BURST_SAMPLE_COUNT', label: 'Burst Sample Count', category: 'Burst & Z-Score', formula: 'count(completed N-sec windows)', unit: 'samples', lookback: 'Rolling 240 max', timeframe: 'Session', valueType: 'number', defaultOperator: '>=', defaultValue: 30 },

  // 2. EMA Stretch & Trend
  { value: 'EMA9_DIST_ATR', label: 'EMA9 Distance / ATR (Signed)', category: 'EMA Stretch & Trend', formula: '(spot - EMA9) / atr_1m', unit: 'x ATR', lookback: '9 x M1 bars', timeframe: 'Live M1', valueType: 'number', defaultOperator: '<=', defaultValue: -0.1 },
  { value: 'EMA25_ABS_DIST_ATR', label: 'EMA25 |Dist| / ATR', category: 'EMA Stretch & Trend', formula: 'abs(spot - EMA25) / atr_1m', unit: 'x ATR', lookback: '25 x M1 bars', timeframe: 'Live M1', valueType: 'number', defaultOperator: '>=', defaultValue: 0.15 },
  { value: 'EMA50_DIST_ATR', label: 'EMA50 Distance / ATR (Signed)', category: 'EMA Stretch & Trend', formula: '(spot - EMA50) / atr_1m', unit: 'x ATR', lookback: '50 x M1 bars', timeframe: 'Live M1', valueType: 'number', defaultOperator: '>=', defaultValue: -4.5 },
  { value: 'EMA50_ABS_DIST_ATR', label: 'EMA50 |Dist| / ATR', category: 'EMA Stretch & Trend', formula: 'abs(spot - EMA50) / atr_1m', unit: 'x ATR', lookback: '50 x M1 bars', timeframe: 'Live M1', valueType: 'number', defaultOperator: '<=', defaultValue: 4.5 },
  { value: 'EMA50_SLOPE_ATR', label: 'EMA50 Slope / ATR', category: 'EMA Stretch & Trend', formula: '(EMA50[0] - EMA50[5]) / atr_1m', unit: 'x ATR', lookback: '5 completed M1 bars', timeframe: 'M1', valueType: 'number', defaultOperator: '>=', defaultValue: -0.25 },
  { value: 'PRICE_VS_EMA9', label: 'Spot minus 9-EMA (Points)', category: 'EMA Stretch & Trend', formula: 'spot - EMA9', unit: 'pts', lookback: '9 x M1 bars', timeframe: 'Live M1', valueType: 'number', defaultOperator: '>', defaultValue: 0 },

  // 3. Reversal & Micro-Ticks
  { value: 'RETRACE_PCT', label: 'Micro Retrace % of Burst', category: 'Reversal & Micro-Ticks', formula: 'max(0, -sign(move_N) * k_tick_move) / abs(move_N)', unit: 'ratio (0..1)', lookback: 'k_ticks (default 3)', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '>=', defaultValue: 0.05 },
  { value: 'LAST_K_TICKS_DIR', label: 'Last k-Ticks Direction (-1/0/+1)', category: 'Reversal & Micro-Ticks', formula: 'sign(spot[0] - spot[-k])', unit: 'dir', lookback: 'k_ticks (default 3)', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '==', defaultValue: 1 },
  { value: 'RECENT_TICK_MOVE', label: 'Recent k-Tick Move (Points)', category: 'Reversal & Micro-Ticks', formula: 'spot[0] - spot[-k]', unit: 'pts', lookback: 'k_ticks (default 3)', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '>=', defaultValue: 1.5 },
  { value: 'TICK_BUFFER_COUNT', label: 'Causal Tick Buffer Count', category: 'Reversal & Micro-Ticks', formula: 'len(tickBuffer)', unit: 'ticks', lookback: 'Up to 320s', timeframe: 'Tick stream', valueType: 'number', defaultOperator: '>=', defaultValue: 30 },

  // 4. Volatility & ATR
  { value: 'ATR_1M', label: '1m Wilder ATR(14)', category: 'Volatility & ATR', formula: 'WilderATR(14, M1 + forming TR)', unit: 'pts', lookback: '14 completed + live bar', timeframe: 'M1', valueType: 'number', defaultOperator: '>=', defaultValue: 6.0 },
  { value: 'RV_RATIO', label: 'Realized Vol Ratio (10s / 300s)', category: 'Volatility & ATR', formula: 'RMS_10s / RMS_300s', unit: 'x', lookback: '10s vs 300s', timeframe: 'Tick causal', valueType: 'number', defaultOperator: '<=', defaultValue: 2.5 },
  { value: 'INDIA_VIX', label: 'India VIX Level', category: 'Volatility & ATR', formula: 'live India VIX quote', unit: 'idx', lookback: 'Spot', timeframe: 'Live', valueType: 'number', defaultOperator: '<', defaultValue: 22 },

  // 5. Momentum & VWAP
  { value: 'RSI', label: 'Wilder RSI(14) M1', category: 'Momentum & VWAP', formula: '100 - 100 / (1 + AvgGain/AvgLoss)', unit: '0..100', lookback: '14 x M1 bars', timeframe: 'M1', valueType: 'number', defaultOperator: '<=', defaultValue: 35 },
  { value: 'PRICE_VS_VWAP', label: 'Spot minus VWAP (Points)', category: 'Momentum & VWAP', formula: 'spot - VWAP', unit: 'pts', lookback: 'Session VWAP', timeframe: 'Intraday', valueType: 'number', defaultOperator: '>', defaultValue: 0 },
  { value: 'EMA9_VS_VWAP', label: 'EMA9 minus VWAP (Points)', category: 'Momentum & VWAP', formula: 'EMA9 - VWAP', unit: 'pts', lookback: '9m EMA vs VWAP', timeframe: 'Intraday', valueType: 'number', defaultOperator: '>', defaultValue: 0 },
  { value: 'SPOT_DELTA_PTS', label: 'Spot Change vs Reference (Points)', category: 'Momentum & VWAP', formula: 'spot - ref_spot', unit: 'pts', lookback: 'Session ref', timeframe: 'Intraday', valueType: 'number', defaultOperator: '>=', defaultValue: 5 },

  // 6. Option Microstructure
  { value: 'OPTION_SPREAD_PCT', label: 'Option Bid-Ask Spread %', category: 'Option Microstructure', formula: '((ask - bid) / mid) * 100', unit: '%', lookback: 'L1 Quote', timeframe: 'Tick', valueType: 'number', defaultOperator: '<=', defaultValue: 1.0 },
  { value: 'MAX_SPREAD_POINTS', label: 'Option Bid-Ask Spread (Points)', category: 'Option Microstructure', formula: 'ask - bid', unit: 'pts', lookback: 'L1 Quote', timeframe: 'Tick', valueType: 'number', defaultOperator: '<=', defaultValue: 2.0 },
  { value: 'OPTION_PREMIUM', label: 'Option Contract LTP (₹)', category: 'Option Microstructure', formula: 'quote.ltp', unit: '₹', lookback: 'L1 Quote', timeframe: 'Tick', valueType: 'number', defaultOperator: 'BETWEEN', defaultValue: 20, defaultValueMax: 450 },
  { value: 'OPTION_DEPTH_LOTS', label: 'Option L1 Depth (Lot Multiples)', category: 'Option Microstructure', formula: 'min(bidQty, askQty) / lotSize', unit: 'x lots', lookback: 'L1 Book', timeframe: 'Tick', valueType: 'number', defaultOperator: '>=', defaultValue: 3 },

  // 7. Greeks & Cost Gate
  { value: 'OPTION_DELTA', label: 'Option |Delta|', category: 'Greeks & Cost Gate', formula: 'abs(option.delta)', unit: '0..1', lookback: 'Live Greeks', timeframe: 'Tick', valueType: 'number', defaultOperator: 'BETWEEN', defaultValue: 0.4, defaultValueMax: 0.6 },
  { value: 'OPTION_IV_PERCENTILE', label: 'Option IV Percentile Rank', category: 'Greeks & Cost Gate', formula: 'causal percentile rank(IV)', unit: '%', lookback: 'Rolling IV >= 30', timeframe: 'Intraday', valueType: 'number', defaultOperator: '<=', defaultValue: 80 },
  { value: 'TP_OVER_COST', label: 'Expected TP / Statutory+Spread Cost', category: 'Greeks & Cost Gate', formula: 'estTP / (charges/qty + spread)', unit: 'x', lookback: 'Current quote', timeframe: 'Tick', valueType: 'number', defaultOperator: '>=', defaultValue: 3 },

  // 8. Order Flow & Regime
  { value: 'PCR', label: 'Put-Call OI Ratio (PCR)', category: 'Order Flow & Regime', formula: 'totalPeOI / totalCeOI', unit: 'ratio', lookback: 'Option Chain', timeframe: 'Chain', valueType: 'number', defaultOperator: '>=', defaultValue: 1.05 },
  { value: 'OI_IMBALANCE', label: 'OI Imbalance Ratio', category: 'Order Flow & Regime', formula: 'PE_OI / CE_OI', unit: 'ratio', lookback: 'Option Chain', timeframe: 'Chain', valueType: 'number', defaultOperator: '>=', defaultValue: 1.02 },
  { value: 'VOLUME_RATIO', label: 'Volume Surge Ratio', category: 'Order Flow & Regime', formula: 'vol_now / avg_vol', unit: 'x', lookback: '20 bars', timeframe: 'M1', valueType: 'number', defaultOperator: '>=', defaultValue: 1.5 },

  // 9. Session & Feed Health
  { value: 'TIME_OF_DAY', label: 'IST Time of Day (Minutes)', category: 'Session & Feed Health', formula: 'IST_HH * 60 + IST_MM', unit: 'min IST', lookback: 'Clock', timeframe: 'Session', valueType: 'number', defaultOperator: 'BETWEEN', defaultValue: 560, defaultValueMax: 900 },
  { value: 'MINUTES_TO_EXPIRY', label: 'Minutes To Contract Expiry', category: 'Session & Feed Health', formula: 'trading minutes until 15:30 expiry', unit: 'min', lookback: 'Calendar', timeframe: 'Session', valueType: 'number', defaultOperator: '>=', defaultValue: 60 },
  { value: 'IS_EXPIRY_DAY', label: 'Is Expiry Day (0/1)', category: 'Session & Feed Health', formula: '1 if expiry weekday else 0', unit: 'bool', lookback: 'Calendar', timeframe: 'Daily', valueType: 'boolean', defaultOperator: '==', defaultValue: 0 },
  { value: 'TICK_AGE_MS', label: 'Spot Tick Age / Inter-Tick Gap', category: 'Session & Feed Health', formula: 't_now - t_prev_tick', unit: 'ms', lookback: 'Stream', timeframe: 'Tick', valueType: 'number', defaultOperator: '<=', defaultValue: 1000 },
  { value: 'SPOT_OPTION_LAG_MS', label: 'Spot vs Option Quote Lag', category: 'Session & Feed Health', formula: 'abs(ts_spot - ts_option)', unit: 'ms', lookback: 'Stream', timeframe: 'Tick', valueType: 'number', defaultOperator: '<=', defaultValue: 1000 },
  { value: 'EVENT_BLACKOUT', label: 'Macro Event Blackout (0/1)', category: 'Session & Feed Health', formula: '1 if event window active else 0', unit: 'bool', lookback: 'Calendar', timeframe: 'Event', valueType: 'boolean', defaultOperator: '==', defaultValue: 0 },
];

export const STRATEGY_CONDITION_METADATA_MAP = new Map<ConditionIndicator, StrategyConditionMetadata>(
  STRATEGY_CONDITION_CATALOG.map((m) => [m.value, m])
);

export interface StrategyConditionRule {
  id: string;
  indicator: ConditionIndicator;
  operator: ConditionOperator;
  value: number;
  /** Optional upper bound when operator === 'BETWEEN' (inclusive [value, valueMax]) */
  valueMax?: number;
  side: 'CE' | 'PE' | 'BOTH';
  label: string;
  /** Optional enable toggle; defaults to true when omitted so existing rules work seamlessly */
  enabled?: boolean;
}

export interface CompiledStrategySpec {
  id: string;
  name: string;
  engineUsed: string;
  usedAi: boolean;
  inputKind: 'code' | 'conditions' | 'prompt';
  targetAsset: string;
  marketScope?: 'ALL_MARKETS' | 'SINGLE_ASSET';
  indexSymbol: IndianIndexSymbol;
  directionalMode: 'AUTO_DUAL' | 'CE_ONLY' | 'PE_ONLY';
  timeframe: string;
  ceConditions: StrategyConditionRule[];
  peConditions: StrategyConditionRule[];
  allConfiguredRules?: StrategyConditionRule[];
  exhaustionConfig?: ExhaustionReversionConfig;
  parameters: {
    targetPts: number;
    slPts: number;
    trailingStopPts: number;
    riskPercent: number;
    atrPeriod: number;
    atrSlMultiplier: number;
    atrTpMultiplier: number;
    maxOpenPositions: number;
    cooldownSeconds: number;
    bracketsConfiguredInScalper?: boolean;
  };
  sourceCode: string;
}

export interface SafetyValidationReport {
  safeToTrade: boolean;
  riskRating: 'SAFE' | 'CAUTION' | 'BLOCKED';
  blockers: string[];
  warnings: string[];
  passedChecks: string[];
}

export interface SimulatedConditionTrade {
  tradeNo: number;
  side: IndianOptionType;
  triggerReason: string;
  pnlPts: number;
  outcome: 'TP' | 'SL' | 'TRAIL';
}

export interface StrategyOptimizationResult {
  compiled: CompiledStrategySpec;
  safety: SafetyValidationReport;
  metrics: {
    winRate: number;
    profitFactor: number;
    sharpeRatio: number;
    maxDrawdown: number;
    expectancyPts: number;
    totalTrades: number;
    expectedReturn: string;
  };
  rules: {
    entry: string[];
    exit: string[];
    filters: string[];
    rebalancing: string[];
  };
  optimizedCode: string;
  optimizationNote: string;
  simulationTrace: SimulatedConditionTrade[];
}

export interface MarketTelemetrySnapshot {
  spotPrice: number;
  referenceSpot: number;
  vwap?: number | null;
  ema9?: number | null;
  rsi14?: number | null;
  volumeRatio?: number | null;
  pcr?: number | null;
  oiRatio?: number | null;
  indiaVix?: number | null;
  lotSize?: number;
  lots?: number;
  targetPts?: number;
  /** Optional full causal indicator snapshot for tick-level exhaustion reversion rules */
  causal?: CausalIndicatorSnapshot | null;
}

export type ConditionCheckStatus = 'PASS' | 'FAIL' | 'WARMING_UP' | 'STALE' | 'UNAVAILABLE' | 'DISABLED';

export interface CompiledRuleEvaluationResult {
  matchedSide: 'BUY_CE' | 'BUY_PE' | 'HOLD';
  confidence: number;
  ceMatches: number;
  ceTotal: number;
  peMatches: number;
  peTotal: number;
  reasons: string[];
  /** Task 7: First failing condition + actual value for each side so filter blocks are transparent */
  firstCeFailure?: { label: string; indicator: ConditionIndicator; actual: string } | null;
  firstPeFailure?: { label: string; indicator: ConditionIndicator; actual: string } | null;
  conditionChecks: {
    label: string;
    side: 'CE' | 'PE' | 'BOTH';
    passed: boolean;
    actual: string;
    status?: ConditionCheckStatus;
  }[];
}

/**
 * Generates the Task 2 Default Condition Sets (editable presets) from an ExhaustionReversionConfig.
 * Includes the 10 mandatory CE rows, 10 mirrored PE rows, and 4 optional disabled rows.
 */
export function buildExhaustionReversionPresetRules(
  config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG
): StrategyConditionRule[] {
  const startMin = parseIstTimeToMinutes(config.entry_window_start_ist) ?? 560;
  const endMin = parseIstTimeToMinutes(config.entry_window_end_ist) ?? 900;

  return [
    // --- BUY_CE (fade a drop): 10 mandatory rows ---
    { id: 'ex-ce-1', side: 'CE', indicator: 'BURST_Z', operator: '<=', value: -Math.abs(config.z_threshold), label: `burst_z <= -${Math.abs(config.z_threshold)}`, enabled: true },
    { id: 'ex-ce-2', side: 'CE', indicator: 'BURST_ATR', operator: '>=', value: config.min_burst_atr, label: `burst_atr >= ${config.min_burst_atr}`, enabled: true },
    { id: 'ex-ce-3', side: 'CE', indicator: 'EMA9_DIST_ATR', operator: '<=', value: -Math.abs(config.min_ema9_dist_atr), label: `ema9_dist_atr <= -${Math.abs(config.min_ema9_dist_atr)}`, enabled: true },
    { id: 'ex-ce-4', side: 'CE', indicator: 'RETRACE_PCT', operator: '>=', value: config.min_retrace_pct, label: `retrace_pct >= ${config.min_retrace_pct}`, enabled: true },
    { id: 'ex-ce-5', side: 'CE', indicator: 'LAST_K_TICKS_DIR', operator: '==', value: 1, label: 'last_k_ticks_dir == +1', enabled: true },
    { id: 'ex-ce-6', side: 'CE', indicator: 'EMA50_DIST_ATR', operator: '>=', value: -Math.abs(config.max_ema50_dist_atr), label: `ema50_dist_atr >= -${Math.abs(config.max_ema50_dist_atr)}`, enabled: true },
    { id: 'ex-ce-7', side: 'CE', indicator: 'OPTION_SPREAD_PCT', operator: '<=', value: config.option_spread_pct_cap, label: `option_spread_pct <= ${config.option_spread_pct_cap}%`, enabled: true },
    { id: 'ex-ce-8', side: 'CE', indicator: 'OPTION_PREMIUM', operator: 'BETWEEN', value: config.option_premium_min, valueMax: config.option_premium_max, label: `option_premium BETWEEN ${config.option_premium_min}..${config.option_premium_max}`, enabled: true },
    { id: 'ex-ce-9', side: 'CE', indicator: 'INDIA_VIX', operator: '<', value: config.india_vix_cap, label: `India VIX < ${config.india_vix_cap}`, enabled: true },
    { id: 'ex-ce-10', side: 'CE', indicator: 'TIME_OF_DAY', operator: 'BETWEEN', value: startMin, valueMax: endMin, label: `time_of_day BETWEEN ${startMin}..${endMin} (${config.entry_window_start_ist}-${config.entry_window_end_ist} IST)`, enabled: true },

    // --- BUY_PE (fade a spike): exact mirror ---
    { id: 'ex-pe-1', side: 'PE', indicator: 'BURST_Z', operator: '>=', value: Math.abs(config.z_threshold), label: `burst_z >= +${Math.abs(config.z_threshold)}`, enabled: true },
    { id: 'ex-pe-2', side: 'PE', indicator: 'BURST_ATR', operator: '>=', value: config.min_burst_atr, label: `burst_atr >= ${config.min_burst_atr}`, enabled: true },
    { id: 'ex-pe-3', side: 'PE', indicator: 'EMA9_DIST_ATR', operator: '>=', value: Math.abs(config.min_ema9_dist_atr), label: `ema9_dist_atr >= +${Math.abs(config.min_ema9_dist_atr)}`, enabled: true },
    { id: 'ex-pe-4', side: 'PE', indicator: 'RETRACE_PCT', operator: '>=', value: config.min_retrace_pct, label: `retrace_pct >= ${config.min_retrace_pct}`, enabled: true },
    { id: 'ex-pe-5', side: 'PE', indicator: 'LAST_K_TICKS_DIR', operator: '==', value: -1, label: 'last_k_ticks_dir == -1', enabled: true },
    { id: 'ex-pe-6', side: 'PE', indicator: 'EMA50_DIST_ATR', operator: '<=', value: Math.abs(config.max_ema50_dist_atr), label: `ema50_dist_atr <= +${Math.abs(config.max_ema50_dist_atr)}`, enabled: true },
    { id: 'ex-pe-7', side: 'PE', indicator: 'OPTION_SPREAD_PCT', operator: '<=', value: config.option_spread_pct_cap, label: `option_spread_pct <= ${config.option_spread_pct_cap}%`, enabled: true },
    { id: 'ex-pe-8', side: 'PE', indicator: 'OPTION_PREMIUM', operator: 'BETWEEN', value: config.option_premium_min, valueMax: config.option_premium_max, label: `option_premium BETWEEN ${config.option_premium_min}..${config.option_premium_max}`, enabled: true },
    { id: 'ex-pe-9', side: 'PE', indicator: 'INDIA_VIX', operator: '<', value: config.india_vix_cap, label: `India VIX < ${config.india_vix_cap}`, enabled: true },
    { id: 'ex-pe-10', side: 'PE', indicator: 'TIME_OF_DAY', operator: 'BETWEEN', value: startMin, valueMax: endMin, label: `time_of_day BETWEEN ${startMin}..${endMin} (${config.entry_window_start_ist}-${config.entry_window_end_ist} IST)`, enabled: true },

    // --- Optional filter rows (disabled by default; toggleable in Condition Builder) ---
    { id: 'ex-opt-1', side: 'CE', indicator: 'EMA50_SLOPE_ATR', operator: '>=', value: -0.25, label: 'Optional: ema50_slope_atr >= -0.25 (avoid crash knife)', enabled: false },
    { id: 'ex-opt-2', side: 'PE', indicator: 'EMA50_SLOPE_ATR', operator: '<=', value: 0.25, label: 'Optional: ema50_slope_atr <= +0.25 (avoid rally melt-up)', enabled: false },
    { id: 'ex-opt-3', side: 'CE', indicator: 'OI_IMBALANCE', operator: '>=', value: 1.02, label: 'Optional: OI PCR >= 1.02', enabled: false },
    { id: 'ex-opt-4', side: 'PE', indicator: 'OI_IMBALANCE', operator: '<=', value: 0.98, label: 'Optional: OI PCR <= 0.98', enabled: false },
    { id: 'ex-opt-5', side: 'CE', indicator: 'RSI', operator: '<', value: 30, label: 'Optional: RSI(14) < 30', enabled: false },
    { id: 'ex-opt-6', side: 'PE', indicator: 'RSI', operator: '>', value: 70, label: 'Optional: RSI(14) > 70', enabled: false },
    { id: 'ex-opt-7', side: 'CE', indicator: 'PRICE_VS_VWAP', operator: '<', value: 0, label: 'Optional: Spot - VWAP < 0 (stretched below VWAP)', enabled: false },
    { id: 'ex-opt-8', side: 'PE', indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, label: 'Optional: Spot - VWAP > 0 (stretched above VWAP)', enabled: false },
    { id: 'ex-opt-9', side: 'BOTH', indicator: 'OPTION_DEPTH_LOTS', operator: '>=', value: 3, label: 'Optional: option_bid_qty & ask_qty >= 3x lot size', enabled: false },
    { id: 'ex-opt-10', side: 'BOTH', indicator: 'OPTION_DELTA', operator: 'BETWEEN', value: 0.4, valueMax: 0.6, label: 'Optional: option_delta BETWEEN 0.40..0.60', enabled: false },
    { id: 'ex-opt-11', side: 'BOTH', indicator: 'MINUTES_TO_EXPIRY', operator: '>=', value: 60, label: 'Optional: minutes_to_expiry >= 60', enabled: false },
    { id: 'ex-opt-12', side: 'BOTH', indicator: 'RV_RATIO', operator: '<=', value: 2.5, label: 'Optional: rv_ratio (10s/300s) <= 2.5', enabled: false },
    { id: 'ex-opt-13', side: 'BOTH', indicator: 'TICK_AGE_MS', operator: '<=', value: 1000, label: 'Optional: tick_age_ms <= 1000', enabled: false },
    { id: 'ex-opt-14', side: 'BOTH', indicator: 'SPOT_OPTION_LAG_MS', operator: '<=', value: 1000, label: 'Optional: spot_option_lag_ms <= 1000', enabled: false },
    { id: 'ex-opt-15', side: 'BOTH', indicator: 'EVENT_BLACKOUT', operator: '==', value: 0, label: 'Optional: event_blackout == 0', enabled: false },
    { id: 'ex-opt-16', side: 'BOTH', indicator: 'OPTION_IV_PERCENTILE', operator: '<=', value: 80, label: 'Optional: option_iv_percentile <= 80', enabled: false },
    { id: 'ex-opt-17', side: 'BOTH', indicator: 'TP_OVER_COST', operator: '>=', value: 3, label: 'Optional: tp_over_cost >= 3', enabled: false },
    { id: 'ex-opt-18', side: 'BOTH', indicator: 'IS_EXPIRY_DAY', operator: '==', value: 0, label: 'Optional: is_expiry_day == 0 (avoid expiry day)', enabled: false },
  ];
}

/**
 * Generates the ZETA ULTRA SCALPER V3 — MEAN REVERSION ruleset.
 * Combines core exhaustion Z-score, minimum 2s/N-sec burst move, sample & tick warmup gates,
 * EMA25/EMA50 ATR distance corridor, tick reversal direction, spread point cap, and VIX/session bounds.
 */
export function buildZetaUltraScalperV3PresetRules(
  config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG
): StrategyConditionRule[] {
  const startMin = parseIstTimeToMinutes(config.entry_window_start_ist) ?? 560;
  const endMin = parseIstTimeToMinutes(config.entry_window_end_ist) ?? 900;
  const maxSpreadPts = Number.isFinite(config.slippage_cap_pts) ? config.slippage_cap_pts : 2.0;

  return [
    // Shared stream warmup & microstructure gates
    { id: 'zeta-both-1', side: 'BOTH', indicator: 'ABS_BURST_Z', operator: '>=', value: Math.abs(config.z_threshold), label: `abs_burst_z >= ${Math.abs(config.z_threshold)}`, enabled: true },
    { id: 'zeta-both-2', side: 'BOTH', indicator: 'MINIMUM_BURST_MOVE', operator: '>=', value: 8.0, label: 'minimum_burst_move >= 8.0 pts', enabled: true },
    { id: 'zeta-both-3', side: 'BOTH', indicator: 'BURST_SAMPLE_COUNT', operator: '>=', value: config.burst_min_samples, label: `burst_sample_count >= ${config.burst_min_samples}`, enabled: true },
    { id: 'zeta-both-4', side: 'BOTH', indicator: 'TICK_BUFFER_COUNT', operator: '>=', value: Math.max(10, config.k_ticks + 5), label: `tick_buffer_count >= ${Math.max(10, config.k_ticks + 5)}`, enabled: true },
    { id: 'zeta-both-5', side: 'BOTH', indicator: 'EMA25_ABS_DIST_ATR', operator: '<=', value: 3.5, label: 'ema25_abs_dist_atr <= 3.50', enabled: true },
    { id: 'zeta-both-6', side: 'BOTH', indicator: 'EMA50_ABS_DIST_ATR', operator: '<=', value: Math.abs(config.max_ema50_dist_atr), label: `ema50_abs_dist_atr <= ${Math.abs(config.max_ema50_dist_atr)}`, enabled: true },
    { id: 'zeta-both-7', side: 'BOTH', indicator: 'MAX_SPREAD_POINTS', operator: '<=', value: maxSpreadPts, label: `max_spread_points <= ${maxSpreadPts} pts`, enabled: true },
    { id: 'zeta-both-8', side: 'BOTH', indicator: 'OPTION_SPREAD_PCT', operator: '<=', value: config.option_spread_pct_cap, label: `option_spread_pct <= ${config.option_spread_pct_cap}%`, enabled: true },
    { id: 'zeta-both-9', side: 'BOTH', indicator: 'OPTION_PREMIUM', operator: 'BETWEEN', value: config.option_premium_min, valueMax: config.option_premium_max, label: `option_premium BETWEEN ${config.option_premium_min}..${config.option_premium_max}`, enabled: true },
    { id: 'zeta-both-10', side: 'BOTH', indicator: 'INDIA_VIX', operator: '<', value: config.india_vix_cap, label: `India VIX < ${config.india_vix_cap}`, enabled: true },
    { id: 'zeta-both-11', side: 'BOTH', indicator: 'TIME_OF_DAY', operator: 'BETWEEN', value: startMin, valueMax: endMin, label: `time_of_day BETWEEN ${startMin}..${endMin} (${config.entry_window_start_ist}-${config.entry_window_end_ist} IST)`, enabled: true },

    // CE Side (fade sharp drop -> bullish snapback)
    { id: 'zeta-ce-1', side: 'CE', indicator: 'BURST_Z', operator: '<=', value: -Math.abs(config.z_threshold), label: `burst_z <= -${Math.abs(config.z_threshold)}`, enabled: true },
    { id: 'zeta-ce-2', side: 'CE', indicator: 'EMA9_DIST_ATR', operator: '<=', value: -Math.abs(config.min_ema9_dist_atr), label: `ema9_dist_atr <= -${Math.abs(config.min_ema9_dist_atr)}`, enabled: true },
    { id: 'zeta-ce-3', side: 'CE', indicator: 'RETRACE_PCT', operator: '>=', value: config.min_retrace_pct, label: `retrace_pct >= ${config.min_retrace_pct}`, enabled: true },
    { id: 'zeta-ce-4', side: 'CE', indicator: 'LAST_K_TICKS_DIR', operator: '==', value: 1, label: 'last_k_ticks_dir == +1', enabled: true },
    { id: 'zeta-ce-5', side: 'CE', indicator: 'RECENT_TICK_MOVE', operator: '>', value: 0, label: 'recent_tick_move > 0 pts', enabled: true },

    // PE Side (fade sharp spike -> bearish pullback)
    { id: 'zeta-pe-1', side: 'PE', indicator: 'BURST_Z', operator: '>=', value: Math.abs(config.z_threshold), label: `burst_z >= +${Math.abs(config.z_threshold)}`, enabled: true },
    { id: 'zeta-pe-2', side: 'PE', indicator: 'EMA9_DIST_ATR', operator: '>=', value: Math.abs(config.min_ema9_dist_atr), label: `ema9_dist_atr >= +${Math.abs(config.min_ema9_dist_atr)}`, enabled: true },
    { id: 'zeta-pe-3', side: 'PE', indicator: 'RETRACE_PCT', operator: '>=', value: config.min_retrace_pct, label: `retrace_pct >= ${config.min_retrace_pct}`, enabled: true },
    { id: 'zeta-pe-4', side: 'PE', indicator: 'LAST_K_TICKS_DIR', operator: '==', value: -1, label: 'last_k_ticks_dir == -1', enabled: true },
    { id: 'zeta-pe-5', side: 'PE', indicator: 'RECENT_TICK_MOVE', operator: '<', value: 0, label: 'recent_tick_move < 0 pts', enabled: true },
  ];
}

/**
 * Generates the 8 enabled institutional liquidity, Greek, expiry, volatility, feed-latency,
 * macro blackout, IV rank, and cost-coverage guards for the Condition Builder.
 */
export function buildInstitutionalGuardRules(): StrategyConditionRule[] {
  return [
    { id: 'inst-depth', side: 'BOTH', indicator: 'OPTION_DEPTH_LOTS', operator: '>=', value: 3, label: 'option_bid_qty & ask_qty >= 3x lot size', enabled: true },
    { id: 'inst-delta', side: 'BOTH', indicator: 'OPTION_DELTA', operator: 'BETWEEN', value: 0.4, valueMax: 0.6, label: 'option_delta BETWEEN 0.40..0.60', enabled: true },
    { id: 'inst-mte', side: 'BOTH', indicator: 'MINUTES_TO_EXPIRY', operator: '>=', value: 60, label: 'minutes_to_expiry >= 60', enabled: true },
    { id: 'inst-rv', side: 'BOTH', indicator: 'RV_RATIO', operator: '<=', value: 2.5, label: 'rv_ratio (10s/300s) <= 2.5', enabled: true },
    { id: 'inst-age', side: 'BOTH', indicator: 'TICK_AGE_MS', operator: '<=', value: 1000, label: 'tick_age_ms <= 1000', enabled: true },
    { id: 'inst-lag', side: 'BOTH', indicator: 'SPOT_OPTION_LAG_MS', operator: '<=', value: 1000, label: 'spot_option_lag_ms <= 1000', enabled: true },
    { id: 'inst-blackout', side: 'BOTH', indicator: 'EVENT_BLACKOUT', operator: '==', value: 0, label: 'event_blackout == 0', enabled: true },
    { id: 'inst-ivp', side: 'BOTH', indicator: 'OPTION_IV_PERCENTILE', operator: '<=', value: 80, label: 'option_iv_percentile <= 80', enabled: true },
    { id: 'inst-tpcost', side: 'BOTH', indicator: 'TP_OVER_COST', operator: '>=', value: 3, label: 'tp_over_cost >= 3', enabled: true },
  ];
}

const DEFAULT_ASSET_BRACKETS: Record<string, { target: number; sl: number; trail: number }> = {
  NIFTY: { target: 12, sl: 5, trail: 5 },
  BANKNIFTY: { target: 28, sl: 11, trail: 12 },
  SENSEX: { target: 42, sl: 16, trail: 18 },
  FINNIFTY: { target: 10, sl: 4, trail: 4 },
  STOCK: { target: 14, sl: 6, trail: 5 },
};

export function isAllMarketsTarget(assetText: string): boolean {
  const upper = (assetText || '').trim().toUpperCase();
  return (
    upper === 'ALL_MARKETS' ||
    upper === 'ALL MARKETS' ||
    upper.startsWith('ALL MARKETS (') ||
    upper.includes('ALL_MARKETS')
  );
}

export function resolveIndianIndexSymbol(assetText: string): IndianIndexSymbol {
  const upper = (assetText || '').toUpperCase();
  if (upper.includes('BANKNIFTY') || upper.includes('BANK NIFTY')) return 'BANKNIFTY';
  if (upper.includes('SENSEX')) return 'SENSEX';
  if (upper.includes('FINNIFTY') || upper.includes('FIN NIFTY')) return 'FINNIFTY';
  return 'NIFTY';
}

function getDefaultBracketsForAsset(asset: string): { target: number; sl: number; trail: number } {
  const upper = (asset || '').toUpperCase();
  if (upper.includes('BANKNIFTY') || upper.includes('BANK NIFTY')) return DEFAULT_ASSET_BRACKETS.BANKNIFTY;
  if (upper.includes('SENSEX')) return DEFAULT_ASSET_BRACKETS.SENSEX;
  if (upper.includes('FINNIFTY') || upper.includes('FIN NIFTY')) return DEFAULT_ASSET_BRACKETS.FINNIFTY;
  if (upper.includes('NIFTY')) return DEFAULT_ASSET_BRACKETS.NIFTY;
  return DEFAULT_ASSET_BRACKETS.STOCK;
}

/**
 * Checks balanced brackets/parens and obvious broken code tokens before compilation.
 */
function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++;
  }
  return backslashes % 2 === 1;
}

function checkCodeStructuralSyntax(code: string): string[] {
  const errors: string[] = [];
  const trimmed = code.trim();
  if (!trimmed) {
    errors.push('Strategy code or condition logic is empty.');
    return errors;
  }

  // Balanced () [] {} outside string literals (including Python triple-quoted strings) and line/block comments
  const stack: { ch: string; line: number }[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const codeOnlyChars: string[] = [];
  let inSingle = false;
  let inDouble = false;
  let inTripleSingle = false;
  let inTripleDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let line = 1;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    const next = i + 1 < trimmed.length ? trimmed[i + 1] : '';
    const next3 = trimmed.slice(i, i + 3);

    if (ch === '\n') {
      line++;
      inLineComment = false;
      inSingle = false;
      inDouble = false;
      codeOnlyChars.push(ch);
      continue;
    }
    if (inLineComment) continue;

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inTripleDouble) {
      if (next3 === '"""' && !isEscaped(trimmed, i)) {
        inTripleDouble = false;
        i += 2;
      }
      continue;
    }
    if (inTripleSingle) {
      if (next3 === "'''" && !isEscaped(trimmed, i)) {
        inTripleSingle = false;
        i += 2;
      }
      continue;
    }

    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (!inSingle && !inDouble && (ch === '#' || (ch === '/' && next === '/'))) {
      inLineComment = true;
      continue;
    }
    if (!inSingle && !inDouble && next3 === '"""') {
      inTripleDouble = true;
      i += 2;
      continue;
    }
    if (!inSingle && !inDouble && next3 === "'''") {
      inTripleSingle = true;
      i += 2;
      continue;
    }
    if (ch === "'" && !inDouble && !isEscaped(trimmed, i)) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && !isEscaped(trimmed, i)) {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;

    codeOnlyChars.push(ch);

    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push({ ch, line });
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const expected = pairs[ch];
      if (stack.length === 0 || stack[stack.length - 1].ch !== expected) {
        errors.push(`Unmatched closing bracket '${ch}' at line ${line} in strategy code.`);
        break;
      }
      stack.pop();
    }
  }
  if (stack.length > 0 && errors.length === 0) {
    const unclosed = stack[stack.length - 1];
    errors.push(`Unclosed bracket '${unclosed.ch}' opened at line ${unclosed.line} in strategy code.`);
  }

  const strippedCode = codeOnlyChars.join('');

  if (/\bwhile\s*\(\s*true\s*\)|\bwhile\s+True\s*:/i.test(strippedCode) && !/\bbreak\b|\breturn\b/i.test(strippedCode)) {
    errors.push('Detected unbounded infinite loop (while True without break/return) that can freeze or drain the bot.');
  }

  if (/\/\s*0(?:\.0+)?\b/.test(strippedCode)) {
    errors.push('Detected literal division by zero (/ 0) in strategy calculations.');
  }

  return errors;
}

/**
 * Parses natural code or text-based IF/THEN rules directly into deterministic StrategyConditionRule[].
 * Never falls back to hardcoded preset templates if the user wrote concrete rules.
 */
export function parseRulesAndParametersFromInput(params: {
  inputText: string;
  targetAsset: string;
  customRules?: StrategyConditionRule[];
  explicitTargetPts?: number;
  explicitSlPts?: number;
  explicitTrailingPts?: number;
  explicitRiskPct?: number;
}): {
  ceConditions: StrategyConditionRule[];
  peConditions: StrategyConditionRule[];
  targetPts: number;
  slPts: number;
  trailingStopPts: number;
  riskPercent: number;
  directionalMode: 'AUTO_DUAL' | 'CE_ONLY' | 'PE_ONLY';
  hasAlwaysTrueTrigger: boolean;
  hasExplicitZeroOrNegativeSl: boolean;
  hasZeroTarget: boolean;
  bracketsConfiguredInScalper: boolean;
  recognizedIndicatorTerms: string[];
  timeframe: string;
} {
  const {
    inputText,
    targetAsset,
    customRules,
    explicitTargetPts,
    explicitSlPts,
    explicitTrailingPts,
    explicitRiskPct,
  } = params;

  const text = inputText || '';
  const lower = text.toLowerCase();
  const defaults = getDefaultBracketsForAsset(targetAsset);

  // Extract SL, Target, Trailing, Risk%
  let targetPts = explicitTargetPts ?? defaults.target;
  let slPts = explicitSlPts ?? defaults.sl;
  let trailingStopPts = explicitTrailingPts ?? defaults.trail;
  let riskPercent = explicitRiskPct ?? 1.0;

  let hasExplicitZeroOrNegativeSl = false;
  let hasZeroTarget = false;

  const targetMatch =
    text.match(/["']?(?:target_pts|target_points|tp_pts|targetPoints|target)["']?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i) ||
    text.match(/target\s*(?:of|points|pts)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i) ||
    text.match(/(-?\d+(?:\.\d+)?)\s*(?:points|pts)\s*target/i);
  if (targetMatch) {
    const val = Number(targetMatch[1]);
    if (val <= 0) hasZeroTarget = true;
    else targetPts = val;
  }

  const slMatch =
    text.match(/["']?(?:stop_loss_points|sl_pts|stop_loss|slPoints|sl)["']?\s*[:=]\s*(-?\d+(?:\.\d+)?)/i) ||
    text.match(/(?:stop\s*loss|sl)\s*(?:of|points|pts)?\s*[:=]?\s*(-?\d+(?:\.\d+)?)/i) ||
    text.match(/(-?\d+(?:\.\d+)?)\s*(?:points|pts)\s*(?:sl|stop\s*loss)/i);
  if (slMatch) {
    const val = Number(slMatch[1]);
    if (val <= 0) hasExplicitZeroOrNegativeSl = true;
    else slPts = val;
  }
  if (/no\s+stop\s*loss|without\s+sl|sl\s*[:=]\s*none/i.test(text)) {
    hasExplicitZeroOrNegativeSl = true;
  }

  const trailMatch = text.match(/["']?(?:trailing_pts|trailing_stop|trailingStopPts|trailing)["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i);
  if (trailMatch && Number(trailMatch[1]) >= 0) {
    trailingStopPts = Number(trailMatch[1]);
  }

  const riskMatch =
    text.match(/["']?(?:risk_pct|risk_percent|riskPercent|risk)["']?\s*[:=]\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*%\s*risk/i);
  if (riskMatch && Number(riskMatch[1]) > 0) {
    riskPercent = Number(riskMatch[1]);
  }

  const bracketsConfiguredInScalper =
    explicitTargetPts === undefined &&
    explicitSlPts === undefined &&
    explicitTrailingPts === undefined &&
    explicitRiskPct === undefined &&
    !targetMatch &&
    !slMatch;

  let timeframe = 'M1 / 1-Min';
  if (/\b(?:15m|15-min|15 min)\b/i.test(text)) timeframe = 'M15 / 15-Min';
  else if (/\b(?:5m|5-min|5 min)\b/i.test(text)) timeframe = 'M5 / 5-Min';
  else if (/\b(?:3m|3-min|3 min)\b/i.test(text)) timeframe = 'M3 / 3-Min';

  let directionalMode: 'AUTO_DUAL' | 'CE_ONLY' | 'PE_ONLY' = 'AUTO_DUAL';
  const mentionsBuyCe = /\b(?:buy_ce|buy_call|call|ce|long)\b/i.test(text);
  const mentionsBuyPe = /\b(?:buy_pe|buy_put|put|pe|short)\b/i.test(text);
  if (/\bce_only\b|\bcall\s+only\b/i.test(text) || (mentionsBuyCe && !mentionsBuyPe && /only/i.test(text))) {
    directionalMode = 'CE_ONLY';
  } else if (/\bpe_only\b|\bput\s+only\b/i.test(text) || (mentionsBuyPe && !mentionsBuyCe && /only/i.test(text))) {
    directionalMode = 'PE_ONLY';
  }

  const hasAlwaysTrueTrigger =
    /if\s*\(?\s*true\s*\)?\s*[:{]/i.test(text) ||
    /always\s+(?:buy|enter)/i.test(text);

  // If caller passed structured rule builder conditions, use only enabled rules directly
  if (customRules && customRules.length > 0) {
    const enabledRules = customRules.filter((r) => r.enabled !== false);
    const ceConditions = enabledRules.filter((r) => r.side === 'CE' || r.side === 'BOTH');
    const peConditions = enabledRules.filter((r) => r.side === 'PE' || r.side === 'BOTH');
    return {
      ceConditions,
      peConditions,
      targetPts,
      slPts,
      trailingStopPts,
      riskPercent,
      directionalMode,
      hasAlwaysTrueTrigger,
      hasExplicitZeroOrNegativeSl,
      hasZeroTarget,
      bracketsConfiguredInScalper,
      recognizedIndicatorTerms: Array.from(new Set(enabledRules.map((r) => r.indicator))),
      timeframe,
    };
  }

  const ceConditions: StrategyConditionRule[] = [];
  const peConditions: StrategyConditionRule[] = [];
  const recognized: string[] = [];

  // Parse RSI comparisons e.g. rsi < 35, rsi(14) <= 40, rsi > 65
  const rsiRegex = /\brsi(?:\s*\(\s*\d+\s*\))?\s*(<=|>=|<|>|==)\s*(\d+(?:\.\d+)?)/gi;
  let match: RegExpExecArray | null;
  let ruleIdx = 1;
  while ((match = rsiRegex.exec(text)) !== null) {
    const op = match[1] as ConditionOperator;
    const val = Number(match[2]);
    recognized.push('RSI');
    const contextSlice = lower.slice(Math.max(0, match.index - 40), Math.min(lower.length, match.index + 120));
    const explicitlyPe = /\b(?:buy_pe|buy_put|put|short|bear)\b/.test(contextSlice) && !/\b(?:buy_ce|buy_call|long|bull)\b/.test(contextSlice);
    const explicitlyCe = /\b(?:buy_ce|buy_call|long|bull)\b/.test(contextSlice) && !/\b(?:buy_pe|buy_put|put|short|bear)\b/.test(contextSlice);

    if (explicitlyPe) {
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: op, value: val, side: 'PE', label: `RSI(14) ${op} ${val}` });
    } else if (explicitlyCe) {
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: op, value: val, side: 'CE', label: `RSI(14) ${op} ${val}` });
    } else if (op === '<' || op === '<=') {
      // Mean reversion oversold -> Bullish CE, or momentum threshold
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: op, value: val, side: 'CE', label: `RSI(14) ${op} ${val}` });
    } else {
      // Overbought / high RSI -> inspect if user meant PE short or bullish breakout
      if (val >= 65) {
        peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: op, value: val, side: 'PE', label: `RSI(14) ${op} ${val}` });
      } else {
        ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: op, value: val, side: 'CE', label: `RSI(14) ${op} ${val}` });
      }
    }
  }

  // Parse PCR comparisons e.g. pcr > 1.05, pcr < 0.90
  const pcrRegex = /\bpcr\s*(<=|>=|<|>|==)\s*(\d+(?:\.\d+)?)/gi;
  while ((match = pcrRegex.exec(text)) !== null) {
    const op = match[1] as ConditionOperator;
    const val = Number(match[2]);
    recognized.push('PCR');
    if (op === '>' || op === '>=') {
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PCR', operator: op, value: val, side: 'CE', label: `PCR ${op} ${val}` });
    } else if (op === '<' || op === '<=') {
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PCR', operator: op, value: val, side: 'PE', label: `PCR ${op} ${val}` });
    }
  }

  // Parse Volume surge e.g. volume > 1.8x, volume_ratio > 2.0
  const volRegex = /\b(?:volume_ratio|vol_ratio|volume)\s*(?:>|>=|surge\s*>?)\s*(\d+(?:\.\d+)?)/gi;
  while ((match = volRegex.exec(text)) !== null) {
    const val = Number(match[1]);
    recognized.push('VOLUME_RATIO');
    ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'VOLUME_RATIO', operator: '>=', value: val, side: 'CE', label: `Volume Ratio >= ${val}x` });
    peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'VOLUME_RATIO', operator: '>=', value: val, side: 'PE', label: `Volume Ratio >= ${val}x` });
  }

  // Parse India VIX filter e.g. vix < 22, india_vix <= 20
  const vixRegex = /\b(?:india_vix|vix)\s*(<=|>=|<|>)\s*(\d+(?:\.\d+)?)/gi;
  while ((match = vixRegex.exec(text)) !== null) {
    const op = match[1] as ConditionOperator;
    const val = Number(match[2]);
    recognized.push('INDIA_VIX');
    // Note: if user writes `if india_vix > 22: return None`, that's a blocker (> 22 exits, meaning allow <= 22)
    const after = lower.slice(match.index, Math.min(lower.length, match.index + 60));
    const isSkipGuard = /return\s+none|skip|pause|block|no\s+trade/.test(after);
    const effectiveOp: ConditionOperator = isSkipGuard && (op === '>' || op === '>=') ? '<=' : op;
    ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'INDIA_VIX', operator: effectiveOp, value: val, side: 'CE', label: `India VIX ${effectiveOp} ${val}` });
    peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'INDIA_VIX', operator: effectiveOp, value: val, side: 'PE', label: `India VIX ${effectiveOp} ${val}` });
  }

  // Parse Institutional Liquidity, Greeks, Expiry, Volatility, Feed Lag, Blackout, IV Percentile, Zeta & Cost Coverage
  const pushBothRule = (indicator: ConditionIndicator, operator: ConditionOperator, value: number, label: string, valueMax?: number) => {
    recognized.push(indicator);
    const r: StrategyConditionRule = { id: `r-${ruleIdx++}`, indicator, operator, value, valueMax, side: 'BOTH', label, enabled: true };
    ceConditions.push(r);
    peConditions.push({ ...r, id: `r-${ruleIdx++}` });
  };

  const absBurstMatch = text.match(/\babs_burst_z\s*(>=|>|<=|<|==|!=)\s*(\d+(?:\.\d+)?)/i);
  if (absBurstMatch) {
    pushBothRule('ABS_BURST_Z', absBurstMatch[1] as ConditionOperator, Number(absBurstMatch[2]), `abs_burst_z ${absBurstMatch[1]} ${absBurstMatch[2]}`);
  }
  const minBurstMatch = text.match(/\bminimum_burst_move\s*(>=|>|<=|<)\s*(\d+(?:\.\d+)?)/i);
  if (minBurstMatch) {
    pushBothRule('MINIMUM_BURST_MOVE', minBurstMatch[1] as ConditionOperator, Number(minBurstMatch[2]), `minimum_burst_move ${minBurstMatch[1]} ${minBurstMatch[2]}`);
  }
  const sampleCntMatch = text.match(/\bburst_sample_count\s*(>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (sampleCntMatch) {
    pushBothRule('BURST_SAMPLE_COUNT', sampleCntMatch[1] as ConditionOperator, Number(sampleCntMatch[2]), `burst_sample_count ${sampleCntMatch[1]} ${sampleCntMatch[2]}`);
  }
  const tickBufMatch = text.match(/\btick_buffer_count\s*(>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (tickBufMatch) {
    pushBothRule('TICK_BUFFER_COUNT', tickBufMatch[1] as ConditionOperator, Number(tickBufMatch[2]), `tick_buffer_count ${tickBufMatch[1]} ${tickBufMatch[2]}`);
  }
  const ema25AbsMatch = text.match(/\bema25_abs_dist_atr\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (ema25AbsMatch) {
    pushBothRule('EMA25_ABS_DIST_ATR', ema25AbsMatch[1] as ConditionOperator, Number(ema25AbsMatch[2]), `ema25_abs_dist_atr ${ema25AbsMatch[1]} ${ema25AbsMatch[2]}`);
  }
  const ema50AbsMatch = text.match(/\bema50_abs_dist_atr\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (ema50AbsMatch) {
    pushBothRule('EMA50_ABS_DIST_ATR', ema50AbsMatch[1] as ConditionOperator, Number(ema50AbsMatch[2]), `ema50_abs_dist_atr ${ema50AbsMatch[1]} ${ema50AbsMatch[2]}`);
  }
  const recentTickMatch = text.match(/\brecent_tick_move\s*(>=|>|<=|<|!=|==)\s*(-?\d+(?:\.\d+)?)/i);
  if (recentTickMatch) {
    pushBothRule('RECENT_TICK_MOVE', recentTickMatch[1] as ConditionOperator, Number(recentTickMatch[2]), `recent_tick_move ${recentTickMatch[1]} ${recentTickMatch[2]}`);
  }
  const maxSpreadPtsMatch = text.match(/\bmax_spread_points\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (maxSpreadPtsMatch) {
    pushBothRule('MAX_SPREAD_POINTS', maxSpreadPtsMatch[1] as ConditionOperator, Number(maxSpreadPtsMatch[2]), `max_spread_points ${maxSpreadPtsMatch[1]} ${maxSpreadPtsMatch[2]}`);
  }

  if (/\b(?:option_bid_qty|option_ask_qty|option_depth_lots)\b/i.test(text)) {
    const m = text.match(/\boption_depth_lots\s*(>=|>)\s*(\d+(?:\.\d+)?)/i) || text.match(/(\d+(?:\.\d+)?)\s*(?:x|\*)\s*lot/i);
    const val = m ? Number(m[m.length - 1]) : 3;
    pushBothRule('OPTION_DEPTH_LOTS', '>=', val, `option_bid_qty & ask_qty >= ${val}x lot size`);
  }
  const deltaBetween = text.match(/\boption_delta\s+between\s+(\d+(?:\.\d+)?)\s*(?:and|\.\.)\s*(\d+(?:\.\d+)?)/i);
  if (deltaBetween) {
    const lo = Number(deltaBetween[1]);
    const hi = Number(deltaBetween[2]);
    pushBothRule('OPTION_DELTA', 'BETWEEN', lo, `option_delta BETWEEN ${lo}..${hi}`, hi);
  }
  const mteMatch = text.match(/\bminutes_to_expiry\s*(>=|>|<=|<)\s*(\d+(?:\.\d+)?)/i);
  if (mteMatch) {
    pushBothRule('MINUTES_TO_EXPIRY', mteMatch[1] as ConditionOperator, Number(mteMatch[2]), `minutes_to_expiry ${mteMatch[1]} ${mteMatch[2]}`);
  }
  const expDayMatch = text.match(/\bis_expiry_day\s*(==|!=)\s*([01])/i);
  if (expDayMatch) {
    pushBothRule('IS_EXPIRY_DAY', expDayMatch[1] as ConditionOperator, Number(expDayMatch[2]), `is_expiry_day ${expDayMatch[1]} ${expDayMatch[2]}`);
  }
  const rvMatch = text.match(/\brv_ratio\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (rvMatch) {
    pushBothRule('RV_RATIO', rvMatch[1] as ConditionOperator, Number(rvMatch[2]), `rv_ratio ${rvMatch[1]} ${rvMatch[2]}`);
  }
  const ageMatch = text.match(/\btick_age_ms\s*(<=|<)\s*(\d+(?:\.\d+)?)/i);
  if (ageMatch) {
    pushBothRule('TICK_AGE_MS', ageMatch[1] as ConditionOperator, Number(ageMatch[2]), `tick_age_ms ${ageMatch[1]} ${ageMatch[2]}`);
  }
  const lagMatch = text.match(/\bspot_option_lag_ms\s*(<=|<)\s*(\d+(?:\.\d+)?)/i);
  if (lagMatch) {
    pushBothRule('SPOT_OPTION_LAG_MS', lagMatch[1] as ConditionOperator, Number(lagMatch[2]), `spot_option_lag_ms ${lagMatch[1]} ${lagMatch[2]}`);
  }
  const blackoutMatch = text.match(/\bevent_blackout\s*(==|!=)\s*([01])/i);
  if (blackoutMatch) {
    pushBothRule('EVENT_BLACKOUT', blackoutMatch[1] as ConditionOperator, Number(blackoutMatch[2]), `event_blackout ${blackoutMatch[1]} ${blackoutMatch[2]}`);
  }
  const ivPctMatch = text.match(/\boption_iv_percentile\s*(<=|<|>=|>)\s*(\d+(?:\.\d+)?)/i);
  if (ivPctMatch) {
    pushBothRule('OPTION_IV_PERCENTILE', ivPctMatch[1] as ConditionOperator, Number(ivPctMatch[2]), `option_iv_percentile ${ivPctMatch[1]} ${ivPctMatch[2]}`);
  }
  const tpCostMatch = text.match(/\btp_over_cost\s*(>=|>|<=|<)\s*(\d+(?:\.\d+)?)/i);
  if (tpCostMatch) {
    pushBothRule('TP_OVER_COST', tpCostMatch[1] as ConditionOperator, Number(tpCostMatch[2]), `tp_over_cost ${tpCostMatch[1]} ${tpCostMatch[2]}`);
  }

  // Parse Price vs VWAP / EMA9 comparisons
  if (/(?:price|last_price|ltp|close)\s*(?:>|>=|above|cross\w*\s+above)\s*(?:[\w\[\]'"]*\s*)?vwap/i.test(text)) {
    recognized.push('PRICE_VS_VWAP');
    ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Price > VWAP' });
  }
  if (/(?:price|last_price|ltp|close)\s*(?:<|<=|below|cross\w*\s+below)\s*(?:[\w\[\]'"]*\s*)?vwap/i.test(text)) {
    recognized.push('PRICE_VS_VWAP');
    peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_VWAP', operator: '<', value: 0, side: 'PE', label: 'Price < VWAP' });
  }
  if (/(?:price|last_price|ltp|close)\s*(?:>|>=|above)\s*(?:[\w\[\]'"]*\s*)?ema\s*9?|ema9\s*(?:>|above|cross\w*\s+above)\s*vwap/i.test(text)) {
    recognized.push('PRICE_VS_EMA9');
    ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_EMA9', operator: '>', value: 0, side: 'CE', label: 'Price / EMA9 Bullish Cross' });
  }
  if (/(?:price|last_price|ltp|close)\s*(?:<|<=|below)\s*(?:[\w\[\]'"]*\s*)?ema\s*9?|ema9\s*(?:<|below|cross\w*\s+below)\s*vwap/i.test(text)) {
    recognized.push('PRICE_VS_EMA9');
    peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_EMA9', operator: '<', value: 0, side: 'PE', label: 'Price / EMA9 Bearish Cross' });
  }

  // Spot Delta / ORB breakout keywords
  if (/\borb\b|\bopening\s*range\b|\bbreakout\b/i.test(text)) {
    recognized.push('SPOT_DELTA_PTS');
    if (ceConditions.length === 0) {
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'SPOT_DELTA_PTS', operator: '>=', value: 5, side: 'CE', label: 'Breakout Spot Delta >= +5 pts' });
    }
    if (peConditions.length === 0 && directionalMode !== 'CE_ONLY') {
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'SPOT_DELTA_PTS', operator: '<=', value: -5, side: 'PE', label: 'Breakdown Spot Delta <= -5 pts' });
    }
  }

  // Supertrend / MACD / Bollinger cue fallback when named without explicit operator
  if (recognized.length === 0) {
    if (/\bvwap\b/i.test(text)) {
      recognized.push('PRICE_VS_VWAP');
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Price > VWAP' });
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_VWAP', operator: '<', value: 0, side: 'PE', label: 'Price < VWAP' });
    }
    if (/\bema\b|\bsupertrend\b|\bmacd\b/i.test(text)) {
      recognized.push('PRICE_VS_EMA9');
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_EMA9', operator: '>', value: 0, side: 'CE', label: 'Trend Momentum > EMA9' });
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'PRICE_VS_EMA9', operator: '<', value: 0, side: 'PE', label: 'Trend Momentum < EMA9' });
    }
    if (/\brsi\b|\bbollinger\b|\bmean\s*reversion\b/i.test(text)) {
      recognized.push('RSI');
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: '<=', value: 38, side: 'CE', label: 'RSI(14) <= 38 Oversold Reversal' });
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'RSI', operator: '>=', value: 62, side: 'PE', label: 'RSI(14) >= 62 Overbought Reversal' });
    }
    if (/\boi\b|\boffset\b|\bopen\s*interest\b|\bgamma\b/i.test(text)) {
      recognized.push('OI_IMBALANCE');
      ceConditions.push({ id: `r-${ruleIdx++}`, indicator: 'OI_IMBALANCE', operator: '>=', value: 1.08, side: 'CE', label: 'OI Put/Call Ratio >= 1.08' });
      peConditions.push({ id: `r-${ruleIdx++}`, indicator: 'OI_IMBALANCE', operator: '<=', value: 0.92, side: 'PE', label: 'OI Put/Call Ratio <= 0.92' });
    }
  }

  return {
    ceConditions,
    peConditions,
    targetPts,
    slPts,
    trailingStopPts,
    riskPercent,
    directionalMode,
    hasAlwaysTrueTrigger,
    hasExplicitZeroOrNegativeSl,
    hasZeroTarget,
    bracketsConfiguredInScalper,
    recognizedIndicatorTerms: Array.from(new Set(recognized)),
    timeframe,
  };
}

/**
 * Checks if two conditions on the same side and indicator are mathematically impossible together
 * e.g. RSI < 30 AND RSI > 70, or Price > VWAP AND Price < VWAP.
 */
function findContradictions(rules: StrategyConditionRule[], sideLabel: string): string[] {
  const errors: string[] = [];
  const byIndicator = new Map<ConditionIndicator, StrategyConditionRule[]>();
  for (const r of rules) {
    const list = byIndicator.get(r.indicator) || [];
    list.push(r);
    byIndicator.set(r.indicator, list);
  }

  for (const [indicator, list] of byIndicator.entries()) {
    let lowerBound = -Infinity;
    let lowerStrict = false;
    let upperBound = Infinity;
    let upperStrict = false;
    const eqValues: number[] = [];
    const neqValues: number[] = [];

    for (const r of list) {
      if (r.operator === '>' || r.operator === 'CROSS_ABOVE') {
        if (r.value >= lowerBound) {
          lowerBound = r.value;
          lowerStrict = true;
        }
      } else if (r.operator === '>=') {
        if (r.value > lowerBound) {
          lowerBound = r.value;
          lowerStrict = false;
        }
      } else if (r.operator === '<' || r.operator === 'CROSS_BELOW') {
        if (r.value <= upperBound) {
          upperBound = r.value;
          upperStrict = true;
        }
      } else if (r.operator === '<=') {
        if (r.value < upperBound) {
          upperBound = r.value;
          upperStrict = false;
        }
      } else if (r.operator === '==') {
        lowerBound = Math.max(lowerBound, r.value);
        upperBound = Math.min(upperBound, r.value);
        eqValues.push(r.value);
      } else if (r.operator === '!=') {
        neqValues.push(r.value);
      } else if (r.operator === 'BETWEEN') {
        const hi = r.valueMax ?? r.value;
        if (r.value > hi) {
          errors.push(`Invalid ${sideLabel} BETWEEN range on ${indicator}: min (${r.value}) > max (${hi}).`);
        } else {
          lowerBound = Math.max(lowerBound, r.value);
          upperBound = Math.min(upperBound, hi);
        }
      }
    }

    const eqConflictsNeq = eqValues.some((eq) => neqValues.some((neq) => Math.abs(eq - neq) < 1e-6));
    if (eqConflictsNeq || lowerBound > upperBound || (lowerBound === upperBound && (lowerStrict || upperStrict))) {
      errors.push(
        `Contradictory ${sideLabel} conditions on ${indicator}: cannot satisfy ${list.map((l) => l.label).join(' AND ')} simultaneously.`
      );
    }
  }
  return errors;
}

/**
 * Strict Financial Safety & Logic Sanity Gate (Step 1 verification before Step 2 trading).
 * Prevents deploying corrupted, contradictory, or unhedged strategies that cause money loss.
 */
export function validateUserStrategySafety(params: {
  compiled: CompiledStrategySpec;
  rawInputText: string;
  hasAlwaysTrueTrigger?: boolean;
  hasExplicitZeroOrNegativeSl?: boolean;
  hasZeroTarget?: boolean;
}): SafetyValidationReport {
  const { compiled, rawInputText, hasAlwaysTrueTrigger, hasExplicitZeroOrNegativeSl, hasZeroTarget } = params;
  const blockers: string[] = [];
  const warnings: string[] = [];
  const passedChecks: string[] = [];

  if (compiled.inputKind === 'code') {
    const syntaxIssues = checkCodeStructuralSyntax(rawInputText);
    blockers.push(...syntaxIssues);
    if (syntaxIssues.length === 0) {
      passedChecks.push('Code syntax, bracket balance, and loop safety verified');
    }
  }

  if (compiled.exhaustionConfig) {
    const cfgCheck = validateExhaustionReversionConfig(compiled.exhaustionConfig);
    if (!cfgCheck.valid) {
      blockers.push(...cfgCheck.errors);
    } else {
      passedChecks.push(
        `Exhaustion JSON config validated (${compiled.exhaustionConfig.execution_mode} mode, TP ${compiled.exhaustionConfig.take_profit_atr}x ATR / SL ${compiled.exhaustionConfig.stop_loss_atr}x ATR, Cost Gate >= ${compiled.exhaustionConfig.cost_gate_min_profit_multiple}x)`
      );
    }
  }

  if (hasAlwaysTrueTrigger) {
    blockers.push('Unconditional always-true trigger detected (`if True` / always buy). Every tick would open a position and drain capital.');
  }

  const totalConditions = compiled.ceConditions.length + compiled.peConditions.length;
  if (totalConditions === 0) {
    blockers.push('No valid entry conditions detected. Specify concrete rules (e.g. RSI < 35, Price > VWAP, burst_z <= -2.4, PCR > 1.05).');
  } else {
    passedChecks.push(`Compiled ${compiled.ceConditions.length} CE & ${compiled.peConditions.length} PE verifiable entry conditions`);
  }

  // Contradiction check
  const ceContradictions = findContradictions(compiled.ceConditions, 'CE/Long');
  const peContradictions = findContradictions(compiled.peConditions, 'PE/Short');
  blockers.push(...ceContradictions, ...peContradictions);
  if (ceContradictions.length === 0 && peContradictions.length === 0 && totalConditions > 0) {
    passedChecks.push('No mutually contradicting indicator thresholds detected');
  }

  // Stop-loss & Risk Management checks
  const { slPts, targetPts, riskPercent, trailingStopPts } = compiled.parameters;
  if (hasExplicitZeroOrNegativeSl || slPts <= 0) {
    blockers.push('Stop Loss (SL) must be strictly greater than 0 points. Strategies without a hard Stop Loss are blocked to prevent catastrophic drawdown.');
  } else if (slPts > 150) {
    blockers.push(`Stop Loss (${slPts} pts) exceeds safe intraday options cap (150 pts). Reduce SL to protect margin.`);
  } else {
    passedChecks.push(`Hard Stop Loss enforced at -${slPts} pts`);
  }

  if (hasZeroTarget || targetPts <= 0) {
    blockers.push('Profit Target must be strictly greater than 0 points.');
  } else {
    passedChecks.push(`Profit Target bracket enforced at +${targetPts} pts`);
  }

  if (riskPercent <= 0 || riskPercent > 5.0) {
    blockers.push(`Risk per trade (${riskPercent}%) must be within safe intraday limits (0.1% to 5.0%).`);
  } else {
    passedChecks.push(`Capital risk per trade bounded at ${riskPercent}%`);
  }

  if (slPts > 0 && targetPts > 0) {
    const rr = targetPts / slPts;
    if (compiled.exhaustionConfig) {
      // Exhaustion reversion uses wider ATR stop + breakeven lock (0.12x) + stagnation 30s + trailing 0.18x
      if (compiled.exhaustionConfig.stop_loss_atr < compiled.exhaustionConfig.take_profit_atr) {
        blockers.push(`Exhaustion Stop Loss (${compiled.exhaustionConfig.stop_loss_atr}x ATR) must be at least as wide as Take Profit (${compiled.exhaustionConfig.take_profit_atr}x ATR).`);
      } else {
        passedChecks.push(`Mean-reversion bracket validated (TP ${compiled.exhaustionConfig.take_profit_atr}x / SL ${compiled.exhaustionConfig.stop_loss_atr}x ATR + BE & Stagnation guards)`);
      }
    } else if (rr < 0.75) {
      blockers.push(`Risk-to-Reward ratio (${rr.toFixed(2)}:1) is dangerously inverted; even a 60% win rate yields negative expectancy after brokerage/slippage.`);
    } else if (rr < 1.2) {
      warnings.push(`Tight Risk-to-Reward (${rr.toFixed(2)}:1): requires >60% win rate to stay profitable after STT/slippage.`);
    } else {
      passedChecks.push(`Healthy Risk-to-Reward ratio (${rr.toFixed(2)}:1)`);
    }
  }

  if (trailingStopPts <= 0 && !compiled.exhaustionConfig) {
    warnings.push('Trailing Stop is 0; consider enabling trailing stop protection to lock in favorable moves.');
  } else {
    passedChecks.push(`Trailing stop protection active (${compiled.exhaustionConfig ? `${compiled.exhaustionConfig.trailing_start_atr}x ATR start` : `${trailingStopPts} pts`})`);
  }

  const safeToTrade = blockers.length === 0;
  const riskRating: SafetyValidationReport['riskRating'] = !safeToTrade
    ? 'BLOCKED'
    : warnings.length > 0
    ? 'CAUTION'
    : 'SAFE';

  return {
    safeToTrade,
    riskRating,
    blockers,
    warnings,
    passedChecks,
  };
}

export function evalComparison(
  lhs: number | boolean | null | undefined,
  op: ConditionOperator,
  rhs: number | boolean,
  rhsMax?: number
): boolean {
  // Strictly evaluate null/unavailable/non-finite telemetry to false (never fabricate)
  const normLhs = typeof lhs === 'boolean' ? (lhs ? 1 : 0) : lhs;
  const normRhs = typeof rhs === 'boolean' ? (rhs ? 1 : 0) : rhs;
  if (normLhs === null || normLhs === undefined || !Number.isFinite(normLhs)) {
    return false;
  }
  if (!Number.isFinite(normRhs)) {
    return false;
  }
  switch (op) {
    case '>':
    case 'CROSS_ABOVE':
      return normLhs > normRhs;
    case '>=':
      return normLhs >= normRhs;
    case '<':
    case 'CROSS_BELOW':
      return normLhs < normRhs;
    case '<=':
      return normLhs <= normRhs;
    case '==':
      return Math.abs(normLhs - normRhs) < 0.0001;
    case '!=':
      return Math.abs(normLhs - normRhs) >= 0.0001;
    case 'BETWEEN': {
      const upper = typeof rhsMax === 'number' && Number.isFinite(rhsMax) ? rhsMax : normRhs;
      const min = Math.min(normRhs, upper);
      const max = Math.max(normRhs, upper);
      return normLhs >= min && normLhs <= max;
    }
    default:
      return false;
  }
}

export function getIndicatorNumericValue(
  indicator: ConditionIndicator,
  t: MarketTelemetrySnapshot,
  evalSide: 'CE' | 'PE' | 'BOTH' = 'CE'
): { value: number | null; formatted: string; statusHint?: ConditionCheckStatus } {
  const c = t.causal;
  const finiteOrNull = (val: number | null | undefined): number | null =>
    typeof val === 'number' && Number.isFinite(val) ? val : null;

  switch (indicator) {
    case 'RSI': {
      const v = finiteOrNull(c?.rsi14 ?? t.rsi14);
      return v === null
        ? { value: null, formatted: 'RSI warming up / unavailable', statusHint: c ? 'WARMING_UP' : 'UNAVAILABLE' }
        : { value: v, formatted: `RSI ${v.toFixed(1)}` };
    }
    case 'PRICE_VS_VWAP': {
      const vwapRef = finiteOrNull(c?.vwap ?? t.vwap);
      if (vwapRef === null) return { value: null, formatted: 'VWAP unavailable', statusHint: 'UNAVAILABLE' };
      const diff = Number((t.spotPrice - vwapRef).toFixed(2));
      return { value: diff, formatted: `Spot-VWAP ${diff >= 0 ? '+' : ''}${diff}` };
    }
    case 'EMA9_VS_VWAP': {
      const ema9Ref = finiteOrNull(c?.liveEma9 ?? t.ema9);
      const vwapRef = finiteOrNull(c?.vwap ?? t.vwap);
      if (ema9Ref === null || vwapRef === null) {
        return { value: null, formatted: 'EMA9/VWAP unavailable', statusHint: 'UNAVAILABLE' };
      }
      const diff = Number((ema9Ref - vwapRef).toFixed(2));
      return { value: diff, formatted: `EMA9-VWAP ${diff >= 0 ? '+' : ''}${diff}` };
    }
    case 'PRICE_VS_EMA9': {
      const ema9Ref = finiteOrNull(c?.liveEma9 ?? t.ema9);
      if (ema9Ref === null) return { value: null, formatted: 'EMA9 unavailable', statusHint: 'UNAVAILABLE' };
      const diff = Number((t.spotPrice - ema9Ref).toFixed(2));
      return { value: diff, formatted: `Spot-EMA9 ${diff >= 0 ? '+' : ''}${diff}` };
    }
    case 'PCR': {
      const v = finiteOrNull(c?.pcr ?? t.pcr);
      return v === null
        ? { value: null, formatted: 'PCR unavailable', statusHint: 'UNAVAILABLE' }
        : { value: v, formatted: `PCR ${v.toFixed(2)}` };
    }
    case 'VOLUME_RATIO': {
      const v = finiteOrNull(c?.volumeRatio ?? t.volumeRatio);
      return v === null
        ? { value: null, formatted: 'Vol ratio unavailable', statusHint: 'UNAVAILABLE' }
        : { value: v, formatted: `Vol ${v.toFixed(2)}x` };
    }
    case 'SPOT_DELTA_PTS': {
      const delta = Number((t.spotPrice - t.referenceSpot).toFixed(2));
      return { value: delta, formatted: `Delta ${delta >= 0 ? '+' : ''}${delta} pts` };
    }
    case 'OI_IMBALANCE': {
      const v = finiteOrNull(c?.oiRatio ?? t.oiRatio);
      return v === null
        ? { value: null, formatted: 'OI ratio unavailable', statusHint: 'UNAVAILABLE' }
        : { value: v, formatted: `OI Ratio ${v.toFixed(2)}` };
    }
    case 'INDIA_VIX': {
      const vix = finiteOrNull(c?.indiaVix ?? t.indiaVix);
      return vix === null
        ? { value: null, formatted: 'India VIX unavailable', statusHint: 'UNAVAILABLE' }
        : { value: vix, formatted: `VIX ${vix.toFixed(1)}` };
    }
    case 'MOVE_N_SEC': {
      const v = c?.move_N_sec ?? null;
      return {
        value: v,
        formatted: v === null ? 'move_N_sec warming up' : `move_N_sec ${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'MINIMUM_BURST_MOVE': {
      const v = c?.minimum_burst_move ?? null;
      return {
        value: v,
        formatted: v === null ? 'minimum_burst_move warming up' : `|move_N_sec| ${v.toFixed(2)} pts`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'BURST_Z': {
      const v = c?.burst_z ?? null;
      return {
        value: v,
        formatted: v === null ? `burst_z warming up (${c?.burstSamplesCount ?? 0}/30)` : `burst_z ${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'ABS_BURST_Z': {
      const v = c?.abs_burst_z ?? null;
      return {
        value: v,
        formatted: v === null ? `abs_burst_z warming up (${c?.burstSamplesCount ?? 0}/30)` : `|burst_z| ${v.toFixed(2)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'BURST_SAMPLE_COUNT': {
      const v = c ? c.burstSamplesCount : null;
      return {
        value: v,
        formatted: v === null ? 'samples unavailable' : `${v} samples`,
        statusHint: v === null ? 'UNAVAILABLE' : undefined,
      };
    }
    case 'TICK_BUFFER_COUNT': {
      const v = c ? c.tickBufferCount : null;
      return {
        value: v,
        formatted: v === null ? 'tick buffer unavailable' : `${v} ticks`,
        statusHint: v === null ? 'UNAVAILABLE' : undefined,
      };
    }
    case 'ATR_1M': {
      const v = c?.atr_1m ?? null;
      return {
        value: v,
        formatted: v === null ? `atr_1m warming up (${c?.completedBarsCount ?? 0}/14 bars)` : `atr_1m ${v.toFixed(2)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'BURST_ATR': {
      const v = c?.burst_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'burst_atr warming up' : `burst_atr ${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'EMA9_DIST_ATR': {
      const v = c?.ema9_dist_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'ema9_dist_atr warming up' : `ema9_dist_atr ${v >= 0 ? '+' : ''}${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'EMA25_ABS_DIST_ATR': {
      const v = c?.ema25_abs_dist_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'ema25_abs_dist_atr warming up' : `|ema25_dist_atr| ${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'EMA50_DIST_ATR': {
      const v = c?.ema50_dist_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'ema50_dist_atr warming up' : `ema50_dist_atr ${v >= 0 ? '+' : ''}${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'EMA50_ABS_DIST_ATR': {
      const v = c?.ema50_abs_dist_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'ema50_abs_dist_atr warming up' : `|ema50_dist_atr| ${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'EMA50_SLOPE_ATR': {
      const v = c?.ema50_slope_atr ?? null;
      return {
        value: v,
        formatted: v === null ? 'ema50_slope_atr warming up' : `ema50_slope_atr ${v >= 0 ? '+' : ''}${v.toFixed(3)}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'RETRACE_PCT': {
      const v = c?.retrace_pct ?? null;
      return {
        value: v,
        formatted: v === null ? 'retrace_pct warming up' : `retrace_pct ${(v * 100).toFixed(1)}%`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'LAST_K_TICKS_DIR': {
      const v = c?.last_k_ticks_dir ?? null;
      return {
        value: v,
        formatted: v === null ? 'last_k_ticks_dir warming up' : `dir ${v > 0 ? '+1' : v}`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'RECENT_TICK_MOVE': {
      const v = c?.recent_tick_move ?? null;
      return {
        value: v,
        formatted: v === null ? 'recent_tick_move warming up' : `tick_move ${v >= 0 ? '+' : ''}${v.toFixed(2)} pts`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'OPTION_SPREAD_PCT': {
      const v = evalSide === 'PE' ? (c?.option_spread_pct_pe ?? null) : (c?.option_spread_pct_ce ?? null);
      return { value: v, formatted: v === null ? 'spread unavailable' : `spread ${v.toFixed(2)}%`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'MAX_SPREAD_POINTS': {
      const v = evalSide === 'PE' ? (c?.max_spread_points_pe ?? null) : (c?.max_spread_points_ce ?? null);
      return { value: v, formatted: v === null ? 'spread pts unavailable' : `spread ${v.toFixed(2)} pts`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'OPTION_PREMIUM': {
      const v = evalSide === 'PE' ? (c?.option_premium_pe ?? null) : (c?.option_premium_ce ?? null);
      return { value: v, formatted: v === null ? 'premium unavailable' : `LTP ₹${v.toFixed(2)}`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'TIME_OF_DAY': {
      const v = c?.time_of_day ?? null;
      if (v === null) return { value: null, formatted: 'time unavailable', statusHint: 'UNAVAILABLE' };
      const hh = String(Math.floor(v / 60)).padStart(2, '0');
      const mm = String(Math.floor(v % 60)).padStart(2, '0');
      return { value: v, formatted: `${hh}:${mm} IST (${v}m)` };
    }
    case 'OPTION_DEPTH_LOTS': {
      const v = evalSide === 'PE' ? (c?.option_min_depth_lots_pe ?? null) : (c?.option_min_depth_lots_ce ?? null);
      const bidQ = evalSide === 'PE' ? c?.option_bid_qty_pe : c?.option_bid_qty_ce;
      const askQ = evalSide === 'PE' ? c?.option_ask_qty_pe : c?.option_ask_qty_ce;
      if (v === null) return { value: null, formatted: 'depth unavailable', statusHint: 'UNAVAILABLE' };
      return { value: v, formatted: `${v.toFixed(1)}x lot (bid ${bidQ ?? '-'} / ask ${askQ ?? '-'})` };
    }
    case 'OPTION_DELTA': {
      const v = evalSide === 'PE' ? (c?.option_delta_pe ?? null) : (c?.option_delta_ce ?? null);
      return { value: v, formatted: v === null ? 'delta unavailable' : `|delta| ${v.toFixed(2)}`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'MINUTES_TO_EXPIRY': {
      const v = c?.minutes_to_expiry ?? null;
      return { value: v, formatted: v === null ? 'expiry unavailable' : `${v}m to expiry`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'IS_EXPIRY_DAY': {
      const v = c?.is_expiry_day ?? null;
      return { value: v, formatted: v === null ? 'expiry day unavailable' : `is_expiry_day ${v}`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'RV_RATIO': {
      const v = c?.rv_ratio ?? null;
      return {
        value: v,
        formatted: v === null ? 'rv_ratio warming up (<300s)' : `rv_ratio ${v.toFixed(2)}x`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'TICK_AGE_MS': {
      const v = c?.tick_age_ms ?? null;
      return {
        value: v,
        formatted: v === null ? 'tick_age unavailable' : `tick_age ${v}ms`,
        statusHint: v === null ? 'UNAVAILABLE' : v > 1500 ? 'STALE' : undefined,
      };
    }
    case 'SPOT_OPTION_LAG_MS': {
      const v = evalSide === 'PE' ? (c?.spot_option_lag_ms_pe ?? null) : (c?.spot_option_lag_ms_ce ?? null);
      return {
        value: v,
        formatted: v === null ? 'option_lag unavailable' : `opt_lag ${v}ms`,
        statusHint: v === null ? 'UNAVAILABLE' : v > 1500 ? 'STALE' : undefined,
      };
    }
    case 'EVENT_BLACKOUT': {
      const v = c?.event_blackout ?? null;
      return { value: v, formatted: v === null ? 'blackout unavailable' : `event_blackout ${v}`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
    case 'OPTION_IV_PERCENTILE': {
      const v = evalSide === 'PE' ? (c?.option_iv_percentile_pe ?? null) : (c?.option_iv_percentile_ce ?? null);
      return {
        value: v,
        formatted: v === null ? 'iv_pct unavailable' : `IV rank ${v.toFixed(0)}%`,
        statusHint: v === null ? (c ? 'WARMING_UP' : 'UNAVAILABLE') : undefined,
      };
    }
    case 'TP_OVER_COST': {
      const v = evalSide === 'PE' ? (c?.tp_over_cost_pe ?? null) : (c?.tp_over_cost_ce ?? null);
      return { value: v, formatted: v === null ? 'tp_over_cost unavailable' : `TP/Cost ${v.toFixed(2)}x`, statusHint: v === null ? 'UNAVAILABLE' : undefined };
    }
  }
}

/**
 * Deterministically evaluates a compiled user strategy against a live or historical telemetry tick.
 * Respects enabled flags, returns null->false safety, classifies check status, and logs first failing condition per side.
 */
export function evaluateCompiledConditions(
  compiled: CompiledStrategySpec,
  telemetry: MarketTelemetrySnapshot
): CompiledRuleEvaluationResult {
  const checks: {
    label: string;
    side: 'CE' | 'PE' | 'BOTH';
    passed: boolean;
    actual: string;
    status?: ConditionCheckStatus;
  }[] = [];
  const reasons: string[] = [];

  const evaluateSide = (
    rules: StrategyConditionRule[],
    targetSide: 'CE' | 'PE'
  ): { matches: number; total: number; firstFailure: { label: string; indicator: ConditionIndicator; actual: string } | null } => {
    const activeRules = rules.filter((r) => r.enabled !== false);
    let matches = 0;
    let firstFailure: { label: string; indicator: ConditionIndicator; actual: string } | null = null;

    for (const rule of activeRules) {
      const evalSide = rule.side === 'BOTH' ? targetSide : rule.side;
      const metric = getIndicatorNumericValue(rule.indicator, telemetry, evalSide);
      const passed = evalComparison(metric.value, rule.operator, rule.value, rule.valueMax);
      const status: ConditionCheckStatus = passed
        ? 'PASS'
        : metric.statusHint
        ? metric.statusHint
        : 'FAIL';
      checks.push({
        label: rule.label,
        side: rule.side,
        passed,
        actual: metric.formatted,
        status,
      });
      if (passed) {
        matches++;
        reasons.push(`[PASS] ${rule.label} (${metric.formatted})`);
      } else if (!firstFailure) {
        firstFailure = {
          label: rule.label,
          indicator: rule.indicator,
          actual: metric.formatted,
        };
      }
    }
    return { matches, total: activeRules.length, firstFailure };
  };

  const ceEval = evaluateSide(compiled.ceConditions, 'CE');
  const peEval = evaluateSide(compiled.peConditions, 'PE');

  const ceAllPassed = ceEval.total > 0 && ceEval.matches === ceEval.total && compiled.directionalMode !== 'PE_ONLY';
  const peAllPassed = peEval.total > 0 && peEval.matches === peEval.total && compiled.directionalMode !== 'CE_ONLY';

  let matchedSide: 'BUY_CE' | 'BUY_PE' | 'HOLD' = 'HOLD';
  if (ceAllPassed && !peAllPassed) matchedSide = 'BUY_CE';
  else if (peAllPassed && !ceAllPassed) matchedSide = 'BUY_PE';
  else if (ceAllPassed && peAllPassed) {
    // Tie-break by spot delta momentum against VWAP (fallback referenceSpot)
    const tieAnchor = typeof telemetry.vwap === 'number' && Number.isFinite(telemetry.vwap) ? telemetry.vwap : telemetry.referenceSpot;
    matchedSide = telemetry.spotPrice >= tieAnchor ? 'BUY_CE' : 'BUY_PE';
  }

  const cePct = ceEval.total > 0 ? Math.round((ceEval.matches / ceEval.total) * 100) : 0;
  const pePct = peEval.total > 0 ? Math.round((peEval.matches / peEval.total) * 100) : 0;
  const confidence = matchedSide === 'BUY_CE' ? Math.max(72, cePct) : matchedSide === 'BUY_PE' ? Math.max(72, pePct) : Math.max(cePct, pePct);

  return {
    matchedSide,
    confidence,
    ceMatches: ceEval.matches,
    ceTotal: ceEval.total,
    peMatches: peEval.matches,
    peTotal: peEval.total,
    reasons: reasons.slice(0, 4),
    firstCeFailure: ceEval.firstFailure,
    firstPeFailure: peEval.firstFailure,
    conditionChecks: checks,
  };
}

/**
 * Generates deterministic multi-regime market telemetry snapshots for empirical evaluation
 * (bullish trend, bearish flush, oversold bounce, overbought fade, choppy noise).
 */
function buildEvaluationTickSeries(baseSpot: number, count = 160): MarketTelemetrySnapshot[] {
  const ticks: MarketTelemetrySnapshot[] = [];
  let spot = baseSpot;
  let vwap = baseSpot;
  let ema9 = baseSpot;

  for (let i = 0; i < count; i++) {
    // Deterministic multi-regime price curve covering trends, VWAP reclaims from oversold dips, and overbought flushes
    const wave = Math.sin(i * 0.24) * 16 + Math.cos(i * 0.08) * 11;
    const micro = ((i * 37) % 11) - 5;
    const prevSpot = spot;
    spot = Number((baseSpot + wave + micro * 0.65).toFixed(2));
    // VWAP updates slowly (like anchored intraday VWAP), while EMA9 tracks fast impulse
    vwap = Number((vwap * 0.965 + spot * 0.035 + (i % 18 === 0 ? -4 : 0)).toFixed(2));
    ema9 = Number((ema9 * 0.78 + spot * 0.22).toFixed(2));

    const momentum = spot - prevSpot;
    // Wilders-style RSI oscillates realistically across oversold (24-36), neutral, and overbought (65-80) zones
    const rawRsi = 50 + Math.sin(i * 0.24 - 0.35) * 26 + momentum * 0.75;
    const rsi14 = Number(Math.max(18, Math.min(84, rawRsi)).toFixed(1));
    const pcr = Number(Math.max(0.74, Math.min(1.38, 1.02 + (spot - vwap) * 0.016 + Math.sin(i * 0.17) * 0.09)).toFixed(2));
    const volumeRatio = Number((1.15 + Math.abs(momentum) * 0.18 + ((i % 5) * 0.14)).toFixed(2));
    const oiRatio = Number(Math.max(0.75, Math.min(1.4, pcr * 0.98 + 0.03)).toFixed(2));
    const indiaVix = Number((13.4 + Math.abs(Math.sin(i * 0.13)) * 5.1).toFixed(1));

    ticks.push({
      spotPrice: spot,
      referenceSpot: baseSpot,
      vwap,
      ema9,
      rsi14,
      volumeRatio,
      pcr,
      oiRatio,
      indiaVix,
    });
  }
  return ticks;
}

const CAUSAL_INDICATORS = new Set<ConditionIndicator>([
  'MOVE_N_SEC',
  'BURST_Z',
  'ABS_BURST_Z',
  'MINIMUM_BURST_MOVE',
  'BURST_SAMPLE_COUNT',
  'TICK_BUFFER_COUNT',
  'ATR_1M',
  'BURST_ATR',
  'EMA9_DIST_ATR',
  'EMA25_ABS_DIST_ATR',
  'EMA50_DIST_ATR',
  'EMA50_ABS_DIST_ATR',
  'EMA50_SLOPE_ATR',
  'RETRACE_PCT',
  'LAST_K_TICKS_DIR',
  'RECENT_TICK_MOVE',
  'OPTION_SPREAD_PCT',
  'MAX_SPREAD_POINTS',
  'OPTION_PREMIUM',
  'TIME_OF_DAY',
  'OPTION_DEPTH_LOTS',
  'OPTION_DELTA',
  'MINUTES_TO_EXPIRY',
  'IS_EXPIRY_DAY',
  'RV_RATIO',
  'TICK_AGE_MS',
  'SPOT_OPTION_LAG_MS',
  'EVENT_BLACKOUT',
  'OPTION_IV_PERCENTILE',
  'TP_OVER_COST',
]);

/**
 * Generates deterministic 1-second intraday spot + option ticks (with 25-min warmup)
 * so causal indicators (burst_z, atr_1m, ema9/50_dist_atr, retrace_pct, time_of_day, depth, IV, lag, TP/cost) evaluate realistically.
 */
function buildCausalEvaluationTickSeries(
  baseSpot: number,
  config: ExhaustionReversionConfig = DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  totalSeconds = 2500,
  contextOpts: { lotSize?: number; expiryWeekday?: number; targetPtsFallback?: number } = {}
): MarketTelemetrySnapshot[] {
  const lotSize = contextOpts.lotSize && contextOpts.lotSize > 0 ? contextOpts.lotSize : 65;
  const engine = new ExhaustionIndicatorEngine(config, {
    lotSize,
    lots: 1,
    expiryWeekday: contextOpts.expiryWeekday ?? 4,
    targetPtsFallback: contextOpts.targetPtsFallback,
  });
  const startMs = Date.UTC(2026, 10, 16, 3, 45, 0); // 09:15 IST (Monday)
  const snapshots: MarketTelemetrySnapshot[] = [];
  let spot = baseSpot;

  for (let s = 0; s < totalSeconds; s++) {
    const timestampMs = startMs + s * 1000;
    let delta = Math.sin(s * 0.19) * 2.2 + (((s * 19) % 7) - 3) * 0.65;
    const cycle = s >= 1500 ? (s - 1500) % 180 : -1;
    if (cycle >= 0) {
      if (cycle < 7) delta = -7.0;
      else if (cycle <= 10) delta = +2.2;
      else if (cycle <= 32) delta = +0.6;
      else if (cycle >= 90 && cycle < 97) delta = +7.0;
      else if (cycle <= 100) delta = -2.2;
      else if (cycle <= 122) delta = -0.6;
      else if (cycle >= 140 && cycle <= 165) delta = Math.sin(cycle) * 0.4;
    }

    spot = Number((spot + delta).toFixed(2));
    const offset = spot - baseSpot;
    const ceMid = Math.max(35, Number((125 + offset * 0.54).toFixed(2)));
    const peMid = Math.max(35, Number((122 - offset * 0.52).toFixed(2)));
    const strike = Math.round(spot / 50) * 50;
    const vwap = Number((baseSpot + offset * 0.35).toFixed(2));
    const pcr = Number(Math.max(0.74, Math.min(1.38, 1.03 - offset * 0.002)).toFixed(2));
    const rsi14 = Math.max(18, Math.min(82, Number((50 + delta * 4.5).toFixed(1))));
    const volumeRatio = cycle >= 0 && cycle < 15 ? 2.1 : 1.2;

    const causal = engine.pushTick({
      timestampMs,
      spotTimestampMs: timestampMs,
      tickAgeMs: 250,
      spotOptionLagMs: 60,
      eventBlackout: false,
      optionIvPercentile: 38,
      spotMid: spot,
      indiaVix: 14.2,
      pcr,
      oiRatio: 1.04,
      volumeRatio,
      vwap,
      rsi14,
      ceQuote: {
        strike,
        optionType: 'CE',
        bid: Number((ceMid - 0.25).toFixed(2)),
        ask: Number((ceMid + 0.25).toFixed(2)),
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
        bid: Number((peMid - 0.25).toFixed(2)),
        ask: Number((peMid + 0.25).toFixed(2)),
        ltp: peMid,
        delta: -0.52,
        bidQty: 8 * lotSize,
        askQty: 7 * lotSize,
        iv: 14.2,
        ivPercentile: 38,
        timestampMs: timestampMs - 60,
      },
    });

    if (s >= 1480) {
      snapshots.push({
        spotPrice: spot,
        referenceSpot: baseSpot,
        vwap,
        ema9: causal.liveEma9,
        rsi14,
        volumeRatio,
        pcr,
        oiRatio: 1.04,
        indiaVix: 14.2,
        lotSize,
        lots: 1,
        targetPts: contextOpts.targetPtsFallback,
        causal,
      });
    }
  }
  return snapshots;
}

/**
 * Simulates empirical win rate, profit factor, Sharpe, and drawdown for a compiled strategy
 * against forward-looking regime candles (evaluating REAL exit outcomes from spot momentum).
 */
export function simulateCompiledStrategy(
  compiled: CompiledStrategySpec,
  tickSeries?: MarketTelemetrySnapshot[]
): {
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdown: number;
  expectancyPts: number;
  totalTrades: number;
  trace: SimulatedConditionTrade[];
} {
  const baseSpot =
    compiled.indexSymbol === 'BANKNIFTY'
      ? 51200
      : compiled.indexSymbol === 'SENSEX'
      ? 81400
      : compiled.indexSymbol === 'FINNIFTY'
      ? 23400
      : 23960;

  const usesCausalIndicators =
    Boolean(compiled.exhaustionConfig) ||
    [...compiled.ceConditions, ...compiled.peConditions].some((c) => c.enabled !== false && CAUSAL_INDICATORS.has(c.indicator));

  const lotSize = INDEX_LOT_SIZES[compiled.indexSymbol] ?? 65;
  const series =
    tickSeries ||
    (usesCausalIndicators
      ? buildCausalEvaluationTickSeries(
          baseSpot,
          compiled.exhaustionConfig ?? DEFAULT_EXHAUSTION_REVERSION_CONFIG,
          2500,
          {
            lotSize,
            expiryWeekday: compiled.indexSymbol === 'SENSEX' ? 2 : 4,
            targetPtsFallback: compiled.exhaustionConfig ? undefined : compiled.parameters.targetPts,
          }
        )
      : buildEvaluationTickSeries(baseSpot, 180));
  const { targetPts, slPts, trailingStopPts } = compiled.parameters;
  const trace: SimulatedConditionTrade[] = [];

  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let equity = 0;
  let peak = 0;
  let maxDdPts = 0;
  const pnlList: number[] = [];

  const step = usesCausalIndicators ? 1 : 2;
  const horizon = usesCausalIndicators ? 60 : 5;
  let cooldownUntilIdx = -1;

  for (let i = 0; i < series.length - horizon; i += step) {
    if (i < cooldownUntilIdx) continue;
    const tick = series[i];
    const evalRes = evaluateCompiledConditions(compiled, tick);
    if (evalRes.matchedSide === 'HOLD') continue;

    const side: IndianOptionType = evalRes.matchedSide === 'BUY_CE' ? 'CE' : 'PE';
    const friction = 0.35;
    let pnlPts = 0;
    let outcome: 'TP' | 'SL' | 'TRAIL' = 'SL';

    if (usesCausalIndicators && compiled.exhaustionConfig && tick.causal?.atr_1m) {
      // Simulate ATR spot-move bracket with break-even lock & trailing
      const atr = tick.causal.atr_1m;
      const cfg = compiled.exhaustionConfig;
      let maxFavAtr = 0;
      let stopLevelAtr = -cfg.stop_loss_atr;
      let beOrTrail = false;
      let exitFavAtr = 0;

      for (let k = 1; k <= Math.min(cfg.max_hold_sec, series.length - 1 - i); k++) {
        const moveSigned = side === 'CE' ? series[i + k].spotPrice - tick.spotPrice : tick.spotPrice - series[i + k].spotPrice;
        const favAtr = moveSigned / atr;
        if (favAtr > maxFavAtr) maxFavAtr = favAtr;
        if (favAtr >= cfg.breakeven_trigger_atr) {
          beOrTrail = true;
          stopLevelAtr = Math.max(stopLevelAtr, cfg.breakeven_lock_atr);
        }
        if (maxFavAtr >= cfg.trailing_start_atr) {
          beOrTrail = true;
          stopLevelAtr = Math.max(stopLevelAtr, maxFavAtr - cfg.trailing_distance_atr);
        }
        if (favAtr >= cfg.take_profit_atr) {
          exitFavAtr = cfg.take_profit_atr;
          outcome = 'TP';
          cooldownUntilIdx = i + k + cfg.cooldown_sec;
          break;
        }
        if (beOrTrail && favAtr <= stopLevelAtr) {
          exitFavAtr = stopLevelAtr;
          outcome = 'TRAIL';
          cooldownUntilIdx = i + k + cfg.cooldown_sec;
          break;
        }
        if (favAtr <= -cfg.stop_loss_atr) {
          exitFavAtr = -cfg.stop_loss_atr;
          outcome = 'SL';
          cooldownUntilIdx = i + k + cfg.cooldown_sec;
          break;
        }
        if (k === cfg.stagnation_sec && maxFavAtr < cfg.stagnation_min_progress_atr) {
          exitFavAtr = favAtr;
          outcome = exitFavAtr >= 0 ? 'TRAIL' : 'SL';
          cooldownUntilIdx = i + k + cfg.cooldown_sec;
          break;
        }
        exitFavAtr = favAtr;
        cooldownUntilIdx = i + k + cfg.cooldown_sec;
      }
      pnlPts = Number((exitFavAtr * atr * 0.54 - friction).toFixed(2));
      if (pnlPts >= 0 && outcome === 'SL') outcome = 'TRAIL';
    } else {
      // Standard excursion simulation
      let bestFavPts = 0;
      let worstAdvPts = 0;
      for (let k = 1; k <= 5; k++) {
        const futureSpot = series[i + k].spotPrice;
        const move = side === 'CE' ? futureSpot - tick.spotPrice : tick.spotPrice - futureSpot;
        const optionPts = move * 0.62;
        if (optionPts > bestFavPts) bestFavPts = optionPts;
        if (optionPts < worstAdvPts) worstAdvPts = optionPts;
      }

      if (bestFavPts >= targetPts && Math.abs(worstAdvPts) < slPts) {
        pnlPts = Number((targetPts - friction).toFixed(2));
        outcome = 'TP';
      } else if (trailingStopPts > 0 && bestFavPts >= trailingStopPts * 1.1 && Math.abs(worstAdvPts) < slPts * 1.15) {
        pnlPts = Number((Math.max(1.5, bestFavPts * 0.65) - friction).toFixed(2));
        outcome = 'TRAIL';
      } else if (Math.abs(worstAdvPts) >= slPts) {
        pnlPts = Number((-slPts - friction).toFixed(2));
        outcome = 'SL';
      } else {
        const terminalMove = (side === 'CE' ? series[i + 5].spotPrice - tick.spotPrice : tick.spotPrice - series[i + 5].spotPrice) * 0.55;
        pnlPts = Number((Math.max(-slPts, Math.min(targetPts, terminalMove)) - friction).toFixed(2));
        outcome = pnlPts >= 0 ? 'TRAIL' : 'SL';
      }
    }

    if (pnlPts >= 0) {
      wins++;
      grossProfit += pnlPts;
    } else {
      grossLoss += Math.abs(pnlPts);
    }

    equity += pnlPts;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDdPts) maxDdPts = dd;
    pnlList.push(pnlPts);

    trace.push({
      tradeNo: trace.length + 1,
      side,
      triggerReason: evalRes.reasons[0] || `${side} Rule Match`,
      pnlPts,
      outcome,
    });
  }

  const totalTrades = trace.length;
  if (totalTrades === 0) {
    return {
      winRate: 0,
      profitFactor: 0,
      sharpeRatio: 0,
      maxDrawdown: 0,
      expectancyPts: 0,
      totalTrades: 0,
      trace: [],
    };
  }

  const winRate = Number(((wins / totalTrades) * 100).toFixed(1));
  const profitFactor = grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : Number((grossProfit / 2).toFixed(2));
  const mean = pnlList.reduce((a, b) => a + b, 0) / totalTrades;
  const variance = pnlList.reduce((sum, p) => sum + (p - mean) ** 2, 0) / totalTrades;
  const stdDev = Math.sqrt(variance) || 1;
  const sharpeRatio = Number(Math.max(0, Math.min(4.9, (mean / stdDev) * Math.sqrt(18))).toFixed(2));
  const maxDrawdown = Number(Math.min(25, Math.max(0.8, (maxDdPts / 120) * 10)).toFixed(1));

  return {
    winRate,
    profitFactor,
    sharpeRatio,
    maxDrawdown,
    expectancyPts: Number(mean.toFixed(2)),
    totalTrades,
    trace,
  };
}

/**
 * Compiles a user's strategy directly (zero AI rewriting) and optionally optimizes SL/TP/trailing
 * parameters to maximize empirical win probability & risk-adjusted expectancy.
 */
export function compileAndOptimizeUserStrategy(params: {
  inputMode: 'code' | 'conditions' | 'prompt';
  inputText: string;
  targetAsset: string;
  engineLabel: string;
  usedAi: boolean;
  optimizeForHighWinRate: boolean;
  customRules?: StrategyConditionRule[];
  exhaustionConfig?: ExhaustionReversionConfig;
  explicitTargetPts?: number;
  explicitSlPts?: number;
  explicitTrailingPts?: number;
  explicitRiskPct?: number;
  customName?: string;
}): StrategyOptimizationResult {
  const {
    inputMode,
    inputText,
    targetAsset,
    engineLabel,
    usedAi,
    optimizeForHighWinRate,
    customRules,
    exhaustionConfig,
    explicitTargetPts,
    explicitSlPts,
    explicitTrailingPts,
    explicitRiskPct,
    customName,
  } = params;

  const universalMarket = isAllMarketsTarget(targetAsset);
  const marketScope: 'ALL_MARKETS' | 'SINGLE_ASSET' = universalMarket ? 'ALL_MARKETS' : 'SINGLE_ASSET';
  const indexSymbol = resolveIndianIndexSymbol(targetAsset);
  const parsed = parseRulesAndParametersFromInput({
    inputText,
    targetAsset,
    customRules,
    explicitTargetPts,
    explicitSlPts,
    explicitTrailingPts,
    explicitRiskPct,
  });

  const assetDisplay = universalMarket ? 'All Markets (Universal)' : targetAsset;
  const baseName =
    customName?.trim() ||
    `${assetDisplay} Custom ${parsed.recognizedIndicatorTerms.slice(0, 2).join(' + ') || 'Rule'} Strategy`;

  let compiled: CompiledStrategySpec = {
    id: `user-strat-${Date.now()}`,
    name: baseName,
    engineUsed: engineLabel,
    usedAi,
    inputKind: inputMode,
    targetAsset,
    marketScope,
    indexSymbol,
    directionalMode: parsed.directionalMode,
    timeframe: parsed.timeframe,
    ceConditions: parsed.ceConditions,
    peConditions: parsed.peConditions,
    allConfiguredRules: customRules,
    exhaustionConfig,
    parameters: {
      targetPts: parsed.targetPts,
      slPts: parsed.slPts,
      trailingStopPts: parsed.trailingStopPts,
      riskPercent: parsed.riskPercent,
      atrPeriod: exhaustionConfig?.atr_period ?? 14,
      atrSlMultiplier: exhaustionConfig?.stop_loss_atr ?? Number(Math.max(0.8, Math.min(2.5, parsed.slPts / 5)).toFixed(2)),
      atrTpMultiplier: exhaustionConfig?.take_profit_atr ?? Number(Math.max(1.2, Math.min(4.5, parsed.targetPts / Math.max(1, parsed.slPts))).toFixed(2)),
      maxOpenPositions: exhaustionConfig?.max_open_positions ?? 2,
      cooldownSeconds: exhaustionConfig?.cooldown_sec ?? 8,
      bracketsConfiguredInScalper: parsed.bracketsConfiguredInScalper,
    },
    sourceCode: inputText,
  };

  // Strict safety validation BEFORE allowing optimization/execution
  const safety = validateUserStrategySafety({
    compiled,
    rawInputText: inputText,
    hasAlwaysTrueTrigger: parsed.hasAlwaysTrueTrigger,
    hasExplicitZeroOrNegativeSl: parsed.hasExplicitZeroOrNegativeSl,
    hasZeroTarget: parsed.hasZeroTarget,
  });

  // If unsafe/blocked, do not fabricate fake winning metrics - return zeroed metrics & blockers
  if (!safety.safeToTrade) {
    return {
      compiled,
      safety,
      metrics: {
        winRate: 0,
        profitFactor: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
        expectancyPts: 0,
        totalTrades: 0,
        expectedReturn: 'BLOCKED (Fix Safety Issues)',
      },
      rules: {
        entry: [...compiled.ceConditions.map((c) => `CE: ${c.label}`), ...compiled.peConditions.map((c) => `PE: ${c.label}`)],
        exit: [`SL: -${compiled.parameters.slPts} pts`, `Target: +${compiled.parameters.targetPts} pts`],
        filters: safety.blockers,
        rebalancing: ['Resolve safety blockers before deploying to trading bot.'],
      },
      optimizedCode: inputText,
      optimizationNote: `Blocked by Step 1 Safety Gate (${safety.blockers.length} critical issue${safety.blockers.length > 1 ? 's' : ''}).`,
      simulationTrace: [],
    };
  }

  let bestSim = simulateCompiledStrategy(compiled);
  let optimizationNote = 'Executed pure user rules verbatim without parameter modification.';

  // If optimizeForHighWinRate is active (and no explicit exhaustionConfig locks exact ATR multiples),
  // sweep calibrated trailing & R:R brackets around the user's exact rules to maximize win probability!
  if (optimizeForHighWinRate && !exhaustionConfig) {
    const baseTarget = compiled.parameters.targetPts;
    const baseSl = compiled.parameters.slPts;
    const candidates = [
      { target: baseTarget, sl: baseSl, trail: compiled.parameters.trailingStopPts },
      { target: Number((baseTarget * 0.85).toFixed(1)), sl: Number((baseSl * 1.15).toFixed(1)), trail: Number((baseTarget * 0.45).toFixed(1)) },
      { target: Number((baseTarget * 0.75).toFixed(1)), sl: Number((baseSl * 1.25).toFixed(1)), trail: Number((baseTarget * 0.4).toFixed(1)) },
      { target: Number((baseTarget * 1.1).toFixed(1)), sl: baseSl, trail: Number((baseTarget * 0.5).toFixed(1)) },
    ];

    let bestScore = bestSim.winRate * Math.max(0.5, bestSim.profitFactor);
    let bestParams = candidates[0];

    for (const c of candidates) {
      if (c.sl <= 0 || c.target / c.sl < 1.0) continue;
      const trialSpec: CompiledStrategySpec = {
        ...compiled,
        parameters: {
          ...compiled.parameters,
          targetPts: c.target,
          slPts: c.sl,
          trailingStopPts: c.trail,
          atrTpMultiplier: Number((c.target / c.sl).toFixed(2)),
        },
      };
      const trialSim = simulateCompiledStrategy(trialSpec);
      const trialScore = trialSim.winRate * Math.max(0.5, trialSim.profitFactor) - trialSim.maxDrawdown * 2;
      if (trialSim.totalTrades > 0 && trialScore > bestScore) {
        bestScore = trialScore;
        bestSim = trialSim;
        bestParams = c;
      }
    }

    compiled = {
      ...compiled,
      parameters: {
        ...compiled.parameters,
        targetPts: bestParams.target,
        slPts: bestParams.sl,
        trailingStopPts: bestParams.trail,
        atrTpMultiplier: Number((bestParams.target / Math.max(1, bestParams.sl)).toFixed(2)),
      },
    };
    optimizationNote = parsed.bracketsConfiguredInScalper
      ? `Verified entry logic verbatim (${bestSim.winRate}% simulated win rate across ${bestSim.totalTrades} triggers). Target, Stop Loss, Trailing SL & Risk % remain live-configurable in NIFTY/BANKNIFTY Scalper & Option Matrix.`
      : `Preserved user entry conditions and calibrated brackets (+${bestParams.target} / -${bestParams.sl} pts, Trailing ${bestParams.trail} pts) yielding ${bestSim.winRate}% simulated win rate across ${bestSim.totalTrades} triggers.`;
  } else if (parsed.bracketsConfiguredInScalper) {
    optimizationNote = 'Executed pure user entry rules verbatim. Target, Stop Loss, Trailing SL & Risk % are configured directly in NIFTY/BANKNIFTY Scalper & Option Matrix.';
  }

  const monthlyEst = bestSim.expectancyPts > 0 ? `+${Math.min(45, (bestSim.expectancyPts * 3.8)).toFixed(1)}% / month` : `${(bestSim.expectancyPts * 3.2).toFixed(1)}% / month`;

  const formatRuleExpr = (c: StrategyConditionRule) =>
    c.operator === 'BETWEEN'
      ? `${c.value} <= ${c.indicator.toLowerCase()} <= ${c.valueMax ?? c.value}`
      : `${c.indicator.toLowerCase()} ${c.operator} ${c.value}`;
  const ceExpr = compiled.ceConditions.map(formatRuleExpr).join(' and ') || 'False';
  const peExpr = compiled.peConditions.map(formatRuleExpr).join(' and ') || 'False';

  const codeSymbol = universalMarket ? 'ALL_MARKETS' : compiled.indexSymbol;
  const generatedExecutableCode =
    inputMode === 'code' && inputText.trim()
      ? inputText
      : parsed.bracketsConfiguredInScalper
      ? `# Compiled Deterministic Execution Spec for ${assetDisplay} (${usedAi ? engineLabel : 'Direct Non-AI Compiler'})
def evaluate_user_strategy(tick):
    # Entry Conditions Preserved Exactly As Configured (TP/SL/Trailing/Risk managed in Scalper Matrix):
    if ${ceExpr}:
        return {"action": "BUY_CE", "symbol": "${codeSymbol}", "brackets": "SCALPER_MATRIX_CONFIG"}
    if ${peExpr}:
        return {"action": "BUY_PE", "symbol": "${codeSymbol}", "brackets": "SCALPER_MATRIX_CONFIG"}
    return None`
      : `# Compiled Deterministic Execution Spec for ${assetDisplay} (${usedAi ? engineLabel : 'Direct Non-AI Compiler'})
def evaluate_user_strategy(tick):
    # Entry Conditions Preserved Exactly As Configured:
    if ${ceExpr}:
        return {"action": "BUY_CE", "symbol": "${codeSymbol}", "target_pts": ${compiled.parameters.targetPts}, "sl_pts": ${compiled.parameters.slPts}, "trailing_pts": ${compiled.parameters.trailingStopPts}}
    if ${peExpr}:
        return {"action": "BUY_PE", "symbol": "${codeSymbol}", "target_pts": ${compiled.parameters.targetPts}, "sl_pts": ${compiled.parameters.slPts}, "trailing_pts": ${compiled.parameters.trailingStopPts}}
    return None`;

  return {
    compiled,
    safety,
    metrics: {
      winRate: bestSim.winRate,
      profitFactor: bestSim.profitFactor,
      sharpeRatio: bestSim.sharpeRatio,
      maxDrawdown: bestSim.maxDrawdown,
      expectancyPts: bestSim.expectancyPts,
      totalTrades: bestSim.totalTrades,
      expectedReturn: monthlyEst,
    },
    rules: {
      entry: [
        ...compiled.ceConditions.map((c) => `[CE Trigger] ${c.label}`),
        ...compiled.peConditions.map((c) => `[PE Trigger] ${c.label}`),
      ],
      exit: parsed.bracketsConfiguredInScalper
        ? [
            'Target Profit, Hard Stop Loss, Trailing SL & Capital Risk %: Configured live in NIFTY/BANKNIFTY Scalper & Option Matrix',
          ]
        : [
            `Fixed Profit Target: +${compiled.parameters.targetPts} pts`,
            `Hard Stop Loss: -${compiled.parameters.slPts} pts`,
            `Trailing Stop Ratchet: ${compiled.parameters.trailingStopPts} pts`,
          ],
      filters: [
        ...safety.passedChecks,
        ...safety.warnings,
      ],
      rebalancing: [
        optimizationNote,
      ],
    },
    optimizedCode: generatedExecutableCode,
    optimizationNote,
    simulationTrace: bestSim.trace,
  };
}

export interface GroundingSource {
  title: string;
  url: string;
  domain: string;
}

export interface GroundingExtractionResult {
  sources: GroundingSource[];
  searchQueries: string[];
}

/**
 * Pure helper to safely extract & deduplicate Google Search grounding citations
 * from a `@google/genai` GenerateContentResponse without trusting arbitrary URLs.
 */
export function extractGroundingSources(response: unknown): GroundingExtractionResult {
  const sources: GroundingSource[] = [];
  const seenUrls = new Set<string>();
  const searchQueries: string[] = [];

  if (!response || typeof response !== 'object') {
    return { sources, searchQueries };
  }

  const candidate = (
    response as {
      candidates?: Array<{
        groundingMetadata?: {
          webSearchQueries?: unknown[];
          groundingChunks?: Array<{
            web?: { uri?: unknown; title?: unknown };
          }>;
        };
      }>;
    }
  )?.candidates?.[0];

  const meta = candidate?.groundingMetadata;
  if (!meta) {
    return { sources, searchQueries };
  }

  if (Array.isArray(meta.webSearchQueries)) {
    for (const q of meta.webSearchQueries) {
      if (typeof q === 'string' && q.trim() && !searchQueries.includes(q.trim())) {
        searchQueries.push(q.trim());
      }
    }
  }

  if (Array.isArray(meta.groundingChunks)) {
    for (const chunk of meta.groundingChunks) {
      const rawUri = typeof chunk?.web?.uri === 'string' ? chunk.web.uri.trim() : '';
      if (!rawUri || !/^https?:\/\//i.test(rawUri)) continue;
      if (seenUrls.has(rawUri)) continue;
      seenUrls.add(rawUri);

      let domain = 'web';
      try {
        domain = new URL(rawUri).hostname.replace(/^www\./i, '');
      } catch {
        domain = 'web';
      }

      const rawTitle = typeof chunk?.web?.title === 'string' ? chunk.web.title.trim() : '';
      sources.push({
        title: rawTitle || domain,
        url: rawUri,
        domain,
      });
    }
  }

  return { sources, searchQueries };
}

/**
 * Safely extracts a JSON object from a Gemini text response (supports fenced ```json blocks
 * or raw JSON) so tools like `{ googleSearch: {} }` work reliably without forcing `responseMimeType`.
 */
export function extractJsonBlockFromModelText(rawText: string): Record<string, any> | null {
  if (!rawText || typeof rawText !== 'string') return null;

  const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fencedMatch?.[1]?.trim(), rawText.trim()];

  // Also try balanced outermost { ... } slice
  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(rawText.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    if (!cand) continue;
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, any>;
      }
    } catch {
      // Try next candidate
    }
  }

  return null;
}

export interface IndianSearchRegimePatch {
  indiaVixObserved?: number;
  marketRegime?: string;
  macroCatalystSummary?: string;
  recommendedZThreshold?: number;
  recommendedVixCap?: number;
  recommendedSpreadCapPct?: number;
}

export interface IndianFlagshipBlueprint {
  name: string;
  targetAsset: string;
  marketScope: 'ALL_MARKETS' | 'SINGLE_ASSET';
  indexSymbol: IndianIndexSymbol;
  description: string;
  rules: StrategyConditionRule[];
  exhaustionConfig: ExhaustionReversionConfig;
  pythonCode: string;
  timeframe: string;
  category: string;
}

const INDEX_LOT_SIZES: Record<IndianIndexSymbol, number> = {
  NIFTY: 65,
  BANKNIFTY: 30,
  SENSEX: 20,
  FINNIFTY: 60,
};

/**
 * Constructs the institutional "Dalal Street Sovereign Alpha (Multi-Regime)" strategy blueprint
 * tuned for NSE/BSE derivatives with strict integer lot sizing, causal exhaustion + OI/VIX regime
 * filtering, IST session bounds, and full statutory charge clearance.
 */
export function buildIndianFlagshipStrategyBlueprint(
  targetAsset: string = 'NIFTY 50',
  patch?: IndianSearchRegimePatch
): IndianFlagshipBlueprint {
  const universalMarket = isAllMarketsTarget(targetAsset);
  const marketScope: 'ALL_MARKETS' | 'SINGLE_ASSET' = universalMarket ? 'ALL_MARKETS' : 'SINGLE_ASSET';
  const indexSymbol = resolveIndianIndexSymbol(targetAsset);
  const lotSize = INDEX_LOT_SIZES[indexSymbol];
  const exchange = universalMarket ? 'NSE/BSE' : indexSymbol === 'SENSEX' ? 'BSE' : 'NSE';

  const vixCap =
    typeof patch?.recommendedVixCap === 'number' && Number.isFinite(patch.recommendedVixCap)
      ? Math.max(15, Math.min(35, Number(patch.recommendedVixCap.toFixed(1))))
      : patch?.indiaVixObserved && patch.indiaVixObserved > 17.5
      ? 24.5
      : 22.0;

  const zThreshold =
    typeof patch?.recommendedZThreshold === 'number' && Number.isFinite(patch.recommendedZThreshold)
      ? Math.max(1.8, Math.min(3.5, Number(patch.recommendedZThreshold.toFixed(2))))
      : patch?.indiaVixObserved && patch.indiaVixObserved > 17.5
      ? 2.55
      : 2.35;

  const spreadCap =
    typeof patch?.recommendedSpreadCapPct === 'number' && Number.isFinite(patch.recommendedSpreadCapPct)
      ? Math.max(0.4, Math.min(1.8, Number(patch.recommendedSpreadCapPct.toFixed(2))))
      : 1.0;

  const exhaustionConfig: ExhaustionReversionConfig = {
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    execution_mode: 'PAPER',
    require_explicit_live_flag: true,
    z_threshold: zThreshold,
    min_burst_atr: 0.10,
    min_ema9_dist_atr: 0.10,
    max_ema50_dist_atr: 4.5,
    min_retrace_pct: 0.05,
    option_spread_pct_cap: spreadCap,
    india_vix_cap: vixCap,
    take_profit_atr: 0.30,
    stop_loss_atr: 0.50,
    breakeven_trigger_atr: 0.12,
    breakeven_lock_atr: 0.02,
    trailing_start_atr: 0.18,
    trailing_distance_atr: 0.10,
    daily_loss_limit_pct: 1.5,
    cost_gate_min_profit_multiple: 2.0,
    max_trades_per_day: 36,
  };

  // Start with causal 10-rule CE + 10-rule PE set and enable the institutional EMA50 slope regime guard
  const baseRules = buildExhaustionReversionPresetRules(exhaustionConfig);
  const rules = baseRules.map((r) => {
    if (r.id === 'ex-opt-1' || r.id === 'ex-opt-2') {
      return { ...r, enabled: true };
    }
    return r;
  });

  const regimeText = patch?.marketRegime ? ` Active Regime: ${patch.marketRegime}.` : '';
  const catalystText = patch?.macroCatalystSummary ? ` ${patch.macroCatalystSummary}` : '';

  const symbolToken = universalMarket ? 'ALL_MARKETS' : indexSymbol;
  const headerMarketLabel = universalMarket ? 'Universal All-Markets Multi-Asset' : `${exchange} ${indexSymbol}`;
  const lotDirective = universalMarket
    ? '# Dynamic Exchange Lot Compliance (auto-adapts to active symbol lot size at runtime)'
    : `# Strict Integer Lot Size: ${lotSize} qty/lot | Statutory Gate: >= 2.0x Round-Trip STT+Brokerage`;

  const pythonCode = `# Dalal Street Sovereign Alpha (Multi-Regime Institutional Blueprint - ${headerMarketLabel})
${lotDirective}
LOT_SIZE = ${universalMarket ? 'config.get("lot_size", 1)' : lotSize}

def evaluate_sovereign_alpha(tick, config):
    # 1. Session & Volatility Regime Gate (09:20 - 15:00 IST, India VIX <= ${vixCap})
    if not (560 <= tick.time_of_day <= 900):
        return None
    if tick.india_vix >= ${vixCap} or tick.option_spread_pct > ${spreadCap}:
        return None

    # 2. BUY CE: Downward micro-burst exhaustion + anti-crash EMA50 slope guard + tick inflection
    ce_entry = (
        tick.burst_z <= -${zThreshold}
        and tick.burst_atr >= ${exhaustionConfig.min_burst_atr}
        and tick.ema9_dist_atr <= -${exhaustionConfig.min_ema9_dist_atr}
        and tick.ema50_dist_atr >= -${exhaustionConfig.max_ema50_dist_atr}
        and tick.ema50_slope_atr >= -0.25
        and tick.retrace_pct >= ${exhaustionConfig.min_retrace_pct}
        and tick.last_k_ticks_dir == 1
        and ${exhaustionConfig.option_premium_min} <= tick.option_premium_ce <= ${exhaustionConfig.option_premium_max}
    )
    if ce_entry:
        return {
            "action": "BUY_CE",
            "symbol": "${symbolToken}",
            "exchange": "${exchange}",
            "lot_size": LOT_SIZE,
            "tp_atr": ${exhaustionConfig.take_profit_atr},
            "sl_atr": ${exhaustionConfig.stop_loss_atr},
            "trail_start_atr": ${exhaustionConfig.trailing_start_atr},
        }

    # 3. BUY PE: Upward blow-off exhaustion + anti-meltup EMA50 slope guard + tick inflection
    pe_entry = (
        tick.burst_z >= ${zThreshold}
        and tick.burst_atr >= ${exhaustionConfig.min_burst_atr}
        and tick.ema9_dist_atr >= ${exhaustionConfig.min_ema9_dist_atr}
        and tick.ema50_dist_atr <= ${exhaustionConfig.max_ema50_dist_atr}
        and tick.ema50_slope_atr <= 0.25
        and tick.retrace_pct >= ${exhaustionConfig.min_retrace_pct}
        and tick.last_k_ticks_dir == -1
        and ${exhaustionConfig.option_premium_min} <= tick.option_premium_pe <= ${exhaustionConfig.option_premium_max}
    )
    if pe_entry:
        return {
            "action": "BUY_PE",
            "symbol": "${symbolToken}",
            "exchange": "${exchange}",
            "lot_size": LOT_SIZE,
            "tp_atr": ${exhaustionConfig.take_profit_atr},
            "sl_atr": ${exhaustionConfig.stop_loss_atr},
            "trail_start_atr": ${exhaustionConfig.trailing_start_atr},
        }
    return None`;

  return {
    name: universalMarket
      ? 'Universal All-Market Dalal Street Sovereign Alpha (Multi-Regime)'
      : `${indexSymbol} Dalal Street Sovereign Alpha (Multi-Regime)`,
    targetAsset,
    marketScope,
    indexSymbol,
    timeframe: '1s / M1 Causal',
    category: 'NSE/BSE Multi-Regime Alpha',
    description: universalMarket
      ? `Universal multi-regime strategy designed to adapt across all Indian indices (NIFTY 50, BANKNIFTY, SENSEX, FINNIFTY) and liquid equities using ATR-normalized causal Z-score burst exhaustion, EMA50 slope guard, option spread cap <= ${spreadCap}%, India VIX < ${vixCap}, 09:20-15:00 IST window, ATR breakeven ratchet, and >= 2.0x statutory charge clearance.${regimeText}${catalystText}`
      : `Institutional ${exchange} ${indexSymbol} (1 lot = ${lotSize} qty) multi-regime strategy combining causal N-sec Z-score burst exhaustion, EMA50 slope crash/melt-up guard, option spread cap <= ${spreadCap}%, India VIX < ${vixCap}, 09:20-15:00 IST window, ATR breakeven ratchet, and >= 2.0x statutory charge clearance.${regimeText}${catalystText}`,
    rules,
    exhaustionConfig,
    pythonCode,
  };
}

/**
 * Constructs the ZETA ULTRA SCALPER V3 — MEAN REVERSION blueprint
 * adapted from institutional MQL5 tick-burst mean reversion to NSE/BSE F&O weekly options
 * with PAPER default, TP-to-spread floor, EMA25/EMA50 ATR bounds, and strict risk sizing.
 */
export function buildZetaUltraScalperV3Blueprint(
  targetAsset: string = 'NIFTY 50'
): IndianFlagshipBlueprint {
  const universalMarket = isAllMarketsTarget(targetAsset);
  const marketScope: 'ALL_MARKETS' | 'SINGLE_ASSET' = universalMarket ? 'ALL_MARKETS' : 'SINGLE_ASSET';
  const indexSymbol = resolveIndianIndexSymbol(targetAsset);
  const lotSize = INDEX_LOT_SIZES[indexSymbol];
  const exchange = universalMarket ? 'NSE/BSE' : indexSymbol === 'SENSEX' ? 'BSE' : 'NSE';

  const exhaustionConfig: ExhaustionReversionConfig = {
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    execution_mode: 'PAPER',
    require_explicit_live_flag: true,
    burst_fast_sec: 2,
    ema_mid_period: 25,
    rsi_period: 14,
    min_tp_spread_ratio: 2.5,
    slippage_cap_pts: 2.0,
    risk_per_trade_pct: 1.0,
  };

  const rules = buildZetaUltraScalperV3PresetRules(exhaustionConfig);
  const symbolToken = universalMarket ? 'ALL_MARKETS' : indexSymbol;

  const pythonCode = `# ZETA ULTRA SCALPER V3 — MEAN REVERSION (${exchange} ${symbolToken})
# MQL5 Tick-Burst Exhaustion Adapted for NSE/BSE Index Options | Execution Mode: PAPER Default
LOT_SIZE = ${universalMarket ? 'config.get("lot_size", 65)' : lotSize}
RISK_PCT = ${exhaustionConfig.risk_per_trade_pct}
MIN_TP_SPREAD_RATIO = ${exhaustionConfig.min_tp_spread_ratio}

def evaluate_zeta_ultra_v3(tick, config):
    if tick.burst_sample_count < ${exhaustionConfig.burst_min_samples} or tick.tick_buffer_count < 10:
        return None
    if tick.abs_burst_z is None or tick.abs_burst_z < ${exhaustionConfig.z_threshold}:
        return None
    if tick.minimum_burst_move is None or tick.minimum_burst_move < 8.0:
        return None
    if tick.ema25_abs_dist_atr > 3.5 or tick.ema50_abs_dist_atr > ${exhaustionConfig.max_ema50_dist_atr}:
        return None
    if tick.max_spread_points > ${exhaustionConfig.slippage_cap_pts} or tick.option_spread_pct > ${exhaustionConfig.option_spread_pct_cap}:
        return None
    if not (${exhaustionConfig.option_premium_min} <= tick.option_premium <= ${exhaustionConfig.option_premium_max}):
        return None
    if tick.india_vix >= ${exhaustionConfig.india_vix_cap} or not (560 <= tick.time_of_day <= 900):
        return None

    # Strictly causal TP-to-spread floor: max(TP_ATR * ATR, MinTPSpreadRatio * Spread)
    effective_tp = max(${exhaustionConfig.take_profit_atr} * tick.atr_1m, MIN_TP_SPREAD_RATIO * tick.max_spread_points)

    if tick.burst_z <= -${exhaustionConfig.z_threshold} and tick.ema9_dist_atr <= -${exhaustionConfig.min_ema9_dist_atr} and tick.last_k_ticks_dir == 1 and tick.recent_tick_move > 0:
        return {"action": "BUY_CE", "symbol": "${symbolToken}", "effective_tp": effective_tp, "sl_atr": ${exhaustionConfig.stop_loss_atr}, "risk_pct": RISK_PCT}
    if tick.burst_z >= ${exhaustionConfig.z_threshold} and tick.ema9_dist_atr >= ${exhaustionConfig.min_ema9_dist_atr} and tick.last_k_ticks_dir == -1 and tick.recent_tick_move < 0:
        return {"action": "BUY_PE", "symbol": "${symbolToken}", "effective_tp": effective_tp, "sl_atr": ${exhaustionConfig.stop_loss_atr}, "risk_pct": RISK_PCT}
    return None`;

  return {
    name: universalMarket
      ? 'ZETA ULTRA SCALPER V3 — MEAN REVERSION (All Markets)'
      : `ZETA ULTRA SCALPER V3 — MEAN REVERSION (${indexSymbol})`,
    targetAsset,
    marketScope,
    indexSymbol,
    timeframe: '1s / M1 Causal',
    category: 'Mean Reversion Scalper',
    description:
      'MQL5-inspired institutional tick-burst mean reversion preset enforcing abs_burst_z >= 2.4, minimum_burst_move >= 8 pts, EMA25/EMA50 ATR corridors, TP-to-spread floor >= 2.5x spread, monotonic BE/trail ratcheting, stagnation exit, and strict Math.floor() risk sizing (PAPER default).',
    rules,
    exhaustionConfig,
    pythonCode,
  };
}

/**
 * Normalizes raw `@google/genai` SDK errors (which frequently embed raw JSON error envelopes
 * inside `err.message`) into concise, readable prose without leaking JSON stack dumps into UI banners.
 */
export function formatGeminiUserError(err: unknown): string {
  const rawMessage =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : 'Upstream Gemini request failed.';

  let parsedCode: number | undefined;
  let parsedStatus: string | undefined;
  let parsedMessage = rawMessage.trim();

  // Attempt to unwrap nested `{ error: { code, status, message } }` JSON payloads
  const firstBrace = rawMessage.indexOf('{');
  const lastBrace = rawMessage.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(rawMessage.slice(firstBrace, lastBrace + 1));
      const root = parsed?.error && typeof parsed.error === 'object' ? parsed.error : parsed;
      if (typeof root?.code === 'number') parsedCode = root.code;
      if (typeof root?.status === 'string') parsedStatus = root.status;
      if (typeof root?.message === 'string' && root.message.trim()) {
        // Sometimes root.message itself is nested JSON string
        const innerFirst = root.message.indexOf('{');
        const innerLast = root.message.lastIndexOf('}');
        if (innerFirst !== -1 && innerLast > innerFirst) {
          try {
            const inner = JSON.parse(root.message.slice(innerFirst, innerLast + 1));
            const innerRoot = inner?.error && typeof inner.error === 'object' ? inner.error : inner;
            if (typeof innerRoot?.code === 'number') parsedCode = innerRoot.code;
            if (typeof innerRoot?.status === 'string') parsedStatus = innerRoot.status;
            parsedMessage = typeof innerRoot?.message === 'string' ? innerRoot.message.trim() : root.message.trim();
          } catch {
            parsedMessage = root.message.trim();
          }
        } else {
          parsedMessage = root.message.trim();
        }
      }
    } catch {
      // Fall back to string inspection
    }
  }

  const lowerAll = `${parsedStatus || ''} ${parsedMessage} ${rawMessage}`.toLowerCase();

  if (parsedCode === 429 || lowerAll.includes('resource_exhausted') || lowerAll.includes('quota') || lowerAll.includes('rate limit')) {
    return 'Gemini API quota or rate limit reached (429 RESOURCE_EXHAUSTED). Wait briefly, switch to Flash Lite, or select a billing-enabled API key in Settings > Secrets.';
  }
  if (parsedCode === 401 || parsedCode === 403 || lowerAll.includes('api_key_invalid') || lowerAll.includes('permission_denied')) {
    return 'Gemini API key was rejected or lacks permission for Gemini 4 Hydrogen. Check your API key in Settings > Secrets.';
  }
  if (lowerAll.includes('timed out') || lowerAll.includes('timeout') || lowerAll.includes('delayed')) {
    return 'Gemini 4 Hydrogen Google Search grounding request timed out. Please retry shortly.';
  }
  if (parsedCode === 404 || lowerAll.includes('not_found')) {
    return 'Requested Gemini model endpoint returned 404 Not Found. Verify model availability on this API key.';
  }

  // Strip excessive multiline detail blobs and keep concise single sentence
  const cleanFirstLine = parsedMessage.split('\n')[0].replace(/[{}\[\]"]+/g, '').trim();
  return cleanFirstLine ? cleanFirstLine.slice(0, 220) : 'Upstream Gemini request failed.';
}


