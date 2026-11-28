/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDrawdownMetrics,
  evaluateCircuitBreaker,
  flattenPositionsForCircuitBreaker,
  canExecuteTradeSignal,
} from './circuitBreaker.ts';
import { IndianScalpOrder } from '../types/index.ts';

test('1. Calculates daily drawdown metrics correctly from open and realized orders', () => {
  const orders = [
    { status: 'OPEN', pnl: -1500 },
    { status: 'OPEN', pnl: 500 },
    { status: 'TARGET_HIT', pnl: 2000 },
    { status: 'SL_HIT', pnl: -4000 },
  ];

  // Realized: 2000 - 4000 = -2000
  // Unrealized: -1500 + 500 = -1000
  // Daily Net PnL = -3000
  const metrics = calculateDrawdownMetrics(orders, 100000, 10);

  assert.equal(metrics.dailyNetPnl, -3000);
  assert.equal(metrics.realizedPnl, -2000);
  assert.equal(metrics.unrealizedPnl, -1000);
  assert.equal(metrics.currentDrawdownInr, 3000);
  assert.equal(metrics.currentDrawdownPct, 3.0);
  assert.equal(metrics.maxAllowedDrawdownInr, 10000); // 10% of 100,000
  assert.equal(metrics.bufferRemainingInr, 7000);
  assert.equal(metrics.openPositionsCount, 2);
  assert.equal(metrics.drawdownRatio, 0.3);
});

test('2. Positive daily P&L yields 0 drawdown and full buffer', () => {
  const orders = [
    { status: 'OPEN', pnl: 1200 },
    { status: 'TARGET_HIT', pnl: 3500 },
  ];

  const metrics = calculateDrawdownMetrics(orders, 100000, 5);
  assert.equal(metrics.dailyNetPnl, 4700);
  assert.equal(metrics.currentDrawdownInr, 0);
  assert.equal(metrics.currentDrawdownPct, 0);
  assert.equal(metrics.bufferRemainingInr, 5000);
  assert.equal(metrics.drawdownRatio, 0);
});

test('3. Triggers circuit breaker when drawdown exceeds configurable percentage of initial margin', () => {
  // Initial margin = ₹100,000, Threshold = 8% => Max loss = ₹8,000
  const orders = [
    { status: 'SL_HIT', pnl: -5000 },
    { status: 'OPEN', pnl: -3500 }, // Total daily loss = ₹8,500 (> ₹8,000)
  ];

  const config = {
    enabled: true,
    initialMargin: 100000,
    thresholdPercent: 8,
  };

  const evaluation = evaluateCircuitBreaker(config, false, orders);
  assert.equal(evaluation.shouldTrip, true);
  assert.ok(evaluation.recommendedReason?.includes('8% limit'));
  assert.ok(evaluation.recommendedReason?.includes('₹8,000'));
});

test('4. Does not trip when circuit breaker toggle is disabled', () => {
  const orders = [
    { status: 'SL_HIT', pnl: -20000 }, // Huge loss
  ];

  const config = {
    enabled: false, // Disabled by user toggle
    initialMargin: 100000,
    thresholdPercent: 5,
  };

  const evaluation = evaluateCircuitBreaker(config, false, orders);
  assert.equal(evaluation.shouldTrip, false);
});

test('5. Automatically flattens all OPEN positions and cancels PENDING orders', () => {
  const mockOrders: IndianScalpOrder[] = [
    {
      id: 'ORD_1',
      broker: 'Zerodha Kite',
      symbol: 'NIFTY',
      strike: 24500,
      optionType: 'CE',
      action: 'BUY',
      lots: 2,
      quantity: 50,
      entryPrice: 120,
      currentPrice: 105,
      targetPoints: 8,
      slPoints: 4,
      targetPrice: 128,
      slPrice: 116,
      trailingSl: true,
      pnl: -750,
      status: 'OPEN',
      timestamp: Date.now(),
      exchangeOrderId: 'NSE123',
    },
    {
      id: 'ORD_2',
      broker: 'Zerodha Kite',
      symbol: 'BANKNIFTY',
      strike: 51200,
      optionType: 'PE',
      action: 'BUY',
      lots: 1,
      quantity: 15,
      entryPrice: 240,
      currentPrice: 220,
      targetPoints: 20,
      slPoints: 10,
      targetPrice: 260,
      slPrice: 230,
      trailingSl: true,
      pnl: -300,
      status: 'PENDING',
      timestamp: Date.now(),
      exchangeOrderId: 'NSE456',
    },
    {
      id: 'ORD_3',
      broker: 'Zerodha Kite',
      symbol: 'NIFTY',
      strike: 24400,
      optionType: 'CE',
      action: 'BUY',
      lots: 2,
      quantity: 50,
      entryPrice: 100,
      currentPrice: 112,
      targetPoints: 8,
      slPoints: 4,
      targetPrice: 108,
      slPrice: 96,
      trailingSl: true,
      pnl: 600,
      status: 'TARGET_HIT',
      timestamp: Date.now(),
      exchangeOrderId: 'NSE789',
    },
  ];

  const flattened = flattenPositionsForCircuitBreaker(mockOrders);

  // OPEN -> SQUARED_OFF
  assert.equal(flattened[0].status, 'SQUARED_OFF');
  // PENDING -> CANCELLED
  assert.equal(flattened[1].status, 'CANCELLED');
  // Already closed status preserved
  assert.equal(flattened[2].status, 'TARGET_HIT');
});

test('6. Blocks new trade signals when Circuit Breaker is tripped, and permits when re-armed', () => {
  // Tripped state
  const trippedCheck = canExecuteTradeSignal({
    enabled: true,
    tripped: true,
    thresholdPercent: 10,
  });
  assert.equal(trippedCheck.allowed, false);
  assert.ok(trippedCheck.rejectionReason?.includes('halted until reset'));

  // Re-armed / Normal state
  const armedCheck = canExecuteTradeSignal({
    enabled: true,
    tripped: false,
    thresholdPercent: 10,
  });
  assert.equal(armedCheck.allowed, true);
  assert.equal(armedCheck.rejectionReason, undefined);

  // Disabled toggle
  const disabledCheck = canExecuteTradeSignal({
    enabled: false,
    tripped: true,
  });
  assert.equal(disabledCheck.allowed, true);
});
