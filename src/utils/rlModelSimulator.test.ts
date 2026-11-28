import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRAINED_RL_MODELS,
  DEFAULT_ARENA_HYPERPARAMS,
  getDatasetsForMarket,
  getXauUsdTrainingDatasets,
  generateRlTrainingMetrics,
  runRlDatasetBacktest,
  validateArenaHyperparameters,
  simulateArenaTrainingRun,
} from './rlModelSimulator.ts';

test('1. Provides trained RL models and market-isolated Indian & Forex datasets', () => {
  assert.ok(TRAINED_RL_MODELS.length >= 4);
  const indianDatasets = getDatasetsForMarket(true);
  const forexDatasets = getDatasetsForMarket(false);

  assert.ok(indianDatasets.length >= 3);
  assert.ok(forexDatasets.length >= 2);
  assert.ok(indianDatasets.every((d) => d.market === 'indian'));
  assert.ok(forexDatasets.every((d) => d.market === 'forex'));
});

test('2. Training metrics exhibit monotonic epsilon decay, finite rewards, and valid convergence episode', () => {
  const model = TRAINED_RL_MODELS[0];
  const dataset = getDatasetsForMarket(true)[0];
  const metrics = generateRlTrainingMetrics(model, dataset);

  assert.equal(metrics.series.length, 40);
  const first = metrics.series[0];
  const last = metrics.series[metrics.series.length - 1];

  assert.ok(first.epsilon > last.epsilon, 'Epsilon should decay over training');
  assert.ok(last.epsilon >= model.epsilonFloor, 'Epsilon must respect floor');
  assert.ok(last.convergencePct > first.convergencePct, 'Convergence progress should rise');
  assert.ok(
    metrics.summary.convergenceEpisode >= 1 &&
      metrics.summary.convergenceEpisode <= model.trainedEpisodes
  );
  assert.ok(['Low', 'Medium', 'High'].includes(metrics.summary.overfitRisk));
});

test('3. Dataset backtest runs deterministically and scales PnL with lot multiplier', () => {
  const model = TRAINED_RL_MODELS[0];
  const dataset = getDatasetsForMarket(true)[0];

  const run1 = runRlDatasetBacktest({
    model,
    dataset,
    initialCapital: 250000,
    lotMultiplier: 1,
    explorationOverride: 0.04,
    drawdownPenaltyLambda: 0.25,
  });

  const run1Repeat = runRlDatasetBacktest({
    model,
    dataset,
    initialCapital: 250000,
    lotMultiplier: 1,
    explorationOverride: 0.04,
    drawdownPenaltyLambda: 0.25,
  });

  assert.deepEqual(run1.summary, run1Repeat.summary);
  assert.ok(run1.equityCurve.length > 10);
  assert.ok(run1.trades.length > 0);

  const run3x = runRlDatasetBacktest({
    model,
    dataset,
    initialCapital: 250000,
    lotMultiplier: 3,
    explorationOverride: 0.04,
    drawdownPenaltyLambda: 0.25,
  });

  assert.equal(Math.abs(run3x.trades[0].quantity), Math.abs(run1.trades[0].quantity) * 3);
});

test('4. High exploration override generates exploratory trades and detects baseline delta', () => {
  const model = TRAINED_RL_MODELS[3];
  const dataset = getDatasetsForMarket(true)[2]; // Choppy sideways session

  const greedyRun = runRlDatasetBacktest({
    model,
    dataset,
    initialCapital: 250000,
    lotMultiplier: 2,
    explorationOverride: 0,
    drawdownPenaltyLambda: 0.2,
  });

  const noisyRun = runRlDatasetBacktest({
    model,
    dataset,
    initialCapital: 250000,
    lotMultiplier: 2,
    explorationOverride: 0.35,
    drawdownPenaltyLambda: 0.2,
  });

  assert.equal(greedyRun.summary.exploratoryTradesCount, 0);
  assert.ok(noisyRun.summary.exploratoryTradesCount > 0);
  assert.ok(
    ['Outperforms Baseline', 'Neutral vs Baseline', 'Declines vs Baseline'].includes(
      greedyRun.summary.verdict
    )
  );
});

test('5. Provides historical XAUUSD datasets and validates Arena hyperparameters', () => {
  const xauDatasets = getXauUsdTrainingDatasets();
  assert.ok(xauDatasets.length >= 4);
  assert.ok(xauDatasets.every((d) => d.symbol === 'XAUUSD'));

  const validCheck = validateArenaHyperparameters(DEFAULT_ARENA_HYPERPARAMS);
  assert.equal(validCheck.valid, true);
  assert.deepEqual(validCheck.errors, {});

  const invalidCheck = validateArenaHyperparameters({
    ...DEFAULT_ARENA_HYPERPARAMS,
    agentName: ' ',
    gamma: 1.05,
    batchSize: 8,
    learningRate: 0,
  });
  assert.equal(invalidCheck.valid, false);
  assert.ok(invalidCheck.errors.agentName);
  assert.ok(invalidCheck.errors.gamma);
  assert.ok(invalidCheck.errors.batchSize);
  assert.ok(invalidCheck.errors.learningRate);
});

test('6. Simulated XAUUSD training produces a valid checkpoint model and 40 episodic snapshots', () => {
  const result = simulateArenaTrainingRun(DEFAULT_ARENA_HYPERPARAMS);
  assert.equal(result.dataset.symbol, 'XAUUSD');
  assert.equal(result.snapshots.length, 40);
  assert.equal(result.metrics.series.length, 40);
  assert.equal(result.trainedModel.gamma, DEFAULT_ARENA_HYPERPARAMS.gamma);
  assert.equal(result.trainedModel.learningRate, DEFAULT_ARENA_HYPERPARAMS.learningRate);
  assert.equal(result.trainedModel.trainedEpisodes, DEFAULT_ARENA_HYPERPARAMS.totalEpisodes);
  assert.equal(result.snapshots[39].replayBufferFillPct, 100);
  assert.ok(result.replayTransitions > 0);

  // Trained checkpoint is immediately runnable inside backtest engine
  const backtest = runRlDatasetBacktest({
    model: result.trainedModel,
    dataset: result.dataset,
    initialCapital: 10000,
    lotMultiplier: 1,
    explorationOverride: 0.04,
    drawdownPenaltyLambda: 0.25,
  });
  assert.ok(backtest.equityCurve.length > 10);
});

test('7. Higher batch size & conservative LR lower gradient norm and overfit proneness', () => {
  const stableRun = simulateArenaTrainingRun({
    ...DEFAULT_ARENA_HYPERPARAMS,
    gamma: 0.98,
    batchSize: 512,
    learningRate: 0.0002,
  });

  const noisyRun = simulateArenaTrainingRun({
    ...DEFAULT_ARENA_HYPERPARAMS,
    gamma: 0.995,
    batchSize: 32,
    learningRate: 0.004,
  });

  const avgGradStable =
    stableRun.snapshots.reduce((acc, s) => acc + s.gradientNorm, 0) / stableRun.snapshots.length;
  const avgGradNoisy =
    noisyRun.snapshots.reduce((acc, s) => acc + s.gradientNorm, 0) / noisyRun.snapshots.length;

  assert.ok(avgGradStable < avgGradNoisy, 'Larger batch + conservative LR should yield lower gradient norms');
  assert.ok(stableRun.trainedModel.overfitProneness < noisyRun.trainedModel.overfitProneness);
});

