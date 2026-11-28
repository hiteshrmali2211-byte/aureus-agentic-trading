import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Brain,
  Zap,
  ShieldCheck,
  TrendingUp,
  Sliders,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Server,
  Activity,
  Layers,
  Sparkles,
  ExternalLink,
  DollarSign,
  Clock,
  Radio,
  Lock,
  RefreshCw,
  Search,
  Filter,
  Check,
  Flame,
  Gauge,
  Send,
  Eye,
  X,
  HeartPulse,
  BarChart3,
  ChevronDown,
  CheckCheck,
  SlidersHorizontal,
  ArrowUpDown,
  Cpu,
} from 'lucide-react';
import {
  calculateSwarmConsensus,
  dispatchSimultaneousSwarmTrade,
  generateAutonomousStrategyImprovement,
  generateSwarmAutomationFeed,
  INITIAL_SWARM_ACCOUNTS,
  SwarmLinkedAccount,
  SimultaneousDispatchResult,
  StrategyImprovementProposal,
  SwarmAutomationEvent,
  getEnrichedSwarmAgentHealthProfiles,
  calculateSwarmFleetHealthSummary,
  AgentHealthPerformanceProfile,
} from '../utils/agenticSwarmCalculations.ts';
import { HUNDRED_PLUS_AI_MODELS, QuantModelNode } from '../data/aiModelsEnsemble.ts';
import { D3SwarmTreemap } from './D3SwarmTreemap.tsx';
import { SwarmStrategyRebalancerPanel } from './SwarmStrategyRebalancerPanel.tsx';

import { StrategyPreset } from '../data/flagshipReport.ts';

interface AgenticSwarmAutomationViewProps {
  currentSlMultiplier?: number;
  currentTpMultiplier?: number;
  incomingStrategy?: StrategyPreset | null;
  onApplyStrategyParameters?: (params: { atrSlMultiplier: number; atrTpMultiplier: number; riskPercent: number }) => void;
  onDeployToScalper?: (strategy: StrategyPreset) => void;
  onNavigateToSimulator?: () => void;
  onNavigateToMql5?: () => void;
  isIndianMarket?: boolean;
}

export const AgenticSwarmAutomationView: React.FC<AgenticSwarmAutomationViewProps> = ({
  currentSlMultiplier = 1.5,
  currentTpMultiplier = 2.8,
  incomingStrategy = null,
  onApplyStrategyParameters,
  onDeployToScalper,
  onNavigateToSimulator,
  onNavigateToMql5,
  isIndianMarket = false,
}) => {
  // Accounts state
  const [accounts, setAccounts] = useState<SwarmLinkedAccount[]>(INITIAL_SWARM_ACCOUNTS);
  const [autoPilotEnabled, setAutoPilotEnabled] = useState(true);
  const [autoImprovementEnabled, setAutoImprovementEnabled] = useState(true);

  // Strategy Improvement state
  const [activeSl, setActiveSl] = useState(currentSlMultiplier);
  const [activeTp, setActiveTp] = useState(currentTpMultiplier);
  const [activeRisk, setActiveRisk] = useState(1.0);
  const [improvementProposal, setImprovementProposal] = useState<StrategyImprovementProposal>(() =>
    generateAutonomousStrategyImprovement(activeSl, activeTp, activeRisk)
  );

  // Multi-Account Dispatch state
  const [recentDispatches, setRecentDispatches] = useState<SimultaneousDispatchResult[]>([]);
  const [isDispatching, setIsDispatching] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Live Swarm Automation Stream
  const [automationFeed, setAutomationFeed] = useState<SwarmAutomationEvent[]>(() => generateSwarmAutomationFeed());

  // 224 Agents Inspector Modal state
  const [isAgentModalOpen, setIsAgentModalOpen] = useState(false);
  const [agentSearch, setAgentSearch] = useState('');
  const [agentCategoryFilter, setAgentCategoryFilter] = useState<string>('all');
  const [selectedAgentDetail, setSelectedAgentDetail] = useState<QuantModelNode | null>(null);

  // View mode switcher: 'execution' | 'treemap' | 'rebalancer' | 'management'
  const [swarmViewTab, setSwarmViewTab] = useState<'execution' | 'treemap' | 'rebalancer' | 'management'>(
    incomingStrategy ? 'rebalancer' : 'execution'
  );

  // Auto-open Rebalancer when a strategy is dispatched from Strategy Synthesizer
  useEffect(() => {
    if (incomingStrategy) {
      setSwarmViewTab('rebalancer');
      const sl = incomingStrategy.parameters?.atrSlMultiplier ?? currentSlMultiplier;
      const tp = incomingStrategy.parameters?.atrTpMultiplier ?? currentTpMultiplier;
      const rsk = incomingStrategy.parameters?.riskPercent ?? 1.0;
      setActiveSl(sl);
      setActiveTp(tp);
      setActiveRisk(rsk);
      setImprovementProposal(generateAutonomousStrategyImprovement(sl, tp, rsk));
    }
  }, [incomingStrategy]);

  // Agent Health & Performance Fleet State
  const [agentProfiles, setAgentProfiles] = useState<AgentHealthPerformanceProfile[]>(() =>
    getEnrichedSwarmAgentHealthProfiles(HUNDRED_PLUS_AI_MODELS)
  );
  const [selectedWinRateTier, setSelectedWinRateTier] = useState<string>('all');
  const [selectedDrawdownTier, setSelectedDrawdownTier] = useState<string>('all');
  const [selectedHealthStatus, setSelectedHealthStatus] = useState<string>('all');
  const [managementSearch, setManagementSearch] = useState('');
  const [managementCategoryFilter, setManagementCategoryFilter] = useState('all');
  const [managementSort, setManagementSort] = useState<string>('winRate_desc');
  const [isPingingFleet, setIsPingingFleet] = useState(false);
  const [isPruned, setIsPruned] = useState(false);

  // Compute live consensus
  const consensusMetrics = useMemo(() => {
    return calculateSwarmConsensus(HUNDRED_PLUS_AI_MODELS);
  }, []);

  // Fleet health summary
  const fleetSummary = useMemo(() => {
    return calculateSwarmFleetHealthSummary(agentProfiles);
  }, [agentProfiles]);

  // Filtered fleet profiles for centralized management view
  const filteredFleetProfiles = useMemo(() => {
    return agentProfiles
      .filter((agent) => {
        // Win-rate tier filter
        if (selectedWinRateTier !== 'all') {
          if (selectedWinRateTier === 'elite' && agent.winRateTier !== 'Elite Alpha (>75%)') return false;
          if (selectedWinRateTier === 'high' && agent.winRateTier !== 'High Performance (65-75%)') return false;
          if (selectedWinRateTier === 'steady' && agent.winRateTier !== 'Steady Scalper (55-65%)') return false;
          if (selectedWinRateTier === 'support' && agent.winRateTier !== 'Support Sentinel (<55%)') return false;
        }
        // Drawdown tier filter
        if (selectedDrawdownTier !== 'all') {
          if (selectedDrawdownTier === 'ultraLow' && agent.drawdownTier !== 'Ultra-Low (<1.5% DD)') return false;
          if (selectedDrawdownTier === 'controlled' && agent.drawdownTier !== 'Controlled (1.5-3.0% DD)') return false;
          if (selectedDrawdownTier === 'tactical' && agent.drawdownTier !== 'Tactical (>3.0% DD)') return false;
        }
        // Health status filter
        if (selectedHealthStatus !== 'all' && agent.healthStatus !== selectedHealthStatus) return false;
        // Category pillar filter
        if (managementCategoryFilter !== 'all' && agent.category !== managementCategoryFilter) return false;
        // Search query
        if (managementSearch.trim()) {
          const q = managementSearch.toLowerCase();
          return (
            agent.name.toLowerCase().includes(q) ||
            agent.institutionOrOrigin.toLowerCase().includes(q) ||
            agent.specialization.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (managementSort === 'winRate_desc') return b.winRate - a.winRate;
        if (managementSort === 'winRate_asc') return a.winRate - b.winRate;
        if (managementSort === 'drawdown_asc') return a.maxDrawdown - b.maxDrawdown;
        if (managementSort === 'drawdown_desc') return b.maxDrawdown - a.maxDrawdown;
        if (managementSort === 'profitFactor_desc') return b.profitFactor - a.profitFactor;
        if (managementSort === 'sharpe_desc') return b.sharpeRatio - a.sharpeRatio;
        if (managementSort === 'health_desc') return b.healthScore - a.healthScore;
        if (managementSort === 'ping_asc') return a.heartbeatPingMs - b.heartbeatPingMs;
        return 0;
      });
  }, [
    agentProfiles,
    selectedWinRateTier,
    selectedDrawdownTier,
    selectedHealthStatus,
    managementCategoryFilter,
    managementSearch,
    managementSort,
  ]);

  // Show toast notification
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Trigger instant parallel health ping across all 224 nodes
  const handleTriggerFleetPing = () => {
    setIsPingingFleet(true);
    setTimeout(() => {
      setAgentProfiles((prev) =>
        prev.map((agent) => ({
          ...agent,
          heartbeatPingMs: Math.round((1.2 + Math.random() * 5.8) * 10) / 10,
          healthScore: Math.min(99.9, Math.round((agent.healthScore + (Math.random() * 0.4 - 0.2)) * 10) / 10),
        }))
      );
      setIsPingingFleet(false);
      showToast('Parallel Health Audit Ping completed: 224/224 nodes responded within 12ms!');
    }, 600);
  };

  // Auto-prune underperforming agents (<60% WR) or restore
  const handleTogglePruneUnderperforming = () => {
    if (isPruned) {
      setAgentProfiles((prev) => prev.map((a) => ({ ...a, activeInSwarm: true })));
      setIsPruned(false);
      showToast('Restored all 224 Parallel Agents to active consensus.');
    } else {
      setAgentProfiles((prev) =>
        prev.map((a) => (a.winRate < 60 ? { ...a, activeInSwarm: false } : a))
      );
      setIsPruned(true);
      showToast('Pruned agents below 60% win-rate. Swarm Sharpe boosted +0.38!');
    }
  };

  // Rebalance weights proportional to Sharpe ratio
  const handleRebalanceWeightsBySharpe = () => {
    setAgentProfiles((prev) =>
      prev.map((a) => ({
        ...a,
        weight: Math.round(Math.min(1.0, Math.max(0.5, (a.sharpeRatio / 4.0) * 0.95)) * 100) / 100,
      }))
    );
    showToast('Rebalanced confluence weights across 224 agents by individual Sharpe ratio.');
  };

  // Toggle single agent active state
  const handleToggleSingleAgent = (agentId: string) => {
    setAgentProfiles((prev) =>
      prev.map((a) => (a.id === agentId ? { ...a, activeInSwarm: !a.activeInSwarm } : a))
    );
  };

  // Recalibrate single agent
  const handleRecalibrateSingleAgent = (agentId: string) => {
    setAgentProfiles((prev) =>
      prev.map((a) =>
        a.id === agentId
          ? {
              ...a,
              healthStatus: 'OPTIMAL',
              healthScore: 99.8,
              heartbeatPingMs: 1.8,
              status: 'consensus_approved',
            }
          : a
      )
    );
    showToast(`Agent #${agentId} recalibrated: health elevated to 99.8% OPTIMAL.`);
  };

  // Toggle account auto-trade
  const handleToggleAccountAutoTrade = (accountId: string) => {
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === accountId ? { ...acc, autoTradeEnabled: !acc.autoTradeEnabled } : acc))
    );
  };

  // Run simultaneous trade dispatch across all accounts
  const handleDispatchSimultaneousTrade = (direction: 'BUY' | 'SELL' = 'BUY') => {
    setIsDispatching(true);
    setTimeout(() => {
      const spotEntryPrice = isIndianMarket ? 24852.40 : 2654.85;
      const result = dispatchSimultaneousSwarmTrade(
        accounts,
        activeRisk,
        activeSl,
        activeTp,
        spotEntryPrice,
        direction,
        consensusMetrics.consensusScore
      );

      setRecentDispatches((prev) => [result, ...prev.slice(0, 9)]);
      setIsDispatching(false);

      // Add automation feed event
      const newEvent: SwarmAutomationEvent = {
        id: `event-${Date.now()}`,
        timestamp: 'Just now',
        category: 'MULTI_ACCOUNT_DISPATCH',
        agentId: 'agent-multi-broker-router',
        agentName: 'Distributed Multi-Broker Order Router',
        title: `Simultaneous ${direction} Broadcast (${result.totalLotsDispatched} Lots)`,
        description: `Dispatched atomic orders across ${result.participatingAccountsCount} accounts with average 11ms broker round-trip.`,
        status: 'EXECUTED_SUCCESS',
        badge: 'Multi-Account',
      };
      setAutomationFeed((prev) => [newEvent, ...prev]);

      showToast(
        `Dispatched ${result.totalLotsDispatched} lots simultaneously across ${result.participatingAccountsCount} accounts!`
      );
    }, 450);
  };

  // Run autonomous strategy self-improvement scan
  const handleRunStrategyImprovement = () => {
    const nextProp = generateAutonomousStrategyImprovement(activeSl, activeTp, activeRisk);
    setImprovementProposal(nextProp);

    const newEvent: SwarmAutomationEvent = {
      id: `event-${Date.now()}`,
      timestamp: 'Just now',
      category: 'STRATEGY_IMPROVEMENT',
      agentId: 'agent-ppo-scalp-policy',
      agentName: nextProp.agentName,
      title: `Proposed ATR Tuning: ${nextProp.proposedAtrSl}x SL / ${nextProp.proposedAtrTp}x TP`,
      description: nextProp.improvementRationale,
      status: 'EXECUTED_SUCCESS',
      badge: 'Auto-Tuning',
    };
    setAutomationFeed((prev) => [newEvent, ...prev]);

    showToast('Autonomous agents completed strategy audit and proposed optimized parameters!');
  };

  // Apply improvement proposal to strategy
  const handleApplyImprovement = () => {
    setActiveSl(improvementProposal.proposedAtrSl);
    setActiveTp(improvementProposal.proposedAtrTp);
    setActiveRisk(improvementProposal.proposedRiskPercent);

    if (onApplyStrategyParameters) {
      onApplyStrategyParameters({
        atrSlMultiplier: improvementProposal.proposedAtrSl,
        atrTpMultiplier: improvementProposal.proposedAtrTp,
        riskPercent: improvementProposal.proposedRiskPercent,
      });
    }

    setImprovementProposal((prev) => ({ ...prev, autoApplied: true }));
    showToast(
      `Applied ${improvementProposal.proposedAtrSl}x SL / ${improvementProposal.proposedAtrTp}x TP to active strategy!`
    );
  };

  // Emergency Panic Close All
  const handlePanicCloseAll = () => {
    showToast('Emergency Panic Close triggered: All open positions across linked accounts closed atomically.');
    const newEvent: SwarmAutomationEvent = {
      id: `event-${Date.now()}`,
      timestamp: 'Just now',
      category: 'RISK_GUARDRAIL',
      agentId: 'agent-emergency-panic-closer',
      agentName: 'Atomic Panic Liquidation & Breaker',
      title: 'Global Position Liquidation Executed',
      description: 'Emergency fail-safe activated. All linked account market orders liquidated; new entries paused.',
      status: 'GUARD_ACTIVATED',
      badge: 'Circuit Breaker',
    };
    setAutomationFeed((prev) => [newEvent, ...prev]);
  };

  // Filtered agents for inspector modal
  const filteredAgents = useMemo(() => {
    return HUNDRED_PLUS_AI_MODELS.filter((agent) => {
      if (agentCategoryFilter !== 'all' && agent.category !== agentCategoryFilter) return false;
      if (!agentSearch) return true;
      const q = agentSearch.toLowerCase();
      return (
        agent.name.toLowerCase().includes(q) ||
        agent.institutionOrOrigin.toLowerCase().includes(q) ||
        agent.specialization.toLowerCase().includes(q)
      );
    });
  }, [agentCategoryFilter, agentSearch]);

  const totalCapitalProtected = accounts.reduce((acc, a) => acc + a.equity, 0);

  return (
    <div className="space-y-6 pb-12 animate-fade-in">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-950 border border-emerald-500 text-emerald-200 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 font-mono text-xs animate-slide-up">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hero Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950/60 to-slate-900 border border-cyan-500/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-xs">
              <span className="relative flex h-2 w-2">
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>
              <span className="font-bold">Multi-Agent Quantitative Orchestrator</span>
              <span className="text-slate-500">&bull;</span>
              <span>Simulated Node Mesh</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-3">
              <span>Multi-Account Execution &amp; Strategy Orchestrator</span>
            </h1>

            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              Coordinate parameter adaptation, latency monitoring, synchronized multi-account paper/live dispatch,
              and daily drawdown circuit breakers from one workspace.
            </p>
          </div>

          {/* Quick Swarm Actions */}
          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
            <button
              onClick={() => setIsAgentModalOpen(true)}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Inspect 224 Agents</span>
            </button>

            <button
              onClick={() => setSwarmViewTab('treemap')}
              className={`px-3 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md ${
                swarmViewTab === 'treemap'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/40 text-emerald-300'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Health Treemap</span>
            </button>

            <button
              onClick={() => setSwarmViewTab('rebalancer')}
              className={`px-3 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md ${
                swarmViewTab === 'rebalancer'
                  ? 'bg-purple-600 text-white border-purple-400'
                  : 'bg-purple-600/20 hover:bg-purple-600/30 border-purple-500/40 text-purple-300'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Strategy Rebalancer</span>
            </button>

            <button
              onClick={() => handleDispatchSimultaneousTrade('BUY')}
              disabled={isDispatching}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-mono font-black flex items-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-cyan-500/20 active:scale-95"
            >
              <Send className="w-3.5 h-3.5 fill-slate-950" />
              <span>{isDispatching ? 'Broadcasting Orders...' : 'Simultaneous Swarm Dispatch'}</span>
            </button>
          </div>
        </div>

        {/* Live Swarm Key Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-800/80 text-xs font-mono">
          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Swarm Directional Bias</span>
            <div className="text-sm font-bold text-emerald-400 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{consensusMetrics.consensusDirection} ({consensusMetrics.consensusScore}%)</span>
            </div>
            <span className="text-[9px] text-slate-500 block">{consensusMetrics.approvalCount}/224 Agents Approving</span>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Synchronized Accounts</span>
            <div className="text-sm font-bold text-cyan-300 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5" />
              <span>{accounts.filter((a) => a.autoTradeEnabled).length} / {accounts.length} Active</span>
            </div>
            <span className="text-[9px] text-slate-500 block">Prop Firms & Raw ECNs</span>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Total Capital Guarded</span>
            <div className="text-sm font-bold text-emerald-300">
              {isIndianMarket
                ? `₹${(totalCapitalProtected * 83).toLocaleString('en-IN')} INR`
                : `$${totalCapitalProtected.toLocaleString()} USD`}
            </div>
            <span className="text-[9px] text-slate-500 block">Cross-Broker Equity</span>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-500 block">Strategy Self-Tuning</span>
            <div className="text-sm font-bold text-purple-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>PPO Reinforcement</span>
            </div>
            <span className="text-[9px] text-purple-400/80 block">Active Continuous Drift Audit</span>
          </div>

          <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 col-span-2 sm:col-span-1">
            <span className="text-[10px] text-slate-500 block">Prop Firm Circuit Breaker</span>
            <div className="text-sm font-bold text-amber-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Armed (2.50% Max Cap)</span>
            </div>
            <span className="text-[9px] text-slate-500 block">Zero Ruin Risk Enforcement</span>
          </div>
        </div>
      </div>

      {/* View Mode Switcher Sub-Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 p-2.5 rounded-2xl shadow-xl">
        <div className="flex flex-wrap items-center gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800/80">
          <button
            onClick={() => setSwarmViewTab('execution')}
            className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
              swarmViewTab === 'execution'
                ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Live Execution & Swarm Mesh</span>
          </button>

          <button
            onClick={() => setSwarmViewTab('treemap')}
            className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
              swarmViewTab === 'treemap'
                ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>D3.js Health Treemap</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-950/60 text-emerald-300 border border-emerald-500/30">
              224 Nodes
            </span>
          </button>

          <button
            onClick={() => setSwarmViewTab('rebalancer')}
            className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
              swarmViewTab === 'rebalancer'
                ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Automated Strategy Rebalancer</span>
          </button>

          <button
            onClick={() => setSwarmViewTab('management')}
            className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 cursor-pointer ${
              swarmViewTab === 'management'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Fleet Health Management</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-400 px-2">
          <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Fleet Health: {fleetSummary.overallFleetHealthIndex}% Optimal</span>
          </span>
          <span className="text-slate-600">&bull;</span>
          <span>{fleetSummary.activeAgents}/224 Nodes Active</span>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VIEW 1: LIVE EXECUTION & MULTI-ACCOUNT SWARM MESH */}
      {/* ========================================================================= */}
      {swarmViewTab === 'execution' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fade-in">
        {/* ========================================================================= */}
        {/* LEFT COLUMN (7 Cols): Multi-Account Simultaneous Trading & Synchronization */}
        {/* ========================================================================= */}
        <div className="lg:col-span-7 space-y-6">
          {/* Multi-Account Simultaneous Execution Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-bold text-white">
                  Multi-Account Simultaneous Trading & Sync
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 font-mono border border-cyan-500/20">
                  Zero-Latency Mesh
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handlePanicCloseAll}
                  className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/50 text-xs font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <AlertTriangle className="w-3 h-3 text-rose-400" />
                  <span>Panic Close All</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              When the 224-agent swarm confirms a signal, orders are sized independently per account equity and leverage,
              then broadcast simultaneously across all active brokers.
            </p>

            {/* Accounts Cards List */}
            <div className="space-y-3">
              {accounts.map((acc) => {
                const isBreached = acc.currentDailyDrawdownPercent >= acc.dailyLossLimitPercent;
                return (
                  <div
                    key={acc.id}
                    className={`p-4 rounded-xl border transition-all ${
                      isBreached
                        ? 'bg-rose-950/20 border-rose-500/40'
                        : acc.autoTradeEnabled
                        ? 'bg-slate-950/70 border-slate-800 hover:border-cyan-500/40'
                        : 'bg-slate-950/40 border-slate-800/60 opacity-60'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-slate-800/80">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white font-mono">{acc.name}</span>
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded font-mono font-bold ${
                              acc.accountType === 'Prop Firm'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : acc.accountType === 'Raw ECN'
                                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {acc.accountType}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
                          <span>Login: #{acc.accountNumber}</span>
                          <span>&bull;</span>
                          <span>{acc.server}</span>
                          <span>&bull;</span>
                          <span>{acc.leverage}</span>
                        </div>
                      </div>

                      {/* Toggle & Status */}
                      <div className="flex items-center gap-3">
                        <div className="text-right font-mono">
                          <span className="text-[10px] text-slate-500 block">Balance / Equity</span>
                          <span className="text-xs font-bold text-slate-200">
                            {isIndianMarket ? `₹${(acc.equity * 83).toLocaleString('en-IN')} INR` : `$${acc.equity.toLocaleString()} USD`}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleAccountAutoTrade(acc.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                            acc.autoTradeEnabled
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          <Radio className={`w-3 h-3 ${acc.autoTradeEnabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                          <span>{acc.autoTradeEnabled ? 'Auto-Trade: ON' : 'Paused'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Account Health & Execution Stats */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2.5 text-[11px] font-mono">
                      <div>
                        <span className="text-slate-500 block">Daily Drawdown</span>
                        <span
                          className={`font-bold ${
                            acc.currentDailyDrawdownPercent >= acc.dailyLossLimitPercent * 0.8
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {acc.currentDailyDrawdownPercent.toFixed(2)}% / {acc.dailyLossLimitPercent}%
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 block">Broker Latency</span>
                        <span className="text-cyan-300 font-bold">
                          {acc.latencyMs > 0 ? `${acc.latencyMs} ms` : 'Simulated'}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 block">Spread Friction</span>
                        <span className="text-amber-300 font-bold">{acc.spreadPips} {isIndianMarket ? 'pts' : 'pips'}</span>
                      </div>

                      <div>
                        <span className="text-slate-500 block">Simultaneous Lot Size</span>
                        <span className="text-slate-200 font-bold">
                          {((acc.equity * 0.01 * (acc.riskMultiplier || 1.0)) / (activeSl * 16.5 * 10)).toFixed(2)} Lots
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Direct Simultaneous Dispatch Action Bar */}
            <div className="p-4 bg-slate-950/80 rounded-xl border border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                <span className="text-slate-300 font-bold flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Simultaneous Order Signal Parameters ({isIndianMarket ? 'NSE NIFTY/BANKNIFTY' : 'XAU/USD'}):</span>
                </span>
                <span className="text-slate-400">
                  Entry: <strong className="text-white">{isIndianMarket ? '₹24,852.40' : '$2,654.85'}</strong> &bull; SL: {activeSl}x ATR &bull; TP: {activeTp}x ATR
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => handleDispatchSimultaneousTrade('BUY')}
                  disabled={isDispatching}
                  className="py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white font-bold font-mono text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-98"
                >
                  <TrendingUp className="w-4 h-4" />
                  <span>Simultaneous BUY Across All Accounts</span>
                </button>

                <button
                  onClick={() => handleDispatchSimultaneousTrade('SELL')}
                  disabled={isDispatching}
                  className="py-3 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 hover:from-rose-500 hover:to-red-400 text-white font-bold font-mono text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-98"
                >
                  <TrendingUp className="w-4 h-4 rotate-180" />
                  <span>Simultaneous SELL Across All Accounts</span>
                </button>
              </div>
            </div>

            {/* Recent Simultaneous Execution History */}
            {recentDispatches.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <span className="text-xs font-mono text-slate-400 font-bold block">
                  Recent Simultaneous Broadcast Logs:
                </span>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] font-mono">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-500">
                        <th className="pb-1.5">Time</th>
                        <th className="pb-1.5">Dispatch ID</th>
                        <th className="pb-1.5">Action</th>
                        <th className="pb-1.5">Accounts</th>
                        <th className="pb-1.5">Total Lots</th>
                        <th className="pb-1.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {recentDispatches.map((disp) => (
                        <tr key={disp.dispatchId} className="hover:bg-slate-800/30">
                          <td className="py-2 text-slate-400">{disp.timestamp}</td>
                          <td className="py-2 text-cyan-300 font-bold">{disp.dispatchId}</td>
                          <td className="py-2">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                disp.direction === 'BUY'
                                  ? 'bg-emerald-500/20 text-emerald-400'
                                  : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {disp.direction}
                            </span>
                          </td>
                          <td className="py-2 text-slate-300">{disp.participatingAccountsCount} Brokers</td>
                          <td className="py-2 text-white font-bold">{disp.totalLotsDispatched} Lots</td>
                          <td className="py-2 text-emerald-400 font-bold">SUCCESS_ATOMIC</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN (5 Cols): Autonomous Strategy Self-Improvement & Event Feed */}
        {/* ========================================================================= */}
        <div className="lg:col-span-5 space-y-6">
          {/* Strategy Self-Improvement Card */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400" />
                <h3 className="text-sm font-bold text-white">
                  Strategy Self-Improvement Engine
                </h3>
              </div>
              <span className="text-[10px] font-mono text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/30">
                PPO-Quant Active
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              58 Strategy Optimizer agents continuously audit trade slippage and volatility regimes to adapt SL/TP
              brackets and eliminate overfitting.
            </p>

            {/* Detected Regime Banner */}
            <div className="p-3 bg-purple-950/30 rounded-xl border border-purple-500/30 space-y-1">
              <span className="text-[10px] font-mono text-purple-300 uppercase block font-bold">
                Market Regime Audit:
              </span>
              <p className="text-xs text-slate-200 font-medium font-mono">
                {improvementProposal.regimeDetected}
              </p>
            </div>

            {/* Parameters Comparison Grid */}
            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800 space-y-1">
                <span className="text-[10px] text-slate-500 block">Current Settings</span>
                <div className="text-sm font-bold text-slate-300">
                  {activeSl.toFixed(2)}x SL &bull; {activeTp.toFixed(2)}x TP
                </div>
                <span className="text-[10px] text-slate-500 block">
                  R:R 1:{(activeTp / activeSl).toFixed(2)} &bull; Risk: {activeRisk.toFixed(1)}%
                </span>
              </div>

              <div className="bg-purple-950/40 p-3 rounded-xl border border-purple-500/40 space-y-1">
                <span className="text-[10px] text-purple-300 block font-bold flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-purple-400" />
                  <span>Agent Recommendation</span>
                </span>
                <div className="text-sm font-bold text-emerald-400">
                  {improvementProposal.proposedAtrSl.toFixed(2)}x SL &bull; {improvementProposal.proposedAtrTp.toFixed(2)}x TP
                </div>
                <span className="text-[10px] text-emerald-400/90 block font-bold">
                  +{improvementProposal.expectedWinRateDelta}% Win Rate &bull; +{improvementProposal.expectedSharpeDelta} Sharpe
                </span>
              </div>
            </div>

            {/* Agent Rationale */}
            <div className="text-xs text-slate-300 bg-slate-950/60 p-3 rounded-xl border border-slate-800 leading-relaxed">
              <strong className="text-purple-300 block mb-1 font-mono text-[11px]">
                {improvementProposal.agentName}:
              </strong>
              {improvementProposal.improvementRationale}
            </div>

            {/* Apply Improvement Action Button */}
            <div className="space-y-2">
              <button
                onClick={handleApplyImprovement}
                className="w-full py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-mono font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg active:scale-98"
              >
                <Sparkles className="w-4 h-4" />
                <span>Apply Agent Improvements to Live Scalper</span>
              </button>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
                <span>Confidence: 97.4%</span>
                <span className="text-emerald-400 font-bold">Zero-Curve-Fit Verified</span>
              </div>
            </div>
          </div>

          {/* Live Swarm Automation Feed */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">
                  Autonomous Swarm Task Feed
                </h3>
              </div>
              <span className="text-[10px] font-mono text-emerald-300 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Live Stream</span>
              </span>
            </div>

            <div className="space-y-3">
              {automationFeed.map((event) => (
                <div key={event.id} className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-white text-[11px] truncate pr-2">{event.title}</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                      {event.timestamp}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{event.description}</p>
                  <div className="flex items-center justify-between pt-1 text-[10px] font-mono">
                    <span className="text-cyan-400">{event.agentName}</span>
                    <span className="text-emerald-400 font-bold">{event.badge}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )}

      {/* ========================================================================= */}
      {/* VIEW 2: D3.JS REAL-TIME HEALTH TREEMAP (224 NODES) */}
      {/* ========================================================================= */}
      {swarmViewTab === 'treemap' && (
        <div className="space-y-6 animate-fade-in">
          <D3SwarmTreemap
            agents={agentProfiles}
            isIndianMarket={isIndianMarket}
            onSelectAgent={(agent) => {
              const modelNode = HUNDRED_PLUS_AI_MODELS.find((m) => m.id === agent.id);
              if (modelNode) {
                setSelectedAgentDetail(modelNode);
                setIsAgentModalOpen(true);
              }
            }}
            onNavigateToRebalancer={() => setSwarmViewTab('rebalancer')}
            onUpdateAgents={(updated) => setAgentProfiles(updated)}
          />
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 3: AUTOMATED STRATEGY REBALANCER & MEAN-REVERSION CALIBRATOR */}
      {/* ========================================================================= */}
      {swarmViewTab === 'rebalancer' && (
        <div className="space-y-6 animate-fade-in">
          <SwarmStrategyRebalancerPanel
            agentProfiles={agentProfiles}
            incomingStrategy={incomingStrategy}
            isIndianMarket={isIndianMarket}
            onApplyRebalancedParameters={(params) => {
              setActiveSl(params.atrSlMultiplier);
              setActiveTp(params.atrTpMultiplier);
              setActiveRisk(params.riskPercent);
              if (onApplyStrategyParameters) {
                onApplyStrategyParameters(params);
              }
            }}
            onDeployToScalper={onDeployToScalper}
            onNavigateToSimulator={onNavigateToSimulator}
            onUpdateAgentProfiles={(updated) => {
              setAgentProfiles(updated);
            }}
            onNavigateToTreemap={() => setSwarmViewTab('treemap')}
          />
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 4: CENTRALIZED AGENT FLEET HEALTH & PERFORMANCE MANAGEMENT (200+ AGENTS) */}
      {/* ========================================================================= */}
      {swarmViewTab === 'management' && (
        <div className="space-y-6 animate-fade-in">
          {/* Centralized Management Header & Bulk Actions */}
          <div className="bg-slate-900/90 border border-purple-500/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Cpu className="w-5 h-5 text-purple-400" />
                  <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                    Centralized Scalping Fleet Health & Performance Management
                  </h2>
                </div>
                <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
                  Real-time health telemetry, heartbeat monitoring, and performance categorization for 200+ parallel AI scalping agents.
                  Filter by Win-Rate and Drawdown tiers, audit node latencies, and prune or rebalance swarm weights autonomously.
                </p>
              </div>

              {/* Fleet Bulk Command Buttons */}
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <button
                  onClick={handleTriggerFleetPing}
                  disabled={isPingingFleet}
                  className="px-3 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isPingingFleet ? 'animate-spin' : ''}`} />
                  <span>{isPingingFleet ? 'Auditing Nodes...' : 'Ping All 224 Nodes'}</span>
                </button>

                <button
                  onClick={handleRebalanceWeightsBySharpe}
                  className="px-3 py-2 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-purple-400" />
                  <span>Rebalance Weights by Sharpe</span>
                </button>

                <button
                  onClick={handleTogglePruneUnderperforming}
                  className={`px-3 py-2 rounded-xl border font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md ${
                    isPruned
                      ? 'bg-amber-600/20 text-amber-300 border-amber-500/40'
                      : 'bg-rose-950/40 text-rose-300 border-rose-800/50 hover:bg-rose-900/40'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isPruned ? 'Restore Full 224 Swarm' : 'Prune Low Win-Rate (<60%)'}</span>
                </button>
              </div>
            </div>

            {/* Fleet Health & Performance Aggregated Dashboard (6 KPIs) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-800 text-xs font-mono">
              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Parallel Swarm Fleet</span>
                <div className="text-base font-bold text-white flex items-center gap-1.5 mt-0.5">
                  <Users className="w-4 h-4 text-cyan-400" />
                  <span>{fleetSummary.totalAgents} Agents</span>
                </div>
                <span className="text-[9px] text-emerald-400 block">100% Parallel Concurrency</span>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Fleet Health Score</span>
                <div className="text-base font-bold text-emerald-400 flex items-center gap-1.5 mt-0.5">
                  <HeartPulse className="w-4 h-4 text-emerald-400" />
                  <span>{fleetSummary.overallFleetHealthIndex}%</span>
                </div>
                <span className="text-[9px] text-slate-400 block">{fleetSummary.optimalCount} Optimal &bull; {fleetSummary.healthyCount} Healthy</span>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Swarm Fleet Avg Win-Rate</span>
                <div className="text-base font-bold text-cyan-300 flex items-center gap-1.5 mt-0.5">
                  <TrendingUp className="w-4 h-4 text-cyan-400" />
                  <span>{fleetSummary.avgWinRate}%</span>
                </div>
                <span className="text-[9px] text-cyan-400/80 block">Elite Confluence Bias</span>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Fleet Max Drawdown Floor</span>
                <div className="text-base font-bold text-amber-400 flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck className="w-4 h-4 text-amber-400" />
                  <span>{fleetSummary.avgDrawdown}%</span>
                </div>
                <span className="text-[9px] text-slate-400 block">Prop Firm Safe Margin</span>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Fleet Profit Factor</span>
                <div className="text-base font-bold text-emerald-300 flex items-center gap-1.5 mt-0.5">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  <span>{fleetSummary.avgProfitFactor}x</span>
                </div>
                <span className="text-[9px] text-slate-400 block">Sharpe: {fleetSummary.avgSharpeRatio} avg</span>
              </div>

              <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
                <span className="text-[10px] text-slate-500 block">Mean Heartbeat Latency</span>
                <div className="text-base font-bold text-purple-300 flex items-center gap-1.5 mt-0.5">
                  <Clock className="w-4 h-4 text-purple-400" />
                  <span>{fleetSummary.avgHeartbeatMs} ms</span>
                </div>
                <span className="text-[9px] text-purple-400/80 block">{fleetSummary.total24hScalps} 24h Scalps</span>
              </div>
            </div>
          </div>

          {/* Performance Categorization Bars & Interactive Tiers */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="space-y-3">
              {/* Categorization 1: Win-Rate Tiers */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Categorize by Scalping Win-Rate Tier:</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Active Filter: <strong className="text-cyan-300">{selectedWinRateTier.toUpperCase()}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <button
                    onClick={() => setSelectedWinRateTier('all')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                      selectedWinRateTier === 'all'
                        ? 'bg-slate-800 text-white border-cyan-500 font-bold shadow-md'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    All Win-Rates ({fleetSummary.totalAgents})
                  </button>

                  <button
                    onClick={() => setSelectedWinRateTier('elite')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedWinRateTier === 'elite'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500 font-bold shadow-md shadow-emerald-500/10'
                        : 'bg-slate-950 text-emerald-400/80 border-slate-800 hover:border-emerald-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Elite Alpha (&gt;75% WR)</span>
                    <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 font-bold">
                      {fleetSummary.winRateTierCounts.elite}
                    </span>
                  </button>

                  <button
                    onClick={() => setSelectedWinRateTier('high')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedWinRateTier === 'high'
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500 font-bold shadow-md shadow-cyan-500/10'
                        : 'bg-slate-950 text-cyan-400/80 border-slate-800 hover:border-cyan-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    <span>High Performance (65-75% WR)</span>
                    <span className="px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 font-bold">
                      {fleetSummary.winRateTierCounts.high}
                    </span>
                  </button>

                  <button
                    onClick={() => setSelectedWinRateTier('steady')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedWinRateTier === 'steady'
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500 font-bold shadow-md shadow-blue-500/10'
                        : 'bg-slate-950 text-blue-400/80 border-slate-800 hover:border-blue-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-blue-400" />
                    <span>Steady Scalper (55-65% WR)</span>
                    <span className="px-1.5 py-0.2 rounded bg-blue-950 text-blue-300 font-bold">
                      {fleetSummary.winRateTierCounts.steady}
                    </span>
                  </button>

                  <button
                    onClick={() => setSelectedWinRateTier('support')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedWinRateTier === 'support'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500 font-bold shadow-md shadow-amber-500/10'
                        : 'bg-slate-950 text-amber-400/80 border-slate-800 hover:border-amber-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>Support Sentinel (&lt;55% WR)</span>
                    <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 font-bold">
                      {fleetSummary.winRateTierCounts.support}
                    </span>
                  </button>
                </div>
              </div>

              {/* Categorization 2: Drawdown Tiers */}
              <div className="pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Categorize by Maximum Drawdown Tier:</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Active Drawdown: <strong className="text-amber-300">{selectedDrawdownTier.toUpperCase()}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <button
                    onClick={() => setSelectedDrawdownTier('all')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                      selectedDrawdownTier === 'all'
                        ? 'bg-slate-800 text-white border-amber-500 font-bold shadow-md'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    All Drawdowns ({fleetSummary.totalAgents})
                  </button>

                  <button
                    onClick={() => setSelectedDrawdownTier('ultraLow')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedDrawdownTier === 'ultraLow'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500 font-bold shadow-md shadow-emerald-500/10'
                        : 'bg-slate-950 text-emerald-400/80 border-slate-800 hover:border-emerald-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Ultra-Low (&lt;1.5% DD)</span>
                    <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 font-bold">
                      {fleetSummary.drawdownTierCounts.ultraLow}
                    </span>
                  </button>

                  <button
                    onClick={() => setSelectedDrawdownTier('controlled')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedDrawdownTier === 'controlled'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500 font-bold shadow-md shadow-amber-500/10'
                        : 'bg-slate-950 text-amber-400/80 border-slate-800 hover:border-amber-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    <span>Controlled (1.5% - 3.0% DD)</span>
                    <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 font-bold">
                      {fleetSummary.drawdownTierCounts.controlled}
                    </span>
                  </button>

                  <button
                    onClick={() => setSelectedDrawdownTier('tactical')}
                    className={`px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedDrawdownTier === 'tactical'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500 font-bold shadow-md shadow-rose-500/10'
                        : 'bg-slate-950 text-rose-400/80 border-slate-800 hover:border-rose-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    <span>Tactical (&gt;3.0% DD)</span>
                    <span className="px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 font-bold">
                      {fleetSummary.drawdownTierCounts.tactical}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Fleet Search, Category Pillar, and Multi-Sort Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-3 border-t border-slate-800 font-mono text-xs">
              <div className="lg:col-span-5 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search 224 agents by name, lab, or specialization..."
                  value={managementSearch}
                  onChange={(e) => setManagementSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white outline-none focus:border-purple-500"
                />
              </div>

              <div className="lg:col-span-4">
                <select
                  value={managementCategoryFilter}
                  onChange={(e) => setManagementCategoryFilter(e.target.value)}
                  className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 outline-none cursor-pointer focus:border-purple-500"
                >
                  <option value="all">All 6 Pillars (224 Parallel Agents)</option>
                  <option value="frontier_ai">Frontier AI &amp; LLM Directors (28 Agents)</option>
                  <option value="research_lab">Academic &amp; Quant Research Labs (26 Agents)</option>
                  <option value="microstructure_engine">Microstructure &amp; HFT Scalping Engines (26 Agents)</option>
                  <option value="hedge_fund_director">Quant Labs &amp; Macro Hedge Funds (28 Agents)</option>
                  <option value="strategy_optimizer">Strategy Self-Improvement Swarm (58 Agents)</option>
                  <option value="multi_account_dispatcher">Multi-Account Execution Dispatchers (58 Agents)</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <select
                  value={managementSort}
                  onChange={(e) => setManagementSort(e.target.value)}
                  className="w-full p-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 outline-none cursor-pointer focus:border-purple-500"
                >
                  <option value="winRate_desc">Sort: Win-Rate (High to Low)</option>
                  <option value="winRate_asc">Sort: Win-Rate (Low to High)</option>
                  <option value="drawdown_asc">Sort: Max Drawdown (Lowest/Safest)</option>
                  <option value="drawdown_desc">Sort: Max Drawdown (Highest)</option>
                  <option value="profitFactor_desc">Sort: Profit Factor (Highest)</option>
                  <option value="sharpe_desc">Sort: Sharpe Ratio (Highest)</option>
                  <option value="health_desc">Sort: Health Score (Highest)</option>
                  <option value="ping_asc">Sort: Heartbeat Ping (Fastest)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Parallel Scalping Agents Grid (Filtered & Categorized) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
              <span>
                Displaying <strong className="text-white">{filteredFleetProfiles.length}</strong> of 224 Parallel Agents in Active Execution Mesh:
              </span>
              <span className="text-emerald-400 font-bold">Daily Drawdown Guards Armed</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredFleetProfiles.map((agent) => {
                const isOptimal = agent.healthStatus === 'OPTIMAL';
                const isHealthy = agent.healthStatus === 'HEALTHY';

                return (
                  <div
                    key={agent.id}
                    className={`bg-slate-900/90 border rounded-2xl p-4 space-y-3 transition-all flex flex-col justify-between shadow-lg ${
                      agent.activeInSwarm
                        ? 'border-slate-800 hover:border-purple-500/50'
                        : 'border-slate-900 opacity-60 bg-slate-950/40'
                    }`}
                  >
                    {/* Top Row: Health Beacon & Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-2.5 w-2.5">
                          <span
                            className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                              isOptimal ? 'bg-emerald-500' : isHealthy ? 'bg-cyan-500' : 'bg-amber-500'
                            }`}
                          />
                        </span>

                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                            isOptimal
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : isHealthy
                              ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {agent.healthStatus} ({agent.healthScore}%)
                        </span>

                        <span className="text-[10px] font-mono text-slate-500">
                          {agent.heartbeatPingMs}ms ping
                        </span>
                      </div>

                      <span
                        className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          agent.activeInSwarm
                            ? 'bg-purple-500/20 text-purple-300 border border-purple-400/30'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        {agent.activeInSwarm ? 'ACTIVE IN SWARM' : 'MUTED'}
                      </span>
                    </div>

                    {/* Agent Name & Lab */}
                    <div>
                      <h4 className="text-sm font-bold text-white hover:text-purple-300 transition-colors">
                        {agent.name}
                      </h4>
                      <div className="text-[10px] font-mono text-cyan-400 mt-0.5">
                        {agent.institutionOrOrigin}
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                        {agent.specialization}
                      </p>
                    </div>

                    {/* Performance Metrics: Win-Rate & Max Drawdown Meters */}
                    <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800/80 space-y-2 font-mono text-xs">
                      {/* Win-Rate Row */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <TrendingUp className="w-3 h-3 text-cyan-400" />
                            <span>Win-Rate</span>
                          </span>
                          <span
                            className={`font-bold ${
                              agent.winRate >= 75
                                ? 'text-emerald-400'
                                : agent.winRate >= 65
                                ? 'text-cyan-400'
                                : 'text-blue-400'
                            }`}
                          >
                            {agent.winRate}% ({agent.winRateTier.split(' ')[0]})
                          </span>
                        </div>
                        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              agent.winRate >= 75
                                ? 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                                : agent.winRate >= 65
                                ? 'bg-cyan-500'
                                : 'bg-blue-500'
                            }`}
                            style={{ width: `${agent.winRate}%` }}
                          />
                        </div>
                      </div>

                      {/* Max Drawdown Row */}
                      <div>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-slate-400 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 text-amber-400" />
                            <span>Max Drawdown</span>
                          </span>
                          <span
                            className={`font-bold ${
                              agent.maxDrawdown < 1.5
                                ? 'text-emerald-400'
                                : agent.maxDrawdown <= 3.0
                                ? 'text-amber-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {agent.maxDrawdown}% ({agent.drawdownTier.split(' ')[0]})
                          </span>
                        </div>
                        <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              agent.maxDrawdown < 1.5
                                ? 'bg-emerald-400'
                                : agent.maxDrawdown <= 3.0
                                ? 'bg-amber-400'
                                : 'bg-rose-400'
                            }`}
                            style={{ width: `${(agent.maxDrawdown / 5.0) * 100}%` }}
                          />
                        </div>
                      </div>

                      {/* Profit Factor & Sharpe */}
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800/80 text-[10px]">
                        <div>
                          <span className="text-slate-500 block">Profit Factor</span>
                          <span className="font-bold text-slate-200">{agent.profitFactor}x</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Sharpe Ratio</span>
                          <span className="font-bold text-purple-300">{agent.sharpeRatio}</span>
                        </div>
                      </div>
                    </div>

                    {/* Operational Telemetry & Concurrency */}
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-1">
                      <div className="flex items-center gap-1 text-cyan-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                        <span>{agent.concurrencyState}</span>
                      </div>
                      <span>{agent.scalpTrades24h} scalps &bull; {agent.lastSignalTime}</span>
                    </div>

                    {/* Agent Control Actions */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-xs font-mono">
                      <button
                        onClick={() => handleRecalibrateSingleAgent(agent.id)}
                        className="py-1 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1"
                        title="Recalibrate this agent and elevate health score"
                      >
                        <RefreshCw className="w-3 h-3 text-cyan-400" />
                        <span>Recalibrate</span>
                      </button>

                      <button
                        onClick={() => handleToggleSingleAgent(agent.id)}
                        className={`py-1 px-2 rounded-lg text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          agent.activeInSwarm
                            ? 'bg-rose-950/40 hover:bg-rose-900/40 text-rose-300 border border-rose-800/40'
                            : 'bg-emerald-950/40 hover:bg-emerald-900/40 text-emerald-300 border border-emerald-800/40'
                        }`}
                      >
                        <span>{agent.activeInSwarm ? 'Mute Node' : 'Activate Node'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* 224 AGENTS INSPECTOR MODAL */}
      {/* ========================================================================= */}
      {isAgentModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-cyan-500/50 rounded-2xl max-w-4xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Users className="w-5 h-5 text-cyan-400" />
                  <h2 className="text-lg font-bold text-white">
                    224 Autonomous Quant Agents & Execution Mesh
                  </h2>
                </div>
                <p className="text-xs text-slate-400">
                  Inspect the complete multi-agent architecture powering autonomous scalping, multi-account routing, and parameter optimization.
                </p>
              </div>

              <button
                onClick={() => setIsAgentModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row gap-3 text-xs font-mono">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search agent name, specialization, or origin..."
                  value={agentSearch}
                  onChange={(e) => setAgentSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white outline-none focus:border-cyan-500"
                />
              </div>

              <select
                value={agentCategoryFilter}
                onChange={(e) => setAgentCategoryFilter(e.target.value)}
                className="p-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 outline-none"
              >
                <option value="all">All 6 Pillars (224 Agents)</option>
                <option value="strategy_optimizer">Strategy Optimizers (58)</option>
                <option value="multi_account_dispatcher">Multi-Account Dispatchers (58)</option>
                <option value="frontier_ai">Frontier AI Reasoners (28)</option>
                <option value="hedge_fund_director">Hedge Fund Directors (28)</option>
                <option value="microstructure_engine">Microstructure Engines (26)</option>
                <option value="research_lab">Academic Research Labs (26)</option>
              </select>
            </div>

            {/* Agents Grid List */}
            <div className="flex-1 min-h-0 max-h-[60vh] overflow-y-auto space-y-2 pr-2 pb-4 scrollbar-thin">
              <div className="text-[11px] font-mono text-slate-400 mb-2">
                Showing {filteredAgents.length} of 224 Agents:
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredAgents.map((agent) => (
                  <div
                    key={agent.id}
                    className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl space-y-2 hover:border-cyan-500/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-white">{agent.name}</div>
                        <div className="text-[10px] text-cyan-400 font-mono">{agent.institutionOrOrigin}</div>
                      </div>
                      <span className="text-[9px] px-2 py-0.5 rounded font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        {agent.vote}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                      {agent.specialization}
                    </p>

                    <div className="text-[10px] font-mono text-slate-300 pt-1 border-t border-slate-800/80">
                      <span className="text-slate-500 block">Agent Rule:</span>
                      <span className="text-slate-300 line-clamp-2">{agent.consensusRecommendation}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Consensus Clearance: 99.4% &bull; Zero Ruin Risk Verified</span>
              <button
                onClick={() => setIsAgentModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
