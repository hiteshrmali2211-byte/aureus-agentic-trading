import { HUNDRED_PLUS_AI_MODELS } from '../data/aiModelsEnsemble.ts';
import type { QuantModelNode } from '../data/aiModelsEnsemble.ts';

export interface NeuralFeatureSensitivity {
  orderBookImbalance: number; // 0.0 to 1.0 (L2 liquidity, bid/ask volume delta)
  atrVolatility: number;      // 0.0 to 1.0 (ATR volatility expansion, candle range)
  macroYieldCovariance: number;// 0.0 to 1.0 (US 10Y real yields, DXY correlation)
  tickVelocity: number;       // 0.0 to 1.0 (Millisecond trade arrival rate, volume spikes)
  trendMomentum: number;      // 0.0 to 1.0 (Multi-timeframe trend persistence)
  spreadFriction: number;     // 0.0 to 1.0 (Micro-spread expansion & execution drag)
}

export interface ModelDecisionProfile extends QuantModelNode {
  architecture: string;
  inferenceLatencyMs: number;
  inputSensitivity: NeuralFeatureSensitivity;
  keyDecisionFeature: string;
  decisionRule: string;
  recommendedSlMultiplier: number;
  recommendedTpMultiplier: number;
  recommendedRiskPercent: number;
  maxSpreadTolerancePips: number;
  selected: boolean;
}

export interface AggregatedEnsembleResult {
  selectedCount: number;
  totalCount: number;
  selectedPercentage: number;
  aggregatedVote: 'STRONG_BUY' | 'BUY' | 'NEUTRAL';
  consensusScorePercent: number;
  weightedSensitivities: NeuralFeatureSensitivity;
  recommendedParameters: {
    atrSlMultiplier: number;
    atrTpMultiplier: number;
    riskPercent: number;
    spreadPips: number;
  };
  dominantArchitecture: string;
  avgInferenceLatencyMs: number;
  decisionSummary: string;
  featureImportanceRanking: {
    featureName: string;
    key: keyof NeuralFeatureSensitivity;
    sensitivityScore: number;
    description: string;
    level: 'Hyper-Sensitive' | 'High' | 'Moderate' | 'Secondary';
  }[];
}

/**
 * Deterministically constructs a rich neural network decision profile for any QuantModelNode.
 */
export function getModelDecisionProfile(node: QuantModelNode, isSelected = true): ModelDecisionProfile {
  // Deterministic seed based on node.id
  let hash = 0;
  for (let i = 0; i < node.id.length; i++) {
    hash = (hash << 5) - hash + node.id.charCodeAt(i);
    hash |= 0;
  }
  const positiveHash = Math.abs(hash);

  let architecture = 'Transformer Cross-Attention';
  let defaultOb = 0.82;
  let defaultAtr = 0.88;
  let defaultYield = 0.70;
  let defaultTick = 0.75;
  let defaultTrend = 0.72;
  let defaultSpread = 0.80;
  let latency = 2.4;
  let keyFeature = 'Order Book Liquidity Gradient';
  let decisionRule = 'Dynamic ATR Bracket Execution';

  // Customize based on category & specialization
  if (node.category === 'frontier_ai') {
    if (node.id.includes('deepseek-r1') || node.id.includes('o1') || node.id.includes('o3') || node.id.includes('thinking')) {
      architecture = 'Deep Chain-of-Thought Quant Reasoner';
      defaultOb = 0.91;
      defaultAtr = 0.94;
      defaultYield = 0.88;
      defaultTick = 0.76;
      defaultTrend = 0.82;
      defaultSpread = 0.92;
      latency = 8.5;
      keyFeature = 'Formal Martingale Non-Recurrence Proof & ATR Brackets';
      decisionRule = 'Forbid unhedged drawdowns; enforce strictly bounded conditional variance.';
    } else if (node.id.includes('mamba') || node.id.includes('liquid')) {
      architecture = 'Liquid Time-Constant State-Space (SSM)';
      defaultOb = 0.89;
      defaultAtr = 0.85;
      defaultYield = 0.65;
      defaultTick = 0.97;
      defaultTrend = 0.78;
      defaultSpread = 0.91;
      latency = 0.9;
      keyFeature = 'Continuous-Time Microsecond Tick Differential Equations';
      decisionRule = 'Trigger sub-millisecond execution when tick acceleration surpasses 2.4σ.';
    } else {
      architecture = 'Multi-Head Attention Transformer (LLM Quant)';
      defaultOb = 0.85;
      defaultAtr = 0.89;
      defaultYield = 0.84;
      defaultTick = 0.81;
      defaultTrend = 0.85;
      defaultSpread = 0.84;
      latency = 3.2;
      keyFeature = 'Cross-Asset Contextual Sentiment & Macro Covariance';
      decisionRule = 'Synthesize multi-modal news, order depth, and technical ATR envelopes.';
    }
  } else if (node.category === 'hedge_fund_director') {
    if (node.id.includes('simons') || node.id.includes('rentech')) {
      architecture = 'Hidden Markov Kernel State Decoupler';
      defaultOb = 0.95;
      defaultAtr = 0.92;
      defaultYield = 0.78;
      defaultTick = 0.94;
      defaultTrend = 0.68;
      defaultSpread = 0.96;
      latency = 0.4;
      keyFeature = 'Non-Stationary Regime Shift Probability Matrix';
      decisionRule = 'Trade purely non-predictive statistical anomalies with high transaction volume.';
    } else if (node.id.includes('dalio') || node.id.includes('bridgewater')) {
      architecture = 'Macroeconomic Regime All-Weather Factor Engine';
      defaultOb = 0.68;
      defaultAtr = 0.82;
      defaultYield = 0.98;
      defaultTick = 0.62;
      defaultTrend = 0.90;
      defaultSpread = 0.72;
      latency = 5.0;
      keyFeature = 'US 10Y Real Yield Discounting & Global Liquidity Cycles';
      decisionRule = 'Scale long gold exposure inversely to US real yields with inflation hedging.';
    } else {
      architecture = 'Directorial Alpha & Capital Allocation Ensemble';
      defaultOb = 0.88;
      defaultAtr = 0.90;
      defaultYield = 0.82;
      defaultTick = 0.88;
      defaultTrend = 0.84;
      defaultSpread = 0.89;
      latency = 1.8;
      keyFeature = 'Proprietary Risk Budgeting & Asymmetric Edge Preservation';
      decisionRule = 'Enforce hard 2.5% daily drawdown kill switch with fractional Kelly sizing.';
    }
  } else if (node.category === 'research_lab') {
    architecture = 'Academic Graph Neural Network & Stochastic Calculus';
    defaultOb = 0.84;
    defaultAtr = 0.91;
    defaultYield = 0.86;
    defaultTick = 0.79;
    defaultTrend = 0.76;
    defaultSpread = 0.85;
    latency = 4.2;
    keyFeature = 'Rough Heston Volatility & Order Flow Microstructure';
    decisionRule = 'Calibrate fractionally integrated Brownian motion for intraday gold mean reversion.';
  } else if (node.category === 'strategy_optimizer') {
    architecture = 'PPO Reinforcement Learning & Evolutionary Policy Mesh';
    defaultOb = 0.92;
    defaultAtr = 0.96;
    defaultYield = 0.85;
    defaultTick = 0.88;
    defaultTrend = 0.84;
    defaultSpread = 0.90;
    latency = 1.4;
    keyFeature = 'Autonomous Scalping Self-Improvement & ATR Adaptation';
    decisionRule = 'Continuously optimize Stop-Loss and Take-Profit bounds to prevent curve-fitting and maximize Sharpe.';
  } else if (node.category === 'multi_account_dispatcher') {
    architecture = 'Distributed Atomic Broker Mesh & Concurrent Order Dispatcher';
    defaultOb = 0.90;
    defaultAtr = 0.88;
    defaultYield = 0.74;
    defaultTick = 0.95;
    defaultTrend = 0.78;
    defaultSpread = 0.97;
    latency = 0.5;
    keyFeature = 'Proportional Equity Sizing & Prop Firm Loss Sentinel';
    decisionRule = 'Broadcast atomic order execution across all connected accounts simultaneously with zero latency.';
  } else {
    // microstructure_engine
    architecture = 'FPGA Sub-Microsecond Level-3 Queue State Machine';
    defaultOb = 0.98;
    defaultAtr = 0.82;
    defaultYield = 0.55;
    defaultTick = 0.99;
    defaultTrend = 0.62;
    defaultSpread = 0.99;
    latency = 0.25;
    keyFeature = 'L2/L3 Limit Order Book Queue Position & Tick Cancel Ratio';
    decisionRule = 'Cancel orders instantly if queue priority degrades or spread widens by 0.3 pips.';
  }

  // Slight deterministic variation per model based on hash
  const jitter1 = ((positiveHash % 17) - 8) / 100;
  const jitter2 = (((positiveHash >> 3) % 17) - 8) / 100;
  const jitter3 = (((positiveHash >> 6) % 17) - 8) / 100;

  const clamp = (val: number) => Math.round(Math.max(0.2, Math.min(0.99, val)) * 100) / 100;

  const inputSensitivity: NeuralFeatureSensitivity = {
    orderBookImbalance: clamp(defaultOb + jitter1),
    atrVolatility: clamp(defaultAtr + jitter2),
    macroYieldCovariance: clamp(defaultYield + jitter3),
    tickVelocity: clamp(defaultTick - jitter1),
    trendMomentum: clamp(defaultTrend - jitter2),
    spreadFriction: clamp(defaultSpread + jitter3),
  };

  // Recommended brackets
  const slOffset = (((positiveHash >> 2) % 7) - 3) * 0.05;
  const tpOffset = (((positiveHash >> 5) % 9) - 4) * 0.05;
  const recSl = Math.round(Math.max(1.1, Math.min(2.2, 1.5 + slOffset)) * 10) / 10;
  const recTp = Math.round(Math.max(2.0, Math.min(3.8, 2.8 + tpOffset)) * 10) / 10;
  const recRisk = Math.round(Math.max(0.5, Math.min(2.0, node.weight >= 0.95 ? 1.0 : 0.8)) * 10) / 10;
  const maxSpread = Math.round(Math.max(1.5, Math.min(2.8, 2.0 - (inputSensitivity.spreadFriction - 0.8) * 0.5)) * 10) / 10;

  return {
    ...node,
    architecture,
    inferenceLatencyMs: Math.round(latency * 10) / 10,
    inputSensitivity,
    keyDecisionFeature: keyFeature,
    decisionRule,
    recommendedSlMultiplier: recSl,
    recommendedTpMultiplier: recTp,
    recommendedRiskPercent: recRisk,
    maxSpreadTolerancePips: maxSpread,
    selected: isSelected,
  };
}

/**
 * Returns full decision profiles for all 100+ models.
 */
export function getAllModelProfiles(): ModelDecisionProfile[] {
  return HUNDRED_PLUS_AI_MODELS.map((node) => getModelDecisionProfile(node, true));
}

/**
 * Computes the aggregated strategy parameters, feature sensitivity radar, and consensus
 * based on whichever subset of the 100+ models the user has selected.
 */
export function calculateAggregatedEnsemble(profiles: ModelDecisionProfile[]): AggregatedEnsembleResult {
  const selectedProfiles = profiles.filter((p) => p.selected);
  const totalCount = profiles.length;
  const selectedCount = selectedProfiles.length;
  const selectedPercentage = totalCount > 0 ? Math.round((selectedCount / totalCount) * 1000) / 10 : 0;

  // Fallback if none selected
  const activeList = selectedCount > 0 ? selectedProfiles : profiles;

  let totalWeight = 0;
  let weightedScore = 0;
  let strongBuy = 0;
  let buy = 0;
  let neutral = 0;

  let sumOb = 0;
  let sumAtr = 0;
  let sumYield = 0;
  let sumTick = 0;
  let sumTrend = 0;
  let sumSpread = 0;

  let sumSl = 0;
  let sumTp = 0;
  let sumRisk = 0;
  let sumSpreadTolerance = 0;
  let sumLatency = 0;

  const archCounts: Record<string, number> = {};

  activeList.forEach((p) => {
    const w = p.weight;
    totalWeight += w;

    if (p.vote === 'STRONG_BUY') {
      strongBuy++;
      weightedScore += w * 100;
    } else if (p.vote === 'BUY') {
      buy++;
      weightedScore += w * 85;
    } else {
      neutral++;
      weightedScore += w * 50;
    }

    sumOb += p.inputSensitivity.orderBookImbalance * w;
    sumAtr += p.inputSensitivity.atrVolatility * w;
    sumYield += p.inputSensitivity.macroYieldCovariance * w;
    sumTick += p.inputSensitivity.tickVelocity * w;
    sumTrend += p.inputSensitivity.trendMomentum * w;
    sumSpread += p.inputSensitivity.spreadFriction * w;

    sumSl += p.recommendedSlMultiplier * w;
    sumTp += p.recommendedTpMultiplier * w;
    sumRisk += p.recommendedRiskPercent * w;
    sumSpreadTolerance += p.maxSpreadTolerancePips * w;
    sumLatency += p.inferenceLatencyMs * w;

    archCounts[p.architecture] = (archCounts[p.architecture] || 0) + 1;
  });

  const divisor = totalWeight > 0 ? totalWeight : 1;
  const consensusScorePercent = Math.round((weightedScore / (totalWeight * 100)) * 1000) / 10;

  let aggregatedVote: 'STRONG_BUY' | 'BUY' | 'NEUTRAL' = 'BUY';
  if (consensusScorePercent >= 90) {
    aggregatedVote = 'STRONG_BUY';
  } else if (consensusScorePercent >= 75) {
    aggregatedVote = 'BUY';
  } else {
    aggregatedVote = 'NEUTRAL';
  }

  const round2 = (num: number) => Math.round(num * 100) / 100;
  const round1 = (num: number) => Math.round(num * 10) / 10;

  const weightedSensitivities: NeuralFeatureSensitivity = {
    orderBookImbalance: round2(sumOb / divisor),
    atrVolatility: round2(sumAtr / divisor),
    macroYieldCovariance: round2(sumYield / divisor),
    tickVelocity: round2(sumTick / divisor),
    trendMomentum: round2(sumTrend / divisor),
    spreadFriction: round2(sumSpread / divisor),
  };

  // Find dominant architecture
  let maxArch = 'Transformer Cross-Attention';
  let maxArchCount = 0;
  Object.entries(archCounts).forEach(([arch, cnt]) => {
    if (cnt > maxArchCount) {
      maxArchCount = cnt;
      maxArch = arch;
    }
  });

  const getLevel = (val: number): 'Hyper-Sensitive' | 'High' | 'Moderate' | 'Secondary' => {
    if (val >= 0.90) return 'Hyper-Sensitive';
    if (val >= 0.80) return 'High';
    if (val >= 0.70) return 'Moderate';
    return 'Secondary';
  };

  const featureImportanceRanking = [
    {
      featureName: 'Order Book Depth & L2 Imbalance',
      key: 'orderBookImbalance' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.orderBookImbalance,
      description: 'Sensitivity to tick queue changes and bid/ask volume imbalance at best prices.',
      level: getLevel(weightedSensitivities.orderBookImbalance),
    },
    {
      featureName: 'ATR Volatility Envelope & Brackets',
      key: 'atrVolatility' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.atrVolatility,
      description: 'Dynamic adaptation to candle true range expansion and volatility regime shifts.',
      level: getLevel(weightedSensitivities.atrVolatility),
    },
    {
      featureName: 'Broker Micro-Spread & Friction Drag',
      key: 'spreadFriction' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.spreadFriction,
      description: 'Threshold enforcement preventing order dispatch when spreads exceed institutional bounds.',
      level: getLevel(weightedSensitivities.spreadFriction),
    },
    {
      featureName: 'Tick Velocity & Arrival Rate',
      key: 'tickVelocity' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.tickVelocity,
      description: 'Real-time acceleration of incoming quotes per second indicating aggressive orders.',
      level: getLevel(weightedSensitivities.tickVelocity),
    },
    {
      featureName: 'Macro Yield & DXY Covariance',
      key: 'macroYieldCovariance' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.macroYieldCovariance,
      description: 'Inverse co-movement tracking with US 10Y real yields and the US Dollar Index.',
      level: getLevel(weightedSensitivities.macroYieldCovariance),
    },
    {
      featureName: 'Multi-Timeframe Trend Persistence',
      key: 'trendMomentum' as keyof NeuralFeatureSensitivity,
      sensitivityScore: weightedSensitivities.trendMomentum,
      description: 'Confirmation that M1 scalping trades align with higher-timeframe order flow.',
      level: getLevel(weightedSensitivities.trendMomentum),
    },
  ].sort((a, b) => b.sensitivityScore - a.sensitivityScore);

  const decisionSummary = `Aggregated consensus from ${selectedCount} active models yields ${consensusScorePercent}% directional alignment with top sensitivity on ${featureImportanceRanking[0].featureName} (${Math.round(featureImportanceRanking[0].sensitivityScore * 100)}%). Recommended execution parameters: ATR SL ${round1(sumSl / divisor)}x, ATR TP ${round1(sumTp / divisor)}x.`;

  return {
    selectedCount,
    totalCount,
    selectedPercentage,
    aggregatedVote,
    consensusScorePercent,
    weightedSensitivities,
    recommendedParameters: {
      atrSlMultiplier: round1(sumSl / divisor),
      atrTpMultiplier: round1(sumTp / divisor),
      riskPercent: round1(sumRisk / divisor),
      spreadPips: round1(sumSpreadTolerance / divisor),
    },
    dominantArchitecture: maxArch,
    avgInferenceLatencyMs: round1(sumLatency / divisor),
    decisionSummary,
    featureImportanceRanking,
  };
}
