/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ProfitLockConfig {
  enabled: boolean;
  initialMargin: number; // Account deposit / capital pool in INR (e.g. 5000 or 100000)
  profitActivationPct: number; // Daily profit % where profit lock arms (e.g. 5 to 20, default 10)
}

export interface ProfitLockRuntimeState {
  armed: boolean;
  peakRealizedProfitInr: number;
  lockedFloorInr: number | null;
  triggered: boolean;
  triggerReason: string | null;
  triggerTime: number | null;
}

export interface ProfitLockMetrics extends ProfitLockRuntimeState {
  enabled: boolean;
  initialMargin: number;
  profitActivationPct: number;
  activationTargetInr: number;
  trailingCushionPct: number;
  trailingCushionInr: number;
  openDipAllowancePct: number;
  openDipAllowanceInr: number;
  realizedPnl: number;
  unrealizedPnl: number;
  dailyNetPnl: number;
  openPositionsCount: number;
  progressToArmRatio: number; // 0.0 to 1.0 before arming
  cushionAboveFloorInr: number; // Buffer above locked floor once armed
}

export const INITIAL_PROFIT_LOCK_STATE: ProfitLockRuntimeState = {
  armed: false,
  peakRealizedProfitInr: 0,
  lockedFloorInr: null,
  triggered: false,
  triggerReason: null,
  triggerTime: null,
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Derives background trailing cushion & open-trade dip breathing room from capital
 * and user-selected profit limit % so the user only configures 1 profit percentage.
 *
 * Example on ₹5,000 capital with 10% profit limit:
 * - Activation Goal = ₹500 (10%)
 * - Trailing Cushion = ₹200 (4%) -> at ₹700 booked, floor = ₹500; at ₹900 booked, floor = ₹700
 * - Open-Trade Dip Allowance = ₹100 (2%) -> ignores normal -₹100 startup flickers while open
 */
export function deriveProfitLockThresholds(
  initialMargin: number,
  profitActivationPct: number
): {
  safeMargin: number;
  safeActivationPct: number;
  activationTargetInr: number;
  trailingCushionPct: number;
  trailingCushionInr: number;
  openDipAllowancePct: number;
  openDipAllowanceInr: number;
} {
  const safeMargin = Math.max(500, Number(initialMargin) || 100000);
  const safeActivationPct = Math.max(1, Math.min(100, Number(profitActivationPct) || 10));
  const activationTargetInr = round2((safeMargin * safeActivationPct) / 100);

  const trailingCushionPct = round2(Math.min(safeActivationPct * 0.4, 4));
  const trailingCushionInr = round2((safeMargin * trailingCushionPct) / 100);

  const openDipAllowancePct = round2(Math.min(safeActivationPct * 0.25, 2));
  const openDipAllowanceInr = round2((safeMargin * openDipAllowancePct) / 100);

  return {
    safeMargin,
    safeActivationPct,
    activationTargetInr,
    trailingCushionPct,
    trailingCushionInr,
    openDipAllowancePct,
    openDipAllowanceInr,
  };
}

/**
 * Evaluates current daily profit lock state from today's orders and prior lock state.
 * Profit-side only: ignores losses prior to hitting the daily profit activation target.
 */
export function evaluateProfitLockStep(
  config: ProfitLockConfig,
  orders: Array<{ status: string; pnl?: number }>,
  previousState: ProfitLockRuntimeState = INITIAL_PROFIT_LOCK_STATE,
  now: number = Date.now()
): {
  shouldTrigger: boolean;
  justArmed: boolean;
  nextState: ProfitLockRuntimeState;
  metrics: ProfitLockMetrics;
  recommendedReason: string | null;
} {
  const {
    safeMargin,
    safeActivationPct,
    activationTargetInr,
    trailingCushionPct,
    trailingCushionInr,
    openDipAllowancePct,
    openDipAllowanceInr,
  } = deriveProfitLockThresholds(config.initialMargin, config.profitActivationPct);

  let openPositionsCount = 0;
  let unrealizedPnl = 0;
  let realizedPnl = 0;

  for (const ord of orders) {
    const pnl = Number(ord.pnl || 0);
    if (ord.status === 'OPEN') {
      openPositionsCount++;
      unrealizedPnl += pnl;
    } else if (
      ord.status === 'TARGET_HIT' ||
      ord.status === 'SL_HIT' ||
      ord.status === 'SQUARED_OFF' ||
      ord.status === 'CLOSED'
    ) {
      realizedPnl += pnl;
    }
  }

  realizedPnl = round2(realizedPnl);
  unrealizedPnl = round2(unrealizedPnl);
  const dailyNetPnl = round2(realizedPnl + unrealizedPnl);

  if (!config.enabled) {
    const nextState: ProfitLockRuntimeState = {
      ...previousState,
      armed: false,
      lockedFloorInr: null,
      triggered: false,
      triggerReason: null,
      triggerTime: null,
    };
    return {
      shouldTrigger: false,
      justArmed: false,
      nextState,
      recommendedReason: null,
      metrics: {
        ...nextState,
        enabled: false,
        initialMargin: safeMargin,
        profitActivationPct: safeActivationPct,
        activationTargetInr,
        trailingCushionPct,
        trailingCushionInr,
        openDipAllowancePct,
        openDipAllowanceInr,
        realizedPnl,
        unrealizedPnl,
        dailyNetPnl,
        openPositionsCount,
        progressToArmRatio: activationTargetInr > 0 ? Math.max(0, Math.min(1, realizedPnl / activationTargetInr)) : 0,
        cushionAboveFloorInr: 0,
      },
    };
  }

  // Already triggered for today: preserve locked state without re-triggering
  if (previousState.triggered) {
    return {
      shouldTrigger: false,
      justArmed: false,
      nextState: previousState,
      recommendedReason: null,
      metrics: {
        ...previousState,
        enabled: true,
        initialMargin: safeMargin,
        profitActivationPct: safeActivationPct,
        activationTargetInr,
        trailingCushionPct,
        trailingCushionInr,
        openDipAllowancePct,
        openDipAllowanceInr,
        realizedPnl,
        unrealizedPnl,
        dailyNetPnl,
        openPositionsCount,
        progressToArmRatio: 1,
        cushionAboveFloorInr:
          previousState.lockedFloorInr !== null
            ? round2(Math.max(0, dailyNetPnl - previousState.lockedFloorInr))
            : 0,
      },
    };
  }

  const nextPeakRealizedProfitInr = round2(Math.max(previousState.peakRealizedProfitInr || 0, realizedPnl, 0));
  const wasArmed = previousState.armed;
  const nextArmed = nextPeakRealizedProfitInr >= activationTargetInr;
  const justArmed = !wasArmed && nextArmed;

  let nextLockedFloorInr: number | null = null;
  if (nextArmed) {
    const trailedCandidate = round2(nextPeakRealizedProfitInr - trailingCushionInr);
    const minCandidate = Math.max(activationTargetInr, trailedCandidate);
    const priorFloor = wasArmed && previousState.lockedFloorInr !== null ? previousState.lockedFloorInr : activationTargetInr;
    nextLockedFloorInr = round2(Math.max(priorFloor, minCandidate));
  }

  // Evaluate whether Daily Profit Shield should trigger and stop trading for the day
  let shouldTrigger = false;
  let recommendedReason: string | null = null;

  if (nextArmed && nextLockedFloorInr !== null && !justArmed) {
    const openLossInr = unrealizedPnl < 0 ? Math.abs(unrealizedPnl) : 0;
    const withinOpenDipAllowance = openPositionsCount > 0 && openLossInr > 0 && openLossInr <= openDipAllowanceInr;

    // 1. Realized (booked) profit pulled back to or below the locked floor after climbing above it,
    //    or dropped strictly below the initial locked floor.
    const pulledBackAfterTrailing =
      nextPeakRealizedProfitInr > nextLockedFloorInr && realizedPnl <= nextLockedFloorInr;
    const droppedBelowLockedFloor = realizedPnl < nextLockedFloorInr;

    // 2. Open position drawdown exceeds initial dip allowance (e.g. > ₹100 on ₹5k)
    //    AND pulls combined day P&L down to/below the locked floor.
    const openRunawayBreachedFloor =
      openPositionsCount > 0 && !withinOpenDipAllowance && dailyNetPnl <= nextLockedFloorInr;

    if (pulledBackAfterTrailing || droppedBelowLockedFloor) {
      shouldTrigger = true;
      recommendedReason = `Daily Profit Shield triggered: Booked P&L (₹${realizedPnl.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}) pulled back to locked profit floor ₹${nextLockedFloorInr.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })} (Peak ₹${nextPeakRealizedProfitInr.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}). Trading halted to secure day profit.`;
    } else if (openRunawayBreachedFloor) {
      shouldTrigger = true;
      recommendedReason = `Daily Profit Shield triggered: Open loss (-₹${openLossInr.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}) exceeded ₹${openDipAllowanceInr.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })} dip allowance and pulled Net P&L (₹${dailyNetPnl.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}) to locked floor ₹${nextLockedFloorInr.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}.`;
    }
  }

  const nextState: ProfitLockRuntimeState = {
    armed: nextArmed,
    peakRealizedProfitInr: nextPeakRealizedProfitInr,
    lockedFloorInr: nextLockedFloorInr,
    triggered: shouldTrigger,
    triggerReason: shouldTrigger ? recommendedReason : null,
    triggerTime: shouldTrigger ? now : null,
  };

  return {
    shouldTrigger,
    justArmed,
    nextState,
    recommendedReason,
    metrics: {
      ...nextState,
      enabled: true,
      initialMargin: safeMargin,
      profitActivationPct: safeActivationPct,
      activationTargetInr,
      trailingCushionPct,
      trailingCushionInr,
      openDipAllowancePct,
      openDipAllowanceInr,
      realizedPnl,
      unrealizedPnl,
      dailyNetPnl,
      openPositionsCount,
      progressToArmRatio:
        activationTargetInr > 0 ? Math.max(0, Math.min(1, realizedPnl / activationTargetInr)) : 0,
      cushionAboveFloorInr:
        nextLockedFloorInr !== null ? round2(Math.max(0, dailyNetPnl - nextLockedFloorInr)) : 0,
    },
  };
}

/**
 * Pre-trade gatekeeper check: blocks new entries once Daily Profit Shield has locked the day.
 */
export function canExecuteUnderProfitLock(profitLock: {
  enabled: boolean;
  triggered: boolean;
  lockedFloorInr?: number | null;
}): { allowed: boolean; rejectionReason?: string } {
  if (profitLock.enabled && profitLock.triggered) {
    const floorStr =
      typeof profitLock.lockedFloorInr === 'number'
        ? `₹${profitLock.lockedFloorInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
        : 'target floor';
    return {
      allowed: false,
      rejectionReason: `Daily Profit Shield locked for today (${floorStr} profit secured). Reset Profit Shield to resume trading.`,
    };
  }
  return { allowed: true };
}
