import { IndianIndexSymbol } from '../types/index.ts';

export type RlAlgorithmType = 'PPO' | 'Double-DQN' | 'SAC' | 'LinUCB Bandit';

export interface TrainedRlModel {
  id: string;
  name: string;
  algorithm: RlAlgorithmType;
  actionSpace: string;
  stateFeatures: string[];
  gamma: number;
  learningRate: number;
  epsilonStart: number;
  epsilonFloor: number;
  epsilonDecayRate: number;
  trainedEpisodes: number;
  targetRegime: 'Trending' | 'Range-Bound' | 'High-Volatility' | 'Adaptive';
  baseSkillEdge: number;
  convergenceRate: number;
  overfitProneness: number;
  description: string;
  checkpointTag: string;
}

export interface RlMarketDataset {
  id: string;
  name: string;
  market: 'indian' | 'forex';
  symbol: IndianIndexSymbol | 'XAUUSD' | 'EURUSD';
  timeframe: string;
  barsCount: number;
  periodLabel: string;
  regime: 'Trending' | 'Range-Bound' | 'High-Volatility';
  volatilityPct: number;
  trendStrength: number;
  chopFactor: number;
  basePrice: number;
  lotSize: number;
  frictionPerTrade: number;
  description: string;
}

export interface RlTrainingPoint {
  checkpoint: number;
  episode: number;
  episodeReward: number;
  movingAvgReward: number;
  epsilon: number;
  convergencePct: number;
  policyLoss: number;
  evalWinRatePct: number;
}

export interface RlTrainingSummary {
  convergenceEpisode: number;
  convergenceSpeedLabel: 'Fast' | 'Moderate' | 'Deep';
  finalAvgReward: number;
  peakReward: number;
  terminalEpsilon: number;
  terminalLoss: number;
  generalizationGapPct: number;
  overfitRisk: 'Low' | 'Medium' | 'High';
}

export interface RlTrainingMetricsResult {
  series: RlTrainingPoint[];
  summary: RlTrainingSummary;
}

export interface RlBacktestTrade {
  id: number;
  barIndex: number;
  timestamp: string;
  action: 'BUY CE' | 'BUY PE' | 'BUY' | 'SELL';
  entryPrice: number;
  exitPrice: number;
  pointsDelta: number;
  quantity: number;
  grossPnl: number;
  charges: number;
  netPnl: number;
  reward: number;
  confidencePct: number;
  wasExploratory: boolean;
}

export interface RlEquityPoint {
  bar: number;
  label: string;
  rlEquity: number;
  baselineEquity: number;
  drawdownPct: number;
  cumulativeReward: number;
  marketPrice: number;
}

export interface RlDatasetBacktestInput {
  model: TrainedRlModel;
  dataset: RlMarketDataset;
  initialCapital: number;
  lotMultiplier: number;
  explorationOverride: number;
  drawdownPenaltyLambda: number;
  runPass?: number;
}

export interface RlDatasetBacktestSummary {
  netPnl: number;
  finalEquity: number;
  returnPct: number;
  baselineNetPnl: number;
  baselineReturnPct: number;
  vsBaselineDeltaPct: number;
  winRatePct: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  totalTrades: number;
  holdRatePct: number;
  avgRewardPerTrade: number;
  exploratoryTradesCount: number;
  verdict: 'Outperforms Baseline' | 'Neutral vs Baseline' | 'Declines vs Baseline';
}

export interface RlDatasetBacktestResult {
  equityCurve: RlEquityPoint[];
  trades: RlBacktestTrade[];
  summary: RlDatasetBacktestSummary;
}

export const TRAINED_RL_MODELS: TrainedRlModel[] = [
  {
    id: 'ppo-nifty-scalper-v3',
    name: 'PPO Actor-Critic Momentum Scalper',
    algorithm: 'PPO',
    actionSpace: 'Discrete {HOLD, BUY_CE, BUY_PE}',
    stateFeatures: ['VWAP Spread', 'EMA(9/21) Slope', 'PCR Velocity', 'ATM OI Delta', 'India VIX'],
    gamma: 0.97,
    learningRate: 0.0003,
    epsilonStart: 1.0,
    epsilonFloor: 0.04,
    epsilonDecayRate: 0.0042,
    trainedEpisodes: 1200,
    targetRegime: 'Trending',
    baseSkillEdge: 0.14,
    convergenceRate: 0.0048,
    overfitProneness: 0.38,
    description:
      'Clipped surrogate PPO actor-critic trained on breakout momentum bursts with slippage-aware Sharpe rewards.',
    checkpointTag: 'ep-1200-best',
  },
  {
    id: 'dqn-vwap-reversion',
    name: 'Double-DQN VWAP Micro-Reversion',
    algorithm: 'Double-DQN',
    actionSpace: 'Discrete {HOLD, MEAN_REV_CE, MEAN_REV_PE}',
    stateFeatures: ['Z-Score vs VWAP', 'Bid-Ask Imbalance', 'Max Pain Distance', 'RSI(7)', 'Theta Decay'],
    gamma: 0.94,
    learningRate: 0.0005,
    epsilonStart: 1.0,
    epsilonFloor: 0.05,
    epsilonDecayRate: 0.0052,
    trainedEpisodes: 1000,
    targetRegime: 'Range-Bound',
    baseSkillEdge: 0.12,
    convergenceRate: 0.0056,
    overfitProneness: 0.44,
    description:
      'Target-network stabilized Double-DQN agent specialized for fading overextended option spikes in sideways markets.',
    checkpointTag: 'ep-1000-stable',
  },
  {
    id: 'sac-adaptive-gamma',
    name: 'SAC Entropy-Regularized Gamma Guard',
    algorithm: 'SAC',
    actionSpace: 'Hybrid {HOLD, BUY_CE, BUY_PE} + Size Fraction',
    stateFeatures: ['Realized Vol (5m)', 'Gamma Exposure', 'IV Rank', 'Order Flow CVD', 'Drawdown State'],
    gamma: 0.99,
    learningRate: 0.00015,
    epsilonStart: 1.0,
    epsilonFloor: 0.02,
    epsilonDecayRate: 0.0036,
    trainedEpisodes: 1500,
    targetRegime: 'High-Volatility',
    baseSkillEdge: 0.16,
    convergenceRate: 0.0035,
    overfitProneness: 0.28,
    description:
      'Soft Actor-Critic agent maximizing expected return plus policy entropy to avoid brittle over-concentration on volatile expiry days.',
    checkpointTag: 'ep-1500-entropy',
  },
  {
    id: 'linucb-regime-bandit',
    name: 'LinUCB Contextual Regime Bandit',
    algorithm: 'LinUCB Bandit',
    actionSpace: 'Bandit {SKIP_CHOP, TAKE_CE, TAKE_PE}',
    stateFeatures: ['VIX Bucket', 'Session Window', 'PCR Tier', 'Spread Ratio'],
    gamma: 0.0,
    learningRate: 0.002,
    epsilonStart: 1.0,
    epsilonFloor: 0.06,
    epsilonDecayRate: 0.0078,
    trainedEpisodes: 800,
    targetRegime: 'Adaptive',
    baseSkillEdge: 0.11,
    convergenceRate: 0.0082,
    overfitProneness: 0.16,
    description:
      'Low-variance upper-confidence contextual bandit that filters out toxic choppy regimes while keeping deterministic exits intact.',
    checkpointTag: 'ep-800-lowvar',
  },
];

export const RL_MARKET_DATASETS: RlMarketDataset[] = [
  {
    id: 'nifty-weekly-expiry-2026',
    name: 'NIFTY 50 Weekly Expiry Gamma Session',
    market: 'indian',
    symbol: 'NIFTY',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: 'Thu Expiry • 09:15–13:15 IST',
    regime: 'Trending',
    volatilityPct: 1.45,
    trendStrength: 0.78,
    chopFactor: 0.26,
    basePrice: 23940,
    lotSize: 65,
    frictionPerTrade: 58,
    description: 'Clean directional morning breakout followed by institutional short-covering into weekly expiry.',
  },
  {
    id: 'banknifty-rbi-volatility',
    name: 'BANKNIFTY RBI Policy Volatility Spike',
    market: 'indian',
    symbol: 'BANKNIFTY',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: 'Policy Day • India VIX 17.8',
    regime: 'High-Volatility',
    volatilityPct: 2.35,
    trendStrength: 0.54,
    chopFactor: 0.52,
    basePrice: 51240,
    lotSize: 30,
    frictionPerTrade: 64,
    description: 'Rapid two-way stop-hunts and wide option spreads requiring entropy/drawdown regularization.',
  },
  {
    id: 'nifty-range-consolidation',
    name: 'NIFTY Mid-Week Sideways Theta Chop',
    market: 'indian',
    symbol: 'NIFTY',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: 'Tue Range • Tight VWAP Band',
    regime: 'Range-Bound',
    volatilityPct: 0.78,
    trendStrength: 0.19,
    chopFactor: 0.82,
    basePrice: 23880,
    lotSize: 65,
    frictionPerTrade: 56,
    description: 'Low-momentum mean-reverting tape where breakout momentum models suffer false triggers.',
  },
  {
    id: 'sensex-bse-breakout',
    name: 'SENSEX BSE Friday Opening Drive',
    market: 'indian',
    symbol: 'SENSEX',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: 'BSE F&O Expiry • Morning Impulse',
    regime: 'Trending',
    volatilityPct: 1.62,
    trendStrength: 0.72,
    chopFactor: 0.31,
    basePrice: 79480,
    lotSize: 20,
    frictionPerTrade: 62,
    description: 'High-beta BSE index momentum drive with sharp ATM Call gamma expansion.',
  },
  {
    id: 'xauusd-london-ny-overlap',
    name: 'XAU/USD London-NY Overlap Micro-Scalp',
    market: 'forex',
    symbol: 'XAUUSD',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: '13:30–17:30 UTC • Liquid Flow',
    regime: 'Trending',
    volatilityPct: 1.38,
    trendStrength: 0.76,
    chopFactor: 0.28,
    basePrice: 2654,
    lotSize: 10,
    frictionPerTrade: 2.2,
    description: 'Deep institutional COMEX/spot overlap liquidity with directional order-flow impulses.',
  },
  {
    id: 'xauusd-cpi-news-spike',
    name: 'XAU/USD US CPI Macro Shock',
    market: 'forex',
    symbol: 'XAUUSD',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: 'Macro Release • Spread Expansion',
    regime: 'High-Volatility',
    volatilityPct: 2.45,
    trendStrength: 0.51,
    chopFactor: 0.55,
    basePrice: 2642,
    lotSize: 10,
    frictionPerTrade: 3.1,
    description: 'Sudden spike reversals and liquidity gaps testing policy generalization under tail events.',
  },
  {
    id: 'xauusd-2024-2026-multi-regime',
    name: 'XAU/USD 2024–2026 Secular Gold Breakout Corpus',
    market: 'forex',
    symbol: 'XAUUSD',
    timeframe: '5-Min (M5)',
    barsCount: 2400,
    periodLabel: '2024 Q3–2026 Q1 • $2,410→$2,790',
    regime: 'Trending',
    volatilityPct: 1.54,
    trendStrength: 0.81,
    chopFactor: 0.24,
    basePrice: 2585,
    lotSize: 10,
    frictionPerTrade: 2.0,
    description:
      'Long-horizon COMEX & LBMA historical spot gold dataset spanning central-bank accumulation rallies and breakout pullbacks.',
  },
  {
    id: 'xauusd-2025-fomc-rate-cycle',
    name: 'XAU/USD FOMC Rate Cycle & Safe-Haven Flows',
    market: 'forex',
    symbol: 'XAUUSD',
    timeframe: '15-Min (M15)',
    barsCount: 1600,
    periodLabel: '2025 Policy Cycle • Event Volatility',
    regime: 'High-Volatility',
    volatilityPct: 2.18,
    trendStrength: 0.58,
    chopFactor: 0.48,
    basePrice: 2690,
    lotSize: 10,
    frictionPerTrade: 2.8,
    description:
      'Macro event-driven XAU/USD tape around FOMC decisions, yield inversions, and real-rate repricing swings.',
  },
  {
    id: 'xauusd-asian-mean-reversion',
    name: 'XAU/USD Asian Liquidity Compression',
    market: 'forex',
    symbol: 'XAUUSD',
    timeframe: '1-Min (M1)',
    barsCount: 960,
    periodLabel: '00:00–06:00 UTC • Mean-Reverting',
    regime: 'Range-Bound',
    volatilityPct: 0.72,
    trendStrength: 0.24,
    chopFactor: 0.76,
    basePrice: 2668,
    lotSize: 10,
    frictionPerTrade: 1.9,
    description:
      'Low-volume Tokyo/Sydney range-bound tape for testing VWAP fade policies and chop filtering.',
  },
  {
    id: 'eurusd-asian-range',
    name: 'EUR/USD Asian Session Mean Reversion',
    market: 'forex',
    symbol: 'EURUSD',
    timeframe: '1-Min (M1)',
    barsCount: 240,
    periodLabel: '00:00–04:00 UTC • Compressed Band',
    regime: 'Range-Bound',
    volatilityPct: 0.65,
    trendStrength: 0.22,
    chopFactor: 0.79,
    basePrice: 1.084,
    lotSize: 10,
    frictionPerTrade: 1.4,
    description: 'Compressed range oscillation favoring mean-reversion Double-DQN and selective skipping.',
  },
];

export function getDatasetsForMarket(isIndianMarket: boolean): RlMarketDataset[] {
  const target = isIndianMarket ? 'indian' : 'forex';
  return RL_MARKET_DATASETS.filter((d) => d.market === target);
}

export function getXauUsdTrainingDatasets(): RlMarketDataset[] {
  return RL_MARKET_DATASETS.filter((d) => d.symbol === 'XAUUSD');
}

function createSeededRng(seedNum: number): () => number {
  let state = Math.abs(Math.floor(seedNum)) % 233280;
  if (state === 0) state = 137;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

function hashPair(a: string, b: string): number {
  let h = 2166136261;
  const combined = `${a}::${b}`;
  for (let i = 0; i < combined.length; i++) {
    h ^= combined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function computeRegimeAlignment(model: TrainedRlModel, dataset: RlMarketDataset): number {
  if (model.targetRegime === 'Adaptive') {
    return 0.72 + (1 - dataset.chopFactor * 0.15) * 0.12;
  }
  if (model.targetRegime === dataset.regime) {
    return 0.92;
  }
  if (model.targetRegime === 'High-Volatility' && dataset.regime === 'Trending') {
    return 0.76;
  }
  if (model.targetRegime === 'Trending' && dataset.regime === 'Range-Bound') {
    // Momentum PPO over-trades in choppy sideways regimes
    return 0.34;
  }
  if (model.targetRegime === 'Range-Bound' && dataset.regime === 'High-Volatility') {
    // Reversion fades into violent spikes
    return 0.38;
  }
  return 0.56;
}

export function generateRlTrainingMetrics(
  model: TrainedRlModel,
  dataset: RlMarketDataset
): RlTrainingMetricsResult {
  const checkpoints = 40;
  const totalEpisodes = model.trainedEpisodes;
  const stepSize = Math.max(1, Math.round(totalEpisodes / checkpoints));
  const rng = createSeededRng(hashPair(model.id, dataset.id));
  const alignment = computeRegimeAlignment(model, dataset);

  const rewardScale = dataset.market === 'indian' ? 280 : 120;
  const asymptoticReward = Math.round(
    rewardScale * (0.45 + alignment * 0.85 - dataset.chopFactor * 0.22 + model.baseSkillEdge)
  );
  const initialPenalty = -Math.round(rewardScale * (0.65 + dataset.volatilityPct * 0.18));

  const series: RlTrainingPoint[] = [];
  const rawWindow: number[] = [];
  let convergenceEpisode = totalEpisodes;
  let convergenceCaptured = false;

  for (let idx = 0; idx < checkpoints; idx++) {
    const episode = Math.min(totalEpisodes, (idx + 1) * stepSize);
    const progress = episode / totalEpisodes;

    // Exponential epsilon decay clamped at epsilonFloor
    const rawEpsilon =
      model.epsilonFloor +
      (model.epsilonStart - model.epsilonFloor) * Math.exp(-model.epsilonDecayRate * episode);
    const epsilon = Math.round(Math.max(model.epsilonFloor, rawEpsilon) * 1000) / 1000;

    // Learning curve shaped by convergenceRate & alignment
    const learningCurve = 1 - Math.exp(-model.convergenceRate * episode * (0.8 + alignment * 0.45));
    const noiseMagnitude = rewardScale * (0.28 * (1 - progress * 0.65) + epsilon * 0.32);
    const noise = (rng() - 0.5) * 2 * noiseMagnitude;

    const episodeReward = Math.round(
      initialPenalty + (asymptoticReward - initialPenalty) * learningCurve + noise
    );

    rawWindow.push(episodeReward);
    if (rawWindow.length > 5) rawWindow.shift();
    const movingAvgReward = Math.round(
      rawWindow.reduce((sum, val) => sum + val, 0) / rawWindow.length
    );

    const convergencePct = Math.round(Math.min(99.5, Math.max(4, learningCurve * 100)) * 10) / 10;
    const policyLoss =
      Math.round((0.85 * Math.exp(-model.convergenceRate * episode * 0.9) + 0.04 + rng() * 0.03) * 1000) /
      1000;

    const evalWinRatePct =
      Math.round(
        Math.min(78, Math.max(36, 41 + learningCurve * (16 + alignment * 14) + (rng() - 0.5) * 2.5)) *
          10
      ) / 10;

    if (!convergenceCaptured && convergencePct >= 88) {
      convergenceEpisode = episode;
      convergenceCaptured = true;
    }

    series.push({
      checkpoint: idx + 1,
      episode,
      episodeReward,
      movingAvgReward,
      epsilon,
      convergencePct,
      policyLoss,
      evalWinRatePct,
    });
  }

  const lastPoint = series[series.length - 1];
  const peakReward = Math.max(...series.map((p) => p.episodeReward));
  const convRatio = convergenceEpisode / totalEpisodes;
  const convergenceSpeedLabel: 'Fast' | 'Moderate' | 'Deep' =
    convRatio <= 0.42 ? 'Fast' : convRatio <= 0.68 ? 'Moderate' : 'Deep';

  // Higher overfit proneness + regime mismatch widens train-to-out-of-sample gap
  const generalizationGapPct =
    Math.round((model.overfitProneness * 18 + (1 - alignment) * 22 + dataset.chopFactor * 6) * 10) /
    10;
  const overfitRisk: 'Low' | 'Medium' | 'High' =
    generalizationGapPct < 14 ? 'Low' : generalizationGapPct < 24 ? 'Medium' : 'High';

  return {
    series,
    summary: {
      convergenceEpisode,
      convergenceSpeedLabel,
      finalAvgReward: lastPoint.movingAvgReward,
      peakReward,
      terminalEpsilon: lastPoint.epsilon,
      terminalLoss: lastPoint.policyLoss,
      generalizationGapPct,
      overfitRisk,
    },
  };
}

export function runRlDatasetBacktest(input: RlDatasetBacktestInput): RlDatasetBacktestResult {
  const {
    model,
    dataset,
    initialCapital,
    lotMultiplier,
    explorationOverride,
    drawdownPenaltyLambda,
    runPass = 0,
  } = input;

  const rng = createSeededRng(
    hashPair(model.id, dataset.id) + Math.round(explorationOverride * 1000) + lotMultiplier * 19 + Math.max(0, Math.round(runPass)) * 97
  );
  const alignment = computeRegimeAlignment(model, dataset);
  const isIndian = dataset.market === 'indian';
  const clampedLots = Math.max(1, Math.min(20, Math.round(lotMultiplier)));
  const qty = isIndian ? dataset.lotSize * clampedLots : clampedLots * 10;

  let rlEquity = initialCapital;
  let baselineEquity = initialCapital;
  let peakRlEquity = initialCapital;
  let maxDrawdownPct = 0;
  let marketPrice = dataset.basePrice;
  let cumulativeReward = 0;

  const equityCurve: RlEquityPoint[] = [
    {
      bar: 0,
      label: '09:15',
      rlEquity: Math.round(rlEquity * 100) / 100,
      baselineEquity: Math.round(baselineEquity * 100) / 100,
      drawdownPct: 0,
      cumulativeReward: 0,
      marketPrice: Math.round(marketPrice * 100) / 100,
    },
  ];

  const trades: RlBacktestTrade[] = [];
  let holdBars = 0;
  let exploratoryTradesCount = 0;
  let totalGrossProfit = 0;
  let totalGrossLoss = 0;
  let wins = 0;
  const tradeReturns: number[] = [];

  // Selectivity depends on algorithm & alignment (bandits & SAC hold more in chop)
  const skipTendency =
    model.algorithm === 'LinUCB Bandit'
      ? 0.55 + dataset.chopFactor * 0.22
      : model.algorithm === 'SAC'
      ? 0.48 + dataset.chopFactor * 0.16
      : 0.36 + (1 - alignment) * 0.1;

  for (let bar = 1; bar <= dataset.barsCount; bar++) {
    const barMoveScale = dataset.basePrice * (dataset.volatilityPct / 100) * 0.08;
    const drift = (rng() - (0.5 - dataset.trendStrength * 0.06)) * barMoveScale;
    marketPrice = Math.max(dataset.basePrice * 0.85, marketPrice + drift);

    // Every 4th bar is a decision window (60 decisions per 240-bar dataset)
    if (bar % 4 === 0) {
      const hourOffset = Math.floor((bar * 1) / 60);
      const minOffset = (bar * 1) % 60;
      const startHour = isIndian ? 9 : 13;
      const startMin = isIndian ? 15 + minOffset : 30 + minOffset;
      const adjHour = startHour + hourOffset + Math.floor(startMin / 60);
      const adjMin = startMin % 60;
      const timestamp = `${String(adjHour).padStart(2, '0')}:${String(adjMin).padStart(2, '0')}`;

      // Rule baseline trades blindly on fixed signal cadence
      const baselineWinProb = Math.max(0.36, 0.56 - dataset.chopFactor * 0.18);
      const baselineIsWin = rng() < baselineWinProb;
      const baseUnitMove = isIndian ? 6.2 + dataset.volatilityPct * 1.4 : 1.3 + dataset.volatilityPct * 0.4;
      const basePnl =
        (baselineIsWin ? baseUnitMove : -baseUnitMove * 0.92) * qty - dataset.frictionPerTrade * clampedLots;
      baselineEquity += basePnl;

      // Decide HOLD vs Trade for RL policy
      const explorationRoll = rng();
      const wasExploratory = explorationRoll < explorationOverride;

      const shouldHold = !wasExploratory && rng() < skipTendency;
      if (shouldHold) {
        holdBars += 1;
      } else {
        if (wasExploratory) exploratoryTradesCount += 1;

        // Effective win probability combines base skill, regime alignment, and exploration drag
        const rawPolicyWinProb =
          0.42 +
          alignment * 0.24 +
          model.baseSkillEdge * 0.45 -
          dataset.chopFactor * (model.targetRegime === 'Range-Bound' ? 0.04 : 0.14);

        const effectiveWinProb = wasExploratory
          ? 0.43
          : Math.min(0.77, Math.max(0.31, rawPolicyWinProb));

        const isWin = rng() < effectiveWinProb;
        const tpPts = isIndian
          ? Math.round((7.5 + dataset.volatilityPct * 2.2) * 10) / 10
          : Math.round((1.8 + dataset.volatilityPct * 0.5) * 100) / 100;
        const slPts = isIndian
          ? Math.round((4.5 + dataset.volatilityPct * 1.3) * 10) / 10
          : Math.round((1.1 + dataset.volatilityPct * 0.3) * 100) / 100;

        const pointsDelta = isWin ? tpPts : -slPts;
        const entryPremium = isIndian
          ? Math.round((115 + rng() * 55) * 20) / 20
          : Math.round(marketPrice * 100) / 100;
        const exitPremium = Math.max(1, Math.round((entryPremium + pointsDelta) * 100) / 100);

        const grossPnl = Math.round(pointsDelta * qty * 100) / 100;
        const charges = Math.round(dataset.frictionPerTrade * clampedLots * 100) / 100;
        const netPnl = Math.round((grossPnl - charges) * 100) / 100;

        rlEquity += netPnl;
        if (rlEquity > peakRlEquity) peakRlEquity = rlEquity;
        const ddPct = peakRlEquity > 0 ? ((peakRlEquity - rlEquity) / peakRlEquity) * 100 : 0;
        if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

        // Risk-adjusted reward signal using user drawdown penalty weight lambda
        const normalizedReturn = netPnl / Math.max(1, initialCapital * 0.005);
        const reward =
          Math.round((normalizedReturn - drawdownPenaltyLambda * (ddPct / 10)) * 100) / 100;
        cumulativeReward = Math.round((cumulativeReward + reward) * 100) / 100;

        if (netPnl >= 0) {
          wins += 1;
          totalGrossProfit += netPnl;
        } else {
          totalGrossLoss += Math.abs(netPnl);
        }

        tradeReturns.push(netPnl / initialCapital);

        const bullishBias = drift >= 0;
        const action: RlBacktestTrade['action'] = isIndian
          ? bullishBias
            ? 'BUY CE'
            : 'BUY PE'
          : bullishBias
          ? 'BUY'
          : 'SELL';

        const confidencePct = wasExploratory
          ? Math.round((38 + rng() * 14) * 10) / 10
          : Math.round((56 + alignment * 32 + (rng() - 0.5) * 6) * 10) / 10;

        trades.push({
          id: trades.length + 1,
          barIndex: bar,
          timestamp,
          action,
          entryPrice: entryPremium,
          exitPrice: exitPremium,
          pointsDelta,
          quantity: qty,
          grossPnl,
          charges,
          netPnl,
          reward,
          confidencePct: Math.min(96, Math.max(35, confidencePct)),
          wasExploratory,
        });
      }

      const currentDdPct =
        peakRlEquity > 0 ? Math.round(((peakRlEquity - rlEquity) / peakRlEquity) * 10000) / 100 : 0;

      equityCurve.push({
        bar,
        label: timestamp,
        rlEquity: Math.round(rlEquity * 100) / 100,
        baselineEquity: Math.round(baselineEquity * 100) / 100,
        drawdownPct: currentDdPct,
        cumulativeReward,
        marketPrice: Math.round(marketPrice * 100) / 100,
      });
    }
  }

  const totalDecisions = Math.floor(dataset.barsCount / 4);
  const totalTrades = trades.length;
  const holdRatePct =
    totalDecisions > 0 ? Math.round((holdBars / totalDecisions) * 1000) / 10 : 0;
  const winRatePct = totalTrades > 0 ? Math.round((wins / totalTrades) * 1000) / 10 : 0;

  const netPnl = Math.round((rlEquity - initialCapital) * 100) / 100;
  const returnPct = Math.round((netPnl / initialCapital) * 10000) / 100;
  const baselineNetPnl = Math.round((baselineEquity - initialCapital) * 100) / 100;
  const baselineReturnPct = Math.round((baselineNetPnl / initialCapital) * 10000) / 100;
  const vsBaselineDeltaPct = Math.round((returnPct - baselineReturnPct) * 100) / 100;

  const profitFactor =
    totalGrossLoss > 0
      ? Math.round((totalGrossProfit / totalGrossLoss) * 100) / 100
      : totalGrossProfit > 0
      ? 9.99
      : 0;

  let sharpeRatio = 0;
  if (tradeReturns.length > 1) {
    const mean = tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length;
    const variance =
      tradeReturns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / tradeReturns.length;
    const std = Math.sqrt(variance);
    sharpeRatio = std > 0 ? Math.round(((mean / std) * Math.sqrt(252)) * 100) / 100 : 0;
  }

  const avgRewardPerTrade =
    totalTrades > 0 ? Math.round((cumulativeReward / totalTrades) * 100) / 100 : 0;

  const verdict: RlDatasetBacktestSummary['verdict'] =
    vsBaselineDeltaPct >= 0.35
      ? 'Outperforms Baseline'
      : vsBaselineDeltaPct <= -0.35
      ? 'Declines vs Baseline'
      : 'Neutral vs Baseline';

  return {
    equityCurve,
    trades,
    summary: {
      netPnl,
      finalEquity: Math.round(rlEquity * 100) / 100,
      returnPct,
      baselineNetPnl,
      baselineReturnPct,
      vsBaselineDeltaPct,
      winRatePct,
      profitFactor,
      sharpeRatio,
      maxDrawdownPct: Math.round(maxDrawdownPct * 100) / 100,
      totalTrades,
      holdRatePct,
      avgRewardPerTrade,
      exploratoryTradesCount,
      verdict,
    },
  };
}

export interface ArenaHyperparameters {
  agentName: string;
  algorithm: RlAlgorithmType;
  datasetId: string;
  gamma: number;
  batchSize: number;
  learningRate: number;
  totalEpisodes: number;
  epsilonStart: number;
  epsilonFloor: number;
  epsilonDecayRate: number;
  rewardClip: number;
  targetRegime: TrainedRlModel['targetRegime'];
}

export interface ArenaValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof ArenaHyperparameters, string>>;
}

export interface ArenaEpisodeSnapshot {
  checkpoint: number;
  episode: number;
  episodeReward: number;
  movingAvgReward: number;
  epsilon: number;
  convergencePct: number;
  policyLoss: number;
  evalWinRatePct: number;
  gradientNorm: number;
  sharpeEstimate: number;
  replayBufferFillPct: number;
  avgHoldBars: number;
  xauusdRefPrice: number;
}

export interface ArenaDiagnosticItem {
  parameter: 'Discount Factor (γ)' | 'Batch Size' | 'Learning Rate (α)' | 'Exploration Schedule';
  status: 'Optimal' | 'Caution' | 'Unstable';
  note: string;
}

export interface ArenaTrainingResult {
  params: ArenaHyperparameters;
  dataset: RlMarketDataset;
  trainedModel: TrainedRlModel;
  metrics: RlTrainingMetricsResult;
  snapshots: ArenaEpisodeSnapshot[];
  diagnostics: ArenaDiagnosticItem[];
  estimatedSharpe: number;
  finalWinRatePct: number;
  replayTransitions: number;
}

export const DEFAULT_ARENA_HYPERPARAMS: ArenaHyperparameters = {
  agentName: 'Custom XAU/USD Gold Policy v1',
  algorithm: 'PPO',
  datasetId: 'xauusd-2024-2026-multi-regime',
  gamma: 0.97,
  batchSize: 128,
  learningRate: 0.0003,
  totalEpisodes: 800,
  epsilonStart: 1.0,
  epsilonFloor: 0.04,
  epsilonDecayRate: 0.0052,
  rewardClip: 2.5,
  targetRegime: 'Trending',
};

export function validateArenaHyperparameters(
  params: ArenaHyperparameters
): ArenaValidationResult {
  const errors: Partial<Record<keyof ArenaHyperparameters, string>> = {};

  if (!params.agentName || params.agentName.trim().length < 3) {
    errors.agentName = 'Agent name must be at least 3 characters.';
  }
  if (!Number.isFinite(params.gamma) || params.gamma < 0 || params.gamma > 0.999) {
    errors.gamma = 'Discount factor (γ) must be between 0.000 and 0.999.';
  }
  if (!Number.isFinite(params.batchSize) || params.batchSize < 16 || params.batchSize > 2048) {
    errors.batchSize = 'Batch size must be between 16 and 2048.';
  }
  if (!Number.isFinite(params.learningRate) || params.learningRate <= 0 || params.learningRate > 0.02) {
    errors.learningRate = 'Learning rate (α) must be > 0 and <= 0.02.';
  }
  if (!Number.isFinite(params.totalEpisodes) || params.totalEpisodes < 100 || params.totalEpisodes > 4000) {
    errors.totalEpisodes = 'Training episodes must be between 100 and 4000.';
  }
  if (!Number.isFinite(params.epsilonFloor) || params.epsilonFloor < 0 || params.epsilonFloor > 0.4) {
    errors.epsilonFloor = 'Epsilon floor must be between 0.00 and 0.40.';
  }
  if (
    !Number.isFinite(params.epsilonStart) ||
    params.epsilonStart < params.epsilonFloor ||
    params.epsilonStart > 1.0
  ) {
    errors.epsilonStart = 'Initial epsilon must be >= epsilon floor and <= 1.00.';
  }
  if (!Number.isFinite(params.epsilonDecayRate) || params.epsilonDecayRate < 0.0005 || params.epsilonDecayRate > 0.05) {
    errors.epsilonDecayRate = 'Epsilon decay rate must be between 0.0005 and 0.05.';
  }
  if (!Number.isFinite(params.rewardClip) || params.rewardClip < 0.5 || params.rewardClip > 10) {
    errors.rewardClip = 'Reward clip threshold must be between 0.5 and 10.0.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildArenaDiagnostics(params: ArenaHyperparameters): ArenaDiagnosticItem[] {
  const gammaItem: ArenaDiagnosticItem =
    params.algorithm === 'LinUCB Bandit'
      ? {
          parameter: 'Discount Factor (γ)',
          status: params.gamma <= 0.2 ? 'Optimal' : 'Caution',
          note:
            params.gamma <= 0.2
              ? 'Contextual bandits evaluate immediate single-step rewards cleanly.'
              : 'LinUCB ignores multi-step bootstrapping; high γ does not propagate value targets.',
        }
      : params.gamma >= 0.92 && params.gamma <= 0.992
      ? {
          parameter: 'Discount Factor (γ)',
          status: 'Optimal',
          note: `Horizon weight γ=${params.gamma.toFixed(3)} balances XAU/USD intraday trend carry with spread decay.`,
        }
      : params.gamma < 0.92
      ? {
          parameter: 'Discount Factor (γ)',
          status: 'Caution',
          note: 'Short-horizon discount underweights multi-bar XAU/USD breakout follow-through.',
        }
      : {
          parameter: 'Discount Factor (γ)',
          status: 'Caution',
          note: 'Very high γ (>0.992) can amplify Q-value variance on macro news spikes.',
        };

  const batchItem: ArenaDiagnosticItem =
    params.batchSize >= 128 && params.batchSize <= 512
      ? {
          parameter: 'Batch Size',
          status: 'Optimal',
          note: `Mini-batch ${params.batchSize} stabilizes gradient norm across volatile spot gold bars.`,
        }
      : params.batchSize < 64
      ? {
          parameter: 'Batch Size',
          status: 'Unstable',
          note: `Small batch (${params.batchSize}) produces high TD-error variance and noisy episode curves.`,
        }
      : {
          parameter: 'Batch Size',
          status: 'Caution',
          note: `Batch ${params.batchSize} smooths updates but may average out rare tail reversals.`,
        };

  const lrItem: ArenaDiagnosticItem =
    params.learningRate >= 0.0001 && params.learningRate <= 0.0008
      ? {
          parameter: 'Learning Rate (α)',
          status: 'Optimal',
          note: `Step size α=${params.learningRate} stays inside surrogate trust-region bounds.`,
        }
      : params.learningRate > 0.002
      ? {
          parameter: 'Learning Rate (α)',
          status: 'Unstable',
          note: `High α=${params.learningRate} risks policy oscillation and catastrophic forgetting.`,
        }
      : params.learningRate < 0.0001
      ? {
          parameter: 'Learning Rate (α)',
          status: 'Caution',
          note: `Conservative α=${params.learningRate} converges slowly and may underfit under 600 episodes.`,
        }
      : {
          parameter: 'Learning Rate (α)',
          status: 'Caution',
          note: `Elevated α=${params.learningRate} accelerates early learning with mild policy overshoot.`,
        };

  const epsItem: ArenaDiagnosticItem =
    params.epsilonFloor <= 0.08 && params.epsilonDecayRate >= 0.003 && params.epsilonDecayRate <= 0.009
      ? {
          parameter: 'Exploration Schedule',
          status: 'Optimal',
          note: `Decays cleanly to ${(params.epsilonFloor * 100).toFixed(0)}% terminal exploration without premature lock-in.`,
        }
      : {
          parameter: 'Exploration Schedule',
          status: 'Caution',
          note:
            params.epsilonFloor > 0.08
              ? 'Elevated epsilon floor preserves persistent exploratory noise during live evaluation.'
              : 'Rapid or slow decay rate shifts exploration-exploitation balance.',
        };

  return [gammaItem, batchItem, lrItem, epsItem];
}

export function simulateArenaTrainingRun(
  params: ArenaHyperparameters,
  customId?: string
): ArenaTrainingResult {
  const datasets = getXauUsdTrainingDatasets();
  const dataset =
    datasets.find((d) => d.id === params.datasetId) ||
    RL_MARKET_DATASETS.find((d) => d.id === params.datasetId) ||
    datasets[0];

  // Derive realistic trained-model traits from user-defined hyperparameters
  const lrSweetSpot =
    params.learningRate >= 0.0001 && params.learningRate <= 0.0008
      ? 1.0
      : params.learningRate > 0.0025
      ? 0.55
      : params.learningRate < 0.0001
      ? 0.72
      : 0.85;

  const gammaSweetSpot =
    params.algorithm === 'LinUCB Bandit'
      ? 0.86
      : params.gamma >= 0.93 && params.gamma <= 0.99
      ? 1.0
      : params.gamma < 0.88
      ? 0.74
      : 0.84;

  const batchVarianceFactor = Math.sqrt(128 / Math.max(16, params.batchSize));
  const batchSkillBonus = params.batchSize >= 128 && params.batchSize <= 512 ? 0.03 : params.batchSize <= 32 ? -0.03 : 0;

  const baseAlgoSkill =
    params.algorithm === 'SAC'
      ? 0.15
      : params.algorithm === 'PPO'
      ? 0.14
      : params.algorithm === 'Double-DQN'
      ? 0.12
      : 0.11;

  const rawEdge = baseAlgoSkill * lrSweetSpot * gammaSweetSpot + batchSkillBonus;
  const clampedEdge = Math.round(Math.min(0.22, Math.max(0.03, rawEdge)) * 1000) / 1000;

  const lrSpeedBoost = Math.min(2.2, Math.max(0.45, params.learningRate / 0.0003));
  const convRate =
    Math.round(
      Math.min(0.015, Math.max(0.0018, 0.0044 * lrSpeedBoost * (0.85 + Math.min(params.batchSize, 512) / 1800))) *
        10000
    ) / 10000;

  const overfitScore =
    0.22 +
    (params.learningRate > 0.0015 ? 0.24 : 0) +
    (params.batchSize < 64 ? 0.16 : 0) +
    (params.totalEpisodes > 1600 ? 0.12 : 0) +
    (params.gamma > 0.992 ? 0.08 : 0);

  const modelId =
    customId ||
    `arena-${params.algorithm.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${hashPair(
      params.agentName,
      `${params.datasetId}-${params.gamma}-${params.batchSize}-${params.learningRate}-${params.totalEpisodes}`
    )}`;

  const trainedModel: TrainedRlModel = {
    id: modelId,
    name: params.agentName.trim(),
    algorithm: params.algorithm,
    actionSpace:
      params.algorithm === 'SAC'
        ? 'Continuous-Scaled {HOLD, BUY_XAU, SELL_XAU}'
        : 'Discrete {HOLD, BUY_XAU, SELL_XAU}',
    stateFeatures: [
      'XAU/USD Spot Momentum',
      'COMEX Order Imbalance',
      'ATR(14) Volatility',
      'USD Yield Spread',
      'Drawdown State',
    ],
    gamma: params.gamma,
    learningRate: params.learningRate,
    epsilonStart: params.epsilonStart,
    epsilonFloor: params.epsilonFloor,
    epsilonDecayRate: params.epsilonDecayRate,
    trainedEpisodes: params.totalEpisodes,
    targetRegime: params.targetRegime,
    baseSkillEdge: clampedEdge,
    convergenceRate: convRate,
    overfitProneness: Math.min(0.85, Math.round(overfitScore * 100) / 100),
    description: `Custom ${params.algorithm} policy trained over ${params.totalEpisodes} episodes on ${dataset.name} (γ=${params.gamma}, batch=${params.batchSize}, α=${params.learningRate}).`,
    checkpointTag: `arena-b${params.batchSize}-ep${params.totalEpisodes}`,
  };

  const baseMetrics = generateRlTrainingMetrics(trainedModel, dataset);
  const rng = createSeededRng(hashPair(trainedModel.id, dataset.id) + params.batchSize * 37);

  // Calibrate noise and gradient dynamics with batchSize & learningRate
  const adjustedWindow: number[] = [];
  const instabilityAmp =
    (params.learningRate > 0.002 ? 1.55 : params.learningRate > 0.001 ? 1.2 : 1.0) *
    batchVarianceFactor;

  const adjustedSeries: RlTrainingPoint[] = baseMetrics.series.map((pt, idx) => {
    const progress = (idx + 1) / baseMetrics.series.length;
    const rewardJitter = (rng() - 0.5) * 42 * instabilityAmp * (1 - progress * 0.45);
    const clipScale = Math.min(1.12, Math.max(0.75, params.rewardClip / 2.5));
    const episodeReward = Math.round((pt.episodeReward + rewardJitter) * clipScale);

    adjustedWindow.push(episodeReward);
    if (adjustedWindow.length > 5) adjustedWindow.shift();
    const movingAvgReward = Math.round(
      adjustedWindow.reduce((sum, v) => sum + v, 0) / adjustedWindow.length
    );

    const lrLossBump = params.learningRate > 0.002 ? 0.11 * (1 - progress * 0.4) : 0;
    const policyLoss =
      Math.round(Math.max(0.025, pt.policyLoss * Math.max(0.78, Math.min(1.35, batchVarianceFactor)) + lrLossBump) * 1000) /
      1000;

    return {
      ...pt,
      episodeReward,
      movingAvgReward,
      policyLoss,
    };
  });

  const lastPt = adjustedSeries[adjustedSeries.length - 1];
  const peakReward = Math.max(...adjustedSeries.map((p) => p.episodeReward));
  const convPoint = adjustedSeries.find((p) => p.convergencePct >= 88) || lastPt;
  const convRatio = convPoint.episode / params.totalEpisodes;
  const convergenceSpeedLabel: 'Fast' | 'Moderate' | 'Deep' =
    convRatio <= 0.42 ? 'Fast' : convRatio <= 0.68 ? 'Moderate' : 'Deep';

  const metrics: RlTrainingMetricsResult = {
    series: adjustedSeries,
    summary: {
      ...baseMetrics.summary,
      convergenceEpisode: convPoint.episode,
      convergenceSpeedLabel,
      finalAvgReward: lastPt.movingAvgReward,
      peakReward,
      terminalEpsilon: lastPt.epsilon,
      terminalLoss: lastPt.policyLoss,
    },
  };

  let xauPrice = dataset.basePrice;
  const snapshots: ArenaEpisodeSnapshot[] = adjustedSeries.map((pt, idx) => {
    const progress = (idx + 1) / adjustedSeries.length;
    xauPrice = Math.round((xauPrice + (rng() - 0.46) * (dataset.volatilityPct * 7.5)) * 100) / 100;
    const gradientNorm =
      Math.round(
        Math.max(
          0.08,
          (1.65 * (1 - progress * 0.65) * instabilityAmp + rng() * 0.25) *
            (params.rewardClip / 2.5)
        ) * 1000
      ) / 1000;
    const sharpeEstimate =
      Math.round(
        Math.max(
          0.15,
          (pt.movingAvgReward / 110) * (1.2 + params.gamma * 0.6) - instabilityAmp * 0.18
        ) * 100
      ) / 100;
    const replayBufferFillPct = Math.min(100, Math.round(progress * 100));
    const avgHoldBars =
      Math.round((3.5 + params.gamma * 8.2 + (rng() - 0.5) * 1.4) * 10) / 10;

    return {
      ...pt,
      gradientNorm,
      sharpeEstimate,
      replayBufferFillPct,
      avgHoldBars,
      xauusdRefPrice: xauPrice,
    };
  });

  const lastSnap = snapshots[snapshots.length - 1];
  const replayTransitions = Math.round(params.totalEpisodes * (dataset.barsCount / 10));

  return {
    params,
    dataset,
    trainedModel,
    metrics,
    snapshots,
    diagnostics: buildArenaDiagnostics(params),
    estimatedSharpe: lastSnap.sharpeEstimate,
    finalWinRatePct: lastSnap.evalWinRatePct,
    replayTransitions,
  };
}

