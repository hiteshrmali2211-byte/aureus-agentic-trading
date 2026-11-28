/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultConditionRow,
  conditionBuilderRowsToRules,
  evaluateBuilderRowLive,
  groupConditionCatalogByCategory,
  rulesToConditionBuilderRows,
} from './conditionBuilderModel.ts';
import {
  buildExhaustionReversionPresetRules,
  buildZetaUltraScalperV3Blueprint,
  STRATEGY_CONDITION_CATALOG,
} from './userStrategyEngine.ts';
import { DEFAULT_EXHAUSTION_REVERSION_CONFIG } from './exhaustionReversionConfig.ts';

test('rulesToConditionBuilderRows & conditionBuilderRowsToRules losslessly preserve all 24 exhaustion reversion conditions', () => {
  const original24 = buildExhaustionReversionPresetRules(DEFAULT_EXHAUSTION_REVERSION_CONFIG).slice(0, 24);
  assert.equal(original24.length, 24);

  const rows = rulesToConditionBuilderRows(original24);
  assert.equal(rows.length, 12, '10 CE+PE active pairs + 2 optional pairs = 12 unified rows');

  const roundTrip = conditionBuilderRowsToRules(rows);
  assert.equal(roundTrip.length, 24);

  const enabledOriginal = original24.filter((r) => r.enabled !== false);
  const enabledRoundTrip = roundTrip.filter((r) => r.enabled !== false);
  assert.equal(enabledRoundTrip.length, enabledOriginal.length);

  for (const orig of original24) {
    const match = roundTrip.find(
      (r) => r.side === orig.side && r.indicator === orig.indicator && r.operator === orig.operator && r.value === orig.value
    );
    assert.ok(match, `Missing round-trip rule for ${orig.side} ${orig.indicator} ${orig.operator} ${orig.value}`);
    assert.equal(match?.enabled, orig.enabled);
  }
});

test('rulesToConditionBuilderRows preserves Zeta Ultra Scalper V3 rules including shared BOTH & side-specific triggers', () => {
  const blueprint = buildZetaUltraScalperV3Blueprint('NIFTY 50');
  const rows = rulesToConditionBuilderRows(blueprint.rules);
  const roundTrip = conditionBuilderRowsToRules(rows);

  assert.equal(roundTrip.filter((r) => r.enabled !== false).length, blueprint.rules.length);
  const absBurstRule = roundTrip.find((r) => r.indicator === 'ABS_BURST_Z');
  assert.equal(absBurstRule?.side, 'BOTH');
  const burstZCe = roundTrip.find((r) => r.indicator === 'BURST_Z' && r.side === 'CE');
  const burstZPe = roundTrip.find((r) => r.indicator === 'BURST_Z' && r.side === 'PE');
  assert.equal(burstZCe?.operator, '<=');
  assert.equal(burstZPe?.operator, '>=');
});

test('groupConditionCatalogByCategory covers all 9 categories and supports search filtering', () => {
  const allGroups = groupConditionCatalogByCategory('');
  assert.equal(allGroups.length, 9);
  const totalCount = allGroups.reduce((acc, g) => acc + g.items.length, 0);
  assert.equal(totalCount, STRATEGY_CONDITION_CATALOG.length);

  const vixFilter = groupConditionCatalogByCategory('vix');
  assert.equal(vixFilter.length, 1);
  assert.equal(vixFilter[0].items[0].value, 'INDIA_VIX');
});

test('evaluateBuilderRowLive returns DISABLED, UNAVAILABLE, PASS, and FAIL accurately without fabricating data', () => {
  const disabledRow = { ...buildDefaultConditionRow('INDIA_VIX'), enabled: false };
  assert.equal(evaluateBuilderRowLive(disabledRow, null).overallStatus, 'DISABLED');

  const activeRow = buildDefaultConditionRow('INDIA_VIX');
  assert.equal(evaluateBuilderRowLive(activeRow, null).overallStatus, 'UNAVAILABLE');

  const passRes = evaluateBuilderRowLive(activeRow, {
    spotPrice: 24250,
    referenceSpot: 24200,
    indiaVix: 14.5,
  });
  assert.equal(passRes.overallStatus, 'PASS');
  assert.equal(passRes.cePassed, true);

  const failRes = evaluateBuilderRowLive(activeRow, {
    spotPrice: 24250,
    referenceSpot: 24200,
    indiaVix: 25.4,
  });
  assert.equal(failRes.overallStatus, 'FAIL');
});
