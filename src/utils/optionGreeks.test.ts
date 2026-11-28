import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blackScholesPrice,
  computeDaysToExpiryIst,
  computeValidatedOptionGreeks,
  parseExpiryToIstCloseMs,
  solveImpliedVolatilityDecimal,
} from './optionGreeks.ts';

test('parseExpiryToIstCloseMs and computeDaysToExpiryIst use 15:30 IST close', () => {
  const closeMs = parseExpiryToIstCloseMs('2026-11-26');
  assert.ok(closeMs !== null);
  assert.equal(new Date(closeMs).toISOString(), '2026-11-26T10:00:00.000Z');

  const dteMorning = computeDaysToExpiryIst('26-NOV-2026', Date.parse('2026-11-25T10:00:00.000Z'));
  assert.equal(dteMorning, 1);

  const dteExpired = computeDaysToExpiryIst('2026-11-26', Date.parse('2026-11-26T10:05:00.000Z'));
  assert.equal(dteExpired, 0);
});

test('solveImpliedVolatilityDecimal and computeValidatedOptionGreeks recover exact BS inputs', () => {
  const nowMs = Date.parse('2026-11-19T10:00:00.000Z'); // 7 days before 2026-11-26 15:30 IST
  const spot = 24200;
  const strike = 24200;
  const trueIv = 0.165; // 16.5%
  const cePrice = blackScholesPrice({
    spot,
    strike,
    timeYears: 7 / 365,
    ivDecimal: trueIv,
    optionType: 'CE',
  });
  assert.ok(cePrice !== null && cePrice > 0);

  const solvedIv = solveImpliedVolatilityDecimal({
    marketPrice: cePrice,
    spot,
    strike,
    daysToExpiry: 7,
    optionType: 'CE',
  });
  assert.ok(solvedIv !== null);
  assert.ok(Math.abs(solvedIv - trueIv) < 1e-3, `Expected IV near 0.165, got ${solvedIv}`);

  const ceGreeks = computeValidatedOptionGreeks({
    spot,
    strike,
    marketPrice: cePrice,
    expiryStr: '2026-11-26',
    optionType: 'CE',
    nowMs,
  });
  assert.ok(ceGreeks.ivPercent !== null && Math.abs(ceGreeks.ivPercent - 16.5) < 0.15);
  assert.ok(ceGreeks.delta !== null && ceGreeks.delta > 0.48 && ceGreeks.delta < 0.60);
  assert.ok(ceGreeks.gamma !== null && ceGreeks.gamma > 0);
  assert.ok(ceGreeks.theta !== null && ceGreeks.theta < 0);
  assert.ok(ceGreeks.vega !== null && ceGreeks.vega > 0);

  const pePrice = blackScholesPrice({
    spot,
    strike,
    timeYears: 7 / 365,
    ivDecimal: trueIv,
    optionType: 'PE',
  });
  assert.ok(pePrice !== null);
  const peGreeks = computeValidatedOptionGreeks({
    spot,
    strike,
    marketPrice: pePrice,
    expiryStr: '2026-11-26',
    optionType: 'PE',
    nowMs,
  });
  assert.ok(peGreeks.delta !== null && peGreeks.delta < -0.40 && peGreeks.delta > -0.55);
});

test('computeValidatedOptionGreeks returns null fields for expired, missing, or invalid inputs', () => {
  const expired = computeValidatedOptionGreeks({
    spot: 24200,
    strike: 24200,
    marketPrice: 120,
    expiryStr: '2026-11-19',
    optionType: 'CE',
    nowMs: Date.parse('2026-11-20T05:00:00.000Z'),
  });
  assert.deepEqual(expired, { ivPercent: null, delta: null, gamma: null, theta: null, vega: null });

  const missingPrice = computeValidatedOptionGreeks({
    spot: 24200,
    strike: 24200,
    marketPrice: null,
    expiryStr: '2026-11-26',
    optionType: 'CE',
    nowMs: Date.parse('2026-11-20T05:00:00.000Z'),
  });
  assert.deepEqual(missingPrice, { ivPercent: null, delta: null, gamma: null, theta: null, vega: null });

  // Sub-intrinsic call price violating no-arbitrage lower bound
  const subIntrinsic = computeValidatedOptionGreeks({
    spot: 24500,
    strike: 24000,
    marketPrice: 410,
    expiryStr: '2026-11-26',
    optionType: 'CE',
    nowMs: Date.parse('2026-11-20T05:00:00.000Z'),
  });
  assert.equal(subIntrinsic.ivPercent, null);
});
