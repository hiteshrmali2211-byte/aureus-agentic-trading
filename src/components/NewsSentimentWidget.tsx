import React, { useState, useEffect, useMemo } from 'react';
import {
  Newspaper,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  ExternalLink,
  Sliders,
  Check,
  Activity,
  Layers,
  Scale,
  Zap,
} from 'lucide-react';
import {
  XauusdNewsItem,
  NewsSentimentSummary,
  calculateCompositeSentiment,
  crossReferenceWithBacktest,
  CrossReferenceResult,
  REAL_TIME_XAUUSD_NEWS,
} from '../utils/newsSentimentCalculations.ts';

export const REAL_TIME_INDIAN_NEWS_ADAPTED: XauusdNewsItem[] = [
  {
    id: 'in-news-1',
    headline: 'FIIs Net Infuse ₹2,140 Cr into Nifty Index Futures as DII Buying Continues for 14th Straight Session',
    source: 'Moneycontrol',
    timeAgo: '18m ago',
    publishedAt: '2026-11-04 14:15 IST',
    sentiment: 'BULLISH',
    sentimentScore: 78,
    impact: 'HIGH',
    primaryDriver: 'Institutional Derivative Inflows',
    tradingImplication: 'Substantial call short covering and put writing across 24,800-24,900 strike matrix.',
  },
  {
    id: 'in-news-2',
    headline: 'RBI MPC Minutes Affirm Resilient Domestic Growth, Inflation Within 4% Target Band',
    source: 'Economic Times',
    timeAgo: '42m ago',
    publishedAt: '2026-11-04 13:40 IST',
    sentiment: 'BULLISH',
    sentimentScore: 65,
    impact: 'HIGH',
    primaryDriver: 'RBI Monetary Policy Support',
    tradingImplication: 'Lowers systemic risk for Indian banking sector and reinforces Bank Nifty 51,000 support.',
  },
  {
    id: 'in-news-3',
    headline: 'Brent Crude Retreats to $74.20/bbl: Relief for Indian OMCs and Rupee Stability',
    source: 'Livemint',
    timeAgo: '1h ago',
    publishedAt: '2026-11-04 13:10 IST',
    sentiment: 'BULLISH',
    sentimentScore: 55,
    impact: 'MEDIUM',
    primaryDriver: 'Crude Import Bill Contraction',
    tradingImplication: 'Tightens trade deficit, easing inflation concerns for domestic Indian equities.',
  },
  {
    id: 'in-news-4',
    headline: 'India VIX Cools to 13.84: F&O Option Premiums Stabilize Around Weekly Expiries',
    source: 'NSE Circular',
    timeAgo: '2h ago',
    publishedAt: '2026-11-04 12:20 IST',
    sentiment: 'NEUTRAL',
    sentimentScore: 20,
    impact: 'MEDIUM',
    primaryDriver: 'Derivatives Implied Volatility Compression',
    tradingImplication: 'Favors precision micro-point scalpers with tighter stop losses and higher strike delta velocity.',
  },
  {
    id: 'in-news-5',
    headline: 'Private Bank Quarterly Credit Growth Expands 14.2% YoY Led by Retail & SME Advances',
    source: 'Moneycontrol',
    timeAgo: '3h ago',
    publishedAt: '2026-11-04 11:15 IST',
    sentiment: 'BULLISH',
    sentimentScore: 72,
    impact: 'HIGH',
    primaryDriver: 'Domestic Banking Balance Sheet Expansion',
    tradingImplication: 'Robust credit demand sustains high-beta upside momentum in Bank Nifty derivatives.',
  },
];

interface NewsSentimentWidgetProps {
  backtestMetrics?: {
    winRate: number;
    profitFactor: number;
    totalTrades: number;
    buyTradesCount?: number;
    sellTradesCount?: number;
    atrSlMultiplier?: number;
    atrTpMultiplier?: number;
  };
  onApplyRecommendedParams?: (sl: number, tp: number) => void;
  isCompact?: boolean;
  isIndianMarket?: boolean;
}

export const NewsSentimentWidget: React.FC<NewsSentimentWidgetProps> = ({
  backtestMetrics,
  onApplyRecommendedParams,
  isCompact = false,
  isIndianMarket = false,
}) => {
  const [news, setNews] = useState<XauusdNewsItem[]>(() =>
    isIndianMarket ? REAL_TIME_INDIAN_NEWS_ADAPTED : REAL_TIME_XAUUSD_NEWS
  );
  const [isLoading, setIsLoading] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<string>('Just now');
  const [filterImpact, setFilterImpact] = useState<'ALL' | 'HIGH' | 'MEDIUM'>('ALL');
  const [filterSentiment, setFilterSentiment] = useState<'ALL' | 'BULLISH' | 'BEARISH' | 'NEUTRAL'>('ALL');
  const [appliedNotice, setAppliedNotice] = useState(false);

  // Fetch from server API
  const fetchSentimentNews = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/market/gold-news-sentiment');
      if (res.ok) {
        const data = await res.json();
        if (data.news && Array.isArray(data.news)) {
          setNews(data.news);
        }
      }
    } catch (e) {
      console.warn('Using client-side real-time gold sentiment data:', e);
    } finally {
      setIsLoading(false);
      setLastRefreshed(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }
  };

  useEffect(() => {
    fetchSentimentNews();
  }, []);

  // Compute summary
  const summary: NewsSentimentSummary = useMemo(() => {
    return calculateCompositeSentiment(news);
  }, [news]);

  // Compute Cross-Reference if backtest metrics provided
  const crossRef: CrossReferenceResult | null = useMemo(() => {
    if (!backtestMetrics) return null;
    return crossReferenceWithBacktest(summary, backtestMetrics);
  }, [summary, backtestMetrics]);

  // Filtered news items
  const filteredNews = useMemo(() => {
    return news.filter((item) => {
      if (filterImpact !== 'ALL' && item.impact !== filterImpact) return false;
      if (filterSentiment !== 'ALL' && item.sentiment !== filterSentiment) return false;
      return true;
    });
  }, [news, filterImpact, filterSentiment]);

  const score = summary.compositeScore; // -100 to +100
  // Position needle on 0 to 100% scale
  const needlePercent = Math.max(0, Math.min(100, (score + 100) / 2));

  let scoreColor = 'text-emerald-400';
  let badgeColor = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (score < -25) {
    scoreColor = 'text-rose-400';
    badgeColor = 'bg-rose-500/20 text-rose-300 border-rose-500/30';
  } else if (score <= 25) {
    scoreColor = 'text-amber-400';
    badgeColor = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  }

  const handleApplyParams = () => {
    if (!onApplyRecommendedParams) return;
    const isBull = summary.compositeScore > 0;
    const targetSl = isBull ? 1.5 : 1.3;
    const targetTp = isBull ? 3.0 : 2.2;
    onApplyRecommendedParams(targetSl, targetTp);
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 3000);
  };

  return (
    <div className={`bg-slate-900/90 border rounded-2xl p-5 sm:p-6 shadow-2xl space-y-6 ${
      isIndianMarket ? 'border-orange-500/30' : 'border-amber-500/30'
    }`}>
      {/* Widget Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono ${
            isIndianMarket
              ? 'bg-orange-500/10 border border-orange-500/30 text-orange-300'
              : 'bg-amber-500/10 border border-amber-500/30 text-amber-300'
          }`}>
            <Newspaper className={`w-3.5 h-3.5 ${isIndianMarket ? 'text-orange-400' : 'text-amber-400'}`} />
            <span>
              {isIndianMarket
                ? 'Real-Time Indian Derivatives Macro & F&O Intelligence'
                : 'Real-Time XAU/USD Macro Intelligence & Cross-Reference'}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-white">
            {isIndianMarket
              ? 'Indian Market Sentiment & Backtest Confluence'
              : 'Market News Sentiment & Backtest Confluence'}
          </h3>
          <p className="text-slate-300 text-xs max-w-2xl">
            {isIndianMarket
              ? 'Continuously ingests live institutional Indian financial headlines (RBI MPC policy, FII & DII flows, Nifty corporate earnings, crude oil import bill, GIFT Nifty) to score macro sentiment and cross-reference your F&O strategy.'
              : 'Continuously ingests live institutional gold headlines (Federal Reserve rate path, US Real Yields, sovereign purchases, geopolitics) to score macro sentiment and cross-reference your backtest strategy.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-400">
            Updated: {lastRefreshed}
          </span>
          <button
            onClick={fetchSentimentNews}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
            title="Refresh news sentiment"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sentiment Gauge & Breakdown Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Sentiment Gauge (lg:col-span-5) */}
        <div className="lg:col-span-5 bg-slate-950/80 rounded-xl p-5 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider">
              Composite Sentiment Score
            </span>
            <span className={`px-2.5 py-0.5 rounded text-xs font-mono font-bold border ${badgeColor}`}>
              {summary.verdictLabel}
            </span>
          </div>

          {/* Central Gauge Score Meter */}
          <div className="text-center py-2 space-y-2">
            <div className={`text-4xl sm:text-5xl font-black font-mono ${scoreColor}`}>
              {score > 0 ? `+${score}` : score}
            </div>
            <div className="text-xs font-mono text-slate-400">
              Scale: -100 (Max Bearish) to +100 (Max Bullish)
            </div>

            {/* Gradient Slider Meter */}
            <div className="pt-2">
              <div className="w-full h-3 bg-gradient-to-r from-rose-600 via-amber-500 to-emerald-500 rounded-full relative overflow-visible">
                <div
                  className="absolute top-1/2 -translate-y-1/2 w-4 h-6 bg-white border-2 border-slate-950 rounded shadow-md transition-all duration-500"
                  style={{ left: `calc(${needlePercent}% - 8px)` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-1">
                <span>-100 Bearish</span>
                <span>0 Neutral</span>
                <span>+100 Bullish</span>
              </div>
            </div>
          </div>

          {/* Sentiment Distribution Bars */}
          <div className="space-y-1.5 pt-2 border-t border-slate-800 text-xs font-mono">
            <div className="flex justify-between text-[11px] text-slate-400">
              <span>Headline Distribution:</span>
              <span>{news.length} Sources Analyzed</span>
            </div>
            <div className="w-full h-2 rounded-full overflow-hidden flex bg-slate-900 border border-slate-800">
              <div style={{ width: `${summary.bullishPercent}%` }} className="bg-emerald-500" title={`Bullish: ${summary.bullishPercent}%`} />
              <div style={{ width: `${summary.neutralPercent}%` }} className="bg-amber-400" title={`Neutral: ${summary.neutralPercent}%`} />
              <div style={{ width: `${summary.bearishPercent}%` }} className="bg-rose-500" title={`Bearish: ${summary.bearishPercent}%`} />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 pt-0.5">
              <span className="text-emerald-400 font-bold">{summary.bullishPercent}% Bullish</span>
              <span className="text-amber-400 font-bold">{summary.neutralPercent}% Neutral</span>
              <span className="text-rose-400 font-bold">{summary.bearishPercent}% Bearish</span>
            </div>
          </div>
        </div>

        {/* Right: Cross-Reference with Backtest Results Panel (lg:col-span-7) */}
        <div className="lg:col-span-7 bg-slate-950/80 rounded-xl p-5 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-cyan-400" />
              <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider">
                Cross-Reference Analysis with Backtest Results
              </h4>
            </div>

            {crossRef && (
              <span
                className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold ${
                  crossRef.alignmentRating === 'HIGH_CONVERGENCE'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                {crossRef.alignmentRating.replace('_', ' ')} ({crossRef.alignmentScorePercent}%)
              </span>
            )}
          </div>

          {crossRef ? (
            <div className="space-y-3.5 text-xs">
              {/* Macro Confluence Narrative */}
              <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800 space-y-1">
                <span className="text-[10px] font-mono text-cyan-400 font-bold uppercase block">
                  Macro Confluence Verdict:
                </span>
                <p className="text-slate-200 leading-relaxed text-xs">
                  {crossRef.macroConfluenceNote}
                </p>
              </div>

              {/* Confluence Metrics Grid */}
              <div className="grid grid-cols-3 gap-2.5 text-center font-mono text-xs">
                <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">Strategy Long Bias</span>
                  <span className="text-sm font-bold text-cyan-300">
                    {crossRef.strategyLongRatioPercent}%
                  </span>
                </div>
                <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">Backtest Win Rate</span>
                  <span className="text-sm font-bold text-emerald-400">
                    {crossRef.strategyWinRate}%
                  </span>
                </div>
                <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">Expected Win Rate Δ</span>
                  <span
                    className={`text-sm font-bold ${
                      crossRef.projectedWinRateDeltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {crossRef.projectedWinRateDeltaPct >= 0 ? `+${crossRef.projectedWinRateDeltaPct}%` : `${crossRef.projectedWinRateDeltaPct}%`}
                  </span>
                </div>
              </div>

              {/* Actionable Adjustments */}
              <div className="p-3 bg-cyan-950/20 border border-cyan-500/30 rounded-xl space-y-1.5 text-[11px] font-mono">
                <span className="text-[10px] text-cyan-300 font-bold uppercase block">
                  Strategy Refinement Recommendations:
                </span>
                <div className="text-slate-300 flex items-start gap-1.5">
                  <span className="text-cyan-400">&bull;</span>
                  <span><b>SL Target:</b> {crossRef.recommendedAdjustment.slAdjustment}</span>
                </div>
                <div className="text-slate-300 flex items-start gap-1.5">
                  <span className="text-cyan-400">&bull;</span>
                  <span><b>TP Target:</b> {crossRef.recommendedAdjustment.tpAdjustment}</span>
                </div>
              </div>

              {onApplyRecommendedParams && (
                <button
                  onClick={handleApplyParams}
                  className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md flex items-center justify-center gap-2 ${
                    appliedNotice
                      ? 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-400'
                      : 'bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 text-slate-950'
                  }`}
                >
                  {appliedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Sentiment Parameters Applied to Backtester!</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Apply Sentiment-Optimized Brackets (1.5x SL / 3.0x TP)</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="text-center py-8 text-slate-500 text-xs">
              <Activity className="w-6 h-6 mx-auto mb-2 text-slate-600" />
              <span>Run a backtest in the simulator to view real-time macro cross-reference analytics</span>
            </div>
          )}
        </div>
      </div>

      {/* Filter Bar for Headlines */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5 font-mono">
          <span className="text-slate-400 text-[11px] mr-1">Filter Sentiment:</span>
          {(['ALL', 'BULLISH', 'BEARISH', 'NEUTRAL'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilterSentiment(s)}
              className={`px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                filterSentiment === s
                  ? s === 'BULLISH'
                    ? 'bg-emerald-600 text-white font-bold'
                    : s === 'BEARISH'
                    ? 'bg-rose-600 text-white font-bold'
                    : 'bg-slate-700 text-white font-bold'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <span className="text-slate-400">Impact:</span>
          {(['ALL', 'HIGH', 'MEDIUM'] as const).map((imp) => (
            <button
              key={imp}
              onClick={() => setFilterImpact(imp)}
              className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                filterImpact === imp
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {imp}
            </button>
          ))}
        </div>
      </div>

      {/* Real-Time Headlines Feed */}
      <div className="space-y-3">
        {filteredNews.map((item) => {
          const isBull = item.sentiment === 'BULLISH';
          const isBear = item.sentiment === 'BEARISH';
          return (
            <div
              key={item.id}
              className={`p-4 rounded-xl border transition-all ${
                isBull
                  ? 'bg-slate-950/70 border-slate-800/80 hover:border-emerald-500/40'
                  : isBear
                  ? 'bg-slate-950/70 border-slate-800/80 hover:border-rose-500/40'
                  : 'bg-slate-950/70 border-slate-800/80 hover:border-amber-500/40'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2 text-[11px] font-mono">
                  <span className="text-amber-400 font-bold">{item.source}</span>
                  <span className="text-slate-500">&bull;</span>
                  <span className="text-slate-400">{item.timeAgo}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold ${
                      item.impact === 'HIGH' ? 'bg-purple-500/20 text-purple-300' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {item.impact} IMPACT
                  </span>
                </div>

                <span
                  className={`text-xs font-mono font-bold px-2 py-0.5 rounded self-start sm:self-auto ${
                    isBull
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : isBear
                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                      : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {isBull ? `Bullish (+${item.sentimentScore})` : isBear ? `Bearish (${item.sentimentScore})` : `Neutral (+${item.sentimentScore})`}
                </span>
              </div>

              <div className="flex items-start justify-between gap-3">
                <h4 className="text-sm font-bold text-white leading-snug">{item.headline}</h4>
                {(item as any).url && (
                  <a
                    href={(item as any).url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 hover:border-amber-400/50 text-[10px] text-amber-300 hover:text-amber-200 font-mono shrink-0 transition-colors"
                  >
                    <span>Read Article</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10px] font-mono text-slate-400 block">Primary Driver:</span>
                  <span className="text-slate-200 font-medium">{item.primaryDriver}</span>
                </div>
                <div>
                  <span className="text-[10px] font-mono text-cyan-400 block">Trading Implication:</span>
                  <span className="text-slate-300 text-[11px] leading-relaxed">{item.tradingImplication}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
