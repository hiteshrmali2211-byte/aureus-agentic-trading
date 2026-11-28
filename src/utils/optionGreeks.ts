/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IndianOptionType } from '../types/index.ts';
import { normalizeExpiryDateString } from './flattradeSymbolParser.ts';

export interface OptionGreeksResult {
  ivPercent: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null; // per calendar day in option price points
  vega: number | null;  // per 1% change in IV
}

const DEFAULT_RISK_FREE_RATE = 0.065; // India RBI benchmark repo proxy ~6.5%

/**
 * Standard Normal PDF
 */
export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/**
 * Standard Normal CDF (Abramowitz & Stegun approximation, max error < 1.5e-7)
 */
export function normCdf(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + p * absX);
  const erf =
    1.0 -
    (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) *
      Math.exp(-absX * absX);

  return 0.5 * (1.0 + sign * erf);
}

/**
 * Converts a contract expiry string (YYYY-MM-DD or DD-MMM-YYYY) into 15:30:00 IST epoch milliseconds.
 */
export function parseExpiryToIstCloseMs(expiryStr: string | null | undefined): number | null {
  const iso = normalizeExpiryDateString(expiryStr);
  if (!iso) return null;
  // 15:30:00 IST == 10:00:00 UTC on same calendar date
  const ts = Date.parse(`${iso}T15:30:00+05:30`);
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Computes exact fractional days remaining to expiry 15:30 IST.
 * Returns null if expiry is missing/invalid; returns 0 if already past expiry close.
 */
export function computeDaysToExpiryIst(
  expiryStr: string | null | undefined,
  nowMs: number = Date.now()
): number | null {
  const expiryMs = parseExpiryToIstCloseMs(expiryStr);
  if (expiryMs === null) return null;
  const diffMs = expiryMs - nowMs;
  if (diffMs <= 0) return 0;
  return diffMs / (1000 * 60 * 60 * 24);
}

/**
 * Theoretical Black-Scholes European Option Price
 */
export function blackScholesPrice(params: {
  spot: number;
  strike: number;
  timeYears: number;
  ivDecimal: number;
  optionType: IndianOptionType;
  riskFreeRate?: number;
}): number | null {
  const { spot, strike, timeYears, ivDecimal, optionType, riskFreeRate = DEFAULT_RISK_FREE_RATE } = params;
  if (
    !Number.isFinite(spot) || spot <= 0 ||
    !Number.isFinite(strike) || strike <= 0 ||
    !Number.isFinite(timeYears) || timeYears <= 0 ||
    !Number.isFinite(ivDecimal) || ivDecimal <= 0
  ) {
    return null;
  }

  const sqrtT = Math.sqrt(timeYears);
  const d1 = (Math.log(spot / strike) + (riskFreeRate + 0.5 * ivDecimal * ivDecimal) * timeYears) / (ivDecimal * sqrtT);
  const d2 = d1 - ivDecimal * sqrtT;
  const df = Math.exp(-riskFreeRate * timeYears);

  if (optionType === 'CE') {
    return spot * normCdf(d1) - strike * df * normCdf(d2);
  }
  return strike * df * normCdf(-d2) - spot * normCdf(-d1);
}

/**
 * Solve Implied Volatility (in decimal, e.g. 0.145 = 14.5%) from observed option market price
 * using Newton-Raphson with bracketed bisection fallback.
 * Returns null when inputs are invalid or option price violates no-arbitrage lower bound.
 */
export function solveImpliedVolatilityDecimal(params: {
  marketPrice: number;
  spot: number;
  strike: number;
  daysToExpiry: number;
  optionType: IndianOptionType;
  riskFreeRate?: number;
}): number | null {
  const {
    marketPrice,
    spot,
    strike,
    daysToExpiry,
    optionType,
    riskFreeRate = DEFAULT_RISK_FREE_RATE,
  } = params;

  if (
    !Number.isFinite(marketPrice) || marketPrice <= 0 ||
    !Number.isFinite(spot) || spot <= 0 ||
    !Number.isFinite(strike) || strike <= 0 ||
    !Number.isFinite(daysToExpiry) || daysToExpiry <= 0
  ) {
    return null;
  }

  // Expiry day minimum effective time window (1 minute of trading time floor for expiry intraday pricing)
  const effectiveDays = Math.max(daysToExpiry, 1 / (24 * 60));
  const timeYears = effectiveDays / 365;
  const df = Math.exp(-riskFreeRate * timeYears);

  const lowerBound =
    optionType === 'CE'
      ? Math.max(0, spot - strike * df)
      : Math.max(0, strike * df - spot);

  const upperBound = optionType === 'CE' ? spot : strike * df;

  // Deep ITM contracts trading slightly below discounted intrinsic due to bid/ask noise cannot invert cleanly
  if (marketPrice <= lowerBound + 0.02 || marketPrice >= upperBound) {
    return null;
  }

  let low = 0.01;
  let high = 4.0;
  let sigma = 0.16;

  // Quick bisection + Newton hybrid
  for (let iter = 0; iter < 32; iter++) {
    const sqrtT = Math.sqrt(timeYears);
    const d1 =
      (Math.log(spot / strike) + (riskFreeRate + 0.5 * sigma * sigma) * timeYears) /
      (sigma * sqrtT);
    const d2 = d1 - sigma * sqrtT;
    const price =
      optionType === 'CE'
        ? spot * normCdf(d1) - strike * df * normCdf(d2)
        : strike * df * normCdf(-d2) - spot * normCdf(-d1);

    const diff = price - marketPrice;
    if (Math.abs(diff) < 1e-4) {
      return sigma;
    }

    if (diff > 0) {
      high = Math.min(high, sigma);
    } else {
      low = Math.max(low, sigma);
    }

    const vega = spot * normPdf(d1) * sqrtT;
    if (vega > 1e-6) {
      const candidate = sigma - diff / vega;
      if (candidate > low && candidate < high) {
        sigma = candidate;
        continue;
      }
    }
    sigma = 0.5 * (low + high);
  }

  return Number.isFinite(sigma) && sigma >= 0.01 && sigma <= 4.0 ? sigma : null;
}

/**
 * Computes validated IV and Black-Scholes Greeks from live spot, option LTP, strike, and actual expiry.
 * Returns null fields (never fake defaults) when market price, spot, or expiry cannot be validated.
 */
export function computeValidatedOptionGreeks(params: {
  spot: number | null;
  strike: number;
  marketPrice: number | null;
  expiryStr: string | null | undefined;
  optionType: IndianOptionType;
  brokerIvPercent?: number | null;
  nowMs?: number;
  riskFreeRate?: number;
}): OptionGreeksResult {
  const {
    spot,
    strike,
    marketPrice,
    expiryStr,
    optionType,
    brokerIvPercent = null,
    nowMs = Date.now(),
    riskFreeRate = DEFAULT_RISK_FREE_RATE,
  } = params;

  if (
    spot === null || !Number.isFinite(spot) || spot <= 0 ||
    !Number.isFinite(strike) || strike <= 0
  ) {
    return { ivPercent: null, delta: null, gamma: null, theta: null, vega: null };
  }

  const daysToExpiry = computeDaysToExpiryIst(expiryStr, nowMs);
  if (daysToExpiry === null || daysToExpiry <= 0) {
    return { ivPercent: null, delta: null, gamma: null, theta: null, vega: null };
  }

  let ivDecimal: number | null = null;
  if (marketPrice !== null && Number.isFinite(marketPrice) && marketPrice > 0) {
    ivDecimal = solveImpliedVolatilityDecimal({
      marketPrice,
      spot,
      strike,
      daysToExpiry,
      optionType,
      riskFreeRate,
    });
  }

  if (
    ivDecimal === null &&
    brokerIvPercent !== null &&
    Number.isFinite(brokerIvPercent) &&
    brokerIvPercent > 0 &&
    brokerIvPercent < 400
  ) {
    ivDecimal = brokerIvPercent / 100;
  }

  if (ivDecimal === null) {
    // Deep ITM delta bound when option trades cleanly at intrinsic without time value
    if (marketPrice !== null && marketPrice > 0) {
      const intrinsic = optionType === 'CE' ? spot - strike : strike - spot;
      if (intrinsic > 0 && Math.abs(marketPrice - intrinsic) < spot * 0.002) {
        return {
          ivPercent: null,
          delta: optionType === 'CE' ? 1 : -1,
          gamma: 0,
          theta: 0,
          vega: 0,
        };
      }
    }
    return { ivPercent: null, delta: null, gamma: null, theta: null, vega: null };
  }

  const timeYears = Math.max(daysToExpiry, 1 / (24 * 60)) / 365;
  const sqrtT = Math.sqrt(timeYears);
  const d1 =
    (Math.log(spot / strike) + (riskFreeRate + 0.5 * ivDecimal * ivDecimal) * timeYears) /
    (ivDecimal * sqrtT);
  const d2 = d1 - ivDecimal * sqrtT;
  const pdfD1 = normPdf(d1);
  const df = Math.exp(-riskFreeRate * timeYears);

  const delta = optionType === 'CE' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdfD1 / (spot * ivDecimal * sqrtT);
  const thetaAnnual =
    optionType === 'CE'
      ? -(spot * pdfD1 * ivDecimal) / (2 * sqrtT) - riskFreeRate * strike * df * normCdf(d2)
      : -(spot * pdfD1 * ivDecimal) / (2 * sqrtT) + riskFreeRate * strike * df * normCdf(-d2);
  const thetaPerDay = thetaAnnual / 365;
  const vegaPer1Pct = (spot * pdfD1 * sqrtT) / 100;

  return {
    ivPercent: Number((ivDecimal * 100).toFixed(2)),
    delta: Number(delta.toFixed(3)),
    gamma: Number(gamma.toFixed(5)),
    theta: Number(thetaPerDay.toFixed(2)),
    vega: Number(vegaPer1Pct.toFixed(2)),
  };
}
