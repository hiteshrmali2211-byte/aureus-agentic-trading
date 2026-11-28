import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAllModelProfiles,
  getModelDecisionProfile,
  calculateAggregatedEnsemble,
} from './aiModelCalculations.ts';
import { HUNDRED_PLUS_AI_MODELS } from '../data/aiModelsEnsemble.ts';

test('aiModelCalculations: getAllModelProfiles loads all 100+ models with valid neural input sensitivity', () => {
  const profiles = getAllModelProfiles();
  assert.ok(profiles.length >= 100, `Expected at least 100 models, got ${profiles.length}`);
  
  profiles.forEach((p) => {
    assert.ok(p.id.length > 0);
    assert.ok(p.name.length > 0);
    assert.ok(p.architecture.length > 0);
    assert.ok(p.keyDecisionFeature.length > 0);
    assert.ok(p.inferenceLatencyMs > 0);
    assert.ok(p.recommendedSlMultiplier >= 1.0 && p.recommendedSlMultiplier <= 3.0);
    assert.ok(p.recommendedTpMultiplier >= 1.5 && p.recommendedTpMultiplier <= 4.5);

    // Validate 6 neural network input sensitivities
    const sens = p.inputSensitivity;
    assert.ok(sens.orderBookImbalance >= 0.0 && sens.orderBookImbalance <= 1.0);
    assert.ok(sens.atrVolatility >= 0.0 && sens.atrVolatility <= 1.0);
    assert.ok(sens.macroYieldCovariance >= 0.0 && sens.macroYieldCovariance <= 1.0);
    assert.ok(sens.tickVelocity >= 0.0 && sens.tickVelocity <= 1.0);
    assert.ok(sens.trendMomentum >= 0.0 && sens.trendMomentum <= 1.0);
    assert.ok(sens.spreadFriction >= 0.0 && sens.spreadFriction <= 1.0);
  });
});

test('aiModelCalculations: calculateAggregatedEnsemble computes valid consensus when all models are selected', () => {
  const profiles = getAllModelProfiles();
  const result = calculateAggregatedEnsemble(profiles);

  assert.equal(result.selectedCount, profiles.length);
  assert.equal(result.totalCount, profiles.length);
  assert.equal(result.selectedPercentage, 100);
  assert.ok(result.consensusScorePercent > 50 && result.consensusScorePercent <= 100);
  assert.ok(['STRONG_BUY', 'BUY', 'NEUTRAL'].includes(result.aggregatedVote));
  assert.ok(result.recommendedParameters.atrSlMultiplier > 1.0);
  assert.ok(result.recommendedParameters.atrTpMultiplier > 2.0);
  assert.ok(result.recommendedParameters.riskPercent > 0.0);
  assert.ok(result.featureImportanceRanking.length === 6);
  assert.ok(result.featureImportanceRanking[0].sensitivityScore >= result.featureImportanceRanking[1].sensitivityScore);
});

test('aiModelCalculations: dynamic model selection alters aggregated weights and parameters', () => {
  const allProfiles = getAllModelProfiles();
  
  // Select only hedge fund directors
  const hedgeFundOnly = allProfiles.map((p) => ({
    ...p,
    selected: p.category === 'hedge_fund_director',
  }));
  const hedgeResult = calculateAggregatedEnsemble(hedgeFundOnly);

  // Select only microstructure engines
  const microOnly = allProfiles.map((p) => ({
    ...p,
    selected: p.category === 'microstructure_engine',
  }));
  const microResult = calculateAggregatedEnsemble(microOnly);

  assert.ok(hedgeResult.selectedCount < allProfiles.length);
  assert.ok(microResult.selectedCount < allProfiles.length);
  
  // Microstructure engines should have ultra-low latency and hyper-high tick/spread sensitivity
  assert.ok(microResult.avgInferenceLatencyMs < hedgeResult.avgInferenceLatencyMs);
  assert.ok(microResult.weightedSensitivities.spreadFriction >= 0.85);
});
