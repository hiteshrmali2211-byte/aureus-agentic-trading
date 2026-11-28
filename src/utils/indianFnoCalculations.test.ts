/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getIndianIndexConfig,
  calculateAtmStrike,
  calculateDelta,
  generateSyntheticOptionChain,
  calculatePutCallRatio,
  calculateMaxPain,
  calculateFnoMarginAndCapital,
  evaluateScalpOutcome,
  checkSmallCapitalAffordability,
  getTop5LiquidOptionChain,
  computeAdaptiveFractionalPositionSizing,
} from './indianFnoCalculations.ts';
import { getIndianMarketSession } from './indianMarketStatus.ts';
import { runIndianFnoAgenticSweep, INDIAN_FNO_STRATEGY_TEMPLATES } from './agenticIndianFnoSwarm.ts';
import { IndianScalpOrder } from '../types/index.ts';

test('getIndianIndexConfig returns correct 2026 lot size and exchange for NIFTY, BANKNIFTY, SENSEX, and FINNIFTY', () => {
  const nifty = getIndianIndexConfig('NIFTY');
  assert.equal(nifty.lotSize, 65);
  assert.equal(nifty.exchange, 'NSE');
  assert.equal(nifty.strikeInterval, 50);

  const bankNifty = getIndianIndexConfig('BANKNIFTY');
  assert.equal(bankNifty.lotSize, 30);
  assert.equal(bankNifty.exchange, 'NSE');
  assert.equal(bankNifty.strikeInterval, 100);

  const sensex = getIndianIndexConfig('SENSEX');
  assert.equal(sensex.lotSize, 20);
  assert.equal(sensex.exchange, 'BSE');
  assert.equal(sensex.strikeInterval, 100);

  const finNifty = getIndianIndexConfig('FINNIFTY');
  assert.equal(finNifty.lotSize, 60);
  assert.equal(finNifty.exchange, 'NSE');
  assert.equal(finNifty.strikeInterval, 50);
});

test('calculateAtmStrike rounds spot price to nearest index strike interval', () => {
  // Nifty 50: interval 50
  assert.equal(calculateAtmStrike(24842, 50), 24850);
  assert.equal(calculateAtmStrike(24824, 50), 24800);
  assert.equal(calculateAtmStrike(24825, 50), 24850);

  // Bank Nifty: interval 100
  assert.equal(calculateAtmStrike(51240, 100), 51200);
  assert.equal(calculateAtmStrike(51260, 100), 51300);

  // Sensex: interval 100
  assert.equal(calculateAtmStrike(81389, 100), 81400);
});

test('calculateDelta computes valid Delta bounds for CE (0 to 1) and PE (-1 to 0)', () => {
  const atmCallDelta = calculateDelta(24850, 24850, 2, 14, 'CE');
  assert.ok(atmCallDelta >= 0.45 && atmCallDelta <= 0.55);

  const atmPutDelta = calculateDelta(24850, 24850, 2, 14, 'PE');
  assert.ok(atmPutDelta >= -0.55 && atmPutDelta <= -0.45);

  const deepItmCallDelta = calculateDelta(24850, 24400, 2, 14, 'CE');
  assert.ok(deepItmCallDelta > 0.85);

  const deepOtmCallDelta = calculateDelta(24850, 25300, 2, 14, 'CE');
  assert.ok(deepOtmCallDelta < 0.25);
});

test('generateSyntheticOptionChain builds complete strikes matrix with ATM, ITM, and OTM tags', () => {
  const chain = generateSyntheticOptionChain('NIFTY', 24850);
  assert.equal(chain.symbol, 'NIFTY');
  assert.equal(chain.spotPrice, 24850);
  assert.equal(chain.lotSize, 65);
  assert.equal(chain.strikes.length, 17);

  const atmStrike = chain.strikes.find((s) => s.isAtm);
  assert.ok(atmStrike);
  assert.equal(atmStrike?.strikePrice, 24850);
  assert.ok(atmStrike?.ceLtp !== null && atmStrike.ceLtp > 0);
  assert.ok(atmStrike?.peLtp !== null && atmStrike.peLtp > 0);
  assert.ok(chain.pcr !== null && chain.pcr > 0);
  assert.ok(chain.maxPain !== null && chain.maxPain > 0);
});

test('calculatePutCallRatio computes correct PCR and market sentiment', () => {
  const mockStrikes = [
    { strikePrice: 24800, peOi: 150000, ceOi: 100000 } as any,
    { strikePrice: 24850, peOi: 180000, ceOi: 110000 } as any,
  ];
  const { pcr, sentiment } = calculatePutCallRatio(mockStrikes);
  assert.equal(pcr, 1.57);
  assert.equal(sentiment, 'BULLISH');
});

test('calculateFnoMarginAndCapital calculates quantity and INR capital requirement for small scalps', () => {
  // Nifty (2026): 2 lots @ 65 qty/lot = 130 qty. Option premium = ₹120.00
  const fno = calculateFnoMarginAndCapital('NIFTY', 120, 2, 10, 5);
  assert.equal(fno.quantity, 130);
  assert.equal(fno.requiredCapital, 15600); // 130 * 120
  assert.equal(fno.maxRiskInr, 650); // 130 * 5 pts SL
  assert.equal(fno.maxRewardInr, 1300); // 130 * 10 pts Target
});

test('evaluateScalpOutcome detects target hit, stop loss hit, and trailing ratchet', () => {
  const baseOrder: IndianScalpOrder = {
    id: 'ord-test-1',
    broker: 'Zerodha Kite',
    symbol: 'NIFTY',
    strike: 24850,
    optionType: 'CE',
    action: 'BUY',
    lots: 2,
    quantity: 130,
    entryPrice: 100,
    currentPrice: 100,
    targetPoints: 8,
    slPoints: 4,
    targetPrice: 108,
    slPrice: 96,
    trailingSl: true,
    pnl: 0,
    status: 'OPEN',
    timestamp: Date.now(),
    exchangeOrderId: 'NSE-ORD-8812',
  };

  // 1. Advance to 109 -> Target reached
  const resTarget = evaluateScalpOutcome(baseOrder, 109);
  assert.equal(resTarget.event, 'TARGET_REACHED');
  assert.equal(resTarget.updatedOrder.status, 'TARGET_HIT');
  assert.equal(resTarget.updatedOrder.pnl, 1170); // 9 pts * 130

  // 2. Drop to 95 -> SL triggered
  const resSl = evaluateScalpOutcome(baseOrder, 95);
  assert.equal(resSl.event, 'SL_TRIGGERED');
  assert.equal(resSl.updatedOrder.status, 'SL_HIT');
  assert.equal(resSl.updatedOrder.pnl, -650); // -5 pts * 130

  // 3. Advance to 105 (+5 pts) with trailing -> Trailed
  const resTrail = evaluateScalpOutcome(baseOrder, 105);
  assert.equal(resTrail.event, 'TRAILED');
  assert.equal(resTrail.updatedOrder.trailedPrice, 102.5);
  assert.equal(resTrail.updatedOrder.status, 'OPEN');
});

test('evaluateScalpOutcome honors custom trailingTriggerPts and trailingDistancePts configured in Scalper cockpit', () => {
  const customTrailOrder: IndianScalpOrder = {
    id: 'ord-trail-custom',
    broker: 'Zerodha Kite',
    symbol: 'NIFTY',
    strike: 24850,
    optionType: 'CE',
    action: 'BUY',
    lots: 1,
    quantity: 65,
    entryPrice: 100,
    currentPrice: 100,
    targetPoints: 12,
    slPoints: 5,
    targetPrice: 112,
    slPrice: 95,
    trailingSl: true,
    trailingTriggerPts: 2,
    trailingDistancePts: 1,
    pnl: 0,
    status: 'OPEN',
    timestamp: Date.now(),
    exchangeOrderId: 'NSE-ORD-CUSTOM',
  };

  // Before +2 trigger: does not trail yet
  const beforeTrigger = evaluateScalpOutcome(customTrailOrder, 101.5);
  assert.equal(beforeTrigger.event, 'NO_CHANGE');
  assert.equal(beforeTrigger.updatedOrder.trailedPrice, undefined);

  // At +2.5 trigger (>= 2): trails 1 pt behind peak (102.5 - 1 = 101.5)
  const atTrigger = evaluateScalpOutcome(customTrailOrder, 102.5);
  assert.equal(atTrigger.event, 'TRAILED');
  assert.equal(atTrigger.updatedOrder.trailedPrice, 101.5);
});

test('checkSmallCapitalAffordability accurately evaluates ₹3,000 deposits under 2026 NIFTY (65), BANKNIFTY (30), and SENSEX (20) lot sizes', () => {
  // 1 Lot NIFTY (65 qty) @ ₹42 = ₹2,730 + ~₹48 charges = ~₹2,778 <= ₹3,000 -> affordable (OTM / expiry contract)
  const niftyLowPrem = checkSmallCapitalAffordability({
    symbol: 'NIFTY',
    strikeLtp: 42,
    lots: 1,
    accountCapitalInr: 3000,
  });
  assert.equal(niftyLowPrem.affordable, true);
  assert.equal(niftyLowPrem.quantity, 65);
  assert.ok(niftyLowPrem.totalRequiredInr <= 3000);

  // 1 Lot NIFTY (65 qty) @ ₹110 ATM = ₹7,150 + charges > ₹3,000 -> NOT affordable under 2026 lot size 65
  const niftyAtm = checkSmallCapitalAffordability({
    symbol: 'NIFTY',
    strikeLtp: 110,
    lots: 1,
    accountCapitalInr: 3000,
  });
  assert.equal(niftyAtm.affordable, false);
  assert.equal(niftyAtm.oneLotAffordable, false);
  assert.ok(niftyAtm.shortfallInr > 4000);
  assert.ok(niftyAtm.maxAffordablePremiumPerUnit <= 45);

  // 1 Lot BANKNIFTY (30 qty) @ ₹240 = ₹7,200 > ₹3,000 -> unaffordable even at 1 lot
  const bnfExpensive = checkSmallCapitalAffordability({
    symbol: 'BANKNIFTY',
    strikeLtp: 240,
    lots: 1,
    accountCapitalInr: 3000,
  });
  assert.equal(bnfExpensive.affordable, false);
  assert.equal(bnfExpensive.oneLotAffordable, false);
  assert.equal(bnfExpensive.quantity, 30);
  assert.ok(bnfExpensive.maxAffordablePremiumPerUnit > 0 && bnfExpensive.maxAffordablePremiumPerUnit <= 98);

  // 1 Lot SENSEX (20 qty) @ ₹140 = ₹2,800 + charges <= ₹3,000 -> affordable
  const sensexAff = checkSmallCapitalAffordability({
    symbol: 'SENSEX',
    strikeLtp: 140,
    lots: 1,
    accountCapitalInr: 3000,
  });
  assert.equal(sensexAff.quantity, 20);
  assert.equal(sensexAff.affordable, true);
});

test('getTop5LiquidOptionChain extracts exact 5 strikes around ATM with valid greeks and gaps', () => {
  const top5Nifty = getTop5LiquidOptionChain('NIFTY', 24850, true);
  assert.equal(top5Nifty.symbol, 'NIFTY');
  assert.equal(top5Nifty.strikes.length, 5);
  // Expected strikes: 24750, 24800, 24850 (ATM), 24900, 24950 (gap 50)
  assert.equal(top5Nifty.strikes[0].strikePrice, 24750);
  assert.equal(top5Nifty.strikes[1].strikePrice, 24800);
  assert.equal(top5Nifty.strikes[2].strikePrice, 24850);
  assert.equal(top5Nifty.strikes[3].strikePrice, 24900);
  assert.equal(top5Nifty.strikes[4].strikePrice, 24950);
  assert.equal(top5Nifty.strikes[2].isAtm, true);

  const top5BankNifty = getTop5LiquidOptionChain('BANKNIFTY', 51200, true);
  assert.equal(top5BankNifty.symbol, 'BANKNIFTY');
  assert.equal(top5BankNifty.strikes.length, 5);
  // Expected strikes: 51000, 51100, 51200 (ATM), 51300, 51400 (gap 100)
  assert.equal(top5BankNifty.strikes[0].strikePrice, 51000);
  assert.equal(top5BankNifty.strikes[2].strikePrice, 51200);
  assert.equal(top5BankNifty.strikes[4].strikePrice, 51400);
  assert.equal(top5BankNifty.strikes[2].isAtm, true);
});

test('getIndianMarketSession accurately identifies market phases and weekend closures', () => {
  // Test Saturday (Closed)
  const satDate = new Date('2026-10-24T10:00:00Z');
  const satSession = getIndianMarketSession(satDate);
  assert.equal(satSession.isMarketOpen, false);
  assert.equal(satSession.marketPhase, 'WEEKEND_CLOSED');

  // Test Wednesday 10:00 AM IST (Normal trading hours: 09:15 - 15:30 IST)
  // UTC 04:30 is 10:00 AM IST
  const wedMarketLive = new Date('2026-10-28T04:30:00Z');
  const liveSession = getIndianMarketSession(wedMarketLive);
  assert.equal(liveSession.isMarketOpen, true);
  assert.equal(liveSession.marketPhase, 'NORMAL_HOURS');
  assert.equal(liveSession.isTradingDay, true);

  // Test Wednesday 08:00 PM IST (Night closed)
  // UTC 14:30 is 20:00 IST
  const wedNight = new Date('2026-10-28T14:30:00Z');
  const nightSession = getIndianMarketSession(wedNight);
  assert.equal(nightSession.isMarketOpen, false);
  assert.equal(nightSession.marketPhase, 'CLOSED_NIGHT');
});

test('runIndianFnoAgenticSweep generates 6 specialized agents and valid scalping strategy recommendations', () => {
  const sessionInfo = getIndianMarketSession(new Date('2026-10-28T04:30:00Z'));
  const sweep = runIndianFnoAgenticSweep('NIFTY', sessionInfo);

  assert.equal(sweep.agents.length, 6);
  assert.ok(sweep.compositeSentimentScore >= 0 && sweep.compositeSentimentScore <= 100);
  assert.ok(sweep.recommendedTargetPts > 0);
  assert.ok(sweep.recommendedSlPts > 0);
  assert.ok(['STRONG_BULLISH', 'MODERATE_BULLISH', 'NEUTRAL', 'BEARISH'].includes(sweep.marketBias));
  assert.ok(INDIAN_FNO_STRATEGY_TEMPLATES.length >= 4);
});

test('computeAdaptiveFractionalPositionSizing scales ₹3,000 deposit in PAPER_MICRO_LOT mode below 1 exchange lot', () => {
  const result = computeAdaptiveFractionalPositionSizing({
    symbol: 'NIFTY',
    accountCapitalInr: 3000,
    requestedLots: 1,
    riskPerTradePct: 2,
    slPoints: 4,
    atmStrike: 24850,
    atmLtp: 129,
    optionType: 'CE',
    autoAdaptEnabled: true,
    fractionalMode: 'PAPER_MICRO_LOT',
    executionMode: 'PAPER',
  });

  assert.equal(result.lotSize, 65);
  assert.equal(result.status, 'PAPER_MICRO_LOT_SCALED');
  assert.equal(result.canExecute, true);
  assert.equal(result.isFractionalMicroLot, true);
  assert.ok(result.effectiveLots > 0 && result.effectiveLots < 1);
  assert.ok(result.effectiveQuantity > 0 && result.effectiveQuantity < 65);
  assert.ok(result.effectiveCostInr <= 3000);
  assert.ok(result.effectiveMaxRiskInr <= 60); // 2% of 3000
});

test('computeAdaptiveFractionalPositionSizing substitutes an affordable OTM 1-lot strike in EXCHANGE_OTM_FLOOR mode for ₹3,000 deposits', () => {
  const chain = generateSyntheticOptionChain('NIFTY', 24850);
  const atm = chain.strikes.find((s) => s.isAtm)!;

  const result = computeAdaptiveFractionalPositionSizing({
    symbol: 'NIFTY',
    accountCapitalInr: 3000,
    requestedLots: 1,
    riskPerTradePct: 5,
    slPoints: 4,
    atmStrike: atm.strikePrice,
    atmLtp: Math.max(atm.ceLtp ?? 0, 120),
    optionType: 'CE',
    strikes: chain.strikes,
    autoAdaptEnabled: true,
    fractionalMode: 'EXCHANGE_OTM_FLOOR',
    executionMode: 'PAPER',
  });

  assert.equal(result.status, 'OTM_1_LOT_DOWNSCALE');
  assert.equal(result.canExecute, true);
  assert.equal(result.isOtmSubstituted, true);
  assert.equal(result.effectiveLots, 1);
  assert.equal(result.effectiveQuantity, 65);
  assert.ok(result.effectiveStrike > atm.strikePrice);
  assert.ok(result.effectiveCostInr <= 3000);
});

test('computeAdaptiveFractionalPositionSizing enforces NSE/BSE 1-lot minimum in LIVE mode even if PAPER_MICRO_LOT is passed', () => {
  // No strikes provided and ATM LTP too expensive for ₹3,000 -> must block cleanly in LIVE mode
  const liveBlocked = computeAdaptiveFractionalPositionSizing({
    symbol: 'NIFTY',
    accountCapitalInr: 3000,
    requestedLots: 1,
    riskPerTradePct: 2,
    slPoints: 4,
    atmStrike: 24850,
    atmLtp: 130,
    optionType: 'PE',
    strikes: [],
    autoAdaptEnabled: true,
    fractionalMode: 'PAPER_MICRO_LOT',
    executionMode: 'LIVE',
  });

  assert.equal(liveBlocked.status, 'EXCHANGE_MIN_1_LOT_BLOCKED');
  assert.equal(liveBlocked.canExecute, false);
  assert.equal(liveBlocked.isFractionalMicroLot, false);
  assert.equal(liveBlocked.effectiveLots, 1);
});

test('computeAdaptiveFractionalPositionSizing scales integer lots on larger capital and respects autoAdaptEnabled false', () => {
  const scaledDown = computeAdaptiveFractionalPositionSizing({
    symbol: 'NIFTY',
    accountCapitalInr: 100000,
    requestedLots: 10,
    riskPerTradePct: 1, // ₹1,000 risk budget -> 4 * 65 = ₹260/lot -> max 3 lots
    slPoints: 4,
    atmStrike: 24850,
    atmLtp: 120,
    optionType: 'CE',
    autoAdaptEnabled: true,
    fractionalMode: 'PAPER_MICRO_LOT',
    executionMode: 'PAPER',
  });

  assert.equal(scaledDown.status, 'SCALED_DOWN_INTEGER_LOTS');
  assert.equal(scaledDown.canExecute, true);
  assert.equal(scaledDown.isFractionalMicroLot, false);
  assert.equal(scaledDown.effectiveLots, 3);
  assert.equal(scaledDown.effectiveQuantity, 195);

  const manualBlocked = computeAdaptiveFractionalPositionSizing({
    symbol: 'NIFTY',
    accountCapitalInr: 3000,
    requestedLots: 2,
    riskPerTradePct: 2,
    slPoints: 4,
    atmStrike: 24850,
    atmLtp: 120,
    optionType: 'CE',
    autoAdaptEnabled: false,
    fractionalMode: 'PAPER_MICRO_LOT',
    executionMode: 'PAPER',
  });

  assert.equal(manualBlocked.status, 'INSUFFICIENT_CAPITAL');
  assert.equal(manualBlocked.canExecute, false);
  assert.equal(manualBlocked.effectiveLots, 2);
});

test('computeStrictRiskBasedLots uses Math.floor and rejects trades below 1 full lot without rounding up', async () => {
  const { computeStrictRiskBasedLots } = await import('./indianFnoCalculations.ts');

  // ₹20,000 capital * 1% = ₹200 risk budget. 5 pts SL * 65 lotSize = ₹325/lot -> floor(200/325) = 0 -> MUST reject!
  const rejected = computeStrictRiskBasedLots({
    capitalInr: 20000,
    riskPct: 1,
    slOptionPts: 5,
    lotSize: 65,
    requestedLots: 1,
  });
  assert.equal(rejected.canExecute, false);
  assert.equal(rejected.effectiveLots, 0);
  assert.equal(rejected.reason, 'UNDER_MIN_LOT');

  // ₹100,000 capital * 1% = ₹1,000 risk budget. ₹325/lot -> floor(1000/325) = 3 lots max; request 5 -> clamped to 3
  const approved = computeStrictRiskBasedLots({
    capitalInr: 100000,
    riskPct: 1,
    slOptionPts: 5,
    lotSize: 65,
    requestedLots: 5,
  });
  assert.equal(approved.canExecute, true);
  assert.equal(approved.effectiveLots, 3);
});




