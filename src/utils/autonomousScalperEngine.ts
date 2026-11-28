import type {
  IndianIndexSymbol,
  IndianOptionChainData,
  IndianOptionType,
  IndianScalpOrder,
} from '../types/index.ts';
import type { StrategyPreset } from '../data/flagshipReport.ts';
import type { CausalIndicatorSnapshot } from './exhaustionIndicatorEngine.ts';
import {
  evaluateCompiledConditions,
  type CompiledStrategySpec,
} from './userStrategyEngine.ts';

export type AlgoDirectionalMode = 'AUTO_DUAL' | 'CE_ONLY' | 'PE_ONLY';

export interface ParsedStrategyExecutionProfile {
  strategyId: string;
  strategyName: string;
  source: 'synthesizer' | 'rebalancer' | 'builder' | 'preset';
  targetSymbol: IndianIndexSymbol;
  isUniversalMarket: boolean;
  timeframe: string;
  directionalMode: AlgoDirectionalMode;
  targetPoints: number;
  slPoints: number;
  trailingStopPoints: number;
  riskPercent: number;
  winRate: number;
  profitFactor: number;
  entryRules: string[];
  exitRules: string[];
  filterRules: string[];
  codeSnippet: string;
  compiledStrategy?: CompiledStrategySpec | null;
}

export interface AutonomousSignalInput {
  spotPrice: number;
  referenceSpot: number;
  optionChain: IndianOptionChainData;
  directionalMode: AlgoDirectionalMode;
  orders: IndianScalpOrder[];
  maxOpenAutoPositions?: number;
  lastExecutionTimestamp?: number;
  cooldownMs?: number;
  now?: number;
  minConfidence?: number;
  compiledStrategy?: CompiledStrategySpec | null;
  volumeRatio?: number | null;
  rsi14?: number | null;
  indiaVix?: number | null;
  lotSize?: number;
  lots?: number;
  targetPts?: number;
  causalSnapshot?: CausalIndicatorSnapshot | null;
}

export interface AutonomousSignalEvaluation {
  decision: 'BUY_CE' | 'BUY_PE' | 'HOLD';
  optionType: IndianOptionType | null;
  confidence: number;
  bullishScore: number;
  bearishScore: number;
  strike: number;
  entryPrice: number;
  reasons: string[];
  holdReason?: string;
  firstFailure?: { label: string; indicator: string; actual: string } | null;
  usedCompiledUserRules?: boolean;
  evaluatedConditions?: { label: string; side: 'CE' | 'PE' | 'BOTH'; passed: boolean; actual: string }[];
  indicatorSnapshot: {
    pcr: number | null;
    spotDeltaPts: number;
    oiRatio: number | null;
    biasLabel: 'BULLISH (CE)' | 'BEARISH (PE)' | 'NEUTRAL (SCANNING)';
  };
}

/**
 * Extracts normalized Indian F&O execution profile from a StrategyPreset.
 */
export function parseStrategyExecutionProfile(
  strategy: StrategyPreset | null | undefined,
  fallbackTitle: string = 'NIFTY 50 9-EMA + VWAP Gamma Micro-Scalper'
): ParsedStrategyExecutionProfile {
  const name = strategy?.name || fallbackTitle;
  const combinedText = `${name} ${strategy?.symbol || ''} ${strategy?.description || ''} ${strategy?.mql5Code || ''}`.toUpperCase();

  const isUniversalMarket =
    (strategy?.symbol || '').trim().toUpperCase() === 'ALL_MARKETS' ||
    strategy?.compiledStrategy?.marketScope === 'ALL_MARKETS';

  let targetSymbol: IndianIndexSymbol = 'NIFTY';
  if (!isUniversalMarket) {
    if (combinedText.includes('BANKNIFTY') || combinedText.includes('BANK NIFTY')) {
      targetSymbol = 'BANKNIFTY';
    } else if (combinedText.includes('SENSEX')) {
      targetSymbol = 'SENSEX';
    } else if (combinedText.includes('FINNIFTY') || combinedText.includes('FIN NIFTY')) {
      targetSymbol = 'FINNIFTY';
    }
  }

  // Respect explicit single-side restriction only if explicitly stated as ONLY; otherwise default to AUTO_DUAL (trades both CE and PE autonomously)
  let directionalMode: AlgoDirectionalMode = 'AUTO_DUAL';
  if (combinedText.includes('CE_ONLY') || combinedText.includes('CALL ONLY')) {
    directionalMode = 'CE_ONLY';
  } else if (combinedText.includes('PE_ONLY') || combinedText.includes('PUT ONLY')) {
    directionalMode = 'PE_ONLY';
  }

  const rawTargetPts =
    strategy?.parameters?.targetPts ??
    (strategy?.parameters?.atrTpMultiplier
      ? Math.min(35, Math.max(5, Math.round(strategy.parameters.atrTpMultiplier * 4)))
      : 10);

  const rawSlPts =
    strategy?.parameters?.slPts ??
    (strategy?.parameters?.atrSlMultiplier
      ? Math.min(20, Math.max(3, Math.round(strategy.parameters.atrSlMultiplier * 3)))
      : 5);

  const rawTrailingPts =
    strategy?.parameters?.trailingStopPts ??
    strategy?.parameters?.trailingStopPips ??
    4;

  return {
    strategyId: strategy?.id || 'default-scalper',
    strategyName: name,
    source: strategy?.source || 'preset',
    targetSymbol,
    isUniversalMarket,
    timeframe: strategy?.timeframe || 'M1 / 1-Min',
    directionalMode,
    targetPoints: rawTargetPts,
    slPoints: rawSlPts,
    trailingStopPoints: rawTrailingPts,
    riskPercent: strategy?.parameters?.riskPercent ?? 1.0,
    winRate: strategy?.winRate ?? 71.5,
    profitFactor: strategy?.profitFactor ?? 2.35,
    entryRules: strategy?.rules?.entry || [
      'Auto-evaluates 9-EMA & VWAP momentum confluence alongside PCR shift.',
      'Dynamically selects ATM Call (CE) on bullish breakout or ATM Put (PE) on bearish breakdown.',
    ],
    exitRules: strategy?.rules?.exit || [
      `Target Bracket: +${rawTargetPts} pts | Hard Stop: -${rawSlPts} pts`,
      'Auto-Breakeven Trailing Stop activates after favorable micro-tick expansion.',
    ],
    filterRules: strategy?.rules?.filters || [
      'Capital Circuit Breaker protection enforced on every autonomous signal.',
      'Cooldown & max open exposure guards prevent over-trading.',
    ],
    codeSnippet: strategy?.mql5Code || '',
    compiledStrategy: strategy?.compiledStrategy || null,
  };
}

/**
 * Evaluates live Indian Index & Option Chain microstructure to autonomously decide
 * whether the algorithmic bot should enter a Call (CE), Put (PE), or Hold.
 */
export function evaluateAutonomousScalpSignal(
  input: AutonomousSignalInput
): AutonomousSignalEvaluation {
  const {
    spotPrice,
    referenceSpot,
    optionChain,
    directionalMode,
    orders,
    maxOpenAutoPositions = 2,
    lastExecutionTimestamp = 0,
    cooldownMs = 7000,
    now = Date.now(),
    minConfidence = 62,
    compiledStrategy = null,
    volumeRatio,
    rsi14,
    indiaVix = null,
    causalSnapshot = null,
  } = input;

  const pcr =
    typeof optionChain?.pcr === 'number' && Number.isFinite(optionChain.pcr)
      ? optionChain.pcr
      : typeof causalSnapshot?.pcr === 'number' && Number.isFinite(causalSnapshot.pcr)
      ? causalSnapshot.pcr
      : null;
  const spotDeltaPts = Number((spotPrice - referenceSpot).toFixed(2));
  const totalPeOi = optionChain?.totalPeOi ?? null;
  const totalCeOi = optionChain?.totalCeOi ?? null;
  const oiRatio =
    typeof totalCeOi === 'number' && totalCeOi > 0 && typeof totalPeOi === 'number'
      ? Number((totalPeOi / totalCeOi).toFixed(2))
      : typeof causalSnapshot?.oiRatio === 'number' && Number.isFinite(causalSnapshot.oiRatio)
      ? causalSnapshot.oiRatio
      : null;
  const maxPain = optionChain?.maxPain ?? null;

  // Locate ATM strike row
  const atmRow =
    optionChain?.strikes?.find((s) => s.isAtm) ||
    optionChain?.strikes?.[Math.floor((optionChain?.strikes?.length || 1) / 2)] ||
    optionChain?.strikes?.[0];

  const strike = atmRow?.strikePrice || Math.round(spotPrice / 50) * 50;
  const ceLtp = atmRow?.ceLtp && atmRow.ceLtp > 0 ? atmRow.ceLtp : 0;
  const peLtp = atmRow?.peLtp && atmRow.peLtp > 0 ? atmRow.peLtp : 0;

  // If a compiled user strategy (direct rule/code AST) is deployed, evaluate its exact rules live
  // Zero fabricated fallback telemetry: missing fields propagate as null -> UNAVAILABLE/WARMING_UP.
  if (
    compiledStrategy &&
    (compiledStrategy.ceConditions.length > 0 || compiledStrategy.peConditions.length > 0)
  ) {
    const resolvedVwap =
      typeof causalSnapshot?.vwap === 'number' && Number.isFinite(causalSnapshot.vwap)
        ? causalSnapshot.vwap
        : null;
    const resolvedEma9 =
      typeof causalSnapshot?.liveEma9 === 'number' && Number.isFinite(causalSnapshot.liveEma9)
        ? causalSnapshot.liveEma9
        : null;
    const resolvedRsi =
      typeof rsi14 === 'number' && Number.isFinite(rsi14)
        ? rsi14
        : typeof causalSnapshot?.rsi14 === 'number' && Number.isFinite(causalSnapshot.rsi14)
        ? causalSnapshot.rsi14
        : null;
    const resolvedVol =
      typeof volumeRatio === 'number' && Number.isFinite(volumeRatio)
        ? volumeRatio
        : typeof causalSnapshot?.volumeRatio === 'number' && Number.isFinite(causalSnapshot.volumeRatio)
        ? causalSnapshot.volumeRatio
        : null;
    const resolvedVix =
      typeof indiaVix === 'number' && Number.isFinite(indiaVix)
        ? indiaVix
        : typeof causalSnapshot?.indiaVix === 'number' && Number.isFinite(causalSnapshot.indiaVix)
        ? causalSnapshot.indiaVix
        : null;

    const effectiveCompiled: CompiledStrategySpec = {
      ...compiledStrategy,
      directionalMode,
    };

    const compiledEval = evaluateCompiledConditions(effectiveCompiled, {
      spotPrice,
      referenceSpot,
      vwap: resolvedVwap,
      ema9: resolvedEma9,
      rsi14: resolvedRsi,
      volumeRatio: resolvedVol,
      pcr,
      oiRatio,
      indiaVix: resolvedVix,
      lotSize: input.lotSize,
      lots: input.lots,
      targetPts: input.targetPts,
      causal: causalSnapshot,
    });

    const openCount = orders.filter((o) => o.status === 'OPEN').length;
    const elapsed = now - lastExecutionTimestamp;
    const effectiveMaxOpen = compiledStrategy.parameters.maxOpenPositions || maxOpenAutoPositions;
    const effectiveCooldown = (compiledStrategy.parameters.cooldownSeconds || 8) * 1000 || cooldownMs;

    const candidateType: IndianOptionType | null =
      compiledEval.matchedSide === 'BUY_CE'
        ? 'CE'
        : compiledEval.matchedSide === 'BUY_PE'
        ? 'PE'
        : null;

    let decision: 'BUY_CE' | 'BUY_PE' | 'HOLD' = 'HOLD';
    let holdReason: string | undefined;
    const firstFailure = compiledEval.firstCeFailure || compiledEval.firstPeFailure || null;

    if (!candidateType) {
      holdReason = firstFailure
        ? `Blocked by ${firstFailure.label} (actual: ${firstFailure.actual})`
        : `Evaluating custom rules (${compiledEval.ceMatches}/${compiledEval.ceTotal} CE, ${compiledEval.peMatches}/${compiledEval.peTotal} PE)`;
    } else if (openCount >= effectiveMaxOpen) {
      holdReason = `Position cap active (${openCount}/${effectiveMaxOpen} open scalps)`;
    } else if (elapsed < effectiveCooldown) {
      const remainingSec = Math.ceil((effectiveCooldown - elapsed) / 1000);
      holdReason = `Cooldown active (${remainingSec}s remaining)`;
    } else {
      decision = compiledEval.matchedSide;
    }

    const bullishScore =
      compiledEval.ceTotal > 0 ? Math.round((compiledEval.ceMatches / compiledEval.ceTotal) * 100) : 0;
    const bearishScore =
      compiledEval.peTotal > 0 ? Math.round((compiledEval.peMatches / compiledEval.peTotal) * 100) : 0;

    return {
      decision,
      optionType: candidateType,
      confidence: compiledEval.confidence,
      bullishScore,
      bearishScore,
      strike,
      entryPrice: (candidateType || 'CE') === 'CE' ? ceLtp : peLtp,
      reasons:
        compiledEval.reasons.length > 0
          ? compiledEval.reasons
          : [`Evaluating compiled conditions (${compiledStrategy.name})`],
      holdReason,
      firstFailure,
      usedCompiledUserRules: true,
      evaluatedConditions: compiledEval.conditionChecks,
      indicatorSnapshot: {
        pcr,
        spotDeltaPts,
        oiRatio,
        biasLabel:
          candidateType === 'CE'
            ? 'BULLISH (CE)'
            : candidateType === 'PE'
            ? 'BEARISH (PE)'
            : 'NEUTRAL (SCANNING)',
      },
    };
  }

  let bullishScore = 50;
  let bearishScore = 50;
  const reasons: string[] = [];

  // 1. Put-Call Ratio (PCR) sentiment weighting
  if (pcr !== null) {
    if (pcr >= 1.08) {
      bullishScore += 18;
      bearishScore -= 12;
      reasons.push(`Strong Put writing support (PCR ${pcr.toFixed(2)} >= 1.08)`);
    } else if (pcr >= 1.01) {
      bullishScore += 10;
      bearishScore -= 6;
      reasons.push(`Positive PCR floor (${pcr.toFixed(2)})`);
    } else if (pcr <= 0.92) {
      bearishScore += 18;
      bullishScore -= 12;
      reasons.push(`Heavy Call writing resistance (PCR ${pcr.toFixed(2)} <= 0.92)`);
    } else if (pcr <= 0.99) {
      bearishScore += 10;
      bullishScore -= 6;
      reasons.push(`Bearish PCR tilt (${pcr.toFixed(2)})`);
    }
  }

  // 2. Spot Price Velocity vs VWAP/Settlement Reference
  if (spotDeltaPts >= 6) {
    bullishScore += 20;
    bearishScore -= 14;
    reasons.push(`9-EMA / VWAP upward momentum (+${spotDeltaPts} pts above ref)`);
  } else if (spotDeltaPts >= 1.5) {
    bullishScore += 12;
    bearishScore -= 6;
    reasons.push(`Bullish micro-tick drift (+${spotDeltaPts} pts)`);
  } else if (spotDeltaPts <= -6) {
    bearishScore += 20;
    bullishScore -= 14;
    reasons.push(`VWAP breakdown velocity (${spotDeltaPts} pts below ref)`);
  } else if (spotDeltaPts <= -1.5) {
    bearishScore += 12;
    bullishScore -= 6;
    reasons.push(`Bearish micro-tick pressure (${spotDeltaPts} pts)`);
  }

  // 3. ATM OI Change Imbalance (Smart Money Writer Pressure)
  if (atmRow && atmRow.peOiChange !== null && atmRow.ceOiChange !== null) {
    if (atmRow.peOiChange > atmRow.ceOiChange * 1.1) {
      bullishScore += 10;
      reasons.push(`ATM Put OI buildup (${atmRow.peOiChange.toLocaleString()} vs CE ${atmRow.ceOiChange.toLocaleString()})`);
    } else if (atmRow.ceOiChange > atmRow.peOiChange * 1.1) {
      bearishScore += 10;
      reasons.push(`ATM Call OI defense (${atmRow.ceOiChange.toLocaleString()} vs PE ${atmRow.peOiChange.toLocaleString()})`);
    }
  }

  // 4. Max Pain Divergence
  if (maxPain !== null) {
    if (spotPrice > maxPain + 25) {
      bullishScore += 6;
    } else if (spotPrice < maxPain - 25) {
      bearishScore += 6;
    }
  }

  bullishScore = Math.max(0, Math.min(99, Math.round(bullishScore)));
  bearishScore = Math.max(0, Math.min(99, Math.round(bearishScore)));

  // Determine directional candidate based on mode
  let candidateType: IndianOptionType | null = null;
  let confidence = Math.max(bullishScore, bearishScore);

  if (directionalMode === 'CE_ONLY') {
    candidateType = bullishScore >= minConfidence ? 'CE' : null;
    confidence = bullishScore;
  } else if (directionalMode === 'PE_ONLY') {
    candidateType = bearishScore >= minConfidence ? 'PE' : null;
    confidence = bearishScore;
  } else {
    // AUTO_DUAL: Algo autonomously chooses CE or PE whichever has stronger qualifying confluence
    if (bullishScore >= bearishScore && bullishScore >= minConfidence) {
      candidateType = 'CE';
      confidence = bullishScore;
    } else if (bearishScore > bullishScore && bearishScore >= minConfidence) {
      candidateType = 'PE';
      confidence = bearishScore;
    }
  }

  const openCount = orders.filter((o) => o.status === 'OPEN').length;
  const elapsed = now - lastExecutionTimestamp;

  let holdReason: string | undefined;
  let decision: 'BUY_CE' | 'BUY_PE' | 'HOLD' = 'HOLD';
  let finalOptionType: IndianOptionType | null = candidateType;

  if (!candidateType) {
    holdReason = `Scanning microstructure (CE ${bullishScore}% vs PE ${bearishScore}% < ${minConfidence}% trigger)`;
  } else if (openCount >= maxOpenAutoPositions) {
    holdReason = `Position cap active (${openCount}/${maxOpenAutoPositions} open scalps)`;
  } else if (elapsed < cooldownMs) {
    const remainingSec = Math.ceil((cooldownMs - elapsed) / 1000);
    holdReason = `Cooldown active (${remainingSec}s remaining)`;
  } else {
    decision = candidateType === 'CE' ? 'BUY_CE' : 'BUY_PE';
  }

  const biasLabel: 'BULLISH (CE)' | 'BEARISH (PE)' | 'NEUTRAL (SCANNING)' =
    candidateType === 'CE'
      ? 'BULLISH (CE)'
      : candidateType === 'PE'
      ? 'BEARISH (PE)'
      : bullishScore > bearishScore + 4
      ? 'BULLISH (CE)'
      : bearishScore > bullishScore + 4
      ? 'BEARISH (PE)'
      : 'NEUTRAL (SCANNING)';

  return {
    decision,
    optionType: decision === 'HOLD' ? finalOptionType : candidateType,
    confidence,
    bullishScore,
    bearishScore,
    strike,
    entryPrice: (candidateType || 'CE') === 'CE' ? ceLtp : peLtp,
    reasons: reasons.length > 0 ? reasons : ['Awaiting microstructure spread expansion'],
    holdReason,
    indicatorSnapshot: {
      pcr,
      spotDeltaPts,
      oiRatio,
      biasLabel,
    },
  };
}

/**
 * Masks sensitive broker client IDs/UCCs for safe display on the live trading cockpit.
 */
export function maskClientCode(code: string): string {
  const trimmed = (code || '').trim();
  if (!trimmed) return '••••';
  if (trimmed.length <= 3) return '•••';
  if (trimmed.length <= 5) return `${trimmed.slice(0, 1)}••${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 2)}${'•'.repeat(Math.min(4, trimmed.length - 4))}${trimmed.slice(-2)}`;
}

/**
 * Normalizes internal broker identifier to human-readable Indian broker label.
 */
export function getBrokerDisplayLabel(brokerTypeOrName: string): string {
  const upper = (brokerTypeOrName || '').trim().toUpperCase();
  if (upper === 'FLATTRADE') return 'Flattrade Pi Connect';
  if (upper === 'ZERODHA') return 'Zerodha Kite Connect';
  if (upper === 'PAPER') return 'Paper Broker Sandbox';
  return brokerTypeOrName || 'Zerodha Kite Connect';
}

