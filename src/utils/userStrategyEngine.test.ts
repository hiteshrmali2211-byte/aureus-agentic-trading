import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIndianFlagshipStrategyBlueprint,
  buildInstitutionalGuardRules,
  compileAndOptimizeUserStrategy,
  evaluateCompiledConditions,
  extractGroundingSources,
  extractJsonBlockFromModelText,
  formatGeminiUserError,
  isAllMarketsTarget,
  parseRulesAndParametersFromInput,
  validateUserStrategySafety,
} from './userStrategyEngine.ts';
import {
  evaluateAutonomousScalpSignal,
  parseStrategyExecutionProfile,
} from './autonomousScalperEngine.ts';
import {
  generateExhaustionReplayTicks,
  runExhaustionTickReplay,
} from './exhaustionTradeManager.ts';
import { generateSyntheticOptionChain } from './indianFnoCalculations.ts';

test('Condition-based strategy compiles directly without AI and preserves exact user symbol', () => {
  const result = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'RELIANCE',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'r1', indicator: 'RSI', operator: '<=', value: 36, side: 'CE', label: 'RSI <= 36' },
      { id: 'r2', indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Spot > VWAP' },
    ],
    explicitTargetPts: 15,
    explicitSlPts: 6,
    explicitTrailingPts: 5,
    explicitRiskPct: 1.0,
    customName: 'Reliance VWAP Reversal',
  });

  assert.equal(result.compiled.usedAi, false);
  assert.equal(result.compiled.targetAsset, 'RELIANCE');
  assert.equal(result.compiled.name, 'Reliance VWAP Reversal');
  assert.equal(result.safety.safeToTrade, true);
  assert.equal(result.compiled.parameters.targetPts, 15);
  assert.equal(result.compiled.parameters.slPts, 6);
  assert.ok(result.metrics.totalTrades > 0);
});

test('Python code parser extracts indicators, target, SL, and executes faithfully', () => {
  const code = `
def on_tick(price, vwap, rsi, pcr):
    if rsi < 35 and price > vwap and pcr > 1.02:
        return {"action": "BUY_CE", "target_pts": 18, "sl_pts": 6, "trailing_pts": 5}
    elif rsi > 65 and price < vwap and pcr < 0.95:
        return {"action": "BUY_PE", "target_pts": 18, "sl_pts": 6, "trailing_pts": 5}
    return None
`;
  const result = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: code,
    targetAsset: 'SENSEX',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: true,
  });

  assert.equal(result.safety.safeToTrade, true);
  assert.equal(result.compiled.indexSymbol, 'SENSEX');
  assert.ok(result.compiled.ceConditions.length >= 2);
  assert.ok(result.compiled.peConditions.length >= 2);
});

test('Safety validator BLOCKS dangerous strategies (SL <= 0, impossible contradictions, always-true triggers)', () => {
  // 1. SL <= 0
  const zeroSl = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: `if rsi < 35:\n    return {"action": "BUY_CE", "target_pts": 15, "sl_pts": 0}`,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
  });
  assert.equal(zeroSl.safety.safeToTrade, false);
  assert.equal(zeroSl.safety.riskRating, 'BLOCKED');
  assert.ok(zeroSl.safety.blockers.some((b) => /stop loss/i.test(b)));

  // 2. Contradictory RSI < 30 AND RSI > 70 on same CE side
  const parsed = parseRulesAndParametersFromInput({
    inputText: '',
    targetAsset: 'NIFTY 50',
    customRules: [
      { id: 'c1', indicator: 'RSI', operator: '<', value: 30, side: 'CE', label: 'RSI < 30' },
      { id: 'c2', indicator: 'RSI', operator: '>', value: 70, side: 'CE', label: 'RSI > 70' },
    ],
  });
  const contradictionReport = validateUserStrategySafety({
    compiled: {
      id: 'bad-1',
      name: 'Contradictory',
      engineUsed: 'Direct',
      usedAi: false,
      inputKind: 'conditions',
      targetAsset: 'NIFTY 50',
      indexSymbol: 'NIFTY',
      directionalMode: 'AUTO_DUAL',
      timeframe: 'M1',
      ceConditions: parsed.ceConditions,
      peConditions: [],
      parameters: {
        targetPts: 12,
        slPts: 5,
        trailingStopPts: 4,
        riskPercent: 1,
        atrPeriod: 14,
        atrSlMultiplier: 1.2,
        atrTpMultiplier: 2.4,
        maxOpenPositions: 2,
        cooldownSeconds: 8,
      },
      sourceCode: '',
    },
    rawInputText: '',
  });
  assert.equal(contradictionReport.safeToTrade, false);
  assert.ok(contradictionReport.blockers.some((b) => /contradictory/i.test(b)));

  // 3. Always-true trigger
  const alwaysTrue = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: `if True:\n    return {"action": "BUY_CE", "target_pts": 10, "sl_pts": 5}`,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
  });
  assert.equal(alwaysTrue.safety.safeToTrade, false);
  assert.ok(alwaysTrue.safety.blockers.some((b) => /always-true/i.test(b)));
});

test('Autonomous scalper evaluates compiled user rules live instead of hardcoded default formula', () => {
  const compiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'c1', indicator: 'RSI', operator: '<=', value: 35, side: 'CE', label: 'RSI <= 35' },
      { id: 'c2', indicator: 'PCR', operator: '>=', value: 1.05, side: 'CE', label: 'PCR >= 1.05' },
    ],
    explicitTargetPts: 12,
    explicitSlPts: 5,
  }).compiled;

  const chain = generateSyntheticOptionChain('NIFTY', 24000, false);
  chain.pcr = 1.12;

  // When RSI = 30 and PCR = 1.12 -> BUY_CE triggers via compiled user rules
  const evalBuy = evaluateAutonomousScalpSignal({
    spotPrice: 24000,
    referenceSpot: 24000,
    optionChain: chain,
    directionalMode: 'AUTO_DUAL',
    orders: [],
    compiledStrategy: compiled,
    rsi14: 30,
  });
  assert.equal(evalBuy.usedCompiledUserRules, true);
  assert.equal(evalBuy.decision, 'BUY_CE');

  // When RSI = 55 -> BUY_CE conditions do NOT match -> HOLD
  const evalHold = evaluateAutonomousScalpSignal({
    spotPrice: 24000,
    referenceSpot: 24000,
    optionChain: chain,
    directionalMode: 'AUTO_DUAL',
    orders: [],
    compiledStrategy: compiled,
    rsi14: 55,
  });
  assert.equal(evalHold.usedCompiledUserRules, true);
  assert.equal(evalHold.decision, 'HOLD');
});

test('Strategy Synthesizer compilation without fixed Target/SL/Trail/Risk marks brackets as Scalper-managed', () => {
  const result = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: true,
    customRules: [
      { id: 'c1', indicator: 'RSI', operator: '<=', value: 38, side: 'CE', label: 'RSI <= 38' },
      { id: 'c2', indicator: 'RSI', operator: '>=', value: 62, side: 'PE', label: 'RSI >= 62' },
    ],
  });

  assert.equal(result.safety.safeToTrade, true);
  assert.equal(result.compiled.parameters.bracketsConfiguredInScalper, true);
  assert.ok(result.rules.exit.some((line) => /Scalper & Option Matrix/i.test(line)));
});

test('Code syntax validator handles multiline Python docstrings without false positives and reports unclosed bracket line numbers', () => {
  const validWithDocstring = `
def on_tick(price, vwap, rsi):
    """
    Breakout strategy (notes: e.g. unclosed ( inside docstring should be ignored
    """
    if rsi < 35 and price > vwap:
        return {"action": "BUY_CE", "target_pts": 12, "sl_pts": 5}
    return None
`;
  const validRes = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: validWithDocstring,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
  });
  assert.equal(validRes.safety.safeToTrade, true);

  const brokenCode = `
def on_tick(price, vwap, rsi):
    if (rsi < 35 and price > vwap:
        return {"action": "BUY_CE", "target_pts": 12, "sl_pts": 5}
`;
  const brokenRes = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: brokenCode,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
  });
  assert.equal(brokenRes.safety.safeToTrade, false);
  assert.ok(brokenRes.safety.blockers.some((b) => /Unclosed bracket '\(' opened at line 2/i.test(b)));

  const mqlBlockCommentAndEscapedBackslash = `
/*
  Multi-line MQL5 comment (e.g. unclosed paren or / 0 should be ignored
*/
def on_tick(price, vwap, rsi):
    sep = "\\\\"
    if rsi < 35 and price > vwap and sep != "(":
        return {"action": "BUY_CE", "target_pts": 12, "sl_pts": 5}
`;
  const blockCommentRes = compileAndOptimizeUserStrategy({
    inputMode: 'code',
    inputText: mqlBlockCommentAndEscapedBackslash,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
  });
  assert.equal(blockCommentRes.safety.safeToTrade, true);
});



test('buildIndianFlagshipStrategyBlueprint builds multi-regime NSE/BSE strategy passing Step 1 safety & causal 1s replay', () => {
  const niftyBlueprint = buildIndianFlagshipStrategyBlueprint('NIFTY 50', {
    indiaVixObserved: 19.2,
    marketRegime: 'Elevated VIX Mean Reversion',
    macroCatalystSummary: 'RBI policy & FII positioning.',
  });

  assert.equal(niftyBlueprint.indexSymbol, 'NIFTY');
  assert.equal(niftyBlueprint.exhaustionConfig.execution_mode, 'PAPER');
  assert.ok(niftyBlueprint.exhaustionConfig.z_threshold >= 2.5);
  assert.ok(niftyBlueprint.exhaustionConfig.india_vix_cap >= 22.0);
  assert.ok(niftyBlueprint.rules.some((r) => r.id === 'ex-opt-1' && r.enabled === true));

  const compiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: niftyBlueprint.pythonCode,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Dalal Street Sovereign Alpha',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: niftyBlueprint.rules,
    exhaustionConfig: niftyBlueprint.exhaustionConfig,
    customName: niftyBlueprint.name,
  });

  assert.equal(compiled.safety.safeToTrade, true);
  assert.equal(compiled.safety.blockers.length, 0);
  assert.ok(compiled.metrics.totalTrades > 0);

  const ticks = generateExhaustionReplayTicks(24000, 2600);
  const replay = runExhaustionTickReplay(ticks, compiled.compiled, niftyBlueprint.exhaustionConfig, { symbol: 'NIFTY' });
  assert.ok(replay.totalTicksProcessed === 2600);
  assert.ok(replay.totalTrades > 0);
  assert.equal(replay.executionMode, 'PAPER');

  const bnfBlueprint = buildIndianFlagshipStrategyBlueprint('BANKNIFTY');
  assert.equal(bnfBlueprint.indexSymbol, 'BANKNIFTY');
  assert.ok(bnfBlueprint.pythonCode.includes('LOT_SIZE = 30'));
});

test('extractGroundingSources safely parses, sanitizes URLs, and deduplicates Google Search grounding metadata', () => {
  const mockResponse = {
    candidates: [
      {
        groundingMetadata: {
          webSearchQueries: ['NIFTY 50 India VIX today', 'NSE BANKNIFTY lot size', 'NIFTY 50 India VIX today'],
          groundingChunks: [
            { web: { uri: 'https://www.nseindia.com/market-data', title: 'NSE India Market Data' } },
            { web: { uri: 'https://www.nseindia.com/market-data', title: 'Duplicate NSE' } },
            { web: { uri: 'javascript:alert(1)', title: 'Unsafe URI' } },
            { web: { uri: 'https://economictimes.indiatimes.com/markets', title: 'Economic Times Markets' } },
          ],
        },
      },
    ],
  };

  const extracted = extractGroundingSources(mockResponse);
  assert.equal(extracted.searchQueries.length, 2);
  assert.equal(extracted.sources.length, 2);
  assert.equal(extracted.sources[0].domain, 'nseindia.com');
  assert.equal(extracted.sources[1].title, 'Economic Times Markets');
});

test('extractJsonBlockFromModelText extracts structured JSON from fenced Markdown responses', () => {
  const raw = `Live NIFTY market analysis based on Google Search.\n\`\`\`json\n{"indiaVixObserved": 14.8, "marketRegime": "Range-Bound Mean Reversion"}\n\`\`\``;
  const parsed = extractJsonBlockFromModelText(raw);
  assert.ok(parsed);
  assert.equal(parsed?.indiaVixObserved, 14.8);
  assert.equal(parsed?.marketRegime, 'Range-Bound Mean Reversion');
  assert.equal(extractJsonBlockFromModelText('not json text'), null);
});

test('formatGeminiUserError converts raw GenAI JSON payloads into clean human-readable messages', () => {
  const raw429 = new Error(
    JSON.stringify({
      error: {
        code: 429,
        message: 'You exceeded your current quota, please check your plan and billing details.',
        status: 'RESOURCE_EXHAUSTED',
        details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure' }],
      },
    })
  );
  const formatted429 = formatGeminiUserError(raw429);
  assert.equal(formatted429.includes('{'), false);
  assert.equal(formatted429.includes('429 RESOURCE_EXHAUSTED'), true);

  const formattedTimeout = formatGeminiUserError(new Error('Gemini 4 Hydrogen Indian Market Search Grounding timed out'));
  assert.equal(formattedTimeout.includes('timed out'), true);

  const formattedAuth = formatGeminiUserError(
    new Error('{"error":{"code":403,"message":"API_KEY_INVALID","status":"PERMISSION_DENIED"}}')
  );
  assert.equal(formattedAuth.includes('{'), false);
  assert.equal(formattedAuth.includes('rejected or lacks permission'), true);
});



test('Condition Builder with buildInstitutionalGuardRules compiles safely and triggers across multi-regime causal series', () => {
  const guards = buildInstitutionalGuardRules();
  const result = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'c1', indicator: 'RSI', operator: '<=', value: 38, side: 'CE', label: 'RSI <= 38', enabled: true },
      { id: 'p1', indicator: 'RSI', operator: '>=', value: 62, side: 'PE', label: 'RSI >= 62', enabled: true },
      ...guards,
    ],
  });

  assert.equal(result.safety.safeToTrade, true);
  assert.equal(result.compiled.ceConditions.length, 1 + guards.length);
  assert.equal(result.compiled.peConditions.length, 1 + guards.length);
  assert.ok(result.metrics.totalTrades > 0, `Expected triggers with institutional guards, got ${result.metrics.totalTrades}`);
});

test('Code parser recognizes institutional guard variables (depth, delta, expiry, rv_ratio, lag, blackout, iv_pct, tp_over_cost)', () => {
  const code = `
def on_tick(price, vwap, option_depth_lots, option_delta, minutes_to_expiry, rv_ratio, tick_age_ms, spot_option_lag_ms, event_blackout, option_iv_percentile, tp_over_cost):
    if price > vwap and option_depth_lots >= 3 and option_delta between 0.40 and 0.60 and minutes_to_expiry >= 60 and rv_ratio <= 2.5 and tick_age_ms <= 1000 and spot_option_lag_ms <= 1000 and event_blackout == 0 and option_iv_percentile <= 80 and tp_over_cost >= 3:
        return {"action": "BUY_CE", "target_pts": 12, "sl_pts": 5}
    return None
`;
  const parsed = parseRulesAndParametersFromInput({
    inputText: code,
    targetAsset: 'NIFTY 50',
  });
  for (const ind of [
    'OPTION_DEPTH_LOTS',
    'OPTION_DELTA',
    'MINUTES_TO_EXPIRY',
    'RV_RATIO',
    'TICK_AGE_MS',
    'SPOT_OPTION_LAG_MS',
    'EVENT_BLACKOUT',
    'OPTION_IV_PERCENTILE',
    'TP_OVER_COST',
  ]) {
    assert.ok(parsed.recognizedIndicatorTerms.includes(ind), `Expected parser to recognize ${ind}`);
  }
});



test('ALL_MARKETS option compiles universal strategies and preserves active symbol in Scalper deployment', () => {
  assert.equal(isAllMarketsTarget('ALL_MARKETS'), true);
  assert.equal(isAllMarketsTarget('NIFTY 50'), false);

  const universalCompiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'ALL_MARKETS',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'u1', indicator: 'RSI', operator: '<=', value: 38, side: 'CE', label: 'RSI <= 38', enabled: true },
      { id: 'u2', indicator: 'RSI', operator: '>=', value: 62, side: 'PE', label: 'RSI >= 62', enabled: true },
    ],
  });

  assert.equal(universalCompiled.safety.safeToTrade, true);
  assert.equal(universalCompiled.compiled.marketScope, 'ALL_MARKETS');
  assert.match(universalCompiled.optimizedCode, /"symbol": "ALL_MARKETS"/);
  assert.match(universalCompiled.compiled.name, /All Markets/i);

  const blueprint = buildIndianFlagshipStrategyBlueprint('ALL_MARKETS');
  assert.equal(blueprint.marketScope, 'ALL_MARKETS');
  assert.match(blueprint.name, /Universal All-Market/i);
  assert.match(blueprint.pythonCode, /"symbol": "ALL_MARKETS"/);

  const universalProfile = parseStrategyExecutionProfile({
    id: universalCompiled.compiled.id,
    name: universalCompiled.compiled.name,
    category: 'HFT / Scalping',
    timeframe: 'M1 / 1-Min',
    winRate: universalCompiled.metrics.winRate,
    profitFactor: universalCompiled.metrics.profitFactor,
    sharpeRatio: universalCompiled.metrics.sharpeRatio,
    maxDrawdown: universalCompiled.metrics.maxDrawdown,
    expectedReturn: universalCompiled.metrics.expectedReturn,
    description: universalCompiled.optimizationNote,
    symbol: 'ALL_MARKETS',
    source: 'synthesizer',
    compiledStrategy: universalCompiled.compiled,
    parameters: {
      magicNumber: 123456,
      riskPercent: 1,
      atrPeriod: 14,
      atrSlMultiplier: 1.5,
      atrTpMultiplier: 2.5,
      maxSpreadPips: 0.1,
      maxSlippagePips: 2,
      trailingStopPips: 4,
      trailingStepPips: 2,
      breakEvenPips: 4,
      targetPts: 12,
      slPts: 5,
      trailingStopPts: 4,
    },
    mql5Code: universalCompiled.optimizedCode,
  });

  assert.equal(universalProfile.isUniversalMarket, true);
});

test('Strategy condition catalog exposes 9 categories, 8 new conditions, != & boolean semantics, and UNAVAILABLE status when missing', async () => {
  const {
    STRATEGY_CONDITION_CATALOG,
    STRATEGY_CONDITION_METADATA_MAP,
    evalComparison,
    buildZetaUltraScalperV3Blueprint,
  } = await import('./userStrategyEngine.ts');
  const { ExhaustionIndicatorEngine } = await import('./exhaustionIndicatorEngine.ts');
  const { DEFAULT_EXHAUSTION_REVERSION_CONFIG } = await import('./exhaustionReversionConfig.ts');

  const categories = new Set(STRATEGY_CONDITION_CATALOG.map((c) => c.category));
  assert.equal(categories.size, 9, 'Catalog must contain 9 categories');

  for (const ind of [
    'ABS_BURST_Z',
    'MINIMUM_BURST_MOVE',
    'BURST_SAMPLE_COUNT',
    'TICK_BUFFER_COUNT',
    'EMA25_ABS_DIST_ATR',
    'EMA50_ABS_DIST_ATR',
    'RECENT_TICK_MOVE',
    'MAX_SPREAD_POINTS',
  ] as const) {
    assert.ok(STRATEGY_CONDITION_METADATA_MAP.has(ind), `Missing catalog metadata for ${ind}`);
  }

  // != and Boolean comparisons
  assert.equal(evalComparison(1, '!=', 0), true);
  assert.equal(evalComparison(1, '!=', 1), false);
  assert.equal(evalComparison(null, '!=', 1), false);

  // Real UNAVAILABLE behavior: evaluating RSI/VWAP without providing values returns HOLD and marks UNAVAILABLE
  const missingCompiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'u-vwap', indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Spot > VWAP' },
    ],
  }).compiled;
  const missingEval = evaluateCompiledConditions(missingCompiled, {
    spotPrice: 24000,
    referenceSpot: 24000,
    vwap: null,
  });
  assert.equal(missingEval.matchedSide, 'HOLD');
  assert.equal(missingEval.conditionChecks[0].status, 'UNAVAILABLE');

  // Zeta Ultra Scalper V3 blueprint builds cleanly with PAPER safety default
  const zeta = buildZetaUltraScalperV3Blueprint('NIFTY 50');
  assert.equal(zeta.exhaustionConfig.execution_mode, 'PAPER');
  assert.ok(zeta.rules.some((r) => r.indicator === 'ABS_BURST_Z'));
  assert.ok(zeta.rules.some((r) => r.indicator === 'MINIMUM_BURST_MOVE'));
  assert.ok(zeta.rules.some((r) => r.indicator === 'EMA25_ABS_DIST_ATR'));
  assert.ok(zeta.rules.some((r) => r.indicator === 'EMA50_ABS_DIST_ATR'));
  assert.ok(zeta.rules.some((r) => r.indicator === 'MAX_SPREAD_POINTS'));
  assert.ok(zeta.rules.some((r) => r.indicator === 'RECENT_TICK_MOVE'));
});

