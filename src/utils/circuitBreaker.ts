/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { IndianScalpOrder } from '../types/index.ts';

export interface CircuitBreakerConfig {
  enabled: boolean;
  initialMargin: number; // Initial capital / margin allocation in INR (e.g. ₹100,000)
  thresholdPercent: number; // Maximum allowed daily drawdown percentage (e.g. 10%)
}

export interface CircuitBreakerMetrics {
  enabled: boolean;
  tripped: boolean;
  tripReason: string | null;
  tripTime: number | null;
  initialMargin: number;
  thresholdPercent: number;
  maxAllowedDrawdownInr: number;
  currentDrawdownInr: number;
  currentDrawdownPct: number;
  bufferRemainingInr: number;
  dailyNetPnl: number;
  realizedPnl: number;
  unrealizedPnl: number;
  openPositionsCount: number;
  drawdownRatio: number; // 0.0 to 1.0+ (currentDrawdownInr / maxAllowedDrawdownInr)
}

/**
 * Calculates current P&L and drawdown metrics from orders and initial margin.
 */
export function calculateDrawdownMetrics(
  orders: Array<{ status: string; pnl?: number }>,
  initialMargin: number,
  thresholdPercent: number,
  enabled: boolean = true,
  tripped: boolean = false,
  tripReason: string | null = null,
  tripTime: number | null = null
): CircuitBreakerMetrics {
  const safeMargin = Math.max(1000, initialMargin || 100000);
  const safeThreshold = Math.max(1, Math.min(100, thresholdPercent || 10));

  let openPositionsCount = 0;
  let unrealizedPnl = 0;
  let realizedPnl = 0;

  for (const ord of orders) {
    const pnl = Number(ord.pnl || 0);
    if (ord.status === 'OPEN') {
      openPositionsCount++;
      unrealizedPnl += pnl;
    } else if (
      ord.status === 'TARGET_HIT' ||
      ord.status === 'SL_HIT' ||
      ord.status === 'SQUARED_OFF' ||
      ord.status === 'CLOSED'
    ) {
      realizedPnl += pnl;
    }
  }

  const dailyNetPnl = Number((realizedPnl + unrealizedPnl).toFixed(2));
  // Drawdown only tracks loss (when dailyNetPnl is negative)
  const currentDrawdownInr = dailyNetPnl < 0 ? Math.abs(dailyNetPnl) : 0;
  const currentDrawdownPct = Number(((currentDrawdownInr / safeMargin) * 100).toFixed(2));
  const maxAllowedDrawdownInr = Number(((safeMargin * safeThreshold) / 100).toFixed(2));
  const bufferRemainingInr = Math.max(0, Number((maxAllowedDrawdownInr - currentDrawdownInr).toFixed(2)));
  const drawdownRatio = maxAllowedDrawdownInr > 0 ? Math.min(2.0, currentDrawdownInr / maxAllowedDrawdownInr) : 0;

  return {
    enabled,
    tripped,
    tripReason,
    tripTime,
    initialMargin: safeMargin,
    thresholdPercent: safeThreshold,
    maxAllowedDrawdownInr,
    currentDrawdownInr,
    currentDrawdownPct,
    bufferRemainingInr,
    dailyNetPnl,
    realizedPnl: Number(realizedPnl.toFixed(2)),
    unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
    openPositionsCount,
    drawdownRatio,
  };
}

/**
 * Evaluates whether the Circuit Breaker should trip given current orders and config.
 */
export function evaluateCircuitBreaker(
  config: CircuitBreakerConfig,
  currentTripped: boolean,
  orders: Array<{ status: string; pnl?: number }>
): {
  shouldTrip: boolean;
  metrics: CircuitBreakerMetrics;
  recommendedReason: string | null;
} {
  const metrics = calculateDrawdownMetrics(
    orders,
    config.initialMargin,
    config.thresholdPercent,
    config.enabled,
    currentTripped
  );

  if (!config.enabled || currentTripped) {
    return {
      shouldTrip: false,
      metrics,
      recommendedReason: null,
    };
  }

  const shouldTrip = metrics.currentDrawdownInr >= metrics.maxAllowedDrawdownInr && metrics.maxAllowedDrawdownInr > 0;
  let recommendedReason: string | null = null;

  if (shouldTrip) {
    recommendedReason = `Daily drawdown of ₹${metrics.currentDrawdownInr.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })} (${metrics.currentDrawdownPct}%) breached ${config.thresholdPercent}% limit of ₹${metrics.maxAllowedDrawdownInr.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })} on ₹${config.initialMargin.toLocaleString('en-IN')} initial margin.`;
  }

  return {
    shouldTrip,
    metrics,
    recommendedReason,
  };
}

/**
 * Transforms order list by auto-squaring off all OPEN positions and cancelling PENDING orders.
 */
export function flattenPositionsForCircuitBreaker(orders: IndianScalpOrder[]): IndianScalpOrder[] {
  return orders.map((ord) => {
    if (ord.status === 'OPEN') {
      return {
        ...ord,
        status: 'SQUARED_OFF',
      };
    }
    if (ord.status === 'PENDING') {
      return {
        ...ord,
        status: 'CANCELLED',
      };
    }
    return ord;
  });
}

/**
 * Pre-trade gatekeeper check: verifies if an order execution is permitted under Circuit Breaker rules.
 */
export function canExecuteTradeSignal(circuitBreaker: {
  enabled: boolean;
  tripped: boolean;
  thresholdPercent?: number;
}): { allowed: boolean; rejectionReason?: string } {
  if (circuitBreaker.enabled && circuitBreaker.tripped) {
    return {
      allowed: false,
      rejectionReason: `Circuit Breaker is active! Daily drawdown limit of ${circuitBreaker.thresholdPercent || 10}% was breached. All trading signals are halted until reset.`,
    };
  }
  return { allowed: true };
}
