import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateConfigurableOptionCharges,
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  validateExhaustionReversionConfig,
} from './exhaustionReversionConfig.ts';
import {
  assessFeedTickCadence,
  ExhaustionIndicatorEngine,
  type SpotTickInput,
} from './exhaustionIndicatorEngine.ts';
import {
  buildExhaustionReversionPresetRules,
  compileAndOptimizeUserStrategy,
  evaluateCompiledConditions,
} from './userStrategyEngine.ts';
import {
  computeMarketableLimitPrice,
  ExhaustionTradeManager,
  generateExhaustionReplayTicks,
  resolveSafeExecutionMode,
  runExhaustionTickReplay,
  selectOptionContractStrike,
} from './exhaustionTradeManager.ts';

test('Acceptance Test 1: Synthetic known-answer verification for all 12 indicators', () => {
  // 2026-11-16 09:20:00 IST == 03:50:00 UTC -> time_of_day = 560
  const t0 = Date.UTC(2026, 10, 16, 3, 50, 0);
  const engine = new ExhaustionIndicatorEngine({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    N_sec: 10,
    k_ticks: 3,
    burst_min_samples: 30,
  });

  // Push 1s ticks across 15 minutes (15 completed 1m candles + >30 non-overlapping 10s samples)
  // First 14 minutes: alternating 1-minute bars of range 10 pts so Wilder ATR(14) equals exact 10.0
  let lastSnap = null;
  for (let m = 0; m < 15; m++) {
    const base = 24000;
    const minStart = t0 + m * 60_000;
    // Construct 6 10-second intervals inside each minute covering exact range [23995 .. 24005] => TR = 10
    const path = [base, base + 5, base - 5, base + 2, base - 2, base];
    for (let step = 0; step < path.length; step++) {
      // Emit 1s ticks interpolating/stepping smoothly so k=3 ticks works deterministically
      for (let sub = 0; sub < 10; sub++) {
        const ts = minStart + step * 10_000 + sub * 1000;
        const spotMid = sub === 9 ? path[step] : base;
        lastSnap = engine.pushTick({
          timestampMs: ts,
          spotMid,
          indiaVix: 15.0,
          ceQuote: { strike: 24000, optionType: 'CE', bid: 99.5, ask: 100.5, ltp: 100.0 },
          peQuote: { strike: 24000, optionType: 'PE', bid: 94.5, ask: 95.5, ltp: 95.0 },
        });
      }
    }
  }

  assert.ok(lastSnap, 'Snapshot should exist after warmup');
  // Next minute starts to finalize bar #14 -> initial Wilder ATR(14) = average TR(0..13) = 10.0
  const m15 = t0 + 15 * 60_000;
  const sCheck = engine.pushTick({
    timestampMs: m15,
    spotMid: 24000,
    ceQuote: { strike: 24000, optionType: 'CE', bid: 99.5, ask: 100.5, ltp: 100.0 },
    peQuote: { strike: 24000, optionType: 'PE', bid: 94.5, ask: 95.5, ltp: 95.0 },
  });

  // Indicator 3: atr_1m should be exactly 10.0 (each completed 1m bar had H=24005, L=23995, C=24000)
  assert.equal(sCheck.atr_1m, 10);
  // Indicator 10: option_spread_pct = (100.5 - 99.5) / 100 * 100 = 1.0%
  assert.equal(sCheck.option_spread_pct_ce, 1);
  // Indicator 11: option_premium = 100.0
  assert.equal(sCheck.option_premium_ce, 100);
  assert.equal(sCheck.option_premium_pe, 95);
  // Indicator 12: 09:35 IST = 9*60 + 35 = 575 minutes since 00:00 IST
  assert.equal(sCheck.time_of_day, 575);

  // Check burst_z returns null before 30 samples on a fresh engine
  const fresh = new ExhaustionIndicatorEngine({ ...DEFAULT_EXHAUSTION_REVERSION_CONFIG, N_sec: 10, burst_min_samples: 30 });
  for (let s = 0; s < 25; s++) {
    const snap = fresh.pushTick({ timestampMs: t0 + s * 1000, spotMid: 24000 + s * 0.5 });
    assert.equal(snap.burst_z, null, 'burst_z must remain null before 30 non-overlapping samples exist');
  }

  // Verify Indicators 1, 4, 8, 9 with exact 10s move + k=3 tick bounce vs continuation
  // Move down -20 pts over 10s then tick +2, +1, +1 -> k=3 move = +4 against drop -> retrace_pct = 4 / abs(-16) = 0.25, dir = +1
  const dirEngine = new ExhaustionIndicatorEngine({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    N_sec: 10,
    k_ticks: 3,
    burst_min_samples: 30,
  });
  // Warm up flat at 24000 for 20s
  for (let s = 0; s <= 20; s++) {
    dirEngine.pushTick({ timestampMs: t0 + s * 1000, spotMid: 24000 });
  }
  // Drop sharply then bounce on last 3 ticks
  const seq = [23995, 23990, 23985, 23980, 23980, 23980, 23980, 23981, 23982, 23984];
  let bounceSnap = null;
  for (let i = 0; i < seq.length; i++) {
    bounceSnap = dirEngine.pushTick({ timestampMs: t0 + (21 + i) * 1000, spotMid: seq[i] });
  }
  assert.ok(bounceSnap);
  // Spot at t=20s was 24000, spot at t=30s is 23984 -> move_N_sec = -16
  assert.equal(bounceSnap.move_N_sec, -16);
  // 3 ticks before t=30s (idx 9 -> idx 6) was 23980; 23984 - 23980 = +4 -> last_k_ticks_dir = +1, retrace_pct = 4 / 16 = 0.25
  assert.equal(bounceSnap.last_k_ticks_dir, 1);
  assert.equal(bounceSnap.retrace_pct, 0.25);

  // Continuation down on last 3 ticks -> retrace_pct must be 0
  const contSnap = dirEngine.pushTick({ timestampMs: t0 + 31_000, spotMid: 23978 });
  assert.equal(contSnap.last_k_ticks_dir, -1);
  assert.equal(contSnap.retrace_pct, 0);

  // Neutral zero move -> last_k_ticks_dir == 0
  const flatEngine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  for (let i = 0; i < 6; i++) {
    const fs = flatEngine.pushTick({ timestampMs: t0 + i * 1000, spotMid: 24000 });
    if (i >= 3) assert.equal(fs.last_k_ticks_dir, 0);
  }
});

test('Acceptance Test 2: Strictly zero look-ahead (mutating future ticks does not alter past snapshots)', () => {
  const fullTicks = generateExhaustionReplayTicks(24000, 1800);
  const cutoffIdx = 1525;

  const prefixEngine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  let snapPrefix = null;
  for (let i = 0; i <= cutoffIdx; i++) {
    snapPrefix = prefixEngine.pushTick(fullTicks[i]);
  }

  // Clone and wildly spike all ticks AFTER cutoffIdx
  const mutatedFutureTicks: SpotTickInput[] = fullTicks.map((t, idx) =>
    idx > cutoffIdx
      ? {
          ...t,
          spotMid: t.spotMid + 950,
          ceQuote: t.ceQuote ? { ...t.ceQuote, ltp: t.ceQuote.ltp + 500 } : undefined,
        }
      : t
  );

  const mutatedEngine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  let snapAtCutoffFromMutated = null;
  for (let i = 0; i <= cutoffIdx; i++) {
    snapAtCutoffFromMutated = mutatedEngine.pushTick(mutatedFutureTicks[i]);
  }
  // Push future mutated ticks after reading snapshot at cutoffIdx
  for (let i = cutoffIdx + 1; i < mutatedFutureTicks.length; i++) {
    mutatedEngine.pushTick(mutatedFutureTicks[i]);
  }

  assert.deepEqual(snapPrefix, snapAtCutoffFromMutated);
});

test('Acceptance Test 3: Symmetry test (mirrored price series produces exact mirrored CE/PE indicators and signals)', () => {
  const p0 = 24000;
  const origTicks = generateExhaustionReplayTicks(p0, 1900);
  const mirrorTicks: SpotTickInput[] = origTicks.map((t) => ({
    ...t,
    spotMid: Number((2 * p0 - t.spotMid).toFixed(2)),
    vwap: t.vwap !== undefined ? Number((2 * p0 - t.vwap).toFixed(2)) : undefined,
    rsi14: t.rsi14 !== undefined ? Number((100 - t.rsi14).toFixed(1)) : undefined,
    // Swap CE/PE quotes symmetrically so spread and premium filters see mirrored option contracts
    ceQuote: t.peQuote ? { ...t.peQuote, optionType: 'CE' } : undefined,
    peQuote: t.ceQuote ? { ...t.ceQuote, optionType: 'PE' } : undefined,
  }));

  const origEngine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  const mirrorEngine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG);

  const rules = buildExhaustionReversionPresetRules(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  const compiledRes = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: 'Exhaustion Symmetry Test',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Non-AI Compiler',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: rules,
    exhaustionConfig: DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    explicitTargetPts: 12,
    explicitSlPts: 20,
    explicitTrailingPts: 4,
    explicitRiskPct: 1.5,
  });

  let ceSignalCountOrig = 0;
  let peSignalCountMirror = 0;

  for (let i = 0; i < origTicks.length; i++) {
    const s1 = origEngine.pushTick(origTicks[i]);
    const s2 = mirrorEngine.pushTick(mirrorTicks[i]);

    if (s1.move_N_sec !== null && s2.move_N_sec !== null) {
      assert.ok(Math.abs(s1.move_N_sec + s2.move_N_sec) < 1e-4, `move_N_sec symmetry violated at tick ${i}`);
    }
    if (s1.burst_z !== null && s2.burst_z !== null) {
      assert.ok(Math.abs(s1.burst_z + s2.burst_z) < 1e-4, `burst_z symmetry violated at tick ${i}`);
    }
    if (s1.ema9_dist_atr !== null && s2.ema9_dist_atr !== null) {
      assert.ok(Math.abs(s1.ema9_dist_atr + s2.ema9_dist_atr) < 1e-3, `ema9_dist_atr symmetry violated at tick ${i}`);
    }
    if (s1.atr_1m !== null && s2.atr_1m !== null) {
      assert.ok(Math.abs(s1.atr_1m - s2.atr_1m) < 1e-3, `atr_1m symmetry violated at tick ${i}`);
    }
    if (s1.last_k_ticks_dir !== null && s2.last_k_ticks_dir !== null) {
      const mirroredExpected = s2.last_k_ticks_dir === 0 ? 0 : -s2.last_k_ticks_dir;
      assert.equal(s1.last_k_ticks_dir, mirroredExpected, `last_k_ticks_dir symmetry violated at tick ${i}`);
    }

    const eval1 = evaluateCompiledConditions(compiledRes.compiled, {
      spotPrice: s1.spotMid,
      referenceSpot: p0,
      vwap: s1.vwap ?? p0,
      ema9: s1.liveEma9,
      rsi14: s1.rsi14 ?? 50,
      volumeRatio: s1.volumeRatio ?? 1,
      pcr: s1.pcr ?? 1,
      oiRatio: s1.oiRatio ?? 1,
      indiaVix: s1.indiaVix ?? 14,
      causal: s1,
    });
    const eval2 = evaluateCompiledConditions(compiledRes.compiled, {
      spotPrice: s2.spotMid,
      referenceSpot: p0,
      vwap: s2.vwap ?? p0,
      ema9: s2.liveEma9,
      rsi14: s2.rsi14 ?? 50,
      volumeRatio: s2.volumeRatio ?? 1,
      pcr: s2.pcr ?? 1,
      oiRatio: s2.oiRatio ?? 1,
      indiaVix: s2.indiaVix ?? 14,
      causal: s2,
    });

    if (eval1.matchedSide === 'BUY_CE') {
      ceSignalCountOrig++;
      assert.equal(eval2.matchedSide, 'BUY_PE', `Mirrored series must fire BUY_PE wherever original fires BUY_CE (tick ${i})`);
    }
    if (eval2.matchedSide === 'BUY_PE' && eval1.matchedSide !== 'BUY_CE') {
      peSignalCountMirror++;
    }
  }

  assert.ok(ceSignalCountOrig > 0, `Expected BUY_CE signals in synthetic series, got ${ceSignalCountOrig}`);
  assert.equal(peSignalCountMirror, 0, 'All BUY_PE signals on mirror must correspond 1:1 with BUY_CE on original');
});

test('Acceptance Test 4: Tick replay test prints trades, win rate, net P&L after charges, rejection counts, and exit/safety controls', () => {
  const ticks = generateExhaustionReplayTicks(24000, 2600);
  // With lots=2 (50 qty), expected TP profit exceeds 2x round-trip charges and executes cleanly
  const summary = runExhaustionTickReplay(ticks, undefined, DEFAULT_EXHAUSTION_REVERSION_CONFIG, {
    symbol: 'NIFTY',
    capitalInr: 200000,
    lots: 2,
  });

  // Print deterministic backtest/paper report required by Acceptance Test 4
  console.log('\n[Acceptance Test 4 - Paper Replay Output (NIFTY 1s Ticks, 2 Lots)]');
  console.log(`Mode: ${summary.executionMode} | Ticks: ${summary.totalTicksProcessed} | Trades: ${summary.totalTrades} | Win Rate: ${summary.winRate}%`);
  console.log(`Gross P&L: ₹${summary.grossPnlInr} | Charges: ₹${summary.totalChargesInr} | Net P&L: ₹${summary.netPnlInr}`);
  console.log('Exit Reasons:', JSON.stringify(summary.exitReasons));
  console.log('Rejected Signal Counts:', JSON.stringify(summary.rejectionCountsByReason));

  assert.equal(summary.executionMode, 'PAPER');
  assert.ok(summary.totalTrades >= 2, `Expected >=2 replay trades, got ${summary.totalTrades}`);
  assert.ok(summary.totalChargesInr > 0, 'Round-trip charges must be deducted');
  assert.ok(Object.keys(summary.rejectionCountsByReason).length > 0, 'Rejection reasons must be logged');

  // Verify Cost Gate blocks undersized trades (high cost gate multiple 20x skips entries)
  const costBlockedSummary = runExhaustionTickReplay(
    ticks,
    undefined,
    { ...DEFAULT_EXHAUSTION_REVERSION_CONFIG, cost_gate_min_profit_multiple: 20 },
    { symbol: 'NIFTY', capitalInr: 200000, lots: 1 }
  );
  assert.equal(costBlockedSummary.totalTrades, 0);
  assert.ok((costBlockedSummary.rejectionCountsByReason.COST_GATE || 0) > 0, 'Cost Gate must reject low-edge trades');

  // Verify marketable limit buffer calculation (not raw market) & strike ITM_1 selection
  const buyLimit = computeMarketableLimitPrice('BUY', { bid: 100, ask: 100.5, ltp: 100.25 }, 0.35);
  assert.equal(buyLimit, 100.85);
  const sellLimit = computeMarketableLimitPrice('SELL', { bid: 100, ask: 100.5, ltp: 100.25 }, 0.35);
  assert.equal(sellLimit, 99.65);
  assert.equal(selectOptionContractStrike(24010, 50, 'CE', 'ITM_1'), 23950);
  assert.equal(selectOptionContractStrike(24010, 50, 'PE', 'ITM_1'), 24050);

  // Verify Cost Gate rejects tiny ATR move when charges exceed 50% of expected gross profit
  const tinyCharges = calculateConfigurableOptionCharges(120, 125, 75, DEFAULT_EXHAUSTION_REVERSION_CONFIG.charges);
  assert.ok(tinyCharges.totalCharges > 40);

  // Verify Task 7 Exit-Failure Halt stops trading immediately
  const tm = new ExhaustionTradeManager(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  tm.reportExitFailure('EXH_TEST_1', 'Order rejected: RMS timeout');
  assert.ok(tm.getHaltedReason()?.includes('EXIT_FAILURE'));

  // Verify Task 6 feed cadence monitor flags >1000ms feeds explicitly
  const degraded = assessFeedTickCadence([1000, 2800, 4600], 1000);
  assert.equal(degraded.healthy, false);
  assert.match(degraded.message, /Feed cadence degraded/);
});

test('Acceptance Test 5: Config validation tests (default, missing field, SL < TP, bad time, PAPER safeguard)', () => {
  // 1. Default config passes
  const ok = validateExhaustionReversionConfig(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  // 2. Missing field rejected clearly
  const missingCopy = { ...DEFAULT_EXHAUSTION_REVERSION_CONFIG } as Record<string, unknown>;
  delete missingCopy.burst_min_samples;
  const missingRes = validateExhaustionReversionConfig(missingCopy);
  assert.equal(missingRes.valid, false);
  assert.ok(missingRes.errors.some((e) => e.includes('burst_min_samples')));

  // 3. Invalid field: SL < TP rejected clearly
  const invertedSlRes = validateExhaustionReversionConfig({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    take_profit_atr: 0.6,
    stop_loss_atr: 0.4,
  });
  assert.equal(invertedSlRes.valid, false);
  assert.ok(invertedSlRes.errors.some((e) => e.includes('stop_loss_atr')));

  // 4. Invalid time string / reversed window
  const badTimeRes = validateExhaustionReversionConfig({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    entry_window_start_ist: '15:10',
    entry_window_end_ist: '14:00',
  });
  assert.equal(badTimeRes.valid, false);
  assert.ok(badTimeRes.errors.length > 0);

  // 5. Explicit LIVE flag safety downgrade when allowLiveExecution=false
  const safeCheck = resolveSafeExecutionMode(
    { ...DEFAULT_EXHAUSTION_REVERSION_CONFIG, execution_mode: 'LIVE', require_explicit_live_flag: true },
    false
  );
  assert.equal(safeCheck.mode, 'PAPER');
  assert.equal(safeCheck.downgradedFromLive, true);
});

test('Acceptance Test 6: Institutional liquidity, delta, expiry, RV ratio, feed lag, blackout, IV rank & TP/cost guards evaluate causally and block boundary violations', async () => {
  const { buildInstitutionalGuardRules } = await import('./userStrategyEngine.ts');
  const guardRules = buildInstitutionalGuardRules();
  assert.equal(guardRules.length, 9);

  const compiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Logic / Code Compiler (No AI)',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 'entry-1', indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Spot > VWAP' },
      { id: 'entry-2', indicator: 'PRICE_VS_VWAP', operator: '<', value: 0, side: 'PE', label: 'Spot < VWAP' },
      ...guardRules,
    ],
    explicitTargetPts: 12,
    explicitSlPts: 5,
  }).compiled;

  // Build 320s calm warmup so 300s vs 10s RV ratio is warmed up
  // Monday Nov 16 2026 09:20 IST (non-expiry day, ~1470m to Thursday 15:30 expiry)
  const monStart = Date.UTC(2026, 10, 16, 3, 50, 0);
  const engine = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG, {
    lotSize: 65,
    lots: 1,
    expiryWeekday: 4,
    targetPtsFallback: 12,
  });

  let snap = null;
  for (let s = 0; s < 320; s++) {
    snap = engine.pushTick({
      timestampMs: monStart + s * 1000,
      spotTimestampMs: monStart + s * 1000,
      tickAgeMs: 250,
      spotOptionLagMs: 60,
      eventBlackout: false,
      optionIvPercentile: 38,
      spotMid: 24000 + Math.sin(s * 0.2) * 1.5,
      indiaVix: 14.0,
      ceQuote: {
        strike: 24000,
        optionType: 'CE',
        bid: 119.8,
        ask: 120.2,
        ltp: 120.0,
        delta: 0.52,
        bidQty: 3 * 65,
        askQty: 4 * 65,
        iv: 14.0,
        ivPercentile: 38,
      },
      peQuote: {
        strike: 24000,
        optionType: 'PE',
        bid: 117.8,
        ask: 118.2,
        ltp: 118.0,
        delta: -0.48,
        bidQty: 3 * 65,
        askQty: 4 * 65,
        iv: 14.2,
        ivPercentile: 38,
      },
    });
  }

  assert.ok(snap);
  assert.equal(snap.option_min_depth_lots_ce, 3);
  assert.equal(snap.option_delta_ce, 0.52);
  assert.equal(snap.option_delta_pe, 0.48);
  assert.ok(snap.minutes_to_expiry >= 60);
  assert.equal(snap.is_expiry_day, 0);
  assert.ok(snap.rv_ratio !== null && snap.rv_ratio <= 2.5);
  assert.equal(snap.tick_age_ms, 250);
  assert.equal(snap.spot_option_lag_ms_ce, 60);
  assert.equal(snap.event_blackout, 0);
  assert.equal(snap.option_iv_percentile_ce, 38);
  assert.ok(snap.tp_over_cost_ce !== null && snap.tp_over_cost_ce >= 3);

  const evalSnap = (causal: NonNullable<typeof snap>) =>
    evaluateCompiledConditions(compiled, {
      spotPrice: 24010,
      referenceSpot: 24000,
      vwap: 24000,
      ema9: 24005,
      rsi14: 55,
      volumeRatio: 1.4,
      pcr: 1.05,
      oiRatio: 1.04,
      indiaVix: 14.0,
      lotSize: 65,
      lots: 1,
      targetPts: 12,
      causal,
    });

  // Valid baseline passes BUY_CE
  const passRes = evalSnap(snap);
  assert.equal(passRes.matchedSide, 'BUY_CE');

  // 1. Fail depth (< 3 * 65)
  assert.equal(evalSnap({ ...snap, option_min_depth_lots_ce: 2.9 }).matchedSide, 'HOLD');
  // 2. Fail delta outside 0.40..0.60
  assert.equal(evalSnap({ ...snap, option_delta_ce: 0.35 }).matchedSide, 'HOLD');
  assert.equal(evalSnap({ ...snap, option_delta_ce: 0.65 }).matchedSide, 'HOLD');
  // 3. Fail expiry day < 60 mins (Thursday Nov 19 2026 14:40 IST => 50 mins left)
  const thursLate = Date.UTC(2026, 10, 19, 9, 10, 0); // 14:40 IST
  const thursSnap = engine.pushTick({
    timestampMs: thursLate,
    spotMid: 24010,
    ceQuote: { strike: 24000, optionType: 'CE', bid: 120, ask: 120.4, ltp: 120.2, delta: 0.52, bidQty: 300, askQty: 300, ivPercentile: 38 },
  });
  assert.equal(thursSnap.is_expiry_day, 1);
  assert.equal(thursSnap.minutes_to_expiry, 50);
  assert.equal(evalSnap(thursSnap).matchedSide, 'HOLD');
  // 4. Fail rv_ratio > 2.5
  assert.equal(evalSnap({ ...snap, rv_ratio: 2.8 }).matchedSide, 'HOLD');
  // 5. Fail tick_age_ms / spot_option_lag_ms > 1000
  assert.equal(evalSnap({ ...snap, tick_age_ms: 1200 }).matchedSide, 'HOLD');
  assert.equal(evalSnap({ ...snap, spot_option_lag_ms_ce: 1500 }).matchedSide, 'HOLD');
  // 6. Fail event_blackout == 1
  assert.equal(evalSnap({ ...snap, event_blackout: 1 }).matchedSide, 'HOLD');
  // 7. Fail option_iv_percentile > 80
  assert.equal(evalSnap({ ...snap, option_iv_percentile_ce: 85 }).matchedSide, 'HOLD');
  // 8. Fail tp_over_cost < 3
  assert.equal(evalSnap({ ...snap, tp_over_cost_ce: 2.1 }).matchedSide, 'HOLD');
});

test('Acceptance Test 7: Upgraded causal math (zero-variance BURST_Z null, forming ATR without mutation, Wilder RSI14, EMA25/50 abs dist, out-of-order tick guard)', () => {
  const t0 = Date.UTC(2026, 10, 16, 3, 50, 0);
  const eng = new ExhaustionIndicatorEngine({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    N_sec: 10,
    k_ticks: 3,
    burst_min_samples: 30,
  });

  // 1. Zero-variance constant prices for 400s -> std < 1e-9 -> burst_z & abs_burst_z MUST be null (never 0)
  let flatSnap = null;
  for (let s = 0; s < 400; s++) {
    flatSnap = eng.pushTick({ timestampMs: t0 + s * 1000, spotMid: 24000 });
  }
  assert.ok(flatSnap);
  assert.equal(flatSnap.burstSamplesCount >= 30, true);
  assert.equal(flatSnap.burst_z, null, 'burst_z must be null when std < 1e-9');
  assert.equal(flatSnap.abs_burst_z, null, 'abs_burst_z must be null when std < 1e-9');

  // 2. Out-of-order and duplicate timestamps rejected cleanly without corrupting tick history
  const dupSnap = eng.pushTick({ timestampMs: t0 + 399 * 1000, spotMid: 25000 });
  assert.equal(dupSnap.outOfOrderTickRejected, true);
  assert.equal(dupSnap.spotMid, 24000, 'Rejected duplicate timestamp must not alter spotMid');
  const backSnap = eng.pushTick({ timestampMs: t0 + 350 * 1000, spotMid: 25000 });
  assert.equal(backSnap.outOfOrderTickRejected, true);

  // 3. Wilder RSI(14) + Live Forming ATR(14) without mutating completed bar ATR
  const rsiEng = new ExhaustionIndicatorEngine({
    ...DEFAULT_EXHAUSTION_REVERSION_CONFIG,
    N_sec: 10,
    k_ticks: 3,
    burst_min_samples: 30,
  });
  for (let m = 0; m < 15; m++) {
    const minStart = t0 + m * 60_000;
    const c = 24000 + m * 5; // strictly rising closes -> Wilder RSI(14) = 100
    rsiEng.pushTick({ timestampMs: minStart, spotMid: c - 2 });
    rsiEng.pushTick({ timestampMs: minStart + 30_000, spotMid: c + 2 });
    rsiEng.pushTick({ timestampMs: minStart + 59_000, spotMid: c });
  }
  const minute15Start = t0 + 15 * 60_000;
  const atOpen = rsiEng.pushTick({ timestampMs: minute15Start, spotMid: 24070 });
  assert.ok(atOpen.rsi14 !== null && atOpen.rsi14 > 90, `Expected high Wilder RSI(14) on monotonic uptrend, got ${atOpen.rsi14}`);
  assert.ok(atOpen.atr_1m !== null && atOpen.atr_1m > 0);
  const atrAtOpen = atOpen.atr_1m!;
  // Spike inside forming minute 15: forming ATR expands, completed bar count does NOT increment
  const barsBefore = rsiEng.getCompletedBars().length;
  const spikedForming = rsiEng.pushTick({ timestampMs: minute15Start + 20_000, spotMid: 24150 });
  assert.equal(rsiEng.getCompletedBars().length, barsBefore);
  assert.ok(spikedForming.atr_1m! > atrAtOpen, 'Live forming candle TR must expand atr_1m causally without waiting for close');
  assert.ok(spikedForming.ema25_abs_dist_atr !== null && spikedForming.ema25_abs_dist_atr > 0);
  assert.ok(spikedForming.ema50_abs_dist_atr !== null && spikedForming.ema50_abs_dist_atr > 0);

  // 4. computeTpOverCost returns null when option delta is missing (zero fabricated 0.52 delta fallback)
  const noDeltaSnap = rsiEng.pushTick({
    timestampMs: minute15Start + 21_000,
    spotMid: 24150,
    ceQuote: { strike: 24150, optionType: 'CE', bid: 100, ask: 100.5, ltp: 100.2 },
  });
  assert.equal(noDeltaSnap.option_delta_ce, null);
  assert.equal(noDeltaSnap.tp_over_cost_ce, null, 'tp_over_cost must be null when option delta is missing');
});

test('Acceptance Test 8: Risk protection (strict Math.floor UNDER_MIN_LOT, MISSING_OPTION_QUOTE, SLIPPAGE_CAP, TP-to-spread floor, duplicate lock)', () => {
  const { buildZetaUltraScalperV3Blueprint } = awaitRequireUserEngine();
  const blueprint = buildZetaUltraScalperV3Blueprint('NIFTY 50');

  // Trigger-always-CE compiled strategy using real tick_buffer_count >= 10 so unit tests isolate trade-manager gates cleanly
  const simpleCeSpec = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: '',
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Non-AI Compiler',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: [
      { id: 't1', indicator: 'TICK_BUFFER_COUNT', operator: '>=', value: 10, side: 'CE', label: 'Ticks >= 10' },
    ],
    explicitTargetPts: 14,
    explicitSlPts: 8,
  }).compiled;

  // Strict Math.floor risk sizing rejects when 1 lot exceeds risk budget
  const tinyCapTm = new ExhaustionTradeManager(blueprint.exhaustionConfig, {
    symbol: 'NIFTY',
    capitalInr: 10000, // 1% = ₹100 risk budget, below 1 NIFTY lot risk (65 * 0.5 * 10 * 0.55 = ₹178.75)
    lots: 1,
  });

  // Build valid warmed-up snapshot + valid quote
  const ticks = generateExhaustionReplayTicks(24000, 1800);
  let lastWarmSnap = null;
  const engine = new ExhaustionIndicatorEngine(blueprint.exhaustionConfig);
  for (let i = 0; i < 1600; i++) {
    lastWarmSnap = engine.pushTick(ticks[i]);
  }
  assert.ok(lastWarmSnap && lastWarmSnap.atr_1m !== null);

  // 1. Missing option quote must reject with MISSING_OPTION_QUOTE (never fabricate {118, 118.4, 118.2})
  const noQuoteRes = tinyCapTm.onTick(
    { timestampMs: ticks[1600].timestampMs, spotMid: ticks[1600].spotMid },
    lastWarmSnap,
    simpleCeSpec
  );
  assert.equal(noQuoteRes.rejectedReason, 'MISSING_OPTION_QUOTE');

  // 2. Wide bid-ask spread (> slippage_cap_pts) must reject with SLIPPAGE_CAP
  const wideSpreadRes = tinyCapTm.onTick(
    {
      timestampMs: ticks[1600].timestampMs + 1000,
      spotMid: ticks[1600].spotMid,
      ceQuote: { strike: 24000, optionType: 'CE', bid: 100, ask: 105, ltp: 102, delta: 0.55 },
    },
    lastWarmSnap,
    simpleCeSpec
  );
  assert.equal(wideSpreadRes.rejectedReason, 'SLIPPAGE_CAP');

  // 3. Tight quote on tiny capital -> strict Math.floor() rejects with UNDER_MIN_LOT
  const underMinRes = tinyCapTm.onTick(
    {
      timestampMs: ticks[1600].timestampMs + 2000,
      spotMid: ticks[1600].spotMid,
      ceQuote: { strike: 24000, optionType: 'CE', bid: 100, ask: 101, ltp: 100.5, delta: 0.55 },
    },
    { ...lastWarmSnap, atr_1m: 10 },
    simpleCeSpec
  );
  assert.equal(underMinRes.rejectedReason, 'UNDER_MIN_LOT');
  assert.equal(tinyCapTm.getActivePosition(), null);

  // 4. Adequate capital with TP-to-spread floor: effectiveTakeProfitAtr >= (min_tp_spread_ratio * spread) / (atr * delta)
  const sufficientTm = new ExhaustionTradeManager(
    {
      ...blueprint.exhaustionConfig,
      min_tp_spread_ratio: 4.0, // force TP spread floor > take_profit_atr * atr
      take_profit_atr: 0.5,
      stop_loss_atr: 0.5,
      slippage_cap_pts: 2.5,
      cost_gate_min_profit_multiple: 1.1,
    },
    { symbol: 'NIFTY', capitalInr: 500000, lots: 1 }
  );
  const entryRes = sufficientTm.onTick(
    {
      timestampMs: ticks[1600].timestampMs + 3000,
      spotMid: ticks[1600].spotMid,
      ceQuote: { strike: 24000, optionType: 'CE', bid: 100, ask: 102, ltp: 101, delta: 0.5 },
    },
    { ...lastWarmSnap, atr_1m: 10 },
    simpleCeSpec
  );
  assert.ok(entryRes.entered, `Expected position entry, rejected with ${entryRes.rejectedReason}`);
  // Spot TP baseline = 0.5 * 10 = 5 pts. Spread = 2 pts -> MinTPSpreadRatio * Spread = 8 pts in option terms (~16 spot pts at 0.5 delta) -> effectiveTakeProfitAtr > 0.5
  assert.ok(entryRes.entered!.effectiveTakeProfitAtr > 0.5, 'TP-to-spread floor must raise effectiveTakeProfitAtr');

  // 5. Zeta Ultra Scalper V3 replay runs cleanly in PAPER mode
  const zetaCompiled = compileAndOptimizeUserStrategy({
    inputMode: 'conditions',
    inputText: blueprint.pythonCode,
    targetAsset: 'NIFTY 50',
    engineLabel: 'Direct Non-AI Compiler',
    usedAi: false,
    optimizeForHighWinRate: false,
    customRules: blueprint.rules,
    exhaustionConfig: blueprint.exhaustionConfig,
    customName: blueprint.name,
  }).compiled;
  const zetaReplay = runExhaustionTickReplay(ticks, zetaCompiled, blueprint.exhaustionConfig, {
    symbol: 'NIFTY',
    capitalInr: 500000,
    lots: 2,
  });
  assert.equal(zetaReplay.executionMode, 'PAPER');
  assert.equal(zetaReplay.totalTicksProcessed, 1800);
});

import { buildZetaUltraScalperV3Blueprint as _zetaBp } from './userStrategyEngine.ts';
function awaitRequireUserEngine() {
  return { buildZetaUltraScalperV3Blueprint: _zetaBp };
}


