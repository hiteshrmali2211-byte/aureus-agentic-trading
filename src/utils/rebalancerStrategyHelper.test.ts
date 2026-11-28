import test from 'node:test';
import assert from 'node:assert/strict';
import { computeRebalancedStrategyPreset } from './rebalancerStrategyHelper';
import { StrategyPreset } from '../data/flagshipReport';

test('1. Calibrates incoming StrategyPreset and marks source as rebalancer', () => {
  const inputPreset: StrategyPreset = {
    id: 'synth-123',
    name: 'NIFTY 9-EMA Momentum Scalper',
    category: 'HFT / Scalping',
    timeframe: 'M1 / 1-Min',
    winRate: 71.0,
    profitFactor: 2.3,
    sharpeRatio: 2.6,
    maxDrawdown: 4.5,
    expectedReturn: '+21% / month',
    description: 'Base strategy from synthesizer',
    symbol: 'NIFTY 50',
    source: 'synthesizer',
    parameters: {
      magicNumber: 101010,
      riskPercent: 1.0,
      atrPeriod: 14,
      atrSlMultiplier: 1.2,
      atrTpMultiplier: 2.6,
      maxSpreadPips: 0.1,
      maxSlippagePips: 2,
      trailingStopPips: 6,
      trailingStepPips: 2,
      breakEvenPips: 4,
      targetPts: 12,
      slPts: 5,
      trailingStopPts: 6,
    },
    mql5Code: '# code',
  };

  const result = computeRebalancedStrategyPreset(
    inputPreset,
    {
      cohortAvgWinRate: 72.5,
      projectedFleetWinRateLift: 3.8,
      projectedFleetSharpeLift: 0.42,
    },
    true
  );

  assert.equal(result.rebalancedPreset.source, 'rebalancer');
  assert.match(result.rebalancedPreset.name, /\(Swarm Rebalanced\)$/);
  assert.ok(result.rebalancedSlMultiplier > result.originalSlMultiplier);
  assert.ok(result.rebalancedTpMultiplier > result.originalTpMultiplier);
  assert.ok(result.rebalancedTargetPts > result.originalTargetPts);
  assert.equal(result.projectedWinRate, 74.8);
  assert.equal(result.rebalancedPreset.symbol, 'NIFTY 50');
});
