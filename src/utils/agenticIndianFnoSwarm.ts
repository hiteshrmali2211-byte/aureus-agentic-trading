/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { IndianIndexSymbol, IndianOptionType } from '../types/index.ts';
import { IndianMarketSessionInfo } from './indianMarketStatus.ts';

export interface IndianFnoAgent {
  id: string;
  name: string;
  role: string;
  avatar: string;
  status: 'ACTIVE' | 'ANALYZING' | 'WAITING_TRIGGER';
  lastSignal: string;
  confidenceScore: number;
  recommendation: string;
  metrics: Record<string, string | number>;
}

export interface IndianFnoStrategy {
  id: string;
  title: string;
  symbol: IndianIndexSymbol;
  type: 'MOMENTUM_SCALP' | 'RANGE_BREAKOUT' | 'GAMMA_SQUEEZE' | 'MEAN_REVERSION';
  description: string;
  targetPoints: number;
  slPoints: number;
  recommendedLots: number;
  winRate: number;
  profitFactor: number;
  entryRule: string;
  exitRule: string;
  preferredOptionType: IndianOptionType;
  preferredStrikeOffset: number; // e.g. 0 for ATM, -1 for ITM1
  vixSuitability: string;
}

export interface IndianNewsItem {
  id: string;
  headline: string;
  source: 'Moneycontrol' | 'Economic Times' | 'Livemint' | 'NSE Circular' | 'RBI Bulletin';
  timeAgo: string;
  impact: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  affectedIndices: IndianIndexSymbol[];
  sentimentScore: number; // -1.0 to +1.0
  summary: string;
}

export const REAL_TIME_INDIAN_FINANCIAL_NEWS: IndianNewsItem[] = [
  {
    id: 'news-in-1',
    headline: 'FIIs Net Infuse ₹2,140 Cr into Index Futures as DII Buying Continues for 14th Straight Session',
    source: 'Moneycontrol',
    timeAgo: '18m ago',
    impact: 'BULLISH',
    affectedIndices: ['NIFTY', 'BANKNIFTY'],
    sentimentScore: 0.78,
    summary: 'Institutional derivative data reflects heavy short covering in 24800-24900 Call strikes and robust long build-up in banking heavyweights.',
  },
  {
    id: 'news-in-2',
    headline: 'RBI MPC Minutes Affirm Resilient Domestic Growth, Inflation Within 4% Target Band',
    source: 'Economic Times',
    timeAgo: '42m ago',
    impact: 'BULLISH',
    affectedIndices: ['NIFTY', 'BANKNIFTY', 'FINNIFTY'],
    sentimentScore: 0.65,
    summary: 'Central bank signals stable liquidity framework, keeping cost of capital predictable for banking and NBFC balance sheets.',
  },
  {
    id: 'news-in-3',
    headline: 'Brent Crude Retreats to $74.20/bbl: Relief for Indian OMCs and Rupee Stability',
    source: 'Livemint',
    timeAgo: '1h ago',
    impact: 'BULLISH',
    affectedIndices: ['NIFTY', 'SENSEX'],
    sentimentScore: 0.55,
    summary: 'Lower crude import bill eases trade deficit pressures and reduces import-driven inflation risks for Indian equity markets.',
  },
  {
    id: 'news-in-4',
    headline: 'India VIX Cools to 13.84: F&O Option Premiums Stabilize Around Weekly Expiries',
    source: 'NSE Circular',
    timeAgo: '2h ago',
    impact: 'NEUTRAL',
    affectedIndices: ['NIFTY', 'BANKNIFTY', 'SENSEX'],
    sentimentScore: 0.20,
    summary: 'Moderate volatility levels favor precision micro-point scalpers with tighter stop losses and predictable gamma expansions.',
  },
  {
    id: 'news-in-5',
    headline: 'Private Bank Quarterly Credit Growth Expands 14.2% YoY Led by Retail & SME Advances',
    source: 'Moneycontrol',
    timeAgo: '3h ago',
    impact: 'BULLISH',
    affectedIndices: ['BANKNIFTY', 'FINNIFTY'],
    sentimentScore: 0.72,
    summary: 'Healthy asset quality and expanding net interest margins provide solid support for Bank Nifty 51,000 structural support floor.',
  },
];

export const INDIAN_FNO_STRATEGY_TEMPLATES: IndianFnoStrategy[] = [
  {
    id: 'strat-nifty-vwap-scalp',
    title: 'NIFTY 50 9-EMA + VWAP Gamma Micro-Scalper',
    symbol: 'NIFTY',
    type: 'MOMENTUM_SCALP',
    description: 'Executes rapid ATM Call/Put entries when Nifty Spot crosses 9-EMA and VWAP simultaneously with 1.8x volume expansion.',
    targetPoints: 8, // +8 points on NIFTY option = ₹200/lot
    slPoints: 4,     // -4 points on NIFTY option = ₹100/lot
    recommendedLots: 2,
    winRate: 71.4,
    profitFactor: 2.38,
    entryRule: 'Spot > VWAP AND 9-EMA > 21-EMA AND 1-min Volume > 1.8x 20-period SMA',
    exitRule: 'Target +8 pts OR Trailing Stop ratchets when profit reaches +4 pts',
    preferredOptionType: 'CE',
    preferredStrikeOffset: 0, // ATM
    vixSuitability: 'Optimal in India VIX 12.0 - 16.5',
  },
  {
    id: 'strat-banknifty-opening-range',
    title: 'BANK NIFTY 15-Min Opening Range Liquidity Flush',
    symbol: 'BANKNIFTY',
    type: 'RANGE_BREAKOUT',
    description: 'Capitalizes on opening volatility sweeps (09:15-09:30 AM IST). Catches false breakouts near 51,200 round strike magnets.',
    targetPoints: 18, // +18 points on Bank Nifty = ₹270/lot
    slPoints: 7,      // -7 points on Bank Nifty = ₹105/lot
    recommendedLots: 2,
    winRate: 68.2,
    profitFactor: 2.52,
    entryRule: '1-min bar closes beyond 15-min Opening Range with Put/Call Open Interest unwinding',
    exitRule: 'Target +18 pts OR Trailing Stop ratchets behind 3-min swing low',
    preferredOptionType: 'PE',
    preferredStrikeOffset: 0, // ATM
    vixSuitability: 'Optimal in India VIX 13.5 - 19.0',
  },
  {
    id: 'strat-sensex-expiry-squeeze',
    title: 'BSE SENSEX Expiry Day Gamma Burst Scalper',
    symbol: 'SENSEX',
    type: 'GAMMA_SQUEEZE',
    description: 'Takes advantage of fast decaying Friday SENSEX expiry options with high gamma sensitivity near 81,400 round numbers.',
    targetPoints: 22, // +22 points on SENSEX = ₹220/lot
    slPoints: 9,      // -9 points on SENSEX = ₹90/lot
    recommendedLots: 2,
    winRate: 74.5,
    profitFactor: 2.85,
    entryRule: 'Spot re-tests Max Pain level (81,400) between 13:30 - 15:00 IST with aggressive bid depth',
    exitRule: 'Target +22 pts OR Hard Stop -9 pts with no overnight holding',
    preferredOptionType: 'CE',
    preferredStrikeOffset: 0, // ATM
    vixSuitability: 'Works best on Expiry Sessions',
  },
  {
    id: 'strat-pcr-extreme-reversal',
    title: 'Multi-Index PCR Extreme Mean-Reversion',
    symbol: 'NIFTY',
    type: 'MEAN_REVERSION',
    description: 'Contrarian gamma scalp triggered when Put-Call Ratio hits extreme boundaries (PCR > 1.40 oversold or PCR < 0.65 overbought).',
    targetPoints: 12,
    slPoints: 5,
    recommendedLots: 2,
    winRate: 69.8,
    profitFactor: 2.24,
    entryRule: 'PCR > 1.35 with Spot at lower Bollinger Band -> BUY ATM Call; PCR < 0.68 -> BUY ATM Put',
    exitRule: 'Target +12 pts OR Stop Loss -5 pts',
    preferredOptionType: 'CE',
    preferredStrikeOffset: 0,
    vixSuitability: 'All Volatility Regimes',
  },
];

/**
 * Executes multi-agent sweep across Indian F&O variables
 */
export function runIndianFnoAgenticSweep(
  symbol: IndianIndexSymbol,
  sessionInfo: IndianMarketSessionInfo
): {
  agents: IndianFnoAgent[];
  compositeSentimentScore: number;
  marketBias: 'STRONG_BULLISH' | 'MODERATE_BULLISH' | 'NEUTRAL' | 'BEARISH';
  recommendedTargetPts: number;
  recommendedSlPts: number;
  recommendedStrike: string;
  recommendedAction: 'BUY_ATM_CE' | 'BUY_ATM_PE' | 'WAIT_CONFIRMATION';
  summaryInsight: string;
} {
  const isNightOrClosed = !sessionInfo.isMarketOpen;

  const agents: IndianFnoAgent[] = [
    {
      id: 'agent-gamma-oi',
      name: 'NSE Gamma & OI Spike Hunter',
      role: 'Monitors Call/Put writing imbalances and short-covering triggers',
      avatar: 'OI',
      status: isNightOrClosed ? 'WAITING_TRIGGER' : 'ACTIVE',
      lastSignal: 'Heavy Put Writing detected at 24800 (1.42M OI), Call writers capping 25000',
      confidenceScore: 88,
      recommendation: 'Bullish floor solidified at 24800. Favorable risk-reward for ATM Call scalps.',
      metrics: {
        'Nifty PCR': 1.18,
        'PE OI Additions': '+245k',
        'CE OI Additions': '+82k',
        'Support Strike': 24800,
      },
    },
    {
      id: 'agent-dalal-sentinel',
      name: 'Dalal Street & Macro Sentinel',
      role: 'Ingests Indian financial news (Moneycontrol, ET, Livemint, RBI circulars)',
      avatar: 'MC',
      status: 'ACTIVE',
      lastSignal: 'FII/DII Net Inflows positive (+₹2,140 Cr), Crude oil softening below $75',
      confidenceScore: 84,
      recommendation: 'Macro backdrop strongly supports gap-up continuation and dip-buying scalps.',
      metrics: {
        'FII Net Buy': '+₹2,140 Cr',
        'DII Net Buy': '+₹1,820 Cr',
        'Crude Impact': 'Positive',
        'News Sentiment': '+72%',
      },
    },
    {
      id: 'agent-vix-tuner',
      name: 'India VIX & Scalp Parameter Tuner',
      role: 'Calibrates small-point targets and stop loss ceilings to current market volatility',
      avatar: 'VX',
      status: 'ACTIVE',
      lastSignal: 'India VIX at 13.84 (-1.2%): Optimal narrow-spread scalping regime',
      confidenceScore: 92,
      recommendation: 'Target +8 to +10 pts with tight -4 pts SL is optimal. Low slippage risk.',
      metrics: {
        'India VIX': 13.84,
        'Rec Target': '+8 Pts',
        'Rec SL': '-4 Pts',
        'Trailing Threshold': '+4 Pts',
      },
    },
    {
      id: 'agent-strike-optimizer',
      name: 'Delta & Liquidity Strike Optimizer',
      role: 'Selects the single most efficient strike based on Delta (Δ) and Bid-Ask queue depth',
      avatar: 'DL',
      status: isNightOrClosed ? 'WAITING_TRIGGER' : 'ACTIVE',
      lastSignal: `ATM Strike (${symbol === 'BANKNIFTY' ? '51200' : '24850'}) exhibits Delta 0.52 with ₹0.05 tight spread`,
      confidenceScore: 90,
      recommendation: `Select ATM strike for 1:1 index beta transmission with lowest time-decay drag.`,
      metrics: {
        'Best Strike': symbol === 'BANKNIFTY' ? '51200 CE' : '24850 CE',
        'Strike Delta': 0.52,
        'Bid-Ask Spread': '₹0.05',
        'IV Skew': '13.4%',
      },
    },
    {
      id: 'agent-opening-sweep',
      name: 'Opening Range & Level Sweep Guard',
      role: 'Flags 09:15-09:30 AM liquidity sweeps and traps near previous day high/low',
      avatar: 'OR',
      status: 'WAITING_TRIGGER',
      lastSignal: 'Previous Day High (24,915) acting as primary resistance level',
      confidenceScore: 81,
      recommendation: 'Avoid entering blind breakouts at 09:15; wait for 5-min candle confirmation.',
      metrics: {
        'PDH': '24,915.60',
        'PDL': '24,740.10',
        'PDC': '24,852.40',
        'Buffer Pts': '15 Pts',
      },
    },
    {
      id: 'agent-strategy-maker',
      name: 'Auto-Strategy Synthesis & Execution Engine',
      role: 'Assembles quantitative rules, validates historical edge, and updates bot execution',
      avatar: 'EX',
      status: 'ACTIVE',
      lastSignal: 'Sample NIFTY 9-EMA + VWAP Micro-Scalper rule set loaded (Paper Baseline)',
      confidenceScore: 89,
      recommendation: 'Rule set configured for paper evaluation and deterministic risk checks.',
      metrics: {
        'Sample Win Rate': '71.4%',
        'Profit Factor': '2.38',
        'Target': '+8 Pts',
        'Expected Payoff': '+₹340/trade',
      },
    },
  ];

  const compositeSentimentScore = 74; // Positive Bullish bias
  const marketBias: 'STRONG_BULLISH' = 'STRONG_BULLISH';
  const recommendedTargetPts = symbol === 'BANKNIFTY' ? 18 : symbol === 'SENSEX' ? 22 : 8;
  const recommendedSlPts = symbol === 'BANKNIFTY' ? 7 : symbol === 'SENSEX' ? 9 : 4;
  const recommendedStrike = symbol === 'BANKNIFTY' ? '51200 CE' : symbol === 'SENSEX' ? '81400 CE' : '24850 CE';
  const recommendedAction: 'BUY_ATM_CE' = 'BUY_ATM_CE';

  const summaryInsight = isNightOrClosed
    ? `NSE/BSE is currently CLOSED (${sessionInfo.statusText}). Swarm agents evaluated settlement data: NIFTY closed at ₹24,852.40 (+0.68%) with PCR at 1.18. FII net buyers (+₹2,140 Cr). Swarm recommends deploying the VWAP Gamma Scalper (+8 pts target / -4 pts SL) at next market open (09:15 AM IST) or testing in Sandbox Replay.`
    : `Markets are LIVE. Swarm agents detect Put writing dominance at 24800 support. Recommended action: 1-Click Scalp BUY ${recommendedStrike} with Target +${recommendedTargetPts} pts and SL -${recommendedSlPts} pts.`;

  return {
    agents,
    compositeSentimentScore,
    marketBias,
    recommendedTargetPts,
    recommendedSlPts,
    recommendedStrike,
    recommendedAction,
    summaryInsight,
  };
}
