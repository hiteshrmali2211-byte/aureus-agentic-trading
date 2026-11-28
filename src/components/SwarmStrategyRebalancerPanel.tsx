import React, { useState, useMemo, useEffect } from 'react';
import {
  AgentHealthPerformanceProfile,
  AgentRebalanceRecommendation,
  SwarmRebalancerAuditSummary,
  calculateSwarmRebalancerAudit,
  applySwarmRebalanceAdjustments,
} from '../utils/agenticSwarmCalculations.ts';
import { StrategyPreset } from '../data/flagshipReport.ts';
import { computeRebalancedStrategyPreset } from '../utils/rebalancerStrategyHelper.ts';
import {
  Sparkles,
  RotateCcw,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  SlidersHorizontal,
  ArrowRight,
  ShieldAlert,
  Sliders,
  Filter,
  Search,
  Check,
  Zap,
  Info,
  Layers,
  Flame,
  ArrowUpRight,
  BarChart2,
  Clock,
  Play,
} from 'lucide-react';

interface SwarmStrategyRebalancerPanelProps {
  agentProfiles: AgentHealthPerformanceProfile[];
  onUpdateAgentProfiles: (updatedProfiles: AgentHealthPerformanceProfile[]) => void;
  onNavigateToTreemap?: () => void;
  incomingStrategy?: StrategyPreset | null;
  isIndianMarket?: boolean;
  onApplyRebalancedParameters?: (params: { atrSlMultiplier: number; atrTpMultiplier: number; riskPercent: number }) => void;
  onDeployToScalper?: (strategy: StrategyPreset) => void;
  onNavigateToSimulator?: () => void;
}

export const SwarmStrategyRebalancerPanel: React.FC<SwarmStrategyRebalancerPanelProps> = ({
  agentProfiles,
  onUpdateAgentProfiles,
  onNavigateToTreemap,
  incomingStrategy,
  isIndianMarket = true,
  onApplyRebalancedParameters,
  onDeployToScalper,
  onNavigateToSimulator,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | 'CRITICAL_LAG' | 'MODERATE_LAG' | 'MILD_DRIFT' | 'rebalanced'>('all');
  const [pillarFilter, setPillarFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [rebalanceSuccessNotice, setRebalanceSuccessNotice] = useState<string | null>(null);
  const [strategyCalibrated, setStrategyCalibrated] = useState<boolean>(false);

  // Reset calibration banner when a new incoming strategy arrives
  useEffect(() => {
    if (incomingStrategy) {
      setStrategyCalibrated(false);
    }
  }, [incomingStrategy?.id]);

  // Compute rebalancer audit from current profiles
  const auditSummary: SwarmRebalancerAuditSummary = useMemo(() => {
    return calculateSwarmRebalancerAudit(agentProfiles, 0, isIndianMarket);
  }, [agentProfiles, isIndianMarket]);

  // Compute rebalanced strategy calibration when an incoming strategy exists (or synthesize active fleet preset)
  const effectiveTargetStrategy: StrategyPreset = useMemo(() => {
    if (incomingStrategy) return incomingStrategy;
    return {
      id: 'swarm-active-default',
      name: isIndianMarket
        ? 'NIFTY 50 Swarm Consensus Micro-Scalper'
        : 'XAU/USD Swarm Consensus Micro-Scalper',
      category: 'HFT / Scalping',
      timeframe: 'M1 / 1-Min',
      winRate: auditSummary.cohortAvgWinRate,
      profitFactor: 2.45,
      sharpeRatio: 2.85,
      maxDrawdown: 3.6,
      expectedReturn: '+22.4% / month',
      description: 'Active swarm fleet consensus strategy ready for mean-reversion rebalancing.',
      symbol: isIndianMarket ? 'NIFTY' : 'XAU/USD',
      source: 'rebalancer',
      parameters: {
        magicNumber: 108224,
        riskPercent: 1.0,
        atrPeriod: 14,
        atrSlMultiplier: 1.4,
        atrTpMultiplier: 2.7,
        maxSpreadPips: 0.1,
        maxSlippagePips: 2,
        trailingStopPips: 6,
        trailingStepPips: 2,
        breakEvenPips: 4,
        targetPts: 10,
        slPts: 5,
        trailingStopPts: 6,
      },
      mql5Code: '# Rebalanced Swarm Strategy',
    };
  }, [incomingStrategy, auditSummary.cohortAvgWinRate, isIndianMarket]);

  const calibratedSummary = useMemo(() => {
    return computeRebalancedStrategyPreset(effectiveTargetStrategy, auditSummary, isIndianMarket);
  }, [effectiveTargetStrategy, auditSummary, isIndianMarket]);

  // Already rebalanced count
  const rebalancedCount = useMemo(() => {
    return agentProfiles.filter((a) => a.rebalanced).length;
  }, [agentProfiles]);

  // Filter recommendations
  const filteredRecommendations = useMemo(() => {
    return auditSummary.recommendations.filter((rec) => {
      // Rebalanced filter check
      if (severityFilter === 'rebalanced') {
        if (!rec.isApplied) return false;
      } else if (severityFilter !== 'all') {
        if (rec.severity !== severityFilter) return false;
      }

      // Pillar filter
      if (pillarFilter !== 'all' && rec.category !== pillarFilter) return false;

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          rec.agentName.toLowerCase().includes(q) ||
          rec.institutionOrOrigin.toLowerCase().includes(q) ||
          rec.diagnosedCause.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [auditSummary.recommendations, severityFilter, pillarFilter, searchQuery]);

  // 1-Click apply mean reversion to all underperforming agents + calibrate active strategy
  const handleApplyAllMeanReversion = () => {
    const result = applySwarmRebalanceAdjustments(agentProfiles);
    onUpdateAgentProfiles(result.updatedProfiles);
    setStrategyCalibrated(true);
    if (onApplyRebalancedParameters) {
      onApplyRebalancedParameters({
        atrSlMultiplier: calibratedSummary.rebalancedSlMultiplier,
        atrTpMultiplier: calibratedSummary.rebalancedTpMultiplier,
        riskPercent: calibratedSummary.rebalancedPreset.parameters.riskPercent,
      });
    }
    setRebalanceSuccessNotice(
      `Mean-reversion calibration deployed to ${result.rebalancedCount} agents & "${effectiveTargetStrategy.name}" rebalanced (+${calibratedSummary.rebalancedTargetPts}/-${calibratedSummary.rebalancedSlPts} ${isIndianMarket ? 'pts' : 'pips'})! Ready to apply for scalping.`
    );
    setTimeout(() => setRebalanceSuccessNotice(null), 8000);
  };

  // Dedicated calibrate strategy button handler
  const handleCalibrateStrategyOnly = () => {
    if (auditSummary.underperformingCount > 0) {
      const result = applySwarmRebalanceAdjustments(agentProfiles);
      onUpdateAgentProfiles(result.updatedProfiles);
    }
    setStrategyCalibrated(true);
    if (onApplyRebalancedParameters) {
      onApplyRebalancedParameters({
        atrSlMultiplier: calibratedSummary.rebalancedSlMultiplier,
        atrTpMultiplier: calibratedSummary.rebalancedTpMultiplier,
        riskPercent: calibratedSummary.rebalancedPreset.parameters.riskPercent,
      });
    }
    setRebalanceSuccessNotice(
      `"${effectiveTargetStrategy.name}" rebalanced to ${calibratedSummary.rebalancedSlMultiplier}x SL / ${calibratedSummary.rebalancedTpMultiplier}x TP (Simulated Win Rate ${calibratedSummary.projectedWinRate}%). Click "Apply Rebalanced Strategy to Scalper Bot" to continue.`
    );
  };

  // 1-Click apply to critical lag only
  const handleApplyCriticalOnly = () => {
    const criticalIds = auditSummary.recommendations
      .filter((r) => r.severity === 'CRITICAL_LAG')
      .map((r) => r.agentId);

    const result = applySwarmRebalanceAdjustments(agentProfiles, criticalIds);
    onUpdateAgentProfiles(result.updatedProfiles);
    setStrategyCalibrated(true);
    setRebalanceSuccessNotice(
      `Applied high-priority mean-reversion brackets to ${result.rebalancedCount} critical lag agents.`
    );
    setTimeout(() => setRebalanceSuccessNotice(null), 5000);
  };

  // Individual agent rebalance
  const handleApplySingleAgent = (agentId: string, agentName: string) => {
    const result = applySwarmRebalanceAdjustments(agentProfiles, [agentId]);
    onUpdateAgentProfiles(result.updatedProfiles);
    setRebalanceSuccessNotice(`Mean-reversion calibrated for ${agentName}.`);
    setTimeout(() => setRebalanceSuccessNotice(null), 4000);
  };


  const getSeverityBadge = (severity: 'CRITICAL_LAG' | 'MODERATE_LAG' | 'MILD_DRIFT') => {
    switch (severity) {
      case 'CRITICAL_LAG':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1">
            <Flame className="w-3 h-3 text-rose-400" />
            <span>Critical Lag (&Delta; &le; -5%)</span>
          </span>
        );
      case 'MODERATE_LAG':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 text-amber-400" />
            <span>Moderate Lag (-5% &lt; &Delta; &le; -2%)</span>
          </span>
        );
      case 'MILD_DRIFT':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-yellow-500/20 text-yellow-300 border border-yellow-500/40 flex items-center gap-1">
            <Clock className="w-3 h-3 text-yellow-400" />
            <span>Mild Drift (-2% &lt; &Delta; &lt; 0%)</span>
          </span>
        );
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-6">
      {/* Header and Rebalance Overview */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 font-mono text-xs mb-2">
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            <span>Automated Strategy Rebalancer &bull; Mean-Reversion Optimizer</span>
            <span className="text-slate-500">&bull;</span>
            <span className="font-bold">Cohort Benchmark: {auditSummary.cohortAvgWinRate}%</span>
          </div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-purple-400" />
            <span>Fleet Microstructure Audit & Mean-Reversion Parameter Calibration</span>
          </h2>
          <p className="text-xs text-slate-400 max-w-3xl mt-1 leading-relaxed">
            Continuously compares each agent&apos;s 24-hour win-rate against the cohort benchmark mean (
            <span className="text-cyan-400 font-bold">{auditSummary.cohortAvgWinRate}%</span>). Isolates models exhibiting statistical drift, diagnoses microstructure friction (premature stop-outs, slippage, ATR bracket mismatch), and suggests mean-reverting ATR SL/TP and weight modifications.
          </p>
        </div>

        {/* Global 1-Click Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          {onNavigateToTreemap && (
            <button
              onClick={onNavigateToTreemap}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>View Health Treemap</span>
            </button>
          )}

          <button
            onClick={handleApplyCriticalOnly}
            disabled={auditSummary.criticalLagCount === 0}
            className="px-3.5 py-2 rounded-xl bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/40 text-rose-200 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
            <span>Rebalance Critical ({auditSummary.criticalLagCount})</span>
          </button>

          <button
            onClick={handleApplyAllMeanReversion}
            disabled={auditSummary.underperformingCount === 0}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 text-white text-xs font-mono font-black flex items-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-purple-500/25 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Apply 1-Click Mean Reversion ({auditSummary.underperformingCount} Agents)</span>
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {rebalanceSuccessNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{rebalanceSuccessNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            {onDeployToScalper && (
              <button
                type="button"
                onClick={() => onDeployToScalper(calibratedSummary.rebalancedPreset)}
                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
              >
                <Zap className="w-3.5 h-3.5 fill-slate-950" />
                <span>Apply Rebalanced Strategy to Scalper Bot</span>
              </button>
            )}
            <button
              onClick={() => setRebalanceSuccessNotice(null)}
              className="text-emerald-400 hover:text-white cursor-pointer px-1"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* TARGET STRATEGY REBALANCING & DIRECT SCALPER DEPLOYMENT CARD */}
      <div className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-all ${
        strategyCalibrated
          ? 'bg-gradient-to-r from-emerald-950/50 via-slate-900 to-cyan-950/40 border-emerald-500/50 shadow-lg shadow-emerald-950/30'
          : 'bg-gradient-to-r from-purple-950/40 via-slate-950/90 to-indigo-950/40 border-purple-500/40 shadow-lg'
      }`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                strategyCalibrated
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-purple-500/20 text-purple-300 border-purple-500/40'
              }`}>
                {strategyCalibrated ? 'STRATEGY REBALANCED & READY' : incomingStrategy ? 'SYNTHESIZED STRATEGY RECEIVED' : 'ACTIVE FLEET STRATEGY CALIBRATION'}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Symbol: <strong className="text-amber-300">{effectiveTargetStrategy.symbol || (isIndianMarket ? 'NIFTY' : 'XAU/USD')}</strong> &bull; {effectiveTargetStrategy.timeframe}
              </span>
            </div>
            <h3 className="text-sm sm:text-base font-black text-white">
              {strategyCalibrated ? calibratedSummary.rebalancedPreset.name : effectiveTargetStrategy.name}
            </h3>
            <p className="text-[11px] text-slate-400 max-w-2xl">
              Mean-reversion calibration eliminates premature stop-outs and adapts ATR &amp; {isIndianMarket ? 'micro-point' : 'pip'} brackets before applying the rebalanced strategy directly to live scalping.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!strategyCalibrated && (
              <button
                type="button"
                onClick={handleCalibrateStrategyOnly}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Rebalance Strategy Parameters</span>
              </button>
            )}

            {onNavigateToSimulator && (
              <button
                type="button"
                onClick={() => {
                  if (onApplyRebalancedParameters) {
                    onApplyRebalancedParameters({
                      atrSlMultiplier: calibratedSummary.rebalancedSlMultiplier,
                      atrTpMultiplier: calibratedSummary.rebalancedTpMultiplier,
                      riskPercent: calibratedSummary.rebalancedPreset.parameters.riskPercent,
                    });
                  }
                  onNavigateToSimulator();
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Test in Simulator</span>
              </button>
            )}

            {onDeployToScalper && (
              <button
                type="button"
                onClick={() => {
                  if (!strategyCalibrated) {
                    setStrategyCalibrated(true);
                  }
                  onDeployToScalper(calibratedSummary.rebalancedPreset);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 text-xs font-mono font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-orange-500/20 active:scale-95"
              >
                <Zap className="w-4 h-4 fill-slate-950" />
                <span>Deploy Rebalanced Strategy to Scalper Bot</span>
              </button>
            )}
          </div>
        </div>

        {/* Before -> After Parameter Diff Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80 text-xs font-mono">
          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">ATR Stop-Loss Multiplier</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="line-through text-slate-500">{calibratedSummary.originalSlMultiplier.toFixed(2)}x</span>
              <ArrowRight className="w-3 h-3 text-cyan-400" />
              <span className="font-bold text-emerald-400">{calibratedSummary.rebalancedSlMultiplier.toFixed(2)}x</span>
            </div>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">ATR Take-Profit Multiplier</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="line-through text-slate-500">{calibratedSummary.originalTpMultiplier.toFixed(2)}x</span>
              <ArrowRight className="w-3 h-3 text-cyan-400" />
              <span className="font-bold text-emerald-400">{calibratedSummary.rebalancedTpMultiplier.toFixed(2)}x</span>
            </div>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Scalper Bracket ({isIndianMarket ? 'Pts' : 'Pips'})</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="line-through text-slate-500">+{calibratedSummary.originalTargetPts}/-{calibratedSummary.originalSlPts}</span>
              <ArrowRight className="w-3 h-3 text-cyan-400" />
              <span className="font-bold text-amber-300">+{calibratedSummary.rebalancedTargetPts}/-{calibratedSummary.rebalancedSlPts} {isIndianMarket ? 'pts' : 'pips'}</span>
            </div>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Projected Win-Rate &amp; Sharpe</span>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="font-bold text-emerald-400">{calibratedSummary.projectedWinRate}%</span>
              <span className="text-[10px] text-emerald-500">(+{calibratedSummary.winRateLift}%)</span>
              <span className="text-slate-600">&bull;</span>
              <span className="font-bold text-cyan-300">{calibratedSummary.projectedSharpe} SR</span>
            </div>
          </div>
        </div>
      </div>

      {/* Audit KPI Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono">
        <div className="bg-slate-950/80 p-3 rounded-xl border border-cyan-900/40 bg-cyan-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-cyan-400/80 block">Cohort Average Win-Rate</span>
          <div className="text-base font-bold text-cyan-300 flex items-center gap-1">
            <TrendingUp className="w-4 h-4 text-cyan-400" />
            <span>{auditSummary.cohortAvgWinRate}%</span>
          </div>
          <span className="text-[9px] text-slate-500 block">224 Total Agent Fleet</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-rose-900/40 bg-rose-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-rose-400/80 block">Underperforming (&Delta; &lt; 0)</span>
          <div className="text-base font-bold text-rose-300">
            {auditSummary.underperformingCount} / {auditSummary.totalAgentsAudited}
          </div>
          <span className="text-[9px] text-slate-500 block">Below Cohort Mean</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-emerald-900/40 bg-emerald-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-emerald-400/80 block">At or Above Mean</span>
          <div className="text-base font-bold text-emerald-400">
            {auditSummary.atOrAboveMeanCount} Agents
          </div>
          <span className="text-[9px] text-slate-500 block">Benchmark Compliant</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-rose-900/30 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-slate-400 block">Critical Lag (&Delta; &le; -5%)</span>
          <div className="text-base font-bold text-rose-400">
            {auditSummary.criticalLagCount}
          </div>
          <span className="text-[9px] text-slate-500 block">Immediate Action Required</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-purple-900/40 bg-purple-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-purple-400/80 block">Projected Fleet Lift</span>
          <div className="text-base font-bold text-purple-300">
            +{auditSummary.projectedFleetWinRateLift}% WR
          </div>
          <span className="text-[9px] text-slate-500 block">+{auditSummary.projectedFleetSharpeLift} Sharpe Lift</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-slate-400 block">Rebalanced Nodes</span>
          <div className="text-base font-bold text-cyan-400">
            {rebalancedCount}
          </div>
          <span className="text-[9px] text-slate-500 block">Mean Reverted</span>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-950/90 border border-slate-800 p-2.5 rounded-xl text-xs font-mono">
        {/* Severity Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-900 rounded-lg border border-slate-800">
          <button
            onClick={() => setSeverityFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              severityFilter === 'all'
                ? 'bg-purple-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            All Underperforming ({auditSummary.underperformingCount})
          </button>
          <button
            onClick={() => setSeverityFilter('CRITICAL_LAG')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              severityFilter === 'CRITICAL_LAG'
                ? 'bg-rose-600 text-white'
                : 'text-rose-400 hover:text-white'
            }`}
          >
            Critical Lag ({auditSummary.criticalLagCount})
          </button>
          <button
            onClick={() => setSeverityFilter('MODERATE_LAG')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              severityFilter === 'MODERATE_LAG'
                ? 'bg-amber-600 text-white'
                : 'text-amber-400 hover:text-white'
            }`}
          >
            Moderate Lag ({auditSummary.moderateLagCount})
          </button>
          <button
            onClick={() => setSeverityFilter('MILD_DRIFT')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              severityFilter === 'MILD_DRIFT'
                ? 'bg-yellow-600 text-white'
                : 'text-yellow-400 hover:text-white'
            }`}
          >
            Mild Drift ({auditSummary.mildDriftCount})
          </button>
          <button
            onClick={() => setSeverityFilter('rebalanced')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all cursor-pointer ${
              severityFilter === 'rebalanced'
                ? 'bg-cyan-600 text-white'
                : 'text-cyan-400 hover:text-white'
            }`}
          >
            Rebalanced ({rebalancedCount})
          </button>
        </div>

        {/* Search and Pillar Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 flex-1 min-w-[260px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Search underperforming agent..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent text-white text-xs focus:outline-none placeholder-slate-500 w-full"
            />
          </div>

          <select
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-purple-500 cursor-pointer"
          >
            <option value="all">All Pillars</option>
            <option value="frontier_ai">Frontier AI & LLMs</option>
            <option value="strategy_optimizer">Strategy Self-Improvement</option>
            <option value="multi_account_dispatcher">Multi-Account Dispatchers</option>
            <option value="microstructure_engine">Microstructure & L2 Order Flow</option>
            <option value="hedge_fund_director">Hedge Fund Quant Directors</option>
            <option value="research_lab">Academic Quantitative Labs</option>
          </select>
        </div>
      </div>

      {/* Recommendations Cards List */}
      <div className="space-y-3.5">
        {filteredRecommendations.length === 0 ? (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-xs font-mono space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
            <p className="text-white font-bold">No agents matching this criteria require rebalancing.</p>
            <p className="text-slate-500">
              Either all agents in this cohort meet or exceed the benchmark, or all targeted agents have been mean-reverted.
            </p>
          </div>
        ) : (
          filteredRecommendations.map((rec) => {
            return (
              <div
                key={rec.agentId}
                className={`bg-slate-950/80 border rounded-xl p-4 transition-all duration-150 font-mono text-xs ${
                  rec.isApplied
                    ? 'border-cyan-500/30 bg-cyan-950/10'
                    : rec.severity === 'CRITICAL_LAG'
                    ? 'border-rose-500/30 hover:border-rose-500/60'
                    : rec.severity === 'MODERATE_LAG'
                    ? 'border-amber-500/30 hover:border-amber-500/60'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  {/* Left Column: Agent Info & Diagnostics */}
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{rec.agentName}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                        {rec.institutionOrOrigin}
                      </span>
                      {getSeverityBadge(rec.severity)}
                      {rec.isApplied && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          <span>Rebalanced</span>
                        </span>
                      )}
                    </div>

                    {/* Microstructure Diagnosis */}
                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5 text-slate-300 text-xs">
                      <div className="text-[10px] text-slate-500 uppercase tracking-wider font-bold mb-0.5 flex items-center gap-1.5">
                        <Info className="w-3 h-3 text-cyan-400" />
                        <span>Microstructure Root Cause:</span>
                      </div>
                      <p className="text-slate-300 text-[11px] leading-relaxed">
                        {rec.diagnosedCause}
                      </p>
                    </div>

                    {/* Win Rate Delta Comparison Strip */}
                    <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Agent 24h Win-Rate:</span>
                        <span className="font-bold text-rose-400">{rec.winRate}%</span>
                      </div>
                      <div className="text-slate-600">&bull;</div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Cohort Average:</span>
                        <span className="font-bold text-cyan-300">{rec.cohortAvgWinRate}%</span>
                      </div>
                      <div className="text-slate-600">&bull;</div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Variance (&Delta;):</span>
                        <span className="font-bold text-rose-400">{rec.winRateDelta.toFixed(1)}%</span>
                      </div>
                      <div className="text-slate-600">&bull;</div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Projected Mean Reversion:</span>
                        <span className="font-bold text-emerald-400 flex items-center gap-1">
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>{rec.expectedWinRateReversion}% (+{rec.expectedSharpeLift} Sharpe)</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Suggested Parameter Adjustments & Action */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 self-stretch lg:self-auto shrink-0">
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 w-full sm:w-auto min-w-[240px] space-y-2 text-xs">
                      <div className="text-[10px] text-purple-400 uppercase tracking-wider font-bold border-b border-slate-800 pb-1 flex items-center justify-between">
                        <span>Suggested Adjustments</span>
                        <Sliders className="w-3 h-3" />
                      </div>

                      <div className="space-y-1.5 text-[11px]">
                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">ATR Stop Loss:</span>
                          <span className="text-slate-300 flex items-center gap-1">
                            <span className="line-through text-slate-500">{rec.currentAtrSl.toFixed(2)}x</span>
                            <ArrowRight className="w-3 h-3 text-cyan-400" />
                            <span className="font-bold text-emerald-400">{rec.suggestedAtrSl.toFixed(2)}x</span>
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">ATR Take Profit:</span>
                          <span className="text-slate-300 flex items-center gap-1">
                            <span className="line-through text-slate-500">{rec.currentAtrTp.toFixed(2)}x</span>
                            <ArrowRight className="w-3 h-3 text-cyan-400" />
                            <span className="font-bold text-emerald-400">{rec.suggestedAtrTp.toFixed(2)}x</span>
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Consensus Weight:</span>
                          <span className="text-slate-300 flex items-center gap-1">
                            <span className="line-through text-slate-500">{rec.currentWeight.toFixed(2)}</span>
                            <ArrowRight className="w-3 h-3 text-cyan-400" />
                            <span className="font-bold text-cyan-300">{rec.suggestedWeight.toFixed(2)}</span>
                          </span>
                        </div>

                        <div className="flex justify-between items-center">
                          <span className="text-slate-500">Trailing Step:</span>
                          <span className="text-amber-300 font-bold">{rec.suggestedTrailingStepPips} {isIndianMarket ? 'pts' : 'pips'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Single Agent Rebalance Button */}
                    <button
                      onClick={() => handleApplySingleAgent(rec.agentId, rec.agentName)}
                      disabled={rec.isApplied}
                      className={`w-full px-3.5 py-2 rounded-xl text-xs font-mono font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                        rec.isApplied
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                          : 'bg-purple-600 hover:bg-purple-500 text-white shadow-md hover:shadow-purple-600/30 active:scale-95'
                      }`}
                    >
                      {rec.isApplied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Mean-Reverted</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Rebalance Agent</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
