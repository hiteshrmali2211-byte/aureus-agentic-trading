/**
 * Pure calculation engine for real-time Indian F&O Strike Order-Flow Intensity Heatmap
 * and Liquidity "Blast" detection across Call (CE) and Put (PE) strikes.
 */

import type { OptionStrikeData } from '../types/index.ts';

export interface StrikeFlowPulse {
  ceImpulse: number;
  peImpulse: number;
  lastUpdatedMs: number;
}

export interface StrikeSideFlowCell {
  side: 'CE' | 'PE';
  strikePrice: number;
  ltp: number;
  delta: number;
  oi: number;
  oiChange: number;
  volume: number;
  intensity: number; // 0 to 100
  imbalancePct: number; // -100 to +100 (positive = buying pressure)
  estimatedDepthLots: number;
  isBlast: boolean;
  blastTier: 'NONE' | 'ELEVATED' | 'BLAST';
}

export interface StrikeHeatmapRow {
  strikePrice: number;
  isAtm: boolean;
  netFlowScore: number; // positive = CE dominant, negative = PE dominant
  combinedIntensity: number; // 0 to 100
  dominantSide: 'CE' | 'PE' | 'BALANCED';
  hasBlast: boolean;
  ce: StrikeSideFlowCell;
  pe: StrikeSideFlowCell;
}

export interface StrikeHeatmapSnapshot {
  rows: StrikeHeatmapRow[];
  blastCount: number;
  strongestBlast: {
    strikePrice: number;
    side: 'CE' | 'PE';
    intensity: number;
    imbalancePct: number;
  } | null;
  totalCeFlowScore: number;
  totalPeFlowScore: number;
  netMarketBias: 'CE_ACCUMULATION' | 'PE_ACCUMULATION' | 'NEUTRAL';
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Advances rolling per-strike order flow impulses when live ticks or replay ticks arrive.
 * Exponentially decays prior bursts while injecting spot-momentum & ATM proximity surges.
 */
export function advanceOrderFlowPulseState(
  prevMap: Record<number, StrikeFlowPulse>,
  strikes: OptionStrikeData[],
  spotDelta: number,
  atmStrike: number,
  strikeInterval: number,
  nowMs: number = Date.now(),
  jitterSample?: (strikePrice: number) => number
): Record<number, StrikeFlowPulse> {
  const next: Record<number, StrikeFlowPulse> = {};
  const interval = Math.max(1, strikeInterval);
  const absMove = Math.abs(spotDelta);
  const normalizedMove = clampNumber(absMove / (interval * 0.08), 0, 2.5);

  for (const row of strikes) {
    const prev = prevMap[row.strikePrice] || {
      ceImpulse: 0,
      peImpulse: 0,
      lastUpdatedMs: nowMs,
    };

    const stepsAway = Math.abs(row.strikePrice - atmStrike) / interval;
    const proximityWeight = Math.max(0.2, 1.35 - stepsAway * 0.22);
    const deterministicNoise = jitterSample
      ? jitterSample(row.strikePrice)
      : Math.abs(Math.sin((row.strikePrice + (nowMs % 9973)) * 0.017));

    // Directional impulse: upward moves stimulate CE momentum & OTM Call blasts; downward moves stimulate PE
    const ceDirectionBoost = spotDelta >= 0 ? normalizedMove * 28 : normalizedMove * 8;
    const peDirectionBoost = spotDelta < 0 ? normalizedMove * 28 : normalizedMove * 8;

    // Concentrated liquidity surge on high OI-change or ATM gamma strikes
    const ceOiChgAbs = Math.abs(row.ceOiChange ?? 0);
    const peOiChgAbs = Math.abs(row.peOiChange ?? 0);
    const oiSurgeFactor = ceOiChgAbs > peOiChgAbs * 1.25 ? 1.25 : 0.95;
    const peOiSurgeFactor = peOiChgAbs > ceOiChgAbs * 1.25 ? 1.25 : 0.95;

    const ceSurge =
      (ceDirectionBoost + deterministicNoise * 16) * proximityWeight * oiSurgeFactor;
    const peSurge =
      (peDirectionBoost + (1 - deterministicNoise * 0.5) * 16) *
      proximityWeight *
      peOiSurgeFactor;

    next[row.strikePrice] = {
      ceImpulse: clampNumber(prev.ceImpulse * 0.54 + ceSurge * 0.72, 0, 100),
      peImpulse: clampNumber(prev.peImpulse * 0.54 + peSurge * 0.72, 0, 100),
      lastUpdatedMs: nowMs,
    };
  }

  return next;
}

/**
 * Computes normalized 0-100 order-flow intensity cells across all strikes and classifies liquidity blasts.
 */
export function computeStrikeOrderFlowHeatmap(params: {
  strikes: OptionStrikeData[];
  pulseMap?: Record<number, StrikeFlowPulse>;
  lotSize: number;
  blastThreshold?: number;
}): StrikeHeatmapSnapshot {
  const {
    strikes,
    pulseMap = {},
    lotSize,
    blastThreshold = 82,
  } = params;

  if (!strikes || strikes.length === 0) {
    return {
      rows: [],
      blastCount: 0,
      strongestBlast: null,
      totalCeFlowScore: 0,
      totalPeFlowScore: 0,
      netMarketBias: 'NEUTRAL',
    };
  }

  const safeLotSize = Math.max(1, lotSize);

  const rawEntries = strikes.map((s) => {
    const pulse = pulseMap[s.strikePrice];
    const ceVolWeight = Math.max(0, s.ceVolume ?? 0);
    const peVolWeight = Math.max(0, s.peVolume ?? 0);

    const ceDeltaActivity =
      Math.abs(s.ceOiChange ?? 0) * 1.45 +
      ceVolWeight * 0.35 +
      Math.abs(s.ceDelta ?? 0) * 12000 +
      (pulse ? pulse.ceImpulse * 450 : 0);

    const peDeltaActivity =
      Math.abs(s.peOiChange ?? 0) * 1.45 +
      peVolWeight * 0.35 +
      Math.abs(s.peDelta ?? 0) * 12000 +
      (pulse ? pulse.peImpulse * 450 : 0);

    return {
      strike: s,
      ceRaw: ceDeltaActivity,
      peRaw: peDeltaActivity,
      pulse,
    };
  });

  const allRaw = rawEntries.flatMap((e) => [e.ceRaw, e.peRaw]).sort((a, b) => a - b);
  const maxRaw = Math.max(1, allRaw[allRaw.length - 1] || 1);
  const medianRaw = Math.max(1, allRaw[Math.floor(allRaw.length / 2)] || 1);

  let blastCount = 0;
  let totalCeFlowScore = 0;
  let totalPeFlowScore = 0;
  let strongestBlast: StrikeHeatmapSnapshot['strongestBlast'] = null;

  const rows: StrikeHeatmapRow[] = rawEntries.map(({ strike, ceRaw, peRaw, pulse }) => {
    const ceOi = strike.ceOi ?? 0;
    const peOi = strike.peOi ?? 0;
    const ceOiChange = strike.ceOiChange ?? 0;
    const peOiChange = strike.peOiChange ?? 0;

    const ceImpulseBonus = pulse ? pulse.ceImpulse * 0.18 : 0;
    const peImpulseBonus = pulse ? pulse.peImpulse * 0.18 : 0;

    const ceBaseIntensity = (ceRaw / maxRaw) * 80 + ceImpulseBonus;
    const peBaseIntensity = (peRaw / maxRaw) * 80 + peImpulseBonus;

    const ceIntensity = Math.round(clampNumber(ceBaseIntensity, 8, 100));
    const peIntensity = Math.round(clampNumber(peBaseIntensity, 8, 100));

    const ceImbalance = Math.round(
      clampNumber(
        (ceOiChange / Math.max(1000, ceOi * 0.14)) * 65 +
          (pulse ? (pulse.ceImpulse - 25) * 0.45 : 0),
        -95,
        95
      )
    );
    const peImbalance = Math.round(
      clampNumber(
        (peOiChange / Math.max(1000, peOi * 0.14)) * 65 +
          (pulse ? (pulse.peImpulse - 25) * 0.45 : 0),
        -95,
        95
      )
    );

    const ceIsBlast =
      ceIntensity >= blastThreshold || (ceRaw >= medianRaw * 1.9 && ceIntensity >= 78);
    const peIsBlast =
      peIntensity >= blastThreshold || (peRaw >= medianRaw * 1.9 && peIntensity >= 78);

    const ceBlastTier: StrikeSideFlowCell['blastTier'] = ceIsBlast
      ? 'BLAST'
      : ceIntensity >= 56
      ? 'ELEVATED'
      : 'NONE';
    const peBlastTier: StrikeSideFlowCell['blastTier'] = peIsBlast
      ? 'BLAST'
      : peIntensity >= 56
      ? 'ELEVATED'
      : 'NONE';

    if (ceIsBlast) {
      blastCount += 1;
      if (!strongestBlast || ceIntensity > strongestBlast.intensity) {
        strongestBlast = {
          strikePrice: strike.strikePrice,
          side: 'CE',
          intensity: ceIntensity,
          imbalancePct: ceImbalance,
        };
      }
    }

    if (peIsBlast) {
      blastCount += 1;
      if (!strongestBlast || peIntensity > strongestBlast.intensity) {
        strongestBlast = {
          strikePrice: strike.strikePrice,
          side: 'PE',
          intensity: peIntensity,
          imbalancePct: peImbalance,
        };
      }
    }

    totalCeFlowScore += ceIntensity;
    totalPeFlowScore += peIntensity;

    const ceDepthLots = Math.max(
      3,
      Math.round((Math.max(1500, ceOi) / 280 + (pulse?.ceImpulse || 0) * 12) / safeLotSize)
    );
    const peDepthLots = Math.max(
      3,
      Math.round((Math.max(1500, peOi) / 280 + (pulse?.peImpulse || 0) * 12) / safeLotSize)
    );

    const ceCell: StrikeSideFlowCell = {
      side: 'CE',
      strikePrice: strike.strikePrice,
      ltp: strike.ceLtp ?? 0,
      delta: strike.ceDelta ?? 0,
      oi: ceOi,
      oiChange: ceOiChange,
      volume: strike.ceVolume ?? 0,
      intensity: ceIntensity,
      imbalancePct: ceImbalance,
      estimatedDepthLots: ceDepthLots,
      isBlast: ceIsBlast,
      blastTier: ceBlastTier,
    };

    const peCell: StrikeSideFlowCell = {
      side: 'PE',
      strikePrice: strike.strikePrice,
      ltp: strike.peLtp ?? 0,
      delta: strike.peDelta ?? 0,
      oi: peOi,
      oiChange: peOiChange,
      volume: strike.peVolume ?? 0,
      intensity: peIntensity,
      imbalancePct: peImbalance,
      estimatedDepthLots: peDepthLots,
      isBlast: peIsBlast,
      blastTier: peBlastTier,
    };

    const netFlowScore = ceIntensity - peIntensity;
    const dominantSide: StrikeHeatmapRow['dominantSide'] =
      Math.abs(netFlowScore) < 8 ? 'BALANCED' : netFlowScore > 0 ? 'CE' : 'PE';

    return {
      strikePrice: strike.strikePrice,
      isAtm: strike.isAtm,
      netFlowScore,
      combinedIntensity: Math.round((ceIntensity + peIntensity) / 2),
      dominantSide,
      hasBlast: ceIsBlast || peIsBlast,
      ce: ceCell,
      pe: peCell,
    };
  });

  const netMarketBias: StrikeHeatmapSnapshot['netMarketBias'] =
    totalCeFlowScore > totalPeFlowScore * 1.08
      ? 'CE_ACCUMULATION'
      : totalPeFlowScore > totalCeFlowScore * 1.08
      ? 'PE_ACCUMULATION'
      : 'NEUTRAL';

  return {
    rows,
    blastCount,
    strongestBlast,
    totalCeFlowScore,
    totalPeFlowScore,
    netMarketBias,
  };
}
