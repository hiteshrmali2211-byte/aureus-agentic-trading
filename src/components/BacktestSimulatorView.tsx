import React, { useState, useMemo, useEffect } from 'react';
import {
  LineChart as ChartIcon,
  Play,
  RotateCcw,
  Sliders,
  TrendingUp,
  Percent,
  ShieldCheck,
  Activity,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  Target,
  Shield,
  DollarSign,
  Gauge,
  Sparkles,
  CheckCircle,
  AlertCircle,
  Maximize2,
  Clock,
  Timer,
  ChevronRight,
  BarChart2,
  Table,
  Brain,
  BookOpen,
  Newspaper,
  Dna,
  Users,
  Trash2,
  Plus,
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
  calculateXAUUSDPositionSize,
  calculateAtrBrackets,
  calculateExecutionFriction,
  calculateBacktestMetrics,
  calculateIndianFnOLotCount,
  calculateIndianOptionBrackets,
  calculateIndianFnOFriction,
} from '../utils/algoCalculations.ts';
import { getIndianIndexConfig } from '../utils/indianFnoCalculations.ts';
import { IndianIndexSymbol } from '../types/index.ts';
import { DEFAULT_PRESETS, StrategyPreset } from '../data/flagshipReport.ts';
import { logSessionActivity } from '../utils/sessionManager.ts';
import { D3AtrHeatmap } from './D3AtrHeatmap.tsx';
import { WalkForwardOptimizationPanel } from './WalkForwardOptimizationPanel.tsx';
import { AIModelInsightsTab } from './AIModelInsightsTab.tsx';
import { TradeJournalComponent } from './TradeJournalComponent.tsx';
import { NewsSentimentWidget } from './NewsSentimentWidget.tsx';
import { GeneticOptimizerPanel } from './GeneticOptimizerPanel.tsx';

interface BacktestSimulatorViewProps {
  initialRiskPercent?: number;
  initialAtrSl?: number;
  initialAtrTp?: number;
  strategyTitle?: string;
  strategies?: StrategyPreset[];
  selectedStrategyId?: string;
  onSelectStrategy?: (id: string) => void;
  onDeleteStrategy?: (id: string) => void;
  onAddStrategy?: (strat: StrategyPreset) => void;
  onDeployToScalper?: (strategy: StrategyPreset) => void;
  onOpenMql5WithCode?: (code: string, title: string) => void;
  onNavigateToAccounts?: () => void;
  onNavigateToSwarm?: () => void;
  isIndianMarket?: boolean;
}

interface SimulatedTrade {
  id: number;
  time: string;
  type: 'BUY' | 'SELL';
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  exitPrice: number;
  outcome: 'TP' | 'SL';
  pnl: number;
  lots: number;
  pips: number;
}

export const BacktestSimulatorView: React.FC<BacktestSimulatorViewProps> = ({
  initialRiskPercent = 1.0,
  initialAtrSl = 1.5,
  initialAtrTp = 2.8,
  strategyTitle,
  strategies,
  selectedStrategyId: propSelectedId,
  onSelectStrategy,
  onDeleteStrategy,
  onAddStrategy,
  onDeployToScalper,
  onOpenMql5WithCode,
  onNavigateToAccounts,
  onNavigateToSwarm,
  isIndianMarket = false,
}) => {
  const activeStrategies = strategies && strategies.length > 0 ? strategies : DEFAULT_PRESETS;
  // Active Strategy selection
  const [internalStrategyId, setInternalStrategyId] = useState<string>(activeStrategies[0].id);
  const currentStrategyId = propSelectedId || internalStrategyId;

  const curr = isIndianMarket ? '₹' : '$';
  const unitLabel = isIndianMarket ? 'pts' : 'pips';
  const localeStr = isIndianMarket ? 'en-IN' : 'en-US';

  // Simulation Parameters
  const [accountBalance, setAccountBalance] = useState(() => (isIndianMarket ? 250000 : 10000));
  const [riskPercent, setRiskPercent] = useState(initialRiskPercent);
  const [atrSlMultiplier, setAtrSlMultiplier] = useState(initialAtrSl);
  const [atrTpMultiplier, setAtrTpMultiplier] = useState(initialAtrTp);
  const [spreadPips, setSpreadPips] = useState(() => (isIndianMarket ? 0.15 : 1.8));
  const [slippagePips, setSlippagePips] = useState(() => (isIndianMarket ? 0.2 : 0.4));
  const [seed, setSeed] = useState(42);

  // Sync external market switch & initial parameters seamlessly
  useEffect(() => {
    setAccountBalance(isIndianMarket ? 250000 : 10000);
    setSpreadPips(isIndianMarket ? 0.15 : 1.8);
    setSlippagePips(isIndianMarket ? 0.2 : 0.4);
  }, [isIndianMarket]);

  useEffect(() => {
    setRiskPercent(initialRiskPercent);
    setAtrSlMultiplier(initialAtrSl);
    setAtrTpMultiplier(initialAtrTp);
  }, [initialRiskPercent, initialAtrSl, initialAtrTp]);

  const [chartDisplayMode, setChartDisplayMode] = useState<'equity' | 'drawdown'>('equity');
  const [simulationMode, setSimulationMode] = useState<'standard' | 'journal' | 'sentiment' | 'genetic' | 'walk_forward' | 'ai_insights'>('standard');

  // Sync when strategy dropdown changes
  const handleStrategyChange = (stratId: string) => {
    setInternalStrategyId(stratId);
    if (onSelectStrategy) {
      onSelectStrategy(stratId);
    }
    const found = activeStrategies.find((p) => p.id === stratId);
    if (found) {
      setRiskPercent(found.parameters.riskPercent);
      setAtrSlMultiplier(found.parameters.atrSlMultiplier);
      setAtrTpMultiplier(found.parameters.atrTpMultiplier);
      setSpreadPips(found.parameters.maxSpreadPips);
    }
  };

  const currentPreset = activeStrategies.find((p) => p.id === currentStrategyId) || activeStrategies[0] || DEFAULT_PRESETS[0];

  const activeIndianSymbol: IndianIndexSymbol = useMemo(() => {
    const haystack = `${currentPreset.symbol || ''} ${currentPreset.name || ''} ${strategyTitle || ''}`.toUpperCase();
    if (haystack.includes('BANKNIFTY')) return 'BANKNIFTY';
    if (haystack.includes('SENSEX')) return 'SENSEX';
    if (haystack.includes('FINNIFTY')) return 'FINNIFTY';
    return 'NIFTY';
  }, [currentPreset, strategyTitle]);

  const activeIndexConfig = useMemo(() => getIndianIndexConfig(activeIndianSymbol), [activeIndianSymbol]);

  // Generate deterministic simulated trade sequence based on parameters & market mode
  const { trades, equityCurve, metrics } = useMemo(() => {
    const tradeList: SimulatedTrade[] = [];
    const equity: number[] = [accountBalance];
    let currentEquity = accountBalance;

    // Deterministic pseudo-random sequence generator
    let rngState = seed;
    const nextRandom = () => {
      rngState = (rngState * 9301 + 49297) % 233280;
      return rngState / 233280;
    };

    let basePrice = isIndianMarket ? 158.0 : 2640.0;
    const totalSimulatedTrades = 36;

    for (let i = 1; i <= totalSimulatedTrades; i++) {
      const isBuy = nextRandom() > 0.47;
      const type: 'BUY' | 'SELL' = isBuy ? 'BUY' : 'SELL';

      if (isIndianMarket) {
        const atrPts = 6.5 + nextRandom() * 4.5; // Option premium M1 ATR between 6.5 and 11.0 pts
        basePrice = Math.max(85, Math.min(285, basePrice + (nextRandom() - 0.48) * 26));
        const entryPrice = Math.round(basePrice * 20) / 20;

        const brackets = calculateIndianOptionBrackets(entryPrice, atrPts, atrSlMultiplier, atrTpMultiplier);
        const lots = calculateIndianFnOLotCount({
          accountBalanceInr: currentEquity,
          riskPercent,
          slPoints: brackets.slPoints,
          lotSize: activeIndexConfig.lotSize,
        });

        const naturalWinRate = 0.75 - (atrTpMultiplier / atrSlMultiplier) * 0.08 - spreadPips * 0.025;
        const isWin = nextRandom() < naturalWinRate;

        const outcome: 'TP' | 'SL' = isWin ? 'TP' : 'SL';
        const exitPrice = isWin ? brackets.tpPrice : brackets.slPrice;
        const pointsDelta = isWin ? brackets.tpPoints : -brackets.slPoints;

        const friction = calculateIndianFnOFriction({
          entryPremiumInr: entryPrice,
          exitPremiumInr: exitPrice,
          spreadPoints: spreadPips,
          slippagePoints: slippagePips,
          lots,
          lotSize: activeIndexConfig.lotSize,
        });

        const netPnl = Math.round((pointsDelta * friction.quantity - friction.totalFrictionInr) * 100) / 100;
        currentEquity += netPnl;
        equity.push(Math.round(currentEquity * 100) / 100);

        const totalMinutes = 9 * 60 + 18 + i * 9;
        const hour = Math.floor(totalMinutes / 60);
        const minute = totalMinutes % 60;
        const timeStr = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;

        tradeList.push({
          id: i,
          time: timeStr,
          type,
          entryPrice,
          slPrice: brackets.slPrice,
          tpPrice: brackets.tpPrice,
          exitPrice,
          outcome,
          pnl: netPnl,
          lots,
          pips: pointsDelta,
        });
      } else {
        const atr = 1.5 + nextRandom() * 0.9; // ATR between $1.50 and $2.40

        basePrice += (nextRandom() - 0.47) * 4.2;
        const entryPrice = Math.round(basePrice * 100) / 100;

        const brackets = calculateAtrBrackets(entryPrice, atr, type, atrSlMultiplier, atrTpMultiplier);
        const lots = calculateXAUUSDPositionSize({
          accountBalance: currentEquity,
          riskPercent,
          stopLossPips: brackets.slPips,
        });

        // Natural win rate driven by Risk/Reward ratio and spread friction
        const naturalWinRate = 0.74 - (atrTpMultiplier / atrSlMultiplier) * 0.085 - spreadPips * 0.025;
        const isWin = nextRandom() < naturalWinRate;

        const outcome: 'TP' | 'SL' = isWin ? 'TP' : 'SL';
        const exitPrice = isWin ? brackets.tpPrice : brackets.slPrice;
        const grossPips = isWin ? brackets.tpPips : -brackets.slPips;

        const friction = calculateExecutionFriction(Math.abs(grossPips), spreadPips, slippagePips, lots);
        const netPnl = isWin
          ? Math.round((grossPips * 10 * lots - friction.frictionCost) * 100) / 100
          : Math.round((-brackets.slPips * 10 * lots - friction.frictionCost) * 100) / 100;

        currentEquity += netPnl;
        equity.push(Math.round(currentEquity * 100) / 100);

        const hour = 13 + Math.floor(i / 8);
        const minute = (i * 7) % 60;
        const timeStr = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;

        tradeList.push({
          id: i,
          time: timeStr,
          type,
          entryPrice,
          slPrice: brackets.slPrice,
          tpPrice: brackets.tpPrice,
          exitPrice,
          outcome,
          pnl: netPnl,
          lots,
          pips: isWin ? brackets.tpPips : -brackets.slPips,
        });
      }
    }

    const tradeReturns = tradeList.map((t) => t.pnl);
    const summaryMetrics = calculateBacktestMetrics(tradeReturns, accountBalance);

    return { trades: tradeList, equityCurve: equity, metrics: summaryMetrics };
  }, [accountBalance, riskPercent, atrSlMultiplier, atrTpMultiplier, spreadPips, slippagePips, seed, isIndianMarket, activeIndexConfig.lotSize]);

  const handleRerun = () => {
    setSeed((prev) => prev + 1);
    logSessionActivity({
      action: 'BACKTEST_EXECUTED',
      title: `Backtest Executed: ${currentPreset.name}`,
      description: `Run 36-trade simulation on ${isIndianMarket ? `${activeIndianSymbol} F&O` : 'XAU/USD'}. Balance: ${curr}${accountBalance.toLocaleString(localeStr)}, Risk: ${riskPercent}%, SL: ${atrSlMultiplier}x, TP: ${atrTpMultiplier}x`,
      metadata: { strategy: currentPreset.name, balance: accountBalance, risk: riskPercent },
    });
  };

  const handleReset = () => {
    setAccountBalance(isIndianMarket ? 250000 : 10000);
    setRiskPercent(currentPreset.parameters.riskPercent);
    setAtrSlMultiplier(currentPreset.parameters.atrSlMultiplier);
    setAtrTpMultiplier(currentPreset.parameters.atrTpMultiplier);
    setSpreadPips(isIndianMarket ? 0.15 : currentPreset.parameters.maxSpreadPips);
    setSlippagePips(isIndianMarket ? 0.2 : 0.4);
    setSeed(42);
  };

  // Recharts interactive equity curve data formatting
  const rechartsData = useMemo(() => {
    let peak = accountBalance;
    const initialPoint = {
      index: 0,
      tradeNum: 0,
      name: 'Start',
      time: '00:00',
      equity: accountBalance,
      pnl: 0,
      type: 'BASE',
      lots: 0,
      pips: 0,
      outcome: 'START',
      drawdownPct: 0,
    };

    const points = [initialPoint];

    trades.forEach((t, idx) => {
      const eq = equityCurve[idx + 1] ?? accountBalance;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? Math.round(((peak - eq) / peak) * 1000) / 10 : 0;
      points.push({
        index: t.id,
        tradeNum: t.id,
        name: `T#${t.id}`,
        time: t.time,
        equity: Math.round(eq * 100) / 100,
        pnl: t.pnl,
        type: t.type,
        lots: t.lots,
        pips: t.pips,
        outcome: t.outcome,
        drawdownPct: -dd,
      });
    });

    return points;
  }, [trades, equityCurve, accountBalance]);

  const isHealthyRecovery = metrics.recoveryFactor >= 3.0;
  const isModerateRecovery = metrics.recoveryFactor >= 1.5 && metrics.recoveryFactor < 3.0;
  const peakEquity = Math.round(Math.max(...equityCurve));
  const finalEquity = Math.round(equityCurve[equityCurve.length - 1]);
  const netReturnPct = (((finalEquity - accountBalance) / accountBalance) * 100).toFixed(1);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Bar */}
      <div className="bg-slate-900/80 rounded-2xl border border-emerald-500/30 p-5 sm:p-6 shadow-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="space-y-1 relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>{isIndianMarket ? 'NSE/BSE & MCX Derivatives Quant Engine' : 'Integrated Two-Column Quantitative Analytics & Dashboard'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            {isIndianMarket ? 'Indian F&O Micro-Point Scalping Backtest Simulator' : 'XAU/USD Quantitative Backtest & Performance Dashboard'}
          </h1>
          <p className="text-slate-300 text-xs sm:text-sm">
            {isIndianMarket
              ? 'Simulate NIFTY 50, BANKNIFTY, and SENSEX strike scalping with real Indian brokerage frictions (STT, exchange turnover, stamp duty) and point-based brackets.'
              : 'Review the dynamic equity curve while continuously inspecting key performance metrics (Profit Factor, Sharpe, Win Rate, Duration) and fine-tuning friction parameters side-by-side.'}
          </p>
        </div>

        {/* Strategy Switcher Dropdown & Actions */}
        <div className="flex flex-wrap items-center gap-2.5 relative z-10 shrink-0">
          <div className="space-y-0.5">
            <label className="text-[10px] text-slate-400 block font-mono">Strategy:</label>
            <div className="flex items-center gap-1.5">
              <select
                value={currentStrategyId}
                onChange={(e) => handleStrategyChange(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl text-xs text-slate-100 font-medium outline-none cursor-pointer max-w-[220px]"
              >
                {activeStrategies.map((p, idx) => (
                  <option key={`sim-strat-${p.id || 'p'}-${idx}`} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {onDeleteStrategy && activeStrategies.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteStrategy(currentStrategyId)}
                  className="p-1.5 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/40 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                  title="Delete strategy (removes it from all views)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 pt-3 sm:pt-4">
            <button
              onClick={handleRerun}
              className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
              title="Resample tick sequences with random market conditions"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Re-Sample</span>
            </button>
            <button
              onClick={handleReset}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
              title="Reset parameters to strategy defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Mode Switcher: Standard Cumulative Equity Curve vs Trade Journal vs News Sentiment vs WFO vs AI Model Insights */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/60 p-2.5 rounded-2xl border border-slate-800">
        <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono gap-1">
          <button
            id="tab-btn-standard"
            aria-label="Tab Standard Backtest & Heatmap"
            onClick={() => setSimulationMode('standard')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'standard'
                ? 'bg-emerald-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ChartIcon className="w-3.5 h-3.5" />
            <span>Standard Backtest & Heatmap</span>
          </button>
          <button
            id="tab-btn-journal"
            aria-label="Tab Trade Journal"
            onClick={() => setSimulationMode('journal')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'journal'
                ? 'bg-emerald-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-300" />
            <span>Trade Journal</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono">
              Auto-Logged
            </span>
          </button>
          <button
            id="tab-btn-sentiment"
            aria-label="Tab News Sentiment"
            onClick={() => setSimulationMode('sentiment')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'sentiment'
                ? 'bg-amber-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5 text-amber-300" />
            <span>News Sentiment</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-mono">
              Live Score
            </span>
          </button>
          <button
            id="tab-btn-genetic"
            aria-label="Tab Genetic Optimizer"
            onClick={() => setSimulationMode('genetic')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'genetic'
                ? 'bg-cyan-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Dna className="w-3.5 h-3.5 text-cyan-300" />
            <span>Genetic Optimizer</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">
              Auto-Tuning
            </span>
          </button>
          <button
            id="tab-btn-wfo"
            aria-label="Tab Walk Forward Optimization"
            onClick={() => setSimulationMode('walk_forward')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'walk_forward'
                ? 'bg-purple-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-purple-300" />
            <span>Walk-Forward Optimization (WFO)</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 font-mono">
              Anti-Curve-Fitting
            </span>
          </button>
          <button
            id="tab-btn-ai-insights"
            aria-label="Tab AI Model Insights"
            onClick={() => setSimulationMode('ai_insights')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              simulationMode === 'ai_insights'
                ? 'bg-cyan-600 text-white font-bold shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-cyan-300" />
            <span>AI Model Insights</span>
            <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300 font-mono">
              100+ Models
            </span>
          </button>
        </div>

        <div className="text-[11px] font-mono text-slate-400 px-2">
          {simulationMode === 'journal' ? (
            <span className="text-emerald-300 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              <span>Auto-Logged Backtest Executions &bull; Qualitative Refinement Notes</span>
            </span>
          ) : simulationMode === 'sentiment' ? (
            <span className="text-amber-300 flex items-center gap-1.5">
              <Newspaper className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {isIndianMarket
                  ? 'Real-Time Dalal Street & NSE/BSE Flows • Bullish/Bearish Score Cross-Referencing'
                  : 'Real-Time XAU/USD News Feed • Bullish/Bearish Score Cross-Referencing'}
              </span>
            </span>
          ) : simulationMode === 'genetic' ? (
            <span className="text-cyan-300 flex items-center gap-1.5">
              <Dna className="w-3.5 h-3.5 text-cyan-400" />
              <span>Multi-Generation Evolutionary Search &bull; Optimal Risk-to-Reward ATR Suggestions</span>
            </span>
          ) : simulationMode === 'ai_insights' ? (
            <span className="text-cyan-300 flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5 text-cyan-400" />
              <span>Neural Network Input Sensitivity & Multi-Model Strategy Aggregation</span>
            </span>
          ) : simulationMode === 'walk_forward' ? (
            <span className="text-purple-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Training vs Validation Windows &bull; Stitched Pure Out-of-Sample Curve</span>
            </span>
          ) : (
            <span className="text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              <span>Deterministic M1 High-Frequency Scalping Simulation</span>
            </span>
          )}
        </div>
      </div>

      {/* Conditionally Render: Full-Width Views OR Two-Column Quantitative Analytics */}
      {simulationMode === 'journal' ? (
        <TradeJournalComponent
          simulatedTrades={trades}
          strategyId={currentStrategyId}
          strategyName={currentPreset.name}
          isIndianMarket={isIndianMarket}
        />
      ) : simulationMode === 'sentiment' ? (
        <NewsSentimentWidget
          isIndianMarket={isIndianMarket}
          backtestMetrics={{
            winRate: metrics.winRate,
            profitFactor: metrics.profitFactor,
            totalTrades: metrics.totalTrades,
            buyTradesCount: trades.filter((t) => t.type === 'BUY').length,
            sellTradesCount: trades.filter((t) => t.type === 'SELL').length,
            atrSlMultiplier,
            atrTpMultiplier,
          }}
          onApplyRecommendedParams={(sl, tp) => {
            setAtrSlMultiplier(sl);
            setAtrTpMultiplier(tp);
            setSimulationMode('standard');
          }}
        />
      ) : simulationMode === 'genetic' ? (
        <GeneticOptimizerPanel
          currentSlMultiplier={atrSlMultiplier}
          currentTpMultiplier={atrTpMultiplier}
          accountBalance={accountBalance}
          spreadPips={spreadPips}
          slippagePips={slippagePips}
          isIndianMarket={isIndianMarket}
          onApplyParams={(sl, tp) => {
            setAtrSlMultiplier(sl);
            setAtrTpMultiplier(tp);
            setSimulationMode('standard');
          }}
        />
      ) : simulationMode === 'ai_insights' ? (
        <AIModelInsightsTab
          currentSlMultiplier={atrSlMultiplier}
          currentTpMultiplier={atrTpMultiplier}
          currentRiskPercent={riskPercent}
          currentSpreadPips={spreadPips}
          isIndianMarket={isIndianMarket}
          onApplyStrategyParameters={(params) => {
            setAtrSlMultiplier(params.atrSlMultiplier);
            setAtrTpMultiplier(params.atrTpMultiplier);
            setRiskPercent(params.riskPercent);
            setSpreadPips(params.spreadPips);
            setSimulationMode('standard');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ========================================================================= */}
        {/* LEFT COLUMN (lg:col-span-7): VISUAL CHARTS OR WALK-FORWARD OPTIMIZATION */}
        {/* ========================================================================= */}
        <div className="lg:col-span-7 space-y-6">
          {simulationMode === 'walk_forward' ? (
            <WalkForwardOptimizationPanel
              currentSlMultiplier={atrSlMultiplier}
              currentTpMultiplier={atrTpMultiplier}
              accountBalance={accountBalance}
              spreadPips={spreadPips}
              slippagePips={slippagePips}
              isIndianMarket={isIndianMarket}
              onApplyWfoParams={(sl, tp) => {
                setAtrSlMultiplier(sl);
                setAtrTpMultiplier(tp);
              }}
            />
          ) : (
            <>
              {/* Main Chart Card */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            {/* Chart Header & Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ChartIcon className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">
                  {chartDisplayMode === 'equity' ? 'Cumulative Equity Curve' : 'Peak Drawdown Depth (%)'}
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 font-mono border border-emerald-500/20">
                  36 Simulated Trades
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* Equity vs Drawdown Toggle */}
                <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-mono">
                  <button
                    onClick={() => setChartDisplayMode('equity')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      chartDisplayMode === 'equity'
                        ? 'bg-emerald-600 text-white font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Equity ({curr})
                  </button>
                  <button
                    onClick={() => setChartDisplayMode('drawdown')}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                      chartDisplayMode === 'drawdown'
                        ? 'bg-purple-600 text-white font-bold'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Drawdown (%)
                  </button>
                </div>

                <span className="text-xs font-mono text-emerald-400 font-bold hidden sm:inline">
                  Peak: {curr}{peakEquity.toLocaleString(localeStr)}
                </span>
              </div>
            </div>

            {/* Recharts Dynamic Interactive Container */}
            <div className="w-full bg-slate-950/90 rounded-xl p-3 border border-slate-800/80">
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={200}>
                  <AreaChart data={rechartsData} margin={{ top: 10, right: 15, left: 15, bottom: 5 }}>
                    <defs>
                      <linearGradient key="equityGradTwoColKey" id="equityGradTwoCol" x1="0" y1="0" x2="0" y2="1">
                        <stop key="stop-eq-1" offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                        <stop key="stop-eq-2" offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient key="drawdownGradTwoColKey" id="drawdownGradTwoCol" x1="0" y1="0" x2="0" y2="1">
                        <stop key="stop-dd-1" offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                        <stop key="stop-dd-2" offset="95%" stopColor="#a855f7" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis
                      dataKey="name"
                      stroke="#64748b"
                      fontSize={10}
                      tickLine={false}
                      tickFormatter={(val, i) => (i % 6 === 0 ? val : '')}
                    />
                    <YAxis
                      stroke="#64748b"
                      fontSize={10}
                      orientation="right"
                      domain={chartDisplayMode === 'equity' ? ['auto', 'auto'] : [-15, 0]}
                      tickFormatter={(v) =>
                        chartDisplayMode === 'equity' ? `${curr}${Math.round(v).toLocaleString(localeStr)}` : `${v}%`
                      }
                    />
                    <ReferenceLine
                      y={chartDisplayMode === 'equity' ? accountBalance : 0}
                      stroke="#475569"
                      strokeDasharray="4 4"
                      label={
                        chartDisplayMode === 'equity'
                          ? { value: `${curr}${accountBalance.toLocaleString(localeStr)} Initial`, fill: '#64748b', fontSize: 10, position: 'insideTopLeft' }
                          : undefined
                      }
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: '#0b0f19',
                        borderColor: chartDisplayMode === 'equity' ? '#10b981' : '#a855f7',
                        borderRadius: '0.75rem',
                        fontSize: '11px',
                        fontFamily: 'ui-monospace, monospace',
                        color: '#f8fafc',
                      }}
                      formatter={(value: any, _name: any, item: any) => {
                        if (chartDisplayMode === 'equity') {
                          const pnlPrefix = item.payload.pnl >= 0 ? '+' : '-';
                          return [
                            `${curr}${Number(value).toLocaleString(localeStr)} (${pnlPrefix}${curr}${Math.abs(item.payload.pnl).toLocaleString(localeStr)} / ${item.payload.pips} ${unitLabel})`,
                            'Account Equity',
                          ];
                        }
                        return [`${value}%`, 'Peak Drawdown'];
                      }}
                      labelFormatter={(_label, payload) => {
                        const data = payload?.[0]?.payload;
                        if (!data) return '';
                        const dirLabel = isIndianMarket && data.type !== 'BASE' ? (data.type === 'BUY' ? 'BUY CE' : 'BUY PE') : data.type;
                        const lotsLabel = isIndianMarket ? Math.round(data.lots) : data.lots;
                        return `${data.name} (${data.time}) - ${dirLabel} ${lotsLabel} lots [${data.outcome}]`;
                      }}
                    />
                    {chartDisplayMode === 'equity' ? (
                      <Area
                        type="monotone"
                        dataKey="equity"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        fillOpacity={1}
                        fill="url(#equityGradTwoCol)"
                        activeDot={{ r: 6, fill: '#34d399', stroke: '#064e3b', strokeWidth: 2 }}
                      />
                    ) : (
                      <Area
                        type="monotone"
                        dataKey="drawdownPct"
                        stroke="#a855f7"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#drawdownGradTwoCol)"
                        activeDot={{ r: 6, fill: '#c084fc', stroke: '#581c87', strokeWidth: 2 }}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Quick Chart Stats Ribbon */}
            <div className="grid grid-cols-3 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800 text-center font-mono text-xs">
              <div>
                <span className="text-[10px] text-slate-500 block">Starting Capital</span>
                <span className="font-bold text-slate-200">{curr}{accountBalance.toLocaleString(localeStr)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Peak Equity</span>
                <span className="font-bold text-emerald-400">{curr}{peakEquity.toLocaleString(localeStr)}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block">Final Result</span>
                <span className="font-bold text-emerald-400">
                  {curr}{finalEquity.toLocaleString(localeStr)} ({Number(netReturnPct) >= 0 ? '+' : ''}{netReturnPct}%)
                </span>
              </div>
            </div>
          </div>

          {/* D3-based ATR Outcome Density Heatmap - Seamlessly rendered in Left Visual Column */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-300 font-mono flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-cyan-400" />
                <span>D3 Heat-Map &bull; Win/Loss Outcome Density vs ATR Multipliers</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                Click cells to dynamically adjust SL/TP
              </span>
            </div>
            <D3AtrHeatmap
              currentSlMultiplier={atrSlMultiplier}
              currentTpMultiplier={atrTpMultiplier}
              spreadPips={spreadPips}
              onSelectAtrParams={(sl, tp) => {
                setAtrSlMultiplier(sl);
                setAtrTpMultiplier(tp);
              }}
            />
          </div>

          {/* Simulated Trade Execution Log Table */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span>Simulated Trade Log ({trades.length} Executions)</span>
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                Net Result: {metrics.winningTrades}W / {metrics.losingTrades}L
              </span>
            </div>

            <div className="overflow-x-auto max-h-[300px] overflow-y-auto scrollbar-thin">
              <table className="w-full text-left text-xs font-mono">
                <thead className="sticky top-0 bg-slate-950 border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Time</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Entry</th>
                    <th className="py-2 px-3">SL</th>
                    <th className="py-2 px-3">TP</th>
                    <th className="py-2 px-3">{isIndianMarket ? 'Lots (F&O)' : 'Lots'}</th>
                    <th className="py-2 px-3">{isIndianMarket ? 'Pts' : 'Pips'}</th>
                    <th className="py-2 px-3 text-right">Net PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850">
                  {trades.slice(0, 20).map((t, idx) => (
                    <tr key={`sim-trade-${t.id}-${idx}`} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-1.5 px-3 text-slate-500">{t.id}</td>
                      <td className="py-1.5 px-3 text-slate-400">{t.time}</td>
                      <td className="py-1.5 px-3">
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                            t.type === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'
                          }`}
                        >
                          {t.type === 'BUY' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                          {isIndianMarket ? (t.type === 'BUY' ? 'BUY CE' : 'BUY PE') : t.type}
                        </span>
                      </td>
                      <td className="py-1.5 px-3 text-slate-200">{curr}{t.entryPrice.toFixed(2)}</td>
                      <td className="py-1.5 px-3 text-slate-400">{curr}{t.slPrice.toFixed(2)}</td>
                      <td className="py-1.5 px-3 text-slate-400">{curr}{t.tpPrice.toFixed(2)}</td>
                      <td className="py-1.5 px-3 text-slate-300">{isIndianMarket ? Math.round(t.lots) : t.lots.toFixed(2)}</td>
                      <td className="py-1.5 px-3 text-slate-300">
                        {t.pips > 0 ? `+${t.pips.toFixed(1)}` : t.pips.toFixed(1)}
                      </td>
                      <td
                        className={`py-1.5 px-3 text-right font-bold ${
                          t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {t.pnl >= 0 ? `+${curr}${t.pnl.toLocaleString(localeStr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `-${curr}${Math.abs(t.pnl).toLocaleString(localeStr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN (lg:col-span-5): PERFORMANCE DASHBOARD & CONTROLS */}
        {/* ========================================================================= */}
        <div className="lg:col-span-5 space-y-5">
          {/* Section 1: Core Performance Metrics Dashboard (Always Visible Side-by-Side) */}
          <div className="bg-slate-900/80 border border-emerald-500/30 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                  Performance Dashboard
                </h3>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                Live Reactivity
              </span>
            </div>

            {/* 4 Primary KPI Cards in 2x2 Grid */}
            <div className="grid grid-cols-2 gap-3">
              {/* Card 1: Profit Factor */}
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="font-mono text-[10px] uppercase font-bold text-emerald-400 flex items-center gap-1">
                    <TrendingUp className="w-3 h-3" />
                    <span>Profit Factor</span>
                  </span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-emerald-500/15 text-emerald-300">
                    {metrics.profitFactor >= 2.0 ? 'Elite' : metrics.profitFactor >= 1.4 ? 'Viable' : 'Sub-par'}
                  </span>
                </div>
                <div className="text-2xl font-extrabold font-mono text-emerald-400">
                  {metrics.profitFactor}x
                </div>
                <span className="text-[10px] text-slate-500 font-mono mt-1">
                  Gross Win/Loss
                </span>
              </div>

              {/* Card 2: Sharpe Ratio */}
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="font-mono text-[10px] uppercase font-bold text-amber-400 flex items-center gap-1">
                    <Gauge className="w-3 h-3" />
                    <span>Sharpe Ratio</span>
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">Annualized</span>
                </div>
                <div className="text-2xl font-extrabold font-mono text-amber-300">
                  {metrics.sharpeRatio}
                </div>
                <span className="text-[10px] text-slate-500 font-mono mt-1">
                  Risk-Adjusted Alpha
                </span>
              </div>

              {/* Card 3: Win Rate */}
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="font-mono text-[10px] uppercase font-bold text-cyan-400 flex items-center gap-1">
                    <Target className="w-3 h-3" />
                    <span>Win Rate</span>
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">
                    {metrics.winningTrades}W / {metrics.losingTrades}L
                  </span>
                </div>
                <div className="text-2xl font-extrabold font-mono text-cyan-300">
                  {metrics.winRate}%
                </div>
                <span className="text-[10px] text-slate-500 font-mono mt-1">
                  Outcome Density
                </span>
              </div>

              {/* Card 4: Average Duration */}
              <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="font-mono text-[10px] uppercase font-bold text-purple-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>Avg Duration</span>
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">Hold</span>
                </div>
                <div className="text-2xl font-extrabold font-mono text-purple-300">
                  {metrics.avgTradeDurationFormatted}
                </div>
                <span className="text-[10px] text-slate-500 font-mono mt-1">
                  W: {metrics.avgWinDurationFormatted} &bull; L: {metrics.avgLossDurationFormatted}
                </span>
              </div>
            </div>

            {/* Secondary Advanced Quant KPIs Row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/80 text-xs font-mono">
              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Recovery Factor</span>
                <span className="text-sm font-bold text-emerald-400">{metrics.recoveryFactor.toFixed(2)}x</span>
                <span className="text-[9px] text-slate-500 block">Net / Max DD</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Expectancy</span>
                <span className="text-sm font-bold text-amber-400">
                  {metrics.profitPerTrade >= 0
                    ? `+${curr}${metrics.profitPerTrade.toLocaleString(localeStr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : `-${curr}${Math.abs(metrics.profitPerTrade).toLocaleString(localeStr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                <span className="text-[9px] text-slate-500 block">per scalp</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Payoff Ratio</span>
                <span className="text-sm font-bold text-cyan-400">{metrics.payoffRatio}x</span>
                <span className="text-[9px] text-slate-500 block">Avg Win/Loss</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Max Drawdown</span>
                <span className="text-sm font-bold text-purple-400">-{curr}{metrics.maxDrawdownCurrency.toLocaleString(localeStr)}</span>
                <span className="text-[9px] text-slate-500 block">({metrics.maxDrawdownPercent}%)</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Net Profit</span>
                <span className={`text-sm font-bold ${metrics.totalNetProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {metrics.totalNetProfit >= 0 ? `+${curr}${metrics.totalNetProfit.toLocaleString(localeStr)}` : `-${curr}${Math.abs(metrics.totalNetProfit).toLocaleString(localeStr)}`}
                </span>
                <span className="text-[9px] text-slate-500 block">{Number(netReturnPct) >= 0 ? '+' : ''}{netReturnPct}% Eq.</span>
              </div>

              <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-850">
                <span className="text-[10px] text-slate-500 block">Max Streak</span>
                <span className="text-sm font-bold text-slate-200">{metrics.maxConsecutiveWins}W / {metrics.maxConsecutiveLosses}L</span>
                <span className="text-[9px] text-slate-500 block">Consecutive</span>
              </div>
            </div>
          </div>

          {/* Trade Journal Quick Card */}
          <div className="bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl p-4 shadow-xl space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-bold text-white font-mono">Trade Journal & Edge Audit</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                {trades.length} Trades Auto-Logged
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Timestamps, ticket IDs, entry reasons, and PnL automatically captured. Add custom refinement notes for strategy optimization.
            </p>
            <button
              onClick={() => setSimulationMode('journal')}
              className="w-full py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Open Trade Journal & Refinement Notes</span>
              <ChevronRight className="w-3.5 h-3.5 text-emerald-400" />
            </button>
          </div>

          {/* News Sentiment Quick Card */}
          <div className="bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900 border border-amber-500/30 rounded-2xl p-4 shadow-xl space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-white font-mono">
                  {isIndianMarket ? 'Dalal Street Macro News Sentiment' : 'XAU/USD News Sentiment'}
                </span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                +74 Bullish Score
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              {isIndianMarket
                ? 'Real-time Indian financial headlines (RBI, FII/DII Net Flow, Corporate Results) cross-referenced against your backtest win rate.'
                : 'Real-time gold macro headlines (Real Yields, Fed, Sovereign Flows) cross-referenced against your strategy win rate.'}
            </p>
            <button
              onClick={() => setSimulationMode('sentiment')}
              className="w-full py-2 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <Newspaper className="w-3.5 h-3.5" />
              <span>Cross-Reference With Backtest</span>
              <ChevronRight className="w-3.5 h-3.5 text-amber-400" />
            </button>
          </div>

          {/* AI Model Insights Quick Banner */}
          <div className="bg-gradient-to-r from-cyan-950/60 via-slate-900 to-indigo-950/60 border border-cyan-500/40 rounded-2xl p-4 shadow-xl space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold text-white font-mono">100+ AI Models & Directors</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-mono font-bold">
                96.4% Alignment
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Neural network input sensitivities (Order Book Depth, ATR Expansion, Macro Yields, Tick Velocity) drive the baseline SL/TP and friction parameters.
            </p>
            <button
              onClick={() => setSimulationMode('ai_insights')}
              className="w-full py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <Sliders className="w-3.5 h-3.5 text-cyan-300" />
              <span>Inspect Feature Attributions & Select Models</span>
              <ChevronRight className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          </div>

          {/* Genetic ATR Optimizer Quick Card */}
          <div className="bg-gradient-to-r from-cyan-950/40 via-slate-900 to-slate-900 border border-cyan-500/30 rounded-2xl p-4 shadow-xl space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Dna className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold text-white font-mono">Genetic ATR Optimizer</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono font-bold">
                Evolutionary Tuning
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Runs multi-generation backtest iterations across varying ATR Stop-Loss and Take-Profit combinations to suggest the most profitable risk-to-reward parameters.
            </p>
            <button
              onClick={() => setSimulationMode('genetic')}
              className="w-full py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <Dna className="w-3.5 h-3.5" />
              <span>Launch Genetic ATR Optimizer</span>
              <ChevronRight className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          </div>

          {/* Agentic 200+ Swarm Quick Card */}
          <div className="bg-gradient-to-r from-cyan-950/50 via-slate-900 to-indigo-950/50 border border-cyan-500/40 rounded-2xl p-4 shadow-xl space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-400" />
                <span className="text-xs font-bold text-white font-mono">Agentic AI Swarm (224 Agents)</span>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono font-bold">
                Auto-Pilot Active
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              224 autonomous agents continuously self-improve scalping rules, detect microstructure drift, and trade multiple broker accounts simultaneously with atomic synchronization.
            </p>
            <button
              onClick={() => (onNavigateToSwarm ? onNavigateToSwarm() : setSimulationMode('ai_insights'))}
              className="w-full py-2 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Launch Agentic Swarm & Multi-Account Hub</span>
              <ChevronRight className="w-3.5 h-3.5 text-cyan-400" />
            </button>
          </div>

          {/* Section 2: Interactive Parameter & Friction Controls (Global XAU/USD Simulator only; omitted in Indian Quant Backtest Simulator) */}
          {!isIndianMarket ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <span>Simulation Risk & Friction Controls</span>
                </h3>
                <span className="text-[10px] font-mono text-slate-400">Live Calibration</span>
              </div>

              <div className="space-y-3.5 text-xs">
                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Account Balance:</span>
                    <span className="font-mono font-bold text-slate-100">{curr}{accountBalance.toLocaleString(localeStr)}</span>
                  </div>
                  <input
                    type="range"
                    min={1000}
                    max={500000}
                    step={1000}
                    value={accountBalance}
                    onChange={(e) => setAccountBalance(parseFloat(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Risk Per Trade:</span>
                    <span className="font-mono font-bold text-amber-400">{riskPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="3.0"
                    step="0.1"
                    value={riskPercent}
                    onChange={(e) => setRiskPercent(parseFloat(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Stop Loss (ATR Multiple):</span>
                    <span className="font-mono font-bold text-cyan-400">{atrSlMultiplier}x</span>
                  </div>
                  <input
                    type="range"
                    min="1.0"
                    max="3.0"
                    step="0.1"
                    value={atrSlMultiplier}
                    onChange={(e) => setAtrSlMultiplier(parseFloat(e.target.value))}
                    className="w-full accent-cyan-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Take Profit (ATR Multiple):</span>
                    <span className="font-mono font-bold text-emerald-400">{atrTpMultiplier}x</span>
                  </div>
                  <input
                    type="range"
                    min="1.5"
                    max="5.0"
                    step="0.1"
                    value={atrTpMultiplier}
                    onChange={(e) => setAtrTpMultiplier(parseFloat(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Broker Spread:</span>
                    <span className="font-mono font-bold text-purple-400">
                      {spreadPips} pips (${(spreadPips * 0.1).toFixed(2)})
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.05"
                    max="3.5"
                    step="0.05"
                    value={spreadPips}
                    onChange={(e) => setSpreadPips(parseFloat(e.target.value))}
                    className="w-full accent-purple-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1">
                    <span>Execution Slippage:</span>
                    <span className="font-mono font-bold text-slate-300">
                      {slippagePips} pips
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.0"
                    max="1.5"
                    step="0.1"
                    value={slippagePips}
                    onChange={(e) => setSlippagePips(parseFloat(e.target.value))}
                    className="w-full accent-slate-400"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-2">
                <div className="flex items-center gap-2">
                  {onOpenMql5WithCode ? (
                    <button
                      onClick={() => onOpenMql5WithCode(currentPreset.mql5Code, currentPreset.name)}
                      className="flex-1 px-3 py-2 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Open in MQL5 Studio</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                  {onNavigateToAccounts && (
                    <button
                      onClick={onNavigateToAccounts}
                      className="flex-1 px-3 py-2 rounded-xl text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <span>Connect MT5 Demo</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 shadow-2xl">
              <div className="flex items-center gap-2">
                {onDeployToScalper && (
                  <button
                    type="button"
                    onClick={() => {
                      const calibratedStrategy: StrategyPreset = {
                        ...currentPreset,
                        symbol: activeIndianSymbol,
                        source: currentPreset.source || 'preset',
                        parameters: {
                          ...currentPreset.parameters,
                          riskPercent,
                          atrSlMultiplier,
                          atrTpMultiplier,
                          maxSpreadPips: spreadPips,
                          targetPts: currentPreset.parameters.targetPts ?? Math.max(8, Math.round(atrTpMultiplier * 5)),
                          slPts: currentPreset.parameters.slPts ?? Math.max(4, Math.round(atrSlMultiplier * 4)),
                        },
                        winRate: metrics.winRate,
                        profitFactor: metrics.profitFactor,
                        sharpeRatio: metrics.sharpeRatio,
                        maxDrawdown: metrics.maxDrawdownPercent,
                      };
                      onDeployToScalper(calibratedStrategy);
                    }}
                    className="flex-1 px-3 py-2.5 rounded-xl text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>Deploy to Scalper Bot</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {onNavigateToAccounts && (
                  <button
                    onClick={onNavigateToAccounts}
                    className="flex-1 px-3 py-2.5 rounded-xl text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <span>Connect Broker API &amp; MCP</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    )}
  </div>
);
};
