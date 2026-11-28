/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { StrategyPreset } from '../data/flagshipReport.ts';
import type { IndianIndexSymbol, IndianScalpOrder } from '../types/index.ts';
import type { AlgoDirectionalMode } from './autonomousScalperEngine.ts';
import type { FractionalScalingMode } from './indianFnoCalculations.ts';
import {
  INITIAL_PROFIT_LOCK_STATE,
  type ProfitLockRuntimeState,
} from './profitLock.ts';

export const SCALPER_WORKSPACE_STORAGE_KEY = 'aureus_scalper_workspace_v1';

export interface ArchivedScalpOrder extends IndianScalpOrder {
  archivedDateIst: string;
}

export interface PersistedScalperDailyState {
  dateIst: string;
  orders: IndianScalpOrder[];
  circuitBreakerTripped: boolean;
  circuitBreakerTripReason: string | null;
  circuitBreakerTripTime: number | null;
  profitLockState: ProfitLockRuntimeState;
}

export interface PersistedScalperWorkspace {
  version: 1;
  updatedAt: number;
  selectedSymbol: IndianIndexSymbol;
  activeStrategyTitle: string;
  deployedStrategy: StrategyPreset | null;
  algoDirectionalMode: AlgoDirectionalMode;
  targetPoints: number;
  slPoints: number;
  trailingSl: boolean;
  trailingTriggerPts: number;
  trailingDistancePts: number;
  riskPerTradePct: number;
  lots: number;
  autoAdaptiveSizing: boolean;
  fractionalScalingMode: FractionalScalingMode;
  autoScalperActive: boolean;
  initialMargin: number;
  circuitBreakerEnabled: boolean;
  circuitBreakerThresholdPct: number;
  profitLockEnabled: boolean;
  profitLockActivationPct: number;
  dailyState: PersistedScalperDailyState;
  previousDaysHistory: ArchivedScalpOrder[];
}

export function getIstDateKey(timestampMs: number = Date.now()): string {
  return new Date(timestampMs).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function getDefaultScalperWorkspace(
  defaultOrders: IndianScalpOrder[] = [],
  todayIst: string = getIstDateKey()
): PersistedScalperWorkspace {
  return {
    version: 1,
    updatedAt: 0,
    selectedSymbol: 'NIFTY',
    activeStrategyTitle: 'NIFTY 50 9-EMA + VWAP Gamma Micro-Scalper',
    deployedStrategy: null,
    algoDirectionalMode: 'AUTO_DUAL',
    targetPoints: 8,
    slPoints: 4,
    trailingSl: true,
    trailingTriggerPts: 4,
    trailingDistancePts: 2.5,
    riskPerTradePct: 1.0,
    lots: 2,
    autoAdaptiveSizing: true,
    fractionalScalingMode: 'EXCHANGE_OTM_FLOOR',
    autoScalperActive: true,
    initialMargin: 100000,
    circuitBreakerEnabled: true,
    circuitBreakerThresholdPct: 8,
    profitLockEnabled: true,
    profitLockActivationPct: 10,
    dailyState: {
      dateIst: todayIst,
      orders: defaultOrders,
      circuitBreakerTripped: false,
      circuitBreakerTripReason: null,
      circuitBreakerTripTime: null,
      profitLockState: { ...INITIAL_PROFIT_LOCK_STATE },
    },
    previousDaysHistory: [],
  };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Resolves a saved workspace snapshot for the current IST trading day.
 * - Always preserves strategy deployment, capital/deposit, Target/SL/Trailing SL,
 *   lots, adaptive sizing, Circuit Breaker %, and Profit Shield % across reloads and days.
 * - On the same IST day: restores active/closed orders, Circuit Breaker state, and Profit Shield floor.
 * - On a new IST day: archives previous day's closed orders into previousDaysHistory and starts
 *   today with fresh daily P&L (orders = [], daily locks reset) so yesterday's P&L never breaks today's limits.
 */
export function resolveRestoredScalperWorkspace(
  rawSaved: Partial<PersistedScalperWorkspace> | null | undefined,
  currentIstDate: string = getIstDateKey(),
  fallbackDefaultOrders: IndianScalpOrder[] = []
): PersistedScalperWorkspace {
  const base = getDefaultScalperWorkspace(fallbackDefaultOrders, currentIstDate);
  if (!rawSaved || typeof rawSaved !== 'object') {
    return base;
  }

  const validSymbol: IndianIndexSymbol =
    rawSaved.selectedSymbol === 'NIFTY' ||
    rawSaved.selectedSymbol === 'BANKNIFTY' ||
    rawSaved.selectedSymbol === 'SENSEX' ||
    rawSaved.selectedSymbol === 'FINNIFTY'
      ? rawSaved.selectedSymbol
      : base.selectedSymbol;

  const validDir: AlgoDirectionalMode =
    rawSaved.algoDirectionalMode === 'AUTO_DUAL' ||
    rawSaved.algoDirectionalMode === 'CE_ONLY' ||
    rawSaved.algoDirectionalMode === 'PE_ONLY'
      ? rawSaved.algoDirectionalMode
      : base.algoDirectionalMode;

  const validScaling: FractionalScalingMode =
    rawSaved.fractionalScalingMode === 'EXCHANGE_OTM_FLOOR' ||
    rawSaved.fractionalScalingMode === 'PAPER_MICRO_LOT'
      ? rawSaved.fractionalScalingMode
      : base.fractionalScalingMode;

  const savedDaily = rawSaved.dailyState;
  const savedDate = typeof savedDaily?.dateIst === 'string' ? savedDaily.dateIst : '';
  const isSameDay = savedDate === currentIstDate;

  const existingArchive: ArchivedScalpOrder[] = Array.isArray(rawSaved.previousDaysHistory)
    ? rawSaved.previousDaysHistory.slice(0, 100)
    : [];

  let nextOrders: IndianScalpOrder[];
  let nextArchive: ArchivedScalpOrder[] = existingArchive;
  let nextCbTripped = false;
  let nextCbReason: string | null = null;
  let nextCbTime: number | null = null;
  let nextProfitLockState: ProfitLockRuntimeState = { ...INITIAL_PROFIT_LOCK_STATE };

  if (isSameDay && savedDaily) {
    nextOrders = Array.isArray(savedDaily.orders) ? savedDaily.orders.slice(0, 200) : fallbackDefaultOrders;
    nextCbTripped = Boolean(savedDaily.circuitBreakerTripped);
    nextCbReason = typeof savedDaily.circuitBreakerTripReason === 'string' ? savedDaily.circuitBreakerTripReason : null;
    nextCbTime = typeof savedDaily.circuitBreakerTripTime === 'number' ? savedDaily.circuitBreakerTripTime : null;
    nextProfitLockState = savedDaily.profitLockState
      ? { ...INITIAL_PROFIT_LOCK_STATE, ...savedDaily.profitLockState }
      : { ...INITIAL_PROFIT_LOCK_STATE };
  } else {
    // New trading day rollover: move yesterday's closed/settled trades to archive, start today's P&L clean
    const priorOrders = Array.isArray(savedDaily?.orders) ? savedDaily!.orders : [];
    const archivedLabelDate = savedDate || 'prev';
    const newlyArchived: ArchivedScalpOrder[] = priorOrders
      .filter((o) => o && o.status !== 'PENDING' && o.status !== 'CANCELLED')
      .map((o) => ({
        ...o,
        status: o.status === 'OPEN' ? 'SQUARED_OFF' : o.status,
        archivedDateIst: archivedLabelDate,
      }));
    nextArchive = [...newlyArchived, ...existingArchive].slice(0, 100);
    nextOrders = [];
  }

  return {
    version: 1,
    updatedAt: typeof rawSaved.updatedAt === 'number' ? rawSaved.updatedAt : Date.now(),
    selectedSymbol: validSymbol,
    activeStrategyTitle:
      typeof rawSaved.activeStrategyTitle === 'string' && rawSaved.activeStrategyTitle.trim()
        ? rawSaved.activeStrategyTitle
        : base.activeStrategyTitle,
    deployedStrategy: rawSaved.deployedStrategy ?? null,
    algoDirectionalMode: validDir,
    targetPoints: clampNum(rawSaved.targetPoints, 1, 500, base.targetPoints),
    slPoints: clampNum(rawSaved.slPoints, 1, 500, base.slPoints),
    trailingSl: typeof rawSaved.trailingSl === 'boolean' ? rawSaved.trailingSl : base.trailingSl,
    trailingTriggerPts: clampNum(rawSaved.trailingTriggerPts, 0.5, 200, base.trailingTriggerPts),
    trailingDistancePts: clampNum(rawSaved.trailingDistancePts, 0.5, 200, base.trailingDistancePts),
    riskPerTradePct: clampNum(rawSaved.riskPerTradePct, 0.1, 25, base.riskPerTradePct),
    lots: clampNum(rawSaved.lots, 0.05, 500, base.lots),
    autoAdaptiveSizing:
      typeof rawSaved.autoAdaptiveSizing === 'boolean' ? rawSaved.autoAdaptiveSizing : base.autoAdaptiveSizing,
    fractionalScalingMode: validScaling,
    autoScalperActive:
      isSameDay && (nextCbTripped || nextProfitLockState.triggered)
        ? false
        : typeof rawSaved.autoScalperActive === 'boolean'
        ? rawSaved.autoScalperActive
        : base.autoScalperActive,
    initialMargin: clampNum(rawSaved.initialMargin, 500, 100000000, base.initialMargin),
    circuitBreakerEnabled:
      typeof rawSaved.circuitBreakerEnabled === 'boolean'
        ? rawSaved.circuitBreakerEnabled
        : base.circuitBreakerEnabled,
    circuitBreakerThresholdPct: clampNum(
      rawSaved.circuitBreakerThresholdPct,
      1,
      100,
      base.circuitBreakerThresholdPct
    ),
    profitLockEnabled:
      typeof rawSaved.profitLockEnabled === 'boolean' ? rawSaved.profitLockEnabled : base.profitLockEnabled,
    profitLockActivationPct: clampNum(
      rawSaved.profitLockActivationPct,
      1,
      100,
      base.profitLockActivationPct
    ),
    dailyState: {
      dateIst: currentIstDate,
      orders: nextOrders,
      circuitBreakerTripped: nextCbTripped,
      circuitBreakerTripReason: nextCbReason,
      circuitBreakerTripTime: nextCbTime,
      profitLockState: nextProfitLockState,
    },
    previousDaysHistory: nextArchive,
  };
}

export function loadLocalScalperWorkspace(): Partial<PersistedScalperWorkspace> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SCALPER_WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveLocalScalperWorkspace(snapshot: PersistedScalperWorkspace): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SCALPER_WORKSPACE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}
