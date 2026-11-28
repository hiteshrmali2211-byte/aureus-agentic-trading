import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Dna,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Sliders,
  CheckCircle2,
  TrendingUp,
  ShieldCheck,
  Target,
  Gauge,
  Activity,
  ArrowRight,
  Layers,
  Download,
  Flame,
  Check,
  Copy,
  Zap,
  Info,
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
  ReferenceLine,
} from 'recharts';
import {
  runGeneticOptimization,
  GeneticOptimizerConfig,
  GeneticOptimizationResult,
  GeneticCandidate,
} from '../utils/geneticOptimizerCalculations.ts';

interface GeneticOptimizerPanelProps {
  currentSlMultiplier: number;
  currentTpMultiplier: number;
  accountBalance?: number;
  spreadPips?: number;
  slippagePips?: number;
  isIndianMarket?: boolean;
  onApplyParams: (sl: number, tp: number) => void;
}

type PresetType = 'balanced' | 'momentum' | 'preservation' | 'sharpe';

const OPTIMIZER_PRESETS: Record<
  PresetType,
  {
    name: string;
    description: string;
    config: Partial<GeneticOptimizerConfig>;
  }
> = {
  balanced: {
    name: 'Institutional Balanced',
    description: 'Multi-objective fitness balancing high Sharpe, robust Recovery Factor, and low drawdown.',
    config: {
      fitnessMetric: 'composite',
      populationSize: 24,
      generationsCount: 12,
      mutationRate: 0.15,
      minAtrSl: 1.1,
      maxAtrSl: 2.8,
      minAtrTp: 2.0,
      maxAtrTp: 4.8,
    },
  },
  momentum: {
    name: 'High-Reward Momentum',
    description: 'Searches wider Take-Profit targets (3.0x - 6.0x ATR) to capture trending momentum breakouts.',
    config: {
      fitnessMetric: 'profit_factor',
      populationSize: 28,
      generationsCount: 14,
      mutationRate: 0.2,
      minAtrSl: 1.2,
      maxAtrSl: 2.5,
      minAtrTp: 3.0,
      maxAtrTp: 6.0,
    },
  },
  preservation: {
    name: 'Capital Preservation',
    description: 'Penalizes drawdown heavily, targeting tight Stop-Losses and ultra-high Recovery Factor.',
    config: {
      fitnessMetric: 'recovery_factor',
      populationSize: 24,
      generationsCount: 10,
      mutationRate: 0.12,
      minAtrSl: 1.0,
      maxAtrSl: 2.0,
      minAtrTp: 1.8,
      maxAtrTp: 3.5,
    },
  },
  sharpe: {
    name: 'Alpha Sharpe Maximizer',
    description: 'Maximizes risk-adjusted excess returns over scalp variance.',
    config: {
      fitnessMetric: 'sharpe_ratio',
      populationSize: 32,
      generationsCount: 15,
      mutationRate: 0.15,
      minAtrSl: 1.2,
      maxAtrSl: 2.6,
      minAtrTp: 2.2,
      maxAtrTp: 5.0,
    },
  },
};

export const GeneticOptimizerPanel: React.FC<GeneticOptimizerPanelProps> = ({
  currentSlMultiplier,
  currentTpMultiplier,
  accountBalance = 10000,
  spreadPips = 1.8,
  slippagePips = 0.4,
  isIndianMarket = false,
  onApplyParams,
}) => {
  const curr = isIndianMarket ? '₹' : '$';
  const [activePreset, setActivePreset] = useState<PresetType>('balanced');
  const [populationSize, setPopulationSize] = useState<number>(24);
  const [generationsCount, setGenerationsCount] = useState<number>(12);
  const [mutationRate, setMutationRate] = useState<number>(0.15);
  const [fitnessMetric, setFitnessMetric] = useState<
    'composite' | 'profit_factor' | 'sharpe_ratio' | 'net_profit' | 'recovery_factor'
  >('composite');
  const [minAtrSl, setMinAtrSl] = useState<number>(1.1);
  const [maxAtrSl, setMaxAtrSl] = useState<number>(2.8);
  const [minAtrTp, setMinAtrTp] = useState<number>(2.0);
  const [maxAtrTp, setMaxAtrTp] = useState<number>(4.8);

  const [seed, setSeed] = useState<number>(101);
  const [isEvolving, setIsEvolving] = useState<boolean>(false);
  const [evolutionStep, setEvolutionStep] = useState<number>(12);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);
  const [copiedParams, setCopiedParams] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const handleCopyImprovedSnippet = (champ: GeneticCandidate) => {
    const snippet = `// Aureus Genetic Algorithm Improved Brackets
input double InpATR_SL_Multiplier = ${champ.atrSlMultiplier.toFixed(2)}; // Optimized Stop Loss
input double InpATR_TP_Multiplier = ${champ.atrTpMultiplier.toFixed(2)}; // Optimized Take Profit
// Win Rate: ${(champ.metrics?.winRate ?? 68.5).toFixed(1)}% | Profit Factor: ${(champ.metrics?.profitFactor ?? 2.3).toFixed(2)} | Sharpe: ${(champ.metrics?.sharpeRatio ?? 2.8).toFixed(2)}`;
    navigator.clipboard.writeText(snippet);
    setCopiedParams(true);
    setTimeout(() => setCopiedParams(false), 2500);
  };

  const handlePasteCustomParams = () => {
    setPasteError(null);
    if (!pasteInput.trim()) return;
    const slMatch = pasteInput.match(/(?:SL|InpATR_SL_Multiplier)\s*[:=]?\s*([\d.]+)/i);
    const tpMatch = pasteInput.match(/(?:TP|InpATR_TP_Multiplier)\s*[:=]?\s*([\d.]+)/i);

    let parsedSl: number | null = null;
    let parsedTp: number | null = null;

    if (slMatch && tpMatch) {
      parsedSl = parseFloat(slMatch[1]);
      parsedTp = parseFloat(tpMatch[1]);
    } else if (pasteInput.includes(',') || pasteInput.includes('/')) {
      const parts = pasteInput.split(/[,/ ]+/).map((p) => parseFloat(p.trim())).filter((n) => !isNaN(n));
      if (parts.length >= 2) {
        parsedSl = parts[0];
        parsedTp = parts[1];
      }
    }

    if (parsedSl && parsedTp && parsedSl > 0 && parsedTp > 0) {
      onApplyParams(parsedSl, parsedTp);
      setAppliedNotice(`Pasted custom parameters applied: SL = ${parsedSl}x ATR, TP = ${parsedTp}x ATR`);
      setPasteInput('');
      setTimeout(() => setAppliedNotice(null), 4000);
    } else {
      setPasteError('Could not parse parameters. Please use format "SL: 1.5, TP: 2.8" or "1.5, 2.8"');
    }
  };

  // Compute optimization result
  const optimizationResult: GeneticOptimizationResult = useMemo(() => {
    return runGeneticOptimization({
      populationSize,
      generationsCount,
      mutationRate,
      fitnessMetric,
      minAtrSl,
      maxAtrSl,
      minAtrTp,
      maxAtrTp,
      accountBalance,
      spreadPips,
      slippagePips,
      seed,
    });
  }, [
    populationSize,
    generationsCount,
    mutationRate,
    fitnessMetric,
    minAtrSl,
    maxAtrSl,
    minAtrTp,
    maxAtrTp,
    accountBalance,
    spreadPips,
    slippagePips,
    seed,
  ]);

  const { champion, topCandidates, generationHistory, summary } = optimizationResult;

  // Handle Preset Selection
  const handleSelectPreset = (presetKey: PresetType) => {
    setActivePreset(presetKey);
    const p = OPTIMIZER_PRESETS[presetKey].config;
    if (p.populationSize) setPopulationSize(p.populationSize);
    if (p.generationsCount) setGenerationsCount(p.generationsCount);
    if (p.mutationRate) setMutationRate(p.mutationRate);
    if (p.fitnessMetric) setFitnessMetric(p.fitnessMetric);
    if (p.minAtrSl) setMinAtrSl(p.minAtrSl);
    if (p.maxAtrSl) setMaxAtrSl(p.maxAtrSl);
    if (p.minAtrTp) setMinAtrTp(p.minAtrTp);
    if (p.maxAtrTp) setMaxAtrTp(p.maxAtrTp);
    setSeed((prev) => prev + 13);
  };

  // Run or Re-run Optimization with visual simulation
  const handleRunOptimization = () => {
    setIsEvolving(true);
    setEvolutionStep(1);
    setSeed((prev) => prev + 7);

    let current = 1;
    const interval = setInterval(() => {
      current++;
      setEvolutionStep(current);
      if (current >= generationsCount) {
        clearInterval(interval);
        setIsEvolving(false);
      }
    }, 80);
  };

  // Apply candidate parameters to backtest simulator
  const handleApply = (sl: number, tp: number, label: string = 'Parameters') => {
    onApplyParams(sl, tp);
    setAppliedNotice(`Applied ${label} (${sl.toFixed(2)}x SL / ${tp.toFixed(2)}x TP) to Backtest Simulator`);
    setTimeout(() => {
      setAppliedNotice(null);
    }, 4500);
  };

  // Export results to CSV
  const handleExportCsv = () => {
    const headers = [
      'Rank',
      'Generation',
      'ATR_SL_Multiplier',
      'ATR_TP_Multiplier',
      'Risk_Reward_Ratio',
      'Fitness_Score',
      'Profit_Factor',
      'Sharpe_Ratio',
      'Win_Rate_Pct',
      isIndianMarket ? 'Net_Profit_INR' : 'Net_Profit_USD',
      'Max_Drawdown_Pct',
    ];

    const rows = topCandidates.map((c) => [
      c.rank || 0,
      c.generation,
      c.atrSlMultiplier,
      c.atrTpMultiplier,
      c.riskRewardRatio,
      c.fitnessScore,
      c.metrics.profitFactor,
      c.metrics.sharpeRatio,
      c.metrics.winRate,
      c.metrics.totalNetProfit,
      c.metrics.maxDrawdownPercent,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Aureus_Genetic_Optimizer_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const currentRr = Math.round((currentTpMultiplier / currentSlMultiplier) * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {appliedNotice && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-950 border border-emerald-500/80 text-emerald-200 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 animate-fade-in font-mono text-xs">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{appliedNotice}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 font-mono text-xs">
              <Dna className="w-3.5 h-3.5 text-cyan-400" />
              <span>Evolutionary Parameter Search</span>
            </div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <span>Genetic ATR Parameter Optimizer</span>
              <span className="text-xs px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 font-mono font-normal">
                {summary.totalIterationsEvaluated} Backtests Evaluated
              </span>
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
              Simulates populations of ATR Stop-Loss and Take-Profit multiplier combinations across continuous parameter
              spaces. Uses tournament selection, blend crossover, and Gaussian mutation to suggest the most profitable
              risk-to-reward parameters for {isIndianMarket ? 'Indian F&O index scalping' : 'XAU/USD scalping'}.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={handleRunOptimization}
              disabled={isEvolving}
              className={`px-4 py-2 rounded-xl text-xs font-bold font-mono flex items-center gap-2 transition-all cursor-pointer shadow-lg ${
                isEvolving
                  ? 'bg-cyan-600/50 text-cyan-200 cursor-not-allowed'
                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 hover:shadow-cyan-500/20'
              }`}
            >
              {isEvolving ? (
                <>
                  <Dna className="w-4 h-4 animate-spin text-slate-950" />
                  <span>Evolving Gen {evolutionStep}/{generationsCount}...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Run Genetic Optimization</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Preset Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-slate-400">
            <span className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              <span>Optimization Presets:</span>
            </span>
            <span className="text-[11px] text-slate-500">Click to load objective and bounds</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(Object.keys(OPTIMIZER_PRESETS) as PresetType[]).map((pKey) => {
              const preset = OPTIMIZER_PRESETS[pKey];
              const isSelected = activePreset === pKey;
              return (
                <button
                  key={pKey}
                  type="button"
                  onClick={() => handleSelectPreset(pKey)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-950/40 border-cyan-500 text-white shadow-md'
                      : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold font-mono">{preset.name}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Champion Recommendation Card */}
      <div className="bg-gradient-to-r from-cyan-950/70 via-slate-900 to-indigo-950/70 border-2 border-cyan-500/60 rounded-2xl p-5 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
          <Trophy className="w-32 h-32 text-cyan-400" />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-mono font-bold flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                <span>Rank #1 Genetic Champion</span>
              </span>
              <span className="text-xs font-mono text-cyan-300">
                Evolved at Generation {summary.convergenceGeneration} &bull; +{summary.fitnessImprovementPercent}% Fitness Gain
              </span>
            </div>

            <h3 className="text-xl font-black text-white flex items-center gap-2">
              <span>Suggested Risk-to-Reward: 1:{champion.riskRewardRatio}</span>
              <span className="text-sm font-normal text-slate-300">
                ({champion.atrSlMultiplier.toFixed(2)}x SL &bull; {champion.atrTpMultiplier.toFixed(2)}x TP)
              </span>
            </h3>

            <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
              Out of {summary.totalIterationsEvaluated} simulated ATR multiplier combinations, this chromosome generated the highest
              risk-adjusted edge, outperforming baseline settings by absorbing M1 noise while locking in high-probability expansions.
            </p>

            {/* Comparison Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 font-mono block">Profit Factor</span>
                <div className="text-base font-bold font-mono text-emerald-400">
                  {champion.metrics.profitFactor}x
                </div>
                <span className="text-[9px] text-emerald-500/80 font-mono">Gross Gain / Loss</span>
              </div>

              <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 font-mono block">Win Rate</span>
                <div className="text-base font-bold font-mono text-cyan-300">
                  {champion.metrics.winRate}%
                </div>
                <span className="text-[9px] text-cyan-500/80 font-mono">
                  {champion.metrics.winningTrades}W / {champion.metrics.losingTrades}L
                </span>
              </div>

              <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 font-mono block">Net Realized PnL</span>
                <div className="text-base font-bold font-mono text-emerald-300">
                  +{curr}{champion.metrics.totalNetProfit.toLocaleString(isIndianMarket ? 'en-IN' : 'en-US')}
                </div>
                <span className="text-[9px] text-slate-500 font-mono">After spread & slip</span>
              </div>

              <div className="bg-slate-950/80 p-2.5 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 font-mono block">Max Drawdown</span>
                <div className="text-base font-bold font-mono text-purple-400">
                  {champion.metrics.maxDrawdownPercent}%
                </div>
                <span className="text-[9px] text-purple-500/80 font-mono">-{curr}{champion.metrics.maxDrawdownCurrency}</span>
              </div>
            </div>
          </div>

          {/* Action Column */}
          <div className="flex flex-col gap-3 min-w-[240px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-800 pt-4 lg:pt-0 lg:pl-6 justify-center">
            <div className="text-xs font-mono space-y-1">
              <div className="flex justify-between text-slate-400">
                <span>Active Simulator SL:</span>
                <span className="text-slate-200 font-bold">{currentSlMultiplier.toFixed(2)}x ATR</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Active Simulator TP:</span>
                <span className="text-slate-200 font-bold">{currentTpMultiplier.toFixed(2)}x ATR</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Active R:R:</span>
                <span className="text-slate-200 font-bold">1:{currentRr}</span>
              </div>
            </div>

            <button
              onClick={() => handleApply(champion.atrSlMultiplier, champion.atrTpMultiplier, 'Champion')}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs font-mono flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-cyan-500/25 active:scale-[0.98]"
            >
              <Sparkles className="w-4 h-4 fill-slate-950" />
              <span>Apply Champion Parameters</span>
            </button>

            {/* Copy / Paste Improvement Section */}
            <div className="pt-2 border-t border-slate-800/80 space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyImprovedSnippet(champion)}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono text-cyan-300 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  title="Copy formatted MQL5 code snippet with champion parameters"
                >
                  {copiedParams ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                  <span>{copiedParams ? 'Copied MQL5 Snippet!' : 'Copy Improved MQL5 Code'}</span>
                </button>
              </div>

              {/* Paste Custom Parameters Bar */}
              <div className="space-y-1">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    placeholder="Paste params (e.g. SL: 1.4, TP: 3.2)..."
                    className="flex-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg text-[11px] font-mono text-slate-100 placeholder:text-slate-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePasteCustomParams}
                    className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-[11px] font-mono cursor-pointer transition-colors"
                  >
                    Paste & Apply
                  </button>
                </div>
                {pasteError && (
                  <span className="text-[10px] text-red-400 block font-mono">{pasteError}</span>
                )}
              </div>
            </div>

            <span className="text-[10px] text-center text-slate-500 font-mono block">
              Instantly syncs backtest brackets to {champion.atrSlMultiplier.toFixed(2)}x / {champion.atrTpMultiplier.toFixed(2)}x
            </span>
          </div>
        </div>
      </div>

      {/* Main Analysis Grid: Convergence Chart & Parameter Tuning Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Convergence Chart & R:R Frontier */}
        <div className="lg:col-span-7 space-y-6">
          {/* Convergence Chart Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">
                  Generational Fitness Convergence
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 font-mono border border-cyan-500/20">
                  {generationHistory.length} Generations
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="flex items-center gap-1.5 text-cyan-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
                  <span>Best Fitness</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
                  <span>Population Average</span>
                </span>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={180}>
                <AreaChart
                  data={generationHistory}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="bestFitnessGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="generation"
                    stroke="#64748b"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(val) => `Gen ${val}`}
                  />
                  <YAxis
                    stroke="#64748b"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    domain={['auto', 'auto']}
                  />
                  <RechartsTooltip
                    contentStyle={{
                      backgroundColor: '#090d16',
                      borderColor: '#1e293b',
                      borderRadius: '0.75rem',
                      fontSize: '11px',
                      color: '#f8fafc',
                    }}
                    formatter={(value: any, name: any) => [
                      typeof value === 'number' ? value.toFixed(2) : value,
                      name === 'bestFitness'
                        ? 'Best Fitness'
                        : name === 'avgFitness'
                        ? 'Avg Fitness'
                        : name,
                    ]}
                    labelFormatter={(label) => `Generation ${label}`}
                  />
                  <Area
                    type="monotone"
                    dataKey="bestFitness"
                    stroke="#06b6d4"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#bestFitnessGrad)"
                  />
                  <Line
                    type="monotone"
                    dataKey="avgFitness"
                    stroke="#64748b"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-800 text-xs font-mono">
              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Initial Best Fitness</span>
                <span className="text-sm font-bold text-slate-300">
                  {summary.initialBestFitness.toFixed(2)}
                </span>
                <span className="text-[9px] text-slate-500 block">Generation 0</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Evolved Best Fitness</span>
                <span className="text-sm font-bold text-cyan-400">
                  {summary.finalBestFitness.toFixed(2)}
                </span>
                <span className="text-[9px] text-cyan-500/80 block">
                  +{summary.fitnessImprovementPercent}% Delta
                </span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Convergence Point</span>
                <span className="text-sm font-bold text-emerald-400">
                  Gen {summary.convergenceGeneration}
                </span>
                <span className="text-[9px] text-slate-500 block">Plateau Reached</span>
              </div>
            </div>
          </div>

          {/* Top 10 Hall of Fame Leaderboard */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">
                  Top 10 Evolved ATR Parameter Sets
                </h3>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">
                Deduplicated Pareto Candidates
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] text-slate-500 uppercase">
                    <th className="pb-2">Rank</th>
                    <th className="pb-2">SL (ATR)</th>
                    <th className="pb-2">TP (ATR)</th>
                    <th className="pb-2">Risk:Reward</th>
                    <th className="pb-2">Profit Factor</th>
                    <th className="pb-2">Win Rate</th>
                    <th className="pb-2">Net PnL</th>
                    <th className="pb-2">Max DD</th>
                    <th className="pb-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {topCandidates.map((cand) => {
                    const isRank1 = cand.rank === 1;
                    return (
                      <tr
                        key={cand.id}
                        className={`hover:bg-slate-800/40 transition-colors ${
                          isRank1 ? 'bg-cyan-950/20' : ''
                        }`}
                      >
                        <td className="py-2.5 font-bold">
                          {isRank1 ? (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <Trophy className="w-3 h-3" />
                              <span>#1</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">#{cand.rank}</span>
                          )}
                        </td>
                        <td className="py-2.5 text-slate-200 font-bold">
                          {cand.atrSlMultiplier.toFixed(2)}x
                        </td>
                        <td className="py-2.5 text-slate-200 font-bold">
                          {cand.atrTpMultiplier.toFixed(2)}x
                        </td>
                        <td className="py-2.5 text-cyan-300 font-bold">
                          1:{cand.riskRewardRatio}
                        </td>
                        <td className="py-2.5 text-emerald-400 font-bold">
                          {cand.metrics.profitFactor}x
                        </td>
                        <td className="py-2.5 text-slate-300">
                          {cand.metrics.winRate}%
                        </td>
                        <td className="py-2.5 text-emerald-300">
                          +{curr}{cand.metrics.totalNetProfit.toLocaleString(isIndianMarket ? 'en-IN' : 'en-US')}
                        </td>
                        <td className="py-2.5 text-purple-400">
                          {cand.metrics.maxDrawdownPercent}%
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleApply(cand.atrSlMultiplier, cand.atrTpMultiplier, `Rank #${cand.rank}`)
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              isRank1
                                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                                : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700'
                            }`}
                          >
                            Apply
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column (5 cols): Advanced GA Engine Parameters */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span>Genetic Algorithm Controls</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Engine Tuning</span>
            </div>

            <div className="space-y-4 text-xs font-mono">
              {/* Fitness Metric Selector */}
              <div>
                <label className="text-slate-300 block mb-1.5">
                  Fitness Objective:
                </label>
                <select
                  value={fitnessMetric}
                  onChange={(e) =>
                    setFitnessMetric(
                      e.target.value as 'composite' | 'profit_factor' | 'sharpe_ratio' | 'net_profit' | 'recovery_factor'
                    )
                  }
                  className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 outline-none focus:border-cyan-500"
                >
                  <option value="composite">Multi-Objective Composite (Recommended)</option>
                  <option value="profit_factor">Profit Factor (Gross Gain / Loss)</option>
                  <option value="sharpe_ratio">Sharpe Ratio (Risk-Adjusted Alpha)</option>
                  <option value="recovery_factor">Recovery Factor (Net / Max Drawdown)</option>
                  <option value="net_profit">Net Realized Profit ({curr})</option>
                </select>
              </div>

              {/* Population Size */}
              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Population Size:</span>
                  <span className="font-bold text-cyan-400">{populationSize} candidates/gen</span>
                </div>
                <input
                  type="range"
                  min="16"
                  max="48"
                  step="4"
                  value={populationSize}
                  onChange={(e) => setPopulationSize(parseInt(e.target.value, 10))}
                  className="w-full accent-cyan-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>16 (Fast)</span>
                  <span>48 (Exhaustive)</span>
                </div>
              </div>

              {/* Generations Count */}
              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Generations:</span>
                  <span className="font-bold text-cyan-400">{generationsCount} epochs</span>
                </div>
                <input
                  type="range"
                  min="6"
                  max="20"
                  step="2"
                  value={generationsCount}
                  onChange={(e) => setGenerationsCount(parseInt(e.target.value, 10))}
                  className="w-full accent-cyan-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>6 Gen</span>
                  <span>20 Gen</span>
                </div>
              </div>

              {/* Mutation Rate */}
              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Mutation Probability:</span>
                  <span className="font-bold text-cyan-400">{Math.round(mutationRate * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="0.30"
                  step="0.05"
                  value={mutationRate}
                  onChange={(e) => setMutationRate(parseFloat(e.target.value))}
                  className="w-full accent-cyan-500"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>5% (Conservative)</span>
                  <span>30% (Exploratory)</span>
                </div>
              </div>

              {/* Stop Loss Search Bounds */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <span className="text-slate-400 text-[11px] block">
                  ATR Stop-Loss Search Boundary:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Min SL (x ATR)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.8"
                      max="2.5"
                      value={minAtrSl}
                      onChange={(e) => setMinAtrSl(parseFloat(e.target.value))}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Max SL (x ATR)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="1.5"
                      max="4.0"
                      value={maxAtrSl}
                      onChange={(e) => setMaxAtrSl(parseFloat(e.target.value))}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Take Profit Search Bounds */}
              <div className="space-y-2">
                <span className="text-slate-400 text-[11px] block">
                  ATR Take-Profit Search Boundary:
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Min TP (x ATR)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="1.5"
                      max="3.5"
                      value={minAtrTp}
                      onChange={(e) => setMinAtrTp(parseFloat(e.target.value))}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 outline-none"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Max TP (x ATR)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="3.0"
                      max="7.0"
                      value={maxAtrTp}
                      onChange={(e) => setMaxAtrTp(parseFloat(e.target.value))}
                      className="w-full p-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200 outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Genetic Mechanics Education Card */}
          <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-4 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300 font-bold font-mono">
              <Info className="w-4 h-4 text-cyan-400" />
              <span>How Genetic Parameter Optimization Works</span>
            </div>
            <ul className="text-slate-400 space-y-1.5 text-[11px] leading-relaxed list-disc list-inside">
              <li>
                <strong className="text-slate-300">Elitism:</strong> The top 8% of candidate parameter combinations survive directly to prevent edge regression.
              </li>
              <li>
                <strong className="text-slate-300">Tournament Selection:</strong> Fittest chromosomes compete to pass their ATR bracket traits into subsequent generations.
              </li>
              <li>
                <strong className="text-slate-300">Blend Crossover (BLX-α):</strong> Interpolates between high-performing SL and TP genes to locate unvisited sweet spots.
              </li>
              <li>
                <strong className="text-slate-300">Gaussian Mutation:</strong> Perturbs continuous parameter values to escape local sub-optimal plateaus.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
