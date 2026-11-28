import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Sliders,
  Calendar,
  Layers,
  Activity,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Info,
  ArrowRight,
  Gauge,
  Sparkles,
  BarChart3,
  Check,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  runWalkForwardOptimization,
  WalkForwardAnalysisResult,
  WfoFold,
} from '../utils/walkForwardCalculations.ts';

interface WalkForwardOptimizationPanelProps {
  currentSlMultiplier: number;
  currentTpMultiplier: number;
  accountBalance: number;
  spreadPips: number;
  slippagePips: number;
  isIndianMarket?: boolean;
  onApplyWfoParams: (sl: number, tp: number) => void;
}

export const WalkForwardOptimizationPanel: React.FC<WalkForwardOptimizationPanelProps> = ({
  currentSlMultiplier,
  currentTpMultiplier,
  accountBalance,
  spreadPips,
  slippagePips,
  isIndianMarket = false,
  onApplyWfoParams,
}) => {
  const curr = isIndianMarket ? '₹' : '$';
  // WFO Configuration controls
  const [numFolds, setNumFolds] = useState(4);
  const [trainRatio, setTrainRatio] = useState(0.70); // 70% In-Sample, 30% Out-of-Sample
  const [windowType, setWindowType] = useState<'rolling' | 'anchored_expanding'>('rolling');
  const [targetMetric, setTargetMetric] = useState<'sharpe' | 'profit_factor' | 'recovery_factor' | 'expectancy'>('sharpe');
  const [seed, setSeed] = useState(42);
  const [appliedNotice, setAppliedNotice] = useState(false);

  // Compute Walk-Forward Optimization results
  const wfoResult: WalkForwardAnalysisResult = useMemo(() => {
    return runWalkForwardOptimization({
      totalTradesCount: 64,
      numFolds,
      trainRatio,
      windowType,
      optimizationTarget: targetMetric,
      accountBalance,
      spreadPips,
      slippagePips,
      seed,
    });
  }, [numFolds, trainRatio, windowType, targetMetric, accountBalance, spreadPips, slippagePips, seed]);

  const handleApplyParams = () => {
    onApplyWfoParams(
      wfoResult.optimalForwardParams.atrSlMultiplier,
      wfoResult.optimalForwardParams.atrTpMultiplier
    );
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 3000);
  };

  const isRobust = wfoResult.verdict === 'ROBUST_GENERALIZED';
  const isModerate = wfoResult.verdict === 'ACCEPTABLE_EDGE';

  return (
    <div className="bg-slate-900/80 border border-purple-500/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-6">
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-mono">
            <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
            <span>Anti-Curve-Fitting Engine &bull; Robert Pardo Institutional Standard</span>
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-white">
            Walk-Forward Optimization & Window Cross-Validation
          </h3>
          <p className="text-slate-300 text-xs max-w-2xl">
            Segments historical {isIndianMarket ? 'Indian NSE/BSE Index F&O' : 'XAU/USD'} data into chronological In-Sample (Training) and Out-of-Sample (Validation) windows. Parameters optimized in training are tested on forward unseen data to compute Walk-Forward Efficiency (WFE) and prevent overfitting.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setSeed((prev) => prev + 1)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Re-Optimize</span>
          </button>
        </div>
      </div>

      {/* Interactive Window Segmentation Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-950/70 p-4 rounded-xl border border-slate-800/80 text-xs">
        {/* Control 1: Number of Folds */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-mono text-slate-400 block">Rolling Folds (Windows)</label>
          <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            {[3, 4, 5, 6].map((f) => (
              <button
                key={f}
                onClick={() => setNumFolds(f)}
                className={`flex-1 py-1 rounded text-center font-mono font-bold transition-all cursor-pointer ${
                  numFolds === f ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f} Folds
              </button>
            ))}
          </div>
          <span className="text-[10px] text-slate-500 font-mono">Sequential testing cycles</span>
        </div>

        {/* Control 2: Training / Validation Split */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-mono text-slate-400 block">
            Train / Test Ratio: <span className="text-purple-300 font-bold">{Math.round(trainRatio * 100)}% / {Math.round((1 - trainRatio) * 100)}%</span>
          </label>
          <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            {[
              { label: '60/40', val: 0.60 },
              { label: '70/30', val: 0.70 },
              { label: '75/25', val: 0.75 },
              { label: '80/20', val: 0.80 },
            ].map((r) => (
              <button
                key={r.label}
                onClick={() => setTrainRatio(r.val)}
                className={`flex-1 py-1 rounded text-center font-mono font-bold transition-all cursor-pointer ${
                  trainRatio === r.val ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-slate-500 font-mono">In-Sample vs Out-of-Sample</span>
        </div>

        {/* Control 3: Window Segmentation Type */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-mono text-slate-400 block">Window Progression</label>
          <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            <button
              onClick={() => setWindowType('rolling')}
              className={`flex-1 py-1 rounded text-center font-medium transition-all cursor-pointer ${
                windowType === 'rolling' ? 'bg-purple-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Rolling Sliding
            </button>
            <button
              onClick={() => setWindowType('anchored_expanding')}
              className={`flex-1 py-1 rounded text-center font-medium transition-all cursor-pointer ${
                windowType === 'anchored_expanding' ? 'bg-purple-600 text-white font-bold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Expanding Anchored
            </button>
          </div>
          <span className="text-[10px] text-slate-500 font-mono">Sliding historical lookback</span>
        </div>

        {/* Control 4: Target Objective Function */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-mono text-slate-400 block">Optimization Target</label>
          <select
            value={targetMetric}
            onChange={(e: any) => setTargetMetric(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 font-mono outline-none cursor-pointer"
          >
            <option value="sharpe">Sharpe Ratio (Annualized)</option>
            <option value="profit_factor">Profit Factor (Gross Win/Loss)</option>
            <option value="recovery_factor">Recovery Factor (Net / Max DD)</option>
            <option value="expectancy">Net Profit Expectancy ({curr})</option>
          </select>
          <span className="text-[10px] text-slate-500 font-mono">Objective evaluation metric</span>
        </div>
      </div>

      {/* VISUAL TIMELINE: Window Segmentation Gantt Bar */}
      <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-3">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-slate-300 font-bold flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-purple-400" />
            <span>Walk-Forward Window Partitioning (Folds 1 to {numFolds})</span>
          </span>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1.5 text-purple-300">
              <span className="w-3 h-3 rounded bg-purple-600/80 inline-block border border-purple-400" />
              <span>In-Sample Training ({Math.round(trainRatio * 100)}%)</span>
            </span>
            <span className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-3 h-3 rounded bg-emerald-500/80 inline-block border border-emerald-400" />
              <span>Out-of-Sample Validation ({Math.round((1 - trainRatio) * 100)}%)</span>
            </span>
          </div>
        </div>

        {/* Multi-track Segmentation Visualization */}
        <div className="space-y-2 pt-1">
          {wfoResult.folds.map((fold) => {
            const isWidth = Math.round(trainRatio * 100);
            const oosWidth = 100 - isWidth;
            return (
              <div key={fold.foldIndex} className="flex items-center gap-3 text-xs font-mono">
                <span className="w-14 text-slate-400 text-[10px] shrink-0">Fold {fold.foldIndex}</span>
                <div className="flex-1 h-7 rounded-lg overflow-hidden flex bg-slate-900 border border-slate-800">
                  {/* In-Sample Training Bar */}
                  <div
                    style={{ width: `${isWidth}%` }}
                    className="h-full bg-gradient-to-r from-purple-900/80 to-indigo-900/80 border-r border-purple-400/30 flex items-center justify-between px-2 text-[10px] text-purple-200"
                    title={`Training: ${fold.trainWindow.periodLabel} (${fold.trainWindow.tradeCount} trades)`}
                  >
                    <span className="truncate">Train: {fold.trainWindow.periodLabel}</span>
                    <span className="hidden sm:inline font-bold">Sharpe: {fold.inSampleMetrics.sharpeRatio}</span>
                  </div>

                  {/* Out-of-Sample Validation Bar */}
                  <div
                    style={{ width: `${oosWidth}%` }}
                    className="h-full bg-gradient-to-r from-emerald-950/80 to-emerald-900/90 flex items-center justify-between px-2 text-[10px] text-emerald-200"
                    title={`Validation: ${fold.validationWindow.periodLabel} (${fold.validationWindow.tradeCount} trades)`}
                  >
                    <span className="truncate">Test: {fold.validationWindow.periodLabel}</span>
                    <span className="font-bold">WFE: {fold.wfePercent}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* OVERALL WALK-FORWARD EFFICIENCY (WFE) & ROBUSTNESS GAUGE */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Gauge 1: Walk-Forward Efficiency % */}
        <div className={`p-4 rounded-xl border flex flex-col justify-between ${
          isRobust
            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
            : isModerate
            ? 'bg-amber-950/30 border-amber-500/40 text-amber-300'
            : 'bg-red-950/30 border-red-500/40 text-red-300'
        }`}>
          <div>
            <div className="flex items-center justify-between text-xs font-mono mb-1">
              <span className="uppercase tracking-wider font-bold">Walk-Forward Efficiency</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded font-mono font-bold bg-white/10">
                WFE Index
              </span>
            </div>
            <div className="text-3xl font-extrabold font-mono">
              {wfoResult.overallWfe}%
            </div>
          </div>
          <div className="text-[11px] font-mono mt-2 pt-2 border-t border-white/10">
            {isRobust ? 'Robust (>65% Pardo Standard)' : isModerate ? 'Acceptable (>50%)' : 'Curve-Fit Alert (<50%)'}
          </div>
        </div>

        {/* Gauge 2: Mean In-Sample vs Out-of-Sample Sharpe */}
        <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 flex flex-col justify-between font-mono">
          <div>
            <span className="text-[10px] text-slate-400 block uppercase font-bold">Sharpe Degradation</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-white">{wfoResult.meanOutOfSampleSharpe}</span>
              <span className="text-xs text-slate-500">vs {wfoResult.meanInSampleSharpe} (IS)</span>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-800">
            Parameter Decay: <strong className="text-emerald-400">-{Math.round((1 - wfoResult.meanOutOfSampleSharpe / wfoResult.meanInSampleSharpe) * 100)}%</strong>
          </div>
        </div>

        {/* Gauge 3: Profit Factor IS vs OOS */}
        <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 flex flex-col justify-between font-mono">
          <div>
            <span className="text-[10px] text-slate-400 block uppercase font-bold">OOS Profit Factor</span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-emerald-400">{wfoResult.meanOutOfSamplePf}x</span>
              <span className="text-xs text-slate-500">vs {wfoResult.meanInSamplePf}x (IS)</span>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-800">
            Out-of-Sample Win Rate: <strong className="text-cyan-400">{wfoResult.meanOutOfSampleWinRate}%</strong>
          </div>
        </div>

        {/* Gauge 4: Overfitting Score */}
        <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 flex flex-col justify-between font-mono">
          <div>
            <span className="text-[10px] text-slate-400 block uppercase font-bold">Overfitting Index</span>
            <div className="text-2xl font-bold text-purple-300 mt-1">
              {wfoResult.overfittingScore} / 100
            </div>
          </div>
          <div className="text-[10px] text-slate-400 pt-2 border-t border-slate-800">
            Curve-Fit Risk: <strong className={wfoResult.overfittingScore < 35 ? 'text-emerald-400' : 'text-amber-400'}>{wfoResult.overfittingScore < 35 ? 'Low (Generalized)' : 'Moderate'}</strong>
          </div>
        </div>
      </div>

      {/* Pardo Institutional Verdict Callout */}
      <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono">
        <div className="flex items-center gap-2.5">
          {isRobust ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
          )}
          <span className="text-slate-200">{wfoResult.pardoComplianceText}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-slate-400">
            WFO Optimal: <strong className="text-cyan-300">SL {wfoResult.optimalForwardParams.atrSlMultiplier}x / TP {wfoResult.optimalForwardParams.atrTpMultiplier}x</strong>
          </span>
          <button
            onClick={handleApplyParams}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white transition-all cursor-pointer flex items-center gap-1"
          >
            {appliedNotice ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{appliedNotice ? 'Applied!' : 'Apply WFO Settings'}</span>
          </button>
        </div>
      </div>

      {/* STITCHED OUT-OF-SAMPLE WALK-FORWARD EQUITY CURVE */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono">
          <span className="text-sm font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span>Stitched Pure Out-of-Sample Walk-Forward Equity Curve</span>
          </span>
          <span className="text-[11px] text-slate-400">
            Pure Blind Forward Test Across All {numFolds} Validation Windows
          </span>
        </div>

        <div className="h-[260px] w-full bg-slate-950/90 rounded-xl p-3 border border-slate-800">
          <ResponsiveContainer width="100%" height="100%" minWidth={200}>
            <AreaChart data={wfoResult.stitchedCurve} margin={{ top: 10, right: 15, left: 15, bottom: 5 }}>
              <defs>
                <linearGradient id="wfoOosGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="wfoIsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a855f7" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#a855f7" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="time" stroke="#64748b" fontSize={10} tickLine={false} />
              <YAxis
                stroke="#64748b"
                fontSize={10}
                orientation="right"
                domain={['auto', 'auto']}
                tickFormatter={(v) => `${curr}${Math.round(v).toLocaleString(isIndianMarket ? 'en-IN' : 'en-US')}`}
              />
              <RechartsTooltip
                contentStyle={{
                  backgroundColor: '#0b0f19',
                  borderColor: '#10b981',
                  borderRadius: '0.75rem',
                  fontSize: '11px',
                  fontFamily: 'ui-monospace, monospace',
                  color: '#f8fafc',
                }}
                formatter={(val: any, name: any) => [
                  `${curr}${Number(val).toLocaleString(isIndianMarket ? 'en-IN' : 'en-US')}`,
                  name === 'oosEquity' ? 'Out-of-Sample (Unseen Realized)' : 'In-Sample (Theoretical)',
                ]}
              />
              <Area
                type="monotone"
                dataKey="isEquity"
                stroke="#a855f7"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                fill="url(#wfoIsGrad)"
                name="In-Sample"
              />
              <Area
                type="monotone"
                dataKey="oosEquity"
                stroke="#10b981"
                strokeWidth={2.5}
                fill="url(#wfoOosGrad)"
                name="Out-of-Sample"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* FOLD-BY-FOLD WALK-FORWARD BREAKDOWN TABLE */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-mono">
          Fold-by-Fold Cross-Validation Matrix
        </h4>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Fold #</th>
                <th className="py-2.5 px-3">Training Window</th>
                <th className="py-2.5 px-3">Validation Window</th>
                <th className="py-2.5 px-3">Discovered SL / TP</th>
                <th className="py-2.5 px-3">IS Sharpe → OOS Sharpe</th>
                <th className="py-2.5 px-3">IS PF → OOS PF</th>
                <th className="py-2.5 px-3 text-right">WFE Efficiency</th>
                <th className="py-2.5 px-3 text-right">Robustness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850 bg-slate-900/60">
              {wfoResult.folds.map((f) => (
                <tr key={f.foldIndex} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-3 font-bold text-white">Fold {f.foldIndex}</td>
                  <td className="py-2.5 px-3 text-purple-300">
                    {f.trainWindow.periodLabel} ({f.trainWindow.tradeCount} trades)
                  </td>
                  <td className="py-2.5 px-3 text-emerald-300">
                    {f.validationWindow.periodLabel} ({f.validationWindow.tradeCount} trades)
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 font-bold">
                    {f.optimalParams.atrSlMultiplier}x / {f.optimalParams.atrTpMultiplier}x
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-slate-400">{f.inSampleMetrics.sharpeRatio}</span>
                    <span className="text-slate-500 mx-1">&rarr;</span>
                    <span className="font-bold text-emerald-400">{f.outOfSampleMetrics.sharpeRatio}</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-slate-400">{f.inSampleMetrics.profitFactor}x</span>
                    <span className="text-slate-500 mx-1">&rarr;</span>
                    <span className="font-bold text-emerald-400">{f.outOfSampleMetrics.profitFactor}x</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-purple-300">
                    {f.wfePercent}%
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                        f.verdict === 'ROBUST'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : f.verdict === 'MODERATE'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : 'bg-red-500/15 text-red-300 border border-red-500/30'
                      }`}
                    >
                      {f.verdict}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
