import React, { useState, useMemo } from 'react';
import {
  Brain,
  Sparkles,
  Zap,
  CheckCircle2,
  Sliders,
  Filter,
  Search,
  CheckSquare,
  Square,
  ShieldCheck,
  TrendingUp,
  Cpu,
  Activity,
  Layers,
  ArrowRight,
  ChevronDown,
  Info,
  X,
  Gauge,
  Percent,
  Play,
  RotateCcw,
  Check,
} from 'lucide-react';
import {
  getAllModelProfiles,
  calculateAggregatedEnsemble,
  ModelDecisionProfile,
  AggregatedEnsembleResult,
  NeuralFeatureSensitivity,
} from '../utils/aiModelCalculations.ts';

interface AIModelInsightsTabProps {
  onApplyStrategyParameters: (params: {
    atrSlMultiplier: number;
    atrTpMultiplier: number;
    riskPercent: number;
    spreadPips: number;
  }) => void;
  currentSlMultiplier: number;
  currentTpMultiplier: number;
  currentRiskPercent: number;
  currentSpreadPips: number;
  isIndianMarket?: boolean;
}

export const AIModelInsightsTab: React.FC<AIModelInsightsTabProps> = ({
  onApplyStrategyParameters,
  currentSlMultiplier,
  currentTpMultiplier,
  currentRiskPercent,
  currentSpreadPips,
  isIndianMarket = false,
}) => {
  const unitLabel = isIndianMarket ? 'pts' : 'pips';
  // Initialize with all 224+ models
  const [modelProfiles, setModelProfiles] = useState<ModelDecisionProfile[]>(() => getAllModelProfiles());
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'frontier_ai' | 'research_lab' | 'hedge_fund_director' | 'microstructure_engine' | 'strategy_optimizer' | 'multi_account_dispatcher'>('all');
  const [voteFilter, setVoteFilter] = useState<'all' | 'STRONG_BUY' | 'BUY' | 'NEUTRAL'>('all');
  const [sortBy, setSortBy] = useState<'weight' | 'name' | 'latency' | 'ob_sensitivity' | 'atr_sensitivity'>('weight');

  // Deep inspect modal state
  const [inspectingModel, setInspectingModel] = useState<ModelDecisionProfile | null>(null);
  const [appliedNotice, setAppliedNotice] = useState(false);

  // Compute aggregated ensemble based on selected models
  const aggregated: AggregatedEnsembleResult = useMemo(() => {
    return calculateAggregatedEnsemble(modelProfiles);
  }, [modelProfiles]);

  // Toggle single model selection
  const handleToggleModel = (id: string) => {
    setModelProfiles((prev) =>
      prev.map((m) => (m.id === id ? { ...m, selected: !m.selected } : m))
    );
  };

  // Bulk presets
  const handleSelectAll = (select: boolean) => {
    setModelProfiles((prev) => prev.map((m) => ({ ...m, selected: select })));
  };

  const handleSelectCategory = (category: string) => {
    setModelProfiles((prev) =>
      prev.map((m) => ({
        ...m,
        selected: category === 'all' ? true : m.category === category,
      }))
    );
  };

  const handleApplyToBacktest = () => {
    onApplyStrategyParameters({
      atrSlMultiplier: aggregated.recommendedParameters.atrSlMultiplier,
      atrTpMultiplier: aggregated.recommendedParameters.atrTpMultiplier,
      riskPercent: aggregated.recommendedParameters.riskPercent,
      spreadPips: aggregated.recommendedParameters.spreadPips,
    });
    setAppliedNotice(true);
    setTimeout(() => setAppliedNotice(false), 3000);
  };

  // Filtered & sorted models list
  const filteredModels = useMemo(() => {
    return modelProfiles
      .filter((m) => {
        if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
        if (voteFilter !== 'all' && m.vote !== voteFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = m.name.toLowerCase().includes(q);
          const matchInst = m.institutionOrOrigin.toLowerCase().includes(q);
          const matchSpec = m.specialization.toLowerCase().includes(q);
          const matchArch = m.architecture.toLowerCase().includes(q);
          const matchFeature = m.keyDecisionFeature.toLowerCase().includes(q);
          if (!matchName && !matchInst && !matchSpec && !matchArch && !matchFeature) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'weight') return b.weight - a.weight;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'latency') return a.inferenceLatencyMs - b.inferenceLatencyMs;
        if (sortBy === 'ob_sensitivity') return b.inputSensitivity.orderBookImbalance - a.inputSensitivity.orderBookImbalance;
        if (sortBy === 'atr_sensitivity') return b.inputSensitivity.atrVolatility - a.inputSensitivity.atrVolatility;
        return 0;
      });
  }, [modelProfiles, categoryFilter, voteFilter, searchQuery, sortBy]);

  return (
    <div className="space-y-6 pb-8">
      {/* Top Banner & Strategy Synthesis Call-to-Action */}
      <div className="bg-slate-900/90 border border-cyan-500/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800 relative z-10">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-mono">
              <Brain className="w-3.5 h-3.5 text-cyan-400" />
              <span>100+ Quantitative AI Models &bull; Neural Network Input Sensitivity</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              AI Model Insights & Feature Attribution Ensemble
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm">
              Examine the exact decision-making inputs (Level-2 Order Book Imbalance, ATR Volatility expansion, US Real Yields correlation, Tick Velocity, Spread Friction) across 108 quantitative models. Select and combine models to aggregate and synthesize the live strategy backtest parameters.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              onClick={handleApplyToBacktest}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-lg cursor-pointer ${
                appliedNotice
                  ? 'bg-emerald-500 text-slate-950 shadow-emerald-500/25 ring-2 ring-emerald-400'
                  : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black shadow-cyan-500/20'
              }`}
            >
              {appliedNotice ? (
                <>
                  <Check className="w-4 h-4 text-slate-950" />
                  <span>Parameters Synced to Backtester!</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Apply Aggregated Parameters ({aggregated.selectedCount} Models)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Aggregated Synthesis Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
          {/* Card 1: Consensus Vote */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Consensus Vote</div>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="text-sm font-black text-cyan-400">{aggregated.aggregatedVote}</span>
              <span className="text-[10px] text-slate-400 font-mono">({aggregated.consensusScorePercent}%)</span>
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1">
              {aggregated.selectedCount} / {aggregated.totalCount} Models Active
            </div>
          </div>

          {/* Card 2: Recommended ATR SL */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Suggested ATR SL</div>
            <div className="text-sm font-bold text-white mt-1">
              {aggregated.recommendedParameters.atrSlMultiplier}x
              {aggregated.recommendedParameters.atrSlMultiplier !== currentSlMultiplier && (
                <span className="text-[10px] text-cyan-400 font-mono ml-1.5">
                  (curr {currentSlMultiplier}x)
                </span>
              )}
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1">Bounded downside guard</div>
          </div>

          {/* Card 3: Recommended ATR TP */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Suggested ATR TP</div>
            <div className="text-sm font-bold text-white mt-1">
              {aggregated.recommendedParameters.atrTpMultiplier}x
              {aggregated.recommendedParameters.atrTpMultiplier !== currentTpMultiplier && (
                <span className="text-[10px] text-cyan-400 font-mono ml-1.5">
                  (curr {currentTpMultiplier}x)
                </span>
              )}
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1">Optimal Risk/Reward target</div>
          </div>

          {/* Card 4: Recommended Risk % */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Aggregated Risk %</div>
            <div className="text-sm font-bold text-white mt-1">
              {aggregated.recommendedParameters.riskPercent}%
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1">Per-trade capital risk</div>
          </div>

          {/* Card 5: Max Spread Tolerance */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Max Spread Guard</div>
            <div className="text-sm font-bold text-white mt-1">
              {aggregated.recommendedParameters.spreadPips} {unitLabel}
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1">Friction safety cutoff</div>
          </div>

          {/* Card 6: Average Latency */}
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <div className="text-[10px] text-slate-400 font-mono">Avg Model Latency</div>
            <div className="text-sm font-bold text-cyan-300 mt-1">
              {aggregated.avgInferenceLatencyMs} ms
            </div>
            <div className="text-[9px] text-slate-500 font-mono mt-1 truncate" title={aggregated.dominantArchitecture}>
              {aggregated.dominantArchitecture}
            </div>
          </div>
        </div>

        {/* Dynamic Aggregated Neural Network Sensitivity Attribution Matrix */}
        <div className="bg-slate-950/90 rounded-xl p-4 border border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Aggregated Neural Network Input Sensitivity Matrix
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Ranked by synthesized feature importance ({aggregated.selectedCount} models)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {aggregated.featureImportanceRanking.map((feat) => {
              const scorePct = Math.round(feat.sensitivityScore * 100);
              let colorClass = 'bg-cyan-500';
              let badgeBg = 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30';
              if (feat.level === 'Hyper-Sensitive') {
                colorClass = 'bg-purple-500';
                badgeBg = 'bg-purple-500/15 text-purple-300 border-purple-500/30';
              } else if (feat.level === 'High') {
                colorClass = 'bg-emerald-500';
                badgeBg = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
              }

              return (
                <div key={feat.key} className="p-3 bg-slate-900/70 rounded-lg border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-200 truncate pr-2">{feat.featureName}</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded border font-mono ${badgeBg}`}>
                      {feat.level}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] font-mono">
                      <span className="text-slate-400">Sensitivity Gradient:</span>
                      <span className="text-white font-bold">{scorePct}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${colorClass} transition-all duration-500 rounded-full`}
                        style={{ width: `${scorePct}%` }}
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-relaxed line-clamp-2">{feat.description}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Selection Presets */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800 text-xs font-mono">
          <span className="text-slate-400 text-[11px] mr-1">Selection Presets:</span>
          <button
            onClick={() => handleSelectAll(true)}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] transition-colors cursor-pointer"
          >
            Select All (224 Agents)
          </button>
          <button
            onClick={() => handleSelectCategory('strategy_optimizer')}
            className="px-2.5 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-800/40 text-[11px] transition-colors cursor-pointer"
          >
            Strategy Optimizers (58)
          </button>
          <button
            onClick={() => handleSelectCategory('multi_account_dispatcher')}
            className="px-2.5 py-1 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 border border-cyan-800/40 text-[11px] transition-colors cursor-pointer"
          >
            Multi-Account Dispatchers (58)
          </button>
          <button
            onClick={() => handleSelectCategory('frontier_ai')}
            className="px-2.5 py-1 rounded-lg bg-purple-950/60 hover:bg-purple-900/60 text-purple-300 border border-purple-800/40 text-[11px] transition-colors cursor-pointer"
          >
            Frontier AI (28)
          </button>
          <button
            onClick={() => handleSelectCategory('hedge_fund_director')}
            className="px-2.5 py-1 rounded-lg bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-800/40 text-[11px] transition-colors cursor-pointer"
          >
            Hedge Fund Directors (28)
          </button>
          <button
            onClick={() => handleSelectCategory('microstructure_engine')}
            className="px-2.5 py-1 rounded-lg bg-blue-950/60 hover:bg-blue-900/60 text-blue-300 border border-blue-800/40 text-[11px] transition-colors cursor-pointer"
          >
            Microstructure Engines (26)
          </button>
          <button
            onClick={() => handleSelectAll(false)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 text-[11px] transition-colors cursor-pointer ml-auto"
          >
            Deselect All
          </button>
        </div>
      </div>

      {/* Model Explorer Controls & Filters */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by model, institution, architecture, or feature..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sort Selector */}
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-400 text-[11px]">Sort By:</span>
            <select
              value={sortBy}
              onChange={(e: any) => setSortBy(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 outline-none cursor-pointer"
            >
              <option value="weight">Model Weight (High to Low)</option>
              <option value="name">Model Name (A to Z)</option>
              <option value="latency">Inference Latency (Fastest First)</option>
              <option value="ob_sensitivity">Order Book Sensitivity</option>
              <option value="atr_sensitivity">ATR Volatility Sensitivity</option>
            </select>
          </div>
        </div>

        {/* Category Pills & Vote Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'All 224+ Agents' },
              { id: 'strategy_optimizer', label: 'Strategy Optimizers (58)' },
              { id: 'multi_account_dispatcher', label: 'Multi-Account Dispatchers (58)' },
              { id: 'frontier_ai', label: 'Frontier AI (28)' },
              { id: 'hedge_fund_director', label: 'Fund Directors (28)' },
              { id: 'microstructure_engine', label: 'Microstructure (26)' },
              { id: 'research_lab', label: 'Academic Labs (26)' },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setCategoryFilter(cat.id as any)}
                className={`px-3 py-1 rounded-lg font-mono transition-all cursor-pointer ${
                  categoryFilter === cat.id
                    ? 'bg-cyan-600 text-white font-bold shadow'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
            <span>Vote:</span>
            {(['all', 'STRONG_BUY', 'BUY', 'NEUTRAL'] as const).map((vote) => (
              <button
                key={vote}
                onClick={() => setVoteFilter(vote)}
                className={`px-2 py-0.5 rounded text-[10px] cursor-pointer transition-colors ${
                  voteFilter === vote
                    ? 'bg-slate-200 text-slate-950 font-bold'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {vote === 'all' ? 'All' : vote.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {/* Status Count Line */}
        <div className="flex items-center justify-between text-xs font-mono text-slate-400 pt-1">
          <span>
            Showing {filteredModels.length} of {modelProfiles.length} models &bull;{' '}
            <span className="text-cyan-300 font-bold">{aggregated.selectedCount} active in ensemble</span>
          </span>
          <span className="text-[11px] text-slate-500">
            Click checkbox to include/exclude model from strategy parameter aggregation
          </span>
        </div>
      </div>

      {/* Grid of Individual AI Models with Neural Input Sensitivity */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredModels.map((model) => {
          const isSelected = model.selected;
          const sens = model.inputSensitivity;

          return (
            <div
              key={model.id}
              className={`rounded-2xl p-4 transition-all border ${
                isSelected
                  ? 'bg-slate-900/90 border-cyan-500/40 shadow-lg shadow-cyan-950/20'
                  : 'bg-slate-950/60 border-slate-800/80 opacity-60 hover:opacity-90'
              }`}
            >
              {/* Card Header: Checkbox + Model Name + Badges */}
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => handleToggleModel(model.id)}
                  aria-label={`Toggle inclusion of ${model.name}`}
                  className="mt-0.5 cursor-pointer text-cyan-400 hover:text-cyan-300 transition-colors shrink-0"
                >
                  {isSelected ? (
                    <CheckSquare className="w-5 h-5 text-cyan-400" />
                  ) : (
                    <Square className="w-5 h-5 text-slate-600" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="text-sm font-bold text-white truncate" title={model.name}>
                      {model.name}
                    </h4>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-mono shrink-0 ${
                        model.vote === 'STRONG_BUY'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : model.vote === 'BUY'
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'bg-slate-800 text-slate-300 border border-slate-700'
                      }`}
                    >
                      {model.vote.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-slate-400 truncate">
                    <span className="text-cyan-400 font-semibold truncate">{model.institutionOrOrigin}</span>
                    <span>&bull;</span>
                    <span className="text-slate-400">{model.inferenceLatencyMs}ms</span>
                    <span>&bull;</span>
                    <span className="text-slate-400">Wt: {model.weight}</span>
                  </div>
                </div>
              </div>

              {/* Architecture Badge */}
              <div className="mt-2.5">
                <span className="inline-block px-2 py-0.5 rounded-md bg-slate-950 text-[10px] font-mono text-slate-300 border border-slate-800 truncate max-w-full">
                  {model.architecture}
                </span>
              </div>

              {/* Key Decision Feature Quote */}
              <div className="mt-2.5 p-2 bg-slate-950/70 rounded-xl border border-slate-800/80 text-[11px] text-slate-300">
                <span className="text-[9px] font-mono text-cyan-400 uppercase block font-bold">
                  Core Decision Feature:
                </span>
                <p className="line-clamp-2 mt-0.5 text-slate-300">{model.keyDecisionFeature}</p>
              </div>

              {/* Neural Network Input Sensitivity Bars */}
              <div className="mt-3 space-y-1.5 pt-2 border-t border-slate-800/80 text-[10px] font-mono">
                <div className="flex justify-between text-slate-400">
                  <span>Input Sensitivities:</span>
                  <span className="text-slate-500">Scale 0-100%</span>
                </div>

                {/* Bar 1: Order Book */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-slate-400 truncate text-[9px]">L2 Order Book:</span>
                  <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 rounded-full"
                      style={{ width: `${Math.round(sens.orderBookImbalance * 100)}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-slate-300 text-[9px]">{Math.round(sens.orderBookImbalance * 100)}%</span>
                </div>

                {/* Bar 2: ATR Volatility */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-slate-400 truncate text-[9px]">ATR Volatility:</span>
                  <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-purple-400 rounded-full"
                      style={{ width: `${Math.round(sens.atrVolatility * 100)}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-slate-300 text-[9px]">{Math.round(sens.atrVolatility * 100)}%</span>
                </div>

                {/* Bar 3: Real Yields / Macro */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-slate-400 truncate text-[9px]">US Real Yields:</span>
                  <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full"
                      style={{ width: `${Math.round(sens.macroYieldCovariance * 100)}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-slate-300 text-[9px]">{Math.round(sens.macroYieldCovariance * 100)}%</span>
                </div>

                {/* Bar 4: Spread Drag */}
                <div className="flex items-center gap-2">
                  <span className="w-20 text-slate-400 truncate text-[9px]">Spread Friction:</span>
                  <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 rounded-full"
                      style={{ width: `${Math.round(sens.spreadFriction * 100)}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-slate-300 text-[9px]">{Math.round(sens.spreadFriction * 100)}%</span>
                </div>
              </div>

              {/* Bottom Footer: Recommendations & Deep Inspect Button */}
              <div className="mt-3.5 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono">
                <div className="text-slate-400">
                  <span>SL: </span>
                  <span className="text-white font-bold">{model.recommendedSlMultiplier}x</span>
                  <span className="mx-1">&bull;</span>
                  <span>TP: </span>
                  <span className="text-white font-bold">{model.recommendedTpMultiplier}x</span>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectingModel(model)}
                  className="text-cyan-400 hover:text-cyan-300 underline font-mono text-[10px] cursor-pointer"
                >
                  Deep Inspect &rarr;
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Deep Inspection Modal */}
      {inspectingModel && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-cyan-500/50 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    {inspectingModel.category.replace('_', ' ').toUpperCase()}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    Weight: {inspectingModel.weight} &bull; Latency: {inspectingModel.inferenceLatencyMs}ms
                  </span>
                </div>
                <h3 className="text-lg font-bold text-white">{inspectingModel.name}</h3>
                <p className="text-xs text-cyan-400 font-mono">{inspectingModel.institutionOrOrigin}</p>
              </div>

              <button
                onClick={() => setInspectingModel(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Neural Architecture & Math Formulation */}
            <div className="space-y-2 bg-slate-950 p-4 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block">
                Neural Architecture & Inference Pipeline
              </span>
              <p className="text-xs text-white font-medium">{inspectingModel.architecture}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{inspectingModel.specialization}</p>
            </div>

            {/* Complete 6 Feature Sensitivities Breakdown */}
            <div className="space-y-3">
              <span className="text-xs font-bold text-white uppercase tracking-wider font-mono block">
                Neural Network Feature Sensitivity Breakdown (0.0 to 1.0)
              </span>

              <div className="space-y-2.5 bg-slate-950 p-4 rounded-xl border border-slate-800">
                {[
                  {
                    name: 'Order Book Depth & L2 Imbalance',
                    val: inspectingModel.inputSensitivity.orderBookImbalance,
                    desc: 'Evaluates real-time bid/ask order volume skew at top 5 DOM levels.',
                  },
                  {
                    name: 'ATR Volatility Envelope & Expansion',
                    val: inspectingModel.inputSensitivity.atrVolatility,
                    desc: 'Calibrates dynamic stop loss & take profit boundary multipliers.',
                  },
                  {
                    name: 'US 10Y Real Yields & DXY Covariance',
                    val: inspectingModel.inputSensitivity.macroYieldCovariance,
                    desc: 'Tracks inverse correlation with real yields to hedge macro shocks.',
                  },
                  {
                    name: 'Tick Arrival Velocity & Acceleration',
                    val: inspectingModel.inputSensitivity.tickVelocity,
                    desc: 'Triggers sub-millisecond execution when incoming quote rate surges.',
                  },
                  {
                    name: 'Multi-Timeframe Trend Persistence',
                    val: inspectingModel.inputSensitivity.trendMomentum,
                    desc: 'Filters out counter-trend noise during high-volatility sessions.',
                  },
                  {
                    name: 'Broker Micro-Spread & Friction Drag',
                    val: inspectingModel.inputSensitivity.spreadFriction,
                    desc: 'Enforces hard order execution halts during wide spread events.',
                  },
                ].map((item) => (
                  <div key={item.name} className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-slate-300 font-medium">{item.name}</span>
                      <span className="text-cyan-400 font-bold">{Math.round(item.val * 100)}%</span>
                    </div>
                    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full"
                        style={{ width: `${Math.round(item.val * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 block">{item.desc}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Directive Rule */}
            <div className="p-4 bg-cyan-950/20 border border-cyan-500/30 rounded-xl space-y-1">
              <span className="text-[10px] font-mono text-cyan-300 font-bold uppercase block">
                Execution Directive:
              </span>
              <p className="text-xs text-slate-200">{inspectingModel.decisionRule}</p>
              <div className="pt-2 text-[11px] font-mono text-cyan-400 flex items-center gap-3">
                <span>Recommended SL: <b>{inspectingModel.recommendedSlMultiplier}x ATR</b></span>
                <span>TP: <b>{inspectingModel.recommendedTpMultiplier}x ATR</b></span>
                <span>Max Spread: <b>{inspectingModel.maxSpreadTolerancePips} {unitLabel}</b></span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  handleToggleModel(inspectingModel.id);
                  setInspectingModel(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  inspectingModel.selected
                    ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40'
                    : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                }`}
              >
                {inspectingModel.selected ? 'Remove from Ensemble' : 'Add to Ensemble'}
              </button>
              <button
                type="button"
                onClick={() => setInspectingModel(null)}
                className="px-4 py-2 rounded-xl text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
