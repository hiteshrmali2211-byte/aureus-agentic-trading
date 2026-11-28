import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStrategyExecutionProfile,
  evaluateAutonomousScalpSignal,
  maskClientCode,
  getBrokerDisplayLabel,
} from './autonomousScalperEngine';
import { IndianOptionChainData, IndianScalpOrder } from '../types/index';
import { StrategyPreset } from '../data/flagshipReport';

function mockOptionChain(pcr: number, spot: number, peOiChange = 25000, ceOiChange = 12000): IndianOptionChainData {
  return {
    symbol: 'NIFTY',
    spotPrice: spot,
    futuresPrice: spot + 45,
    expiryDate: '2026-11-19',
    lotSize: 75,
    pcr,
    maxPain: 24800,
    totalCeOi: 1000000,
    totalPeOi: Math.round(1000000 * pcr),
    strikes: [
      {
        strikePrice: 24850,
        ceLtp: 122.4,
        ceChange: 8.5,
        ceOi: 400000,
        ceOiChange,
        ceVolume: 1200000,
        ceIv: 14.2,
        ceDelta: 0.52,
        peLtp: 109.8,
        peChange: -6.2,
        peOi: 480000,
        peOiChange,
        peVolume: 1350000,
        peIv: 14.8,
        peDelta: -0.48,
        isAtm: true,
        isItmCe: false,
        isItmPe: false,
      },
    ],
  };
}

test('1. Parses StrategyPreset into Indian F&O execution profile with BANKNIFTY symbol detection', () => {
  const preset: StrategyPreset = {
    id: 'synth-999',
    name: 'BANKNIFTY Gamma Squeeze Scalper',
    category: 'HFT / Scalping',
    timeframe: 'M1 / 1-Min',
    winRate: 74.2,
    profitFactor: 2.8,
    sharpeRatio: 3.1,
    maxDrawdown: 3.5,
    expectedReturn: '+28% / mo',
    description: 'BANKNIFTY momentum breakout strategy trading both Call and Put sides.',
    symbol: 'BANKNIFTY',
    source: 'synthesizer',
    parameters: {
      magicNumber: 101,
      riskPercent: 1.2,
      atrPeriod: 14,
      atrSlMultiplier: 1.4,
      atrTpMultiplier: 3.0,
      maxSpreadPips: 0.1,
      maxSlippagePips: 2,
      trailingStopPips: 12,
      trailingStepPips: 2,
      breakEvenPips: 4,
      targetPts: 24,
      slPts: 10,
      trailingStopPts: 12,
    },
    mql5Code: '# strategy code',
  };

  const profile = parseStrategyExecutionProfile(preset);
  assert.equal(profile.targetSymbol, 'BANKNIFTY');
  assert.equal(profile.directionalMode, 'AUTO_DUAL');
  assert.equal(profile.targetPoints, 24);
  assert.equal(profile.slPoints, 10);
  assert.equal(profile.source, 'synthesizer');
});

test('2. Autonomous signal evaluator picks BUY_CE on bullish PCR + upward spot drift', () => {
  const result = evaluateAutonomousScalpSignal({
    spotPrice: 24865,
    referenceSpot: 24852,
    optionChain: mockOptionChain(1.18, 24865, 45000, 10000),
    directionalMode: 'AUTO_DUAL',
    orders: [],
    now: 100000,
    lastExecutionTimestamp: 0,
  });

  assert.equal(result.decision, 'BUY_CE');
  assert.equal(result.optionType, 'CE');
  assert.ok(result.bullishScore >= 62);
  assert.equal(result.strike, 24850);
  assert.equal(result.entryPrice, 122.4);
});

test('3. Autonomous signal evaluator picks BUY_PE on bearish PCR + downward spot breakdown', () => {
  const result = evaluateAutonomousScalpSignal({
    spotPrice: 24835,
    referenceSpot: 24852,
    optionChain: mockOptionChain(0.84, 24835, 9000, 48000),
    directionalMode: 'AUTO_DUAL',
    orders: [],
    now: 100000,
    lastExecutionTimestamp: 0,
  });

  assert.equal(result.decision, 'BUY_PE');
  assert.equal(result.optionType, 'PE');
  assert.ok(result.bearishScore >= 62);
  assert.equal(result.entryPrice, 109.8);
});

test('4. Holds when open auto positions limit is reached or cooldown is active', () => {
  const existingOrders: IndianScalpOrder[] = [
    {
      id: '1',
      broker: 'Zerodha',
      symbol: 'NIFTY',
      strike: 24850,
      optionType: 'CE',
      action: 'BUY',
      lots: 2,
      quantity: 150,
      entryPrice: 120,
      currentPrice: 124,
      targetPoints: 10,
      slPoints: 5,
      targetPrice: 130,
      slPrice: 115,
      trailingSl: true,
      pnl: 600,
      status: 'OPEN',
      timestamp: Date.now(),
      exchangeOrderId: 'NSE1',
    },
    {
      id: '2',
      broker: 'Zerodha',
      symbol: 'NIFTY',
      strike: 24850,
      optionType: 'PE',
      action: 'BUY',
      lots: 2,
      quantity: 150,
      entryPrice: 110,
      currentPrice: 112,
      targetPoints: 10,
      slPoints: 5,
      targetPrice: 120,
      slPrice: 105,
      trailingSl: true,
      pnl: 300,
      status: 'OPEN',
      timestamp: Date.now(),
      exchangeOrderId: 'NSE2',
    },
  ];

  const capped = evaluateAutonomousScalpSignal({
    spotPrice: 24865,
    referenceSpot: 24852,
    optionChain: mockOptionChain(1.18, 24865, 45000, 10000),
    directionalMode: 'AUTO_DUAL',
    orders: existingOrders,
    maxOpenAutoPositions: 2,
    now: 100000,
    lastExecutionTimestamp: 0,
  });
  assert.equal(capped.decision, 'HOLD');
  assert.match(capped.holdReason || '', /Position cap/);

  const cooled = evaluateAutonomousScalpSignal({
    spotPrice: 24865,
    referenceSpot: 24852,
    optionChain: mockOptionChain(1.18, 24865, 45000, 10000),
    directionalMode: 'AUTO_DUAL',
    orders: [],
    now: 100000,
    lastExecutionTimestamp: 98000,
    cooldownMs: 7000,
  });
  assert.equal(cooled.decision, 'HOLD');
  assert.match(cooled.holdReason || '', /Cooldown active/);
});

test('5. Masks sensitive broker client codes and formats broker labels cleanly', () => {
  assert.equal(maskClientCode('ZR5921'), 'ZR••21');
  assert.equal(maskClientCode('FT_PAPER'), 'FT••••ER');
  assert.equal(maskClientCode('AB'), '•••');
  assert.equal(getBrokerDisplayLabel('FLATTRADE'), 'Flattrade Pi Connect');
  assert.equal(getBrokerDisplayLabel('ZERODHA'), 'Zerodha Kite Connect');
  assert.equal(getBrokerDisplayLabel('PAPER'), 'Paper Broker Sandbox');
});

