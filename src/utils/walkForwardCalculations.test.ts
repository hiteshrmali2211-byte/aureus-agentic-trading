import test from 'node:test';
import assert from 'node:assert/strict';
import { runWalkForwardOptimization } from './walkForwardCalculations.ts';

test('runWalkForwardOptimization: generates requested number of folds', () => {
  const result = runWalkForwardOptimization({ numFolds: 4 });
  assert.equal(result.folds.length, 4);
  assert.equal(result.folds[0].foldIndex, 1);
  assert.equal(result.folds[3].foldIndex, 4);
});

test('runWalkForwardOptimization: training and validation windows are non-overlapping within a fold', () => {
  const result = runWalkForwardOptimization({ numFolds: 4, trainRatio: 0.7 });
  result.folds.forEach((f) => {
    assert.ok(f.trainWindow.tradeCount > 0);
    assert.ok(f.validationWindow.tradeCount > 0);
    assert.ok(f.validationWindow.startIndex >= f.trainWindow.endIndex);
  });
});

test('runWalkForwardOptimization: computes valid Walk-Forward Efficiency (WFE)', () => {
  const result = runWalkForwardOptimization({ numFolds: 4 });
  assert.ok(result.overallWfe > 0 && result.overallWfe <= 120);
  assert.ok(result.stitchedCurve.length > 10);
  assert.ok(result.optimalForwardParams.atrSlMultiplier > 0);
  assert.ok(result.optimalForwardParams.atrTpMultiplier > 0);
  assert.ok(['ROBUST_GENERALIZED', 'ACCEPTABLE_EDGE', 'OVERFITTED_CURVE_FIT'].includes(result.verdict));
});
