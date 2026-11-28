import React from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  TrainedRlModel,
  RlMarketDataset,
  RlTrainingMetricsResult,
} from '../utils/rlModelSimulator.ts';

interface RlPerformanceDashboardProps {
  model: TrainedRlModel;
  dataset: RlMarketDataset;
  metrics: RlTrainingMetricsResult;
  isIndianMarket: boolean;
}

export const RlPerformanceDashboard: React.FC<RlPerformanceDashboardProps> = ({
  model,
  dataset,
  metrics,
  isIndianMarket,
}) => {
  const { series, summary } = metrics;

  const overfitTone =
    summary.overfitRisk === 'Low'
      ? 'text-emerald-400'
      : summary.overfitRisk === 'Medium'
      ? 'text-amber-400'
      : 'text-rose-400';

  const speedTone =
    summary.convergenceSpeedLabel === 'Fast'
      ? 'text-emerald-400'
      : summary.convergenceSpeedLabel === 'Moderate'
      ? 'text-amber-400'
      : 'text-sky-400';

  return (
    <section
      aria-label="Reinforcement Learning Agent Training Performance Dashboard"
      data-testid="rl-performance-dashboard"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 sm:p-6 space-y-6"
    >
      {/* Section Header & Quiet Metadata */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-100 tracking-tight">
            Reinforcement Learning Training Telemetry
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-medium text-slate-200">{model.name}</span>
            <span aria-hidden="true">·</span>
            <span>{model.algorithm}</span>
            <span aria-hidden="true">·</span>
            <span>{model.trainedEpisodes.toLocaleString()} episodes</span>
            <span aria-hidden="true">·</span>
            <span>Dataset: {dataset.symbol} ({dataset.regime})</span>
          </div>
        </div>

        {/* Summary KPI Strip (Tabular Numerals, No Nested Cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 pt-2 lg:pt-0">
          <div>
            <div className="text-[11px] text-slate-400">Convergence Speed</div>
            <div className={`text-sm font-mono font-semibold tabular-nums ${speedTone}`}>
              {summary.convergenceSpeedLabel} · Ep {summary.convergenceEpisode}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Final Avg Reward</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400">
              {summary.finalAvgReward >= 0 ? '+' : ''}
              {summary.finalAvgReward}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Terminal Epsilon</div>
            <div className="text-sm font-mono font-semibold tabular-nums text-amber-300">
              {summary.terminalEpsilon.toFixed(3)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Overfit Risk</div>
            <div className={`text-sm font-mono font-semibold tabular-nums ${overfitTone}`}>
              {summary.overfitRisk} ({summary.generalizationGapPct}% gap)
            </div>
          </div>
        </div>
      </div>

      {/* 3-Panel Training Visualization Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        {/* Chart 1: Reward Over Time */}
        <div className="flex flex-col justify-between gap-3" data-testid="chart-reward-over-time">
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Reward Over Time</h3>
              <span className="text-xs font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                Peak {summary.peakReward}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Episode vs 5-pt moving avg ({isIndianMarket ? '₹' : '$'})</span>
              <span className="shrink-0 font-mono text-[11px] text-slate-300">
                <span className="text-slate-400">[Raw]</span> &bull; <span className="text-emerald-400">[Avg]</span>
              </span>
            </div>
          </div>

          <div className="h-60 w-full min-w-[220px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 mt-auto">
            <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
              <ComposedChart data={series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="rlRewardAvgFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="episode"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => `E${v}`}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#e2e8f0',
                  }}
                  labelFormatter={(ep) => `Episode ${ep}`}
                />
                <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="episodeReward"
                  name="Episode Reward"
                  stroke="#64748b"
                  strokeWidth={1.25}
                  dot={false}
                  opacity={0.65}
                />
                <Area
                  type="monotone"
                  dataKey="movingAvgReward"
                  name="Moving Avg Reward"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  fill="url(#rlRewardAvgFill)"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Epsilon Decay */}
        <div className="flex flex-col justify-between gap-3" data-testid="chart-epsilon-decay">
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Epsilon Decay Schedule</h3>
              <span className="text-xs font-mono tabular-nums text-amber-300 whitespace-nowrap">
                Rate {model.epsilonDecayRate}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">
                Decay {model.epsilonStart.toFixed(2)} → {model.epsilonFloor.toFixed(2)} floor
              </span>
              <span className="shrink-0 font-mono text-[11px] text-amber-300">[ε Rate]</span>
            </div>
          </div>

          <div className="h-60 w-full min-w-[220px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 mt-auto">
            <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
              <AreaChart data={series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="rlEpsilonFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="episode"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => `E${v}`}
                />
                <YAxis
                  domain={[0, 1]}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => v.toFixed(1)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#e2e8f0',
                  }}
                  labelFormatter={(ep) => `Episode ${ep}`}
                  formatter={(value: any) => [Number(value).toFixed(3), 'Epsilon (ε)']}
                />
                <ReferenceLine
                  y={model.epsilonFloor}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                />
                <Area
                  type="monotone"
                  dataKey="epsilon"
                  name="Epsilon (ε)"
                  stroke="#f59e0b"
                  strokeWidth={2.2}
                  fill="url(#rlEpsilonFill)"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Convergence Speed & Loss Stabilization */}
        <div className="flex flex-col justify-between gap-3" data-testid="chart-convergence-speed">
          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100">Convergence Speed &amp; Loss</h3>
              <span className="text-xs font-mono tabular-nums text-sky-400 whitespace-nowrap">
                Loss {summary.terminalLoss.toFixed(3)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Policy stability vs TD/surrogate loss</span>
              <span className="shrink-0 font-mono text-[11px]">
                <span className="text-sky-400">[Conv%]</span> &bull; <span className="text-rose-400">[Loss]</span>
              </span>
            </div>
          </div>

          <div className="h-60 w-full min-w-[220px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 mt-auto">
            <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
              <LineChart data={series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="episode"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => `E${v}`}
                />
                <YAxis
                  yAxisId="left"
                  domain={[0, 100]}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  tickFormatter={(v) => `${v}%`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 1]}
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#e2e8f0',
                  }}
                  labelFormatter={(ep) => `Episode ${ep}`}
                />
                <ReferenceLine
                  yAxisId="left"
                  x={summary.convergenceEpisode}
                  stroke="#38bdf8"
                  strokeDasharray="3 3"
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="convergencePct"
                  name="Convergence (%)"
                  stroke="#38bdf8"
                  strokeWidth={2.2}
                  dot={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="policyLoss"
                  name="Policy Loss"
                  stroke="#f43f5e"
                  strokeWidth={1.8}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
};
