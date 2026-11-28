import test from 'node:test';
import assert from 'node:assert/strict';
import { HUNDRED_PLUS_AI_MODELS, calculateEnsembleConsensus } from './aiModelsEnsemble.ts';

test('aiModelsEnsemble: contains more than 100 models, labs, and directors', () => {
  assert.ok(HUNDRED_PLUS_AI_MODELS.length >= 100, `Expected at least 100 models, got ${HUNDRED_PLUS_AI_MODELS.length}`);
});

test('aiModelsEnsemble: all 4 pillars are properly populated', () => {
  const categories = HUNDRED_PLUS_AI_MODELS.map((m) => m.category);
  const frontierAi = categories.filter((c) => c === 'frontier_ai');
  const researchLab = categories.filter((c) => c === 'research_lab');
  const hedgeFundDirector = categories.filter((c) => c === 'hedge_fund_director');
  const microstructureEngine = categories.filter((c) => c === 'microstructure_engine');

  assert.ok(frontierAi.length >= 20, `Expected at least 20 frontier AI models, got ${frontierAi.length}`);
  assert.ok(researchLab.length >= 20, `Expected at least 20 research labs, got ${researchLab.length}`);
  assert.ok(hedgeFundDirector.length >= 20, `Expected at least 20 hedge fund directors, got ${hedgeFundDirector.length}`);
  assert.ok(microstructureEngine.length >= 20, `Expected at least 20 microstructure engines, got ${microstructureEngine.length}`);
});

test('aiModelsEnsemble: calculateEnsembleConsensus computes valid consensus metrics', () => {
  const summary = calculateEnsembleConsensus();
  assert.ok(summary.totalNodes >= 100);
  assert.ok(summary.consensusScorePercent > 80 && summary.consensusScorePercent <= 100);
  assert.ok(summary.approvedCount > 0);
  assert.ok(summary.topInsights.length > 0);
});
