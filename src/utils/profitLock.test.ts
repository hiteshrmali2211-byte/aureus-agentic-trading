/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PROFIT_LOCK_STATE,
  deriveProfitLockThresholds,
  evaluateProfitLockStep,
  canExecuteUnderProfitLock,
} from './profitLock.ts';

test('deriveProfitLockThresholds scales cleanly for ₹5,000 capital with 10% profit target', () => {
  const t = deriveProfitLockThresholds(5000, 10);
  assert.equal(t.activationTargetInr, 500);
  assert.equal(t.trailingCushionPct, 4);
  assert.equal(t.trailingCushionInr, 200);
  assert.equal(t.openDipAllowancePct, 2);
  assert.equal(t.openDipAllowanceInr, 100);
});

test('does not arm or trigger before booked profit hits daily profit activation %', () => {
  const res = evaluateProfitLockStep(
    { enabled: true, initialMargin: 5000, profitActivationPct: 10 },
    [{ status: 'TARGET_HIT', pnl: 300 }],
    INITIAL_PROFIT_LOCK_STATE
  );

  assert.equal(res.nextState.armed, false);
  assert.equal(res.nextState.lockedFloorInr, null);
  assert.equal(res.shouldTrigger, false);

  // Even a daily loss before target never triggers the profit-side lock
  const lossRes = evaluateProfitLockStep(
    { enabled: true, initialMargin: 5000, profitActivationPct: 10 },
    [{ status: 'SL_HIT', pnl: -350 }],
    INITIAL_PROFIT_LOCK_STATE
  );
  assert.equal(lossRes.nextState.armed, false);
  assert.equal(lossRes.shouldTrigger, false);
});

test('full user workflow: books ₹500 -> survives -₹90 open dip -> books +₹200 (₹700 peak) -> -₹200 loss stops & secures ₹500', () => {
  const cfg = { enabled: true, initialMargin: 5000, profitActivationPct: 10 };

  // 1. First trade books ₹500 profit -> Profit Lock arms at ₹500 floor and keeps bot running
  const step1 = evaluateProfitLockStep(
    cfg,
    [{ status: 'TARGET_HIT', pnl: 500 }],
    INITIAL_PROFIT_LOCK_STATE
  );
  assert.equal(step1.justArmed, true);
  assert.equal(step1.nextState.armed, true);
  assert.equal(step1.nextState.lockedFloorInr, 500);
  assert.equal(step1.shouldTrigger, false);

  // 2. Next trade opens and temporarily dips -₹90 (within ₹100 open dip allowance) -> bot waits patiently
  const step2 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'OPEN', pnl: -90 },
    ],
    step1.nextState
  );
  assert.equal(step2.shouldTrigger, false);

  // 3. That trade turns around and books +₹200 -> total booked ₹700, keeps trading with ₹200 cushion
  const step3 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'TARGET_HIT', pnl: 200 },
    ],
    step2.nextState
  );
  assert.equal(step3.nextState.peakRealizedProfitInr, 700);
  assert.equal(step3.nextState.lockedFloorInr, 500);
  assert.equal(step3.shouldTrigger, false);

  // 4. Subsequent trade closes in -₹200 loss, pulling booked profit back to ₹500 -> triggers stop & secures ₹500
  const step4 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'TARGET_HIT', pnl: 200 },
      { status: 'SL_HIT', pnl: -200 },
    ],
    step3.nextState,
    1700000000000
  );
  assert.equal(step4.shouldTrigger, true);
  assert.equal(step4.nextState.triggered, true);
  assert.equal(step4.nextState.lockedFloorInr, 500);
  assert.ok(step4.recommendedReason?.includes('500'));
});

test('trailing floor ratchets higher: ₹900 peak booked locks ₹700 floor for the day', () => {
  const cfg = { enabled: true, initialMargin: 5000, profitActivationPct: 10 };

  const step1 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'TARGET_HIT', pnl: 400 },
    ],
    INITIAL_PROFIT_LOCK_STATE
  );
  assert.equal(step1.nextState.armed, true);
  assert.equal(step1.nextState.peakRealizedProfitInr, 900);
  assert.equal(step1.nextState.lockedFloorInr, 700);
  assert.equal(step1.shouldTrigger, false);

  // Pullback of -₹200 brings booked profit to ₹700 -> locks ₹700 for the day!
  const step2 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'TARGET_HIT', pnl: 400 },
      { status: 'SL_HIT', pnl: -200 },
    ],
    step1.nextState
  );
  assert.equal(step2.shouldTrigger, true);
  assert.equal(step2.nextState.lockedFloorInr, 700);
});

test('open runaway loss past ₹100 dip allowance triggers profit lock to protect booked ₹500', () => {
  const cfg = { enabled: true, initialMargin: 5000, profitActivationPct: 10 };

  const step1 = evaluateProfitLockStep(
    cfg,
    [{ status: 'TARGET_HIT', pnl: 500 }],
    INITIAL_PROFIT_LOCK_STATE
  );

  // Open trade drops -₹140 (exceeds ₹100 allowance & breaches ₹500 floor) -> triggers exit + halt
  const step2 = evaluateProfitLockStep(
    cfg,
    [
      { status: 'TARGET_HIT', pnl: 500 },
      { status: 'OPEN', pnl: -140 },
    ],
    step1.nextState
  );
  assert.equal(step2.shouldTrigger, true);
  assert.ok(step2.recommendedReason?.includes('dip allowance'));
});

test('raising profit target % above current peak returns to scanning instead of false triggering', () => {
  const step1 = evaluateProfitLockStep(
    { enabled: true, initialMargin: 5000, profitActivationPct: 10 },
    [{ status: 'TARGET_HIT', pnl: 500 }],
    INITIAL_PROFIT_LOCK_STATE
  );
  assert.equal(step1.nextState.armed, true);
  assert.equal(step1.nextState.lockedFloorInr, 500);

  // Trader raises daily profit limit from 10% (₹500) to 15% (₹750)
  const step2 = evaluateProfitLockStep(
    { enabled: true, initialMargin: 5000, profitActivationPct: 15 },
    [{ status: 'TARGET_HIT', pnl: 500 }],
    step1.nextState
  );
  assert.equal(step2.shouldTrigger, false);
  assert.equal(step2.nextState.triggered, false);
  assert.equal(step2.nextState.armed, false);
  assert.equal(step2.nextState.lockedFloorInr, null);
});

test('pre-trade gatekeeper blocks new orders when Profit Shield is triggered', () => {
  const blocked = canExecuteUnderProfitLock({
    enabled: true,
    triggered: true,
    lockedFloorInr: 700,
  });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.rejectionReason?.includes('700'));

  const allowed = canExecuteUnderProfitLock({
    enabled: true,
    triggered: false,
    lockedFloorInr: 700,
  });
  assert.equal(allowed.allowed, true);
});
