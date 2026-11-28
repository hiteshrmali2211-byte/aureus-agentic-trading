import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateInitialPopulation,
  simulateAtrTradeSequence,
  calculateFitness,
  evolveNextGeneration,
  runGeneticOptimization,
} from './geneticOptimizerCalculations.ts';
import type { GeneticOptimizerConfig } from './geneticOptimizerCalculations.ts';
import { calculateBacktestMetrics } from './algoCalculations.ts';

test('simulateAtrTradeSequence: generates non-empty PnL series with realistic scalping bounds', () => {
  const pnlSeries = simulateAtrTradeSequence(1.5, 3.0, 10000, 1.8, 0.4, 42);
  assert.equal(Array.isArray(pnlSeries), true);
  assert.equal(pnlSeries.length > 30, true);

  // Check that not all trades are zero
  const nonZero = pnlSeries.filter((p) => p !== 0);
  assert.equal(nonZero.length, pnlSeries.length);

  // Both winning and losing trades should be present under typical market conditions
  const wins = pnlSeries.filter((p) => p > 0);
  const losses = pnlSeries.filter((p) => p < 0);
  assert.ok(wins.length > 0, 'Should have winning trades');
  assert.ok(losses.length > 0, 'Should have losing trades');
});

test('calculateFitness: computes positive fitness across all objective functions', () => {
  const trades = [120, -85, 140, 110, -90, 130, -80, 150];
  const metrics = calculateBacktestMetrics(trades, 10000);

  const pfFitness = calculateFitness(metrics, 'profit_factor');
  assert.ok(pfFitness > 0, 'Profit factor fitness should be positive');

  const sharpeFitness = calculateFitness(metrics, 'sharpe_ratio');
  assert.ok(sharpeFitness > 0, 'Sharpe fitness should be positive');

  const netProfitFitness = calculateFitness(metrics, 'net_profit');
  assert.ok(netProfitFitness > 0, 'Net profit fitness should be positive');

  const recoveryFitness = calculateFitness(metrics, 'recovery_factor');
  assert.ok(recoveryFitness > 0, 'Recovery factor fitness should be positive');

  const compositeFitness = calculateFitness(metrics, 'composite');
  assert.ok(compositeFitness > 0, 'Composite fitness should be positive');
});

test('generateInitialPopulation: creates correct population size within ATR boundary constraints', () => {
  const config: GeneticOptimizerConfig = {
    populationSize: 16,
    minAtrSl: 1.2,
    maxAtrSl: 3.0,
    minAtrTp: 2.0,
    maxAtrTp: 5.5,
  };
  let seed = 12345;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const pop = generateInitialPopulation(config, rng);
  assert.equal(pop.length, 16);

  for (const ind of pop) {
    assert.ok(ind.atrSlMultiplier >= 1.15 && ind.atrSlMultiplier <= 3.05, `SL ${ind.atrSlMultiplier} within bounds`);
    assert.ok(ind.atrTpMultiplier >= 1.95 && ind.atrTpMultiplier <= 5.55, `TP ${ind.atrTpMultiplier} within bounds`);
    assert.ok(ind.riskRewardRatio > 0, 'Risk-to-reward must be positive');
    assert.ok(ind.fitnessScore > 0, 'Fitness score must be positive');
  }
});

test('evolveNextGeneration: preserves elitism and generates valid next generation', () => {
  const config: GeneticOptimizerConfig = {
    populationSize: 12,
    minAtrSl: 1.0,
    maxAtrSl: 3.0,
    minAtrTp: 1.5,
    maxAtrTp: 5.0,
  };
  let seed = 999;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const gen0 = generateInitialPopulation(config, rng);
  const bestGen0Fitness = Math.max(...gen0.map((c) => c.fitnessScore));

  const gen1 = evolveNextGeneration(gen0, 1, config, rng);
  assert.equal(gen1.length, 12);

  const bestGen1Fitness = Math.max(...gen1.map((c) => c.fitnessScore));
  // Because of elitism, the best fitness in Gen 1 must be at least as good as Gen 0
  assert.ok(
    bestGen1Fitness >= bestGen0Fitness - 0.001,
    `Elitism should preserve best fitness (Gen1: ${bestGen1Fitness} vs Gen0: ${bestGen0Fitness})`
  );
});

test('runGeneticOptimization: full evolutionary cycle produces champion and top candidates', () => {
  const config: GeneticOptimizerConfig = {
    populationSize: 16,
    generationsCount: 6,
    fitnessMetric: 'composite',
    seed: 42,
  };

  const result = runGeneticOptimization(config);

  assert.ok(result.champion, 'Should have a champion candidate');
  assert.ok(result.champion.atrSlMultiplier > 0, 'Champion should have positive SL');
  assert.ok(result.champion.atrTpMultiplier > 0, 'Champion should have positive TP');
  assert.ok(result.champion.riskRewardRatio > 0, 'Champion should have positive R:R');
  assert.ok(result.champion.fitnessScore > 0, 'Champion fitness should be positive');

  assert.equal(result.generationHistory.length, 6, 'Should have 6 generations of history');
  assert.ok(result.topCandidates.length > 0, 'Top candidates should be populated');
  assert.ok(result.topCandidates.length <= 10, 'Top candidates capped at 10');

  // Verify summary metrics
  assert.equal(result.summary.generationsCompleted, 6);
  assert.equal(result.summary.totalIterationsEvaluated, 16 * 6);
  assert.equal(result.summary.recommendedSl, result.champion.atrSlMultiplier);
  assert.equal(result.summary.recommendedTp, result.champion.atrTpMultiplier);
});
