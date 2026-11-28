/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultScalperWorkspace,
  resolveRestoredScalperWorkspace,
  type PersistedScalperWorkspace,
} from './scalperPersistence.ts';
import type { IndianScalpOrder } from '../types/index.ts';

const sampleOrder: IndianScalpOrder = {
  id: 'ORD_SAVE_1',
  broker: 'Zerodha Kite Connect',
  symbol: 'BANKNIFTY',
  strike: 51200,
  optionType: 'CE',
  action: 'BUY',
  lots: 1,
  quantity: 30,
  entryPrice: 120,
  currentPrice: 132,
  targetPoints: 12,
  slPoints: 6,
  targetPrice: 132,
  slPrice: 114,
  trailingSl: true,
  pnl: 360,
  status: 'TARGET_HIT',
  timestamp: 1700000000000,
  exchangeOrderId: 'NSE999111',
};

test('same-day restore preserves active strategy, ₹5,000 capital, custom Target/SL, and today orders', () => {
  const saved: PersistedScalperWorkspace = {
    ...getDefaultScalperWorkspace([sampleOrder], '2026-11-24'),
    selectedSymbol: 'BANKNIFTY',
    activeStrategyTitle: 'My Custom Exhaustion Scalper',
    initialMargin: 5000,
    targetPoints: 12,
    slPoints: 6,
    circuitBreakerThresholdPct: 9,
    profitLockActivationPct: 15,
    dailyState: {
      dateIst: '2026-11-24',
      orders: [sampleOrder],
      circuitBreakerTripped: false,
      circuitBreakerTripReason: null,
      circuitBreakerTripTime: null,
      profitLockState: {
        armed: true,
        peakRealizedProfitInr: 700,
        lockedFloorInr: 500,
        triggered: false,
        triggerReason: null,
        triggerTime: null,
      },
    },
  };

  const restored = resolveRestoredScalperWorkspace(saved, '2026-11-24');
  assert.equal(restored.selectedSymbol, 'BANKNIFTY');
  assert.equal(restored.activeStrategyTitle, 'My Custom Exhaustion Scalper');
  assert.equal(restored.initialMargin, 5000);
  assert.equal(restored.targetPoints, 12);
  assert.equal(restored.slPoints, 6);
  assert.equal(restored.circuitBreakerThresholdPct, 9);
  assert.equal(restored.profitLockActivationPct, 15);
  assert.equal(restored.dailyState.orders.length, 1);
  assert.equal(restored.dailyState.orders[0].id, 'ORD_SAVE_1');
  assert.equal(restored.dailyState.profitLockState.lockedFloorInr, 500);
});

test('new-day rollover keeps strategy & all settings while resetting daily locks and archiving yesterday trades', () => {
  const saved: PersistedScalperWorkspace = {
    ...getDefaultScalperWorkspace([sampleOrder], '2026-11-24'),
    selectedSymbol: 'BANKNIFTY',
    activeStrategyTitle: 'My Custom Exhaustion Scalper',
    initialMargin: 5000,
    targetPoints: 15,
    slPoints: 5,
    circuitBreakerThresholdPct: 8,
    profitLockActivationPct: 10,
    autoScalperActive: false,
    dailyState: {
      dateIst: '2026-11-24',
      orders: [sampleOrder],
      circuitBreakerTripped: false,
      circuitBreakerTripReason: null,
      circuitBreakerTripTime: null,
      profitLockState: {
        armed: true,
        peakRealizedProfitInr: 700,
        lockedFloorInr: 500,
        triggered: true,
        triggerReason: 'Profit secured yesterday',
        triggerTime: 1700000000000,
      },
    },
  };

  // Next morning IST
  const restored = resolveRestoredScalperWorkspace(saved, '2026-11-25');

  // Strategy & preferences persist!
  assert.equal(restored.selectedSymbol, 'BANKNIFTY');
  assert.equal(restored.activeStrategyTitle, 'My Custom Exhaustion Scalper');
  assert.equal(restored.initialMargin, 5000);
  assert.equal(restored.targetPoints, 15);
  assert.equal(restored.slPoints, 5);
  assert.equal(restored.circuitBreakerThresholdPct, 8);
  assert.equal(restored.profitLockActivationPct, 10);

  // Daily counters & locks reset cleanly for the new day!
  assert.equal(restored.dailyState.dateIst, '2026-11-25');
  assert.equal(restored.dailyState.orders.length, 0);
  assert.equal(restored.dailyState.profitLockState.triggered, false);
  assert.equal(restored.dailyState.profitLockState.armed, false);
  assert.equal(restored.dailyState.profitLockState.peakRealizedProfitInr, 0);

  // Yesterday's closed trades archived for history inspection!
  assert.equal(restored.previousDaysHistory.length, 1);
  assert.equal(restored.previousDaysHistory[0].archivedDateIst, '2026-11-24');
  assert.equal(restored.previousDaysHistory[0].pnl, 360);
});
