import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { Play, RotateCcw, Cpu, Database, SlidersHorizontal, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import {
  TRAINED_RL_MODELS,
  getDatasetsForMarket,
  generateRlTrainingMetrics,
  runRlDatasetBacktest,
  TrainedRlModel,
  RlMarketDataset,
} from '../utils/rlModelSimulator.ts';
import { RlPerformanceDashboard } from './RlPerformanceDashboard.tsx';
import { AgentTrainingArena } from './AgentTrainingArena.tsx';

interface RlModelSimulatorViewProps {
  isIndianMarket: boolean;
  onNavigateToStandardSimulator?: () => void;
}

export const RlModelSimulatorView: React.FC<RlModelSimulatorViewProps> = ({
  isIndianMarket,
  onNavigateToStandardSimulator,
}) => {
  const availableDatasets = useMemo(
    () => getDatasetsForMarket(isIndianMarket),
    [isIndianMarket]
  );

  const [subView, setSubView] = useState<'backtest' | 'arena'>('backtest');
  const [customModels, setCustomModels] = useState<TrainedRlModel[]>(() => {
    try {
      const saved = localStorage.getItem('aureus_rl_custom_models');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const allModels = useMemo(() => [...customModels, ...TRAINED_RL_MODELS], [customModels]);

  const [selectedModelId, setSelectedModelId] = useState<string>(TRAINED_RL_MODELS[0].id);
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(
    availableDatasets[0]?.id || ''
  );
  const [initialCapital, setInitialCapital] = useState<number>(() =>
    isIndianMarket ? 250000 : 10000
  );
  const [lotMultiplier, setLotMultiplier] = useState<number>(2);
  const [explorationOverride, setExplorationOverride] = useState<number>(0.04);
  const [drawdownPenaltyLambda, setDrawdownPenaltyLambda] = useState<number>(0.25);
  const [tradeFilter, setTradeFilter] = useState<'all' | 'wins' | 'losses' | 'exploratory'>('all');
  const [runPass, setRunPass] = useState<number>(0);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [lastRunTime, setLastRunTime] = useState<string>('Ready');

  useEffect(() => {
    try {
      localStorage.setItem('aureus_rl_custom_models', JSON.stringify(customModels));
    } catch {}
  }, [customModels]);

  // Keep dataset and capital synced with Indian vs Forex portal mode
  useEffect(() => {
    const nextDatasets = getDatasetsForMarket(isIndianMarket);
    if (nextDatasets.length > 0 && !nextDatasets.some((d) => d.id === selectedDatasetId)) {
      setSelectedDatasetId(nextDatasets[0].id);
    }
    setInitialCapital(isIndianMarket ? 250000 : 10000);
  }, [isIndianMarket, selectedDatasetId]);

  const selectedModel: TrainedRlModel = useMemo(
    () => allModels.find((m) => m.id === selectedModelId) || allModels[0],
    [allModels, selectedModelId]
  );

  const handlePromoteTrainedModel = (model: TrainedRlModel, switchToBacktest = true) => {
    setCustomModels((prev) => {
      const filtered = prev.filter((m) => m.id !== model.id);
      return [model, ...filtered].slice(0, 8);
    });
    setSelectedModelId(model.id);
    setLastRunTime(`Loaded custom checkpoint: ${model.name}`);
    if (switchToBacktest) {
      setSubView('backtest');
    }
  };

  const selectedDataset: RlMarketDataset = useMemo(
    () => availableDatasets.find((d) => d.id === selectedDatasetId) || availableDatasets[0],
    [availableDatasets, selectedDatasetId]
  );

  const trainingMetrics = useMemo(
    () => generateRlTrainingMetrics(selectedModel, selectedDataset),
    [selectedModel, selectedDataset]
  );

  const backtestResult = useMemo(
    () =>
      runRlDatasetBacktest({
        model: selectedModel,
        dataset: selectedDataset,
        initialCapital,
        lotMultiplier,
        explorationOverride,
        drawdownPenaltyLambda,
        runPass,
      }),
    [
      selectedModel,
      selectedDataset,
      initialCapital,
      lotMultiplier,
      explorationOverride,
      drawdownPenaltyLambda,
      runPass,
    ]
  );

  const currencySymbol = isIndianMarket ? '₹' : '$';
  const localeStr = isIndianMarket ? 'en-IN' : 'en-US';
  const unitLabel = isIndianMarket ? 'pts' : 'pips';

  const formatMoney = (val: number) => {
    const absFormatted = Math.abs(val).toLocaleString(localeStr, {
      minimumFractionDigits: isIndianMarket ? 0 : 2,
      maximumFractionDigits: isIndianMarket ? 0 : 2,
    });
    return `${val < 0 ? '-' : ''}${currencySymbol}${absFormatted}`;
  };

  const handleRunBacktest = () => {
    setIsEvaluating(true);
    setSubView('backtest');
    const nextPass = runPass + 1;
    setTimeout(() => {
      setRunPass(nextPass);
      const now = new Date();
      setLastRunTime(
        `Pass #${nextPass}: Evaluated ${selectedDataset.barsCount} bars at ${now.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`
      );
      setIsEvaluating(false);
    }, 220);
  };

  const handleReset = () => {
    setSelectedModelId(TRAINED_RL_MODELS[0].id);
    setSelectedDatasetId(availableDatasets[0].id);
    setInitialCapital(isIndianMarket ? 250000 : 10000);
    setLotMultiplier(2);
    setExplorationOverride(0.04);
    setDrawdownPenaltyLambda(0.25);
    setTradeFilter('all');
    setRunPass(0);
    setIsEvaluating(false);
    setLastRunTime('Reset to default checkpoint');
  };

  const filteredTrades = useMemo(() => {
    if (tradeFilter === 'wins') return backtestResult.trades.filter((t) => t.netPnl >= 0);
    if (tradeFilter === 'losses') return backtestResult.trades.filter((t) => t.netPnl < 0);
    if (tradeFilter === 'exploratory') {
      return backtestResult.trades.filter((t) => t.wasExploratory);
    }
    return backtestResult.trades;
  }, [backtestResult.trades, tradeFilter]);

  const { summary } = backtestResult;
  const verdictTone =
    summary.verdict === 'Outperforms Baseline'
      ? 'text-emerald-400'
      : summary.verdict === 'Declines vs Baseline'
      ? 'text-rose-400'
      : 'text-amber-300';

  return (
    <div
      className="space-y-6 pb-12"
      data-testid="rl-model-simulator-view"
    >
      {/* Top Header Strip */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{subView === 'arena' ? 'RL Policy Training' : 'Offline Policy Evaluation'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {subView === 'arena'
                ? 'Historical XAU/USD Spot Corpus (USD $)'
                : isIndianMarket
                ? 'NSE / BSE Derivatives (INR ₹)'
                : 'Global FX & XAU/USD (USD $)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-300">{lastRunTime}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-100 tracking-tight">
            RL Model Simulator
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Select a trained reinforcement learning checkpoint, backtest it against historical market
            regimes, and inspect training reward, epsilon decay, and convergence metrics alongside a
            rule-based baseline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 max-w-full">
          {/* Sub-View Switcher: Backtest vs Agent Training Arena */}
          <div
            role="tablist"
            aria-label="RL Simulator Workspace Mode"
            className="grid grid-cols-1 sm:inline-flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'backtest'}
              onClick={() => setSubView('backtest')}
              data-testid="rl-subtab-backtest"
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 text-center ${
                subView === 'backtest'
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Policy Backtest &amp; Telemetry
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'arena'}
              onClick={() => setSubView('arena')}
              data-testid="rl-subtab-arena"
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 text-center ${
                subView === 'arena'
                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Agent Training Arena (XAU/USD)
            </button>
          </div>

          {onNavigateToStandardSimulator && (
            <button
              type="button"
              onClick={onNavigateToStandardSimulator}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-950/70 border border-slate-700 hover:border-slate-500 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Rule Backtest Simulator
            </button>
          )}
          {subView === 'backtest' && (
            <>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-950/70 border border-slate-700 hover:border-slate-500 hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleRunBacktest}
                disabled={isEvaluating}
                data-testid="run-rl-backtest-button"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className={`w-3.5 h-3.5 ${isEvaluating ? 'animate-pulse' : ''}`} />
                <span>{isEvaluating ? 'Evaluating...' : 'Run Dataset Backtest'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {subView === 'arena' ? (
        <AgentTrainingArena
          onPromoteTrainedModel={handlePromoteTrainedModel}
          promotedModelIds={customModels.map((m) => m.id)}
        />
      ) : (
        <>
      {/* Configuration + Dataset Equity Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Sidebar: Trained Model, Market Dataset & Hyperparameters */}
        <aside className="lg:col-span-4 bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-6">
          {/* 1. Trained RL Model Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Cpu className="w-4 h-4 text-amber-400" />
                <span>Trained RL Model</span>
              </label>
              <span className="text-[11px] font-mono text-slate-400">
                {selectedModel.checkpointTag}
              </span>
            </div>

            <div className="space-y-2" role="radiogroup" aria-label="Trained RL Model">
              {allModels.map((model) => {
                const active = model.id === selectedModel.id;
                const isCustom = model.id.startsWith('arena-');
                return (
                  <button
                    key={model.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setSelectedModelId(model.id)}
                    data-testid={`select-rl-model-${model.id}`}
                    className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-800/90 border-amber-400/70 text-slate-100'
                        : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{model.name}</span>
                      <span className="text-[11px] font-mono text-amber-300 shrink-0">
                        {isCustom ? `${model.algorithm} · Custom` : model.algorithm}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span>{model.targetRegime}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">γ={model.gamma.toFixed(2)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">lr={model.learningRate}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-slate-400 leading-relaxed pt-1">
              {selectedModel.description}
            </p>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-3">
            <label
              htmlFor="rl-dataset-select"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200"
            >
              <Database className="w-4 h-4 text-sky-400" />
              <span>Market Dataset</span>
            </label>

            <select
              id="rl-dataset-select"
              value={selectedDataset.id}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              data-testid="rl-dataset-select"
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
            >
              {availableDatasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.regime})
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span>{selectedDataset.symbol}</span>
              <span aria-hidden="true">·</span>
              <span>{selectedDataset.timeframe}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{selectedDataset.barsCount} bars</span>
              <span aria-hidden="true">·</span>
              <span>{selectedDataset.periodLabel}</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{selectedDataset.description}</p>
          </div>

          {/* 3. Backtest & Policy Constraints */}
          <div className="border-t border-slate-800 pt-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
              <span>Backtest &amp; Exploration Parameters</span>
            </div>

            {/* Capital & Lot Multiplier */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rl-capital-input"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  Initial Capital ({currencySymbol})
                </label>
                <input
                  id="rl-capital-input"
                  type="number"
                  min={isIndianMarket ? 50000 : 1000}
                  step={isIndianMarket ? 50000 : 1000}
                  value={initialCapital}
                  onChange={(e) =>
                    setInitialCapital(Math.max(1000, Number(e.target.value) || 100000))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs font-mono tabular-nums text-slate-100 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <span className="block text-[11px] text-slate-400 mb-1">
                  Lot Multiplier ({selectedDataset.lotSize} qty/lot)
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 5].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setLotMultiplier(mult)}
                      className={`py-1.5 rounded-md text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                        lotMultiplier === mult
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Evaluation Epsilon */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-slate-400">Evaluation Epsilon Override (ε)</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {(explorationOverride * 100).toFixed(0)}%
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 0.04, 0.15, 0.3].map((eps) => (
                  <button
                    key={eps}
                    type="button"
                    onClick={() => setExplorationOverride(eps)}
                    className={`py-1.5 rounded-md text-[11px] font-mono tabular-nums border cursor-pointer transition-colors ${
                      explorationOverride === eps
                        ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {eps === 0 ? '0% Greedy' : `${Math.round(eps * 100)}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Drawdown Penalty Lambda */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <label htmlFor="rl-lambda-slider" className="text-slate-400">
                  Drawdown Penalty Weight (λ)
                </label>
                <span className="font-mono tabular-nums text-emerald-300">
                  {drawdownPenaltyLambda.toFixed(2)}
                </span>
              </div>
              <input
                id="rl-lambda-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={drawdownPenaltyLambda}
                onChange={(e) => setDrawdownPenaltyLambda(parseFloat(e.target.value))}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>
          </div>
        </aside>

        {/* Right Workspace: Dataset Backtest KPIs & Equity Curve vs Baseline */}
        <div className="lg:col-span-8 space-y-6">
          {/* Dataset Backtest KPI Strip */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-100">
                    Dataset Backtest Equity &amp; Policy Comparison
                  </h2>
                  {runPass > 0 && (
                    <span
                      data-testid="rl-backtest-pass-badge"
                      className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300"
                    >
                      Pass #{runPass} Complete
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {selectedModel.name} tested on {selectedDataset.name}
                </p>
              </div>
              <div className={`text-xs font-semibold inline-flex items-center gap-1 ${verdictTone}`}>
                {summary.vsBaselineDeltaPct >= 0 ? (
                  <ArrowUpRight className="w-4 h-4" />
                ) : (
                  <ArrowDownRight className="w-4 h-4" />
                )}
                <span>
                  {summary.verdict} ({summary.vsBaselineDeltaPct >= 0 ? '+' : ''}
                  {summary.vsBaselineDeltaPct}%)
                </span>
              </div>
            </div>

            {/* 5-Column Tabular KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div>
                <div className="text-[11px] text-slate-400">Net P&amp;L</div>
                <div
                  data-testid="rl-backtest-net-pnl"
                  className={`text-lg font-mono font-semibold tabular-nums ${
                    summary.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {summary.netPnl >= 0 ? '+' : ''}
                  {formatMoney(summary.netPnl)}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  {summary.returnPct >= 0 ? '+' : ''}
                  {summary.returnPct}% return
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Win Rate</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-100">
                  {summary.winRatePct}%
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  {summary.totalTrades} trades · {summary.holdRatePct}% hold
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Sharpe / PF</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-amber-300">
                  {summary.sharpeRatio.toFixed(2)}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  PF {summary.profitFactor.toFixed(2)}x
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">Max Drawdown</div>
                <div className="text-lg font-mono font-semibold tabular-nums text-rose-400">
                  -{summary.maxDrawdownPct.toFixed(2)}%
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Exploratory: {summary.exploratoryTradesCount}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400">vs Rule Baseline</div>
                <div className={`text-lg font-mono font-semibold tabular-nums ${verdictTone}`}>
                  {summary.vsBaselineDeltaPct >= 0 ? '+' : ''}
                  {summary.vsBaselineDeltaPct}%
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-400">
                  Base: {formatMoney(summary.baselineNetPnl)}
                </div>
              </div>
            </div>

            {/* Equity Curve Legend & Chart */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>Cumulative equity over {selectedDataset.barsCount} evaluation bars</span>
              <span className="font-mono">
                <span className="text-amber-300">[RL Agent Equity]</span> &bull;{' '}
                <span className="text-slate-400">-- Rule Baseline Equity</span>
              </span>
            </div>
            <div
              className="h-80 w-full min-w-[240px] bg-slate-950/60 border border-slate-800/80 rounded-lg p-3"
              data-testid="chart-rl-equity-curve"
            >
              <ResponsiveContainer width="100%" height="100%" minWidth={220} minHeight={220}>
                <AreaChart
                  data={backtestResult.equityCurve}
                  margin={{ top: 10, right: 12, left: 4, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="rlEquityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    stroke="#64748b"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    minTickGap={24}
                  />
                  <YAxis
                    stroke="#64748b"
                    domain={['auto', 'auto']}
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickFormatter={(v) =>
                      `${currencySymbol}${Math.round(v).toLocaleString(localeStr)}`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#e2e8f0',
                    }}
                    formatter={(value: any, name: any) => [
                      formatMoney(Number(value)),
                      String(name),
                    ]}
                  />
                  <ReferenceLine
                    y={initialCapital}
                    stroke="#475569"
                    strokeDasharray="4 4"
                  />
                  <Area
                    type="monotone"
                    dataKey="rlEquity"
                    name="RL Agent Equity"
                    stroke="#f59e0b"
                    strokeWidth={2.3}
                    fill="url(#rlEquityFill)"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="baselineEquity"
                    name="Rule Baseline Equity"
                    stroke="#64748b"
                    strokeWidth={1.7}
                    strokeDasharray="4 3"
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Policy State Space & Dataset Contract Summary */}
            <div className="border-t border-slate-800 pt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-400">Action Space</div>
                <div className="font-mono text-slate-200 mt-0.5">{selectedModel.actionSpace}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">State Features</div>
                <div className="text-slate-300 mt-0.5 truncate" title={selectedModel.stateFeatures.join(', ')}>
                  {selectedModel.stateFeatures.join(' · ')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Avg Step Reward / Friction</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {summary.avgRewardPerTrade >= 0 ? '+' : ''}
                  {summary.avgRewardPerTrade.toFixed(2)} · {formatMoney(selectedDataset.frictionPerTrade * lotMultiplier)}/trade
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Requirement 2: Dedicated RL Performance Dashboard (Reward Over Time, Epsilon Decay, Convergence Speed) */}
      <RlPerformanceDashboard
        model={selectedModel}
        dataset={selectedDataset}
        metrics={trainingMetrics}
        isIndianMarket={isIndianMarket}
      />

      {/* Executed RL Policy Decisions & Trade Ledger */}
      <section className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              RL Policy Execution Ledger ({filteredTrades.length} trades)
            </h2>
            <p className="text-xs text-slate-400">
              Bar-level decisions showing action confidence, cost-adjusted INR/USD reward, and
              exploration flags
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'wins', label: 'Wins' },
                { key: 'losses', label: 'Losses' },
                { key: 'exploratory', label: 'Exploratory' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTradeFilter(opt.key)}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  tradeFilter === opt.key
                    ? 'bg-slate-800 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Bar / Time</th>
                <th className="py-2.5 pr-4 font-medium">Action</th>
                <th className="py-2.5 pr-4 font-medium text-right">Entry</th>
                <th className="py-2.5 pr-4 font-medium text-right">Exit</th>
                <th className="py-2.5 pr-4 font-medium text-right">Move ({unitLabel})</th>
                <th className="py-2.5 pr-4 font-medium text-right">Policy Conf.</th>
                <th className="py-2.5 pr-4 font-medium text-right">Step Reward</th>
                <th className="py-2.5 pr-4 font-medium text-right">Net P&amp;L</th>
                <th className="py-2.5 font-medium text-right">Mode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredTrades.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400">
                    No trades match the current filter. Try selecting &ldquo;All&rdquo; or raising
                    Evaluation Epsilon Override.
                  </td>
                </tr>
              ) : (
                filteredTrades.slice(0, 18).map((trade) => (
                  <tr key={trade.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      #{trade.barIndex} · {trade.timestamp}
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-slate-100 whitespace-nowrap">
                      {trade.action}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {currencySymbol}
                      {trade.entryPrice.toFixed(isIndianMarket ? 1 : 2)}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {currencySymbol}
                      {trade.exitPrice.toFixed(isIndianMarket ? 1 : 2)}
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-mono tabular-nums text-right ${
                        trade.pointsDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {trade.pointsDelta >= 0 ? '+' : ''}
                      {trade.pointsDelta}
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-right text-slate-300">
                      {trade.confidencePct}%
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-mono tabular-nums text-right ${
                        trade.reward >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {trade.reward >= 0 ? '+' : ''}
                      {trade.reward.toFixed(2)}
                    </td>
                    <td
                      className={`py-2.5 pr-4 font-mono font-semibold tabular-nums text-right ${
                        trade.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {trade.netPnl >= 0 ? '+' : ''}
                      {formatMoney(trade.netPnl)}
                    </td>
                    <td className="py-2.5 text-right text-[11px] font-mono text-slate-400 whitespace-nowrap">
                      {trade.wasExploratory ? 'Explore (ε)' : 'Exploit'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
        </>
      )}
    </div>
  );
};
