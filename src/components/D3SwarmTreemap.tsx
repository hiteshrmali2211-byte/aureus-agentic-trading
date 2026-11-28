import React, { useState, useMemo, useRef, useEffect } from 'react';
import * as d3 from 'd3';
import {
  AgentHealthPerformanceProfile,
  detectNetworkBottlenecks,
  simulateNetworkBottleneckSpike,
  rerouteBottleneckedAgents,
  NetworkBottleneckAlert,
} from '../utils/agenticSwarmCalculations.ts';
import {
  Activity,
  Layers,
  Search,
  Filter,
  DollarSign,
  Clock,
  Sparkles,
  TrendingUp,
  Cpu,
  ShieldCheck,
  Zap,
  Info,
  Maximize2,
  RefreshCw,
  AlertTriangle,
  AlertOctagon,
  X,
  Radio,
  Flame,
} from 'lucide-react';

interface D3SwarmTreemapProps {
  agents: AgentHealthPerformanceProfile[];
  onSelectAgent?: (agent: AgentHealthPerformanceProfile) => void;
  onNavigateToRebalancer?: () => void;
  onUpdateAgents?: (updatedAgents: AgentHealthPerformanceProfile[]) => void;
  isIndianMarket?: boolean;
}

interface TreemapDatum {
  name: string;
  id?: string;
  totalPnL?: number;
  heartbeatPingMs?: number;
  winRate?: number;
  maxDrawdown?: number;
  category?: string;
  specialization?: string;
  institutionOrOrigin?: string;
  scalpTrades24h?: number;
  currentAtrSl?: number;
  currentAtrTp?: number;
  rebalanced?: boolean;
  children?: TreemapDatum[];
}

export const D3SwarmTreemap: React.FC<D3SwarmTreemapProps> = ({
  agents,
  onSelectAgent,
  onNavigateToRebalancer,
  onUpdateAgents,
  isIndianMarket = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 1000,
    height: 620,
  });

  const [selectedPillar, setSelectedPillar] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredNode, setHoveredNode] = useState<{
    agent: TreemapDatum;
    x: number;
    y: number;
  } | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Local simulated latency override state
  const [simulatedAgents, setSimulatedAgents] = useState<AgentHealthPerformanceProfile[] | null>(null);
  const [isAlertBannerDismissed, setIsAlertBannerDismissed] = useState<boolean>(false);

  const activeAgents = simulatedAgents || agents;

  // Measure container dimensions responsively
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const { clientWidth } = containerRef.current;
        const targetWidth = Math.max(680, clientWidth);
        const targetHeight = Math.max(540, Math.min(760, Math.round(targetWidth * 0.58)));
        setDimensions({ width: targetWidth, height: targetHeight });
      }
    };

    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Detect network bottlenecks (>50ms threshold)
  const bottleneckAlerts: NetworkBottleneckAlert[] = useMemo(() => {
    return detectNetworkBottlenecks(activeAgents, 50.0);
  }, [activeAgents]);

  // Re-open alert banner whenever new bottlenecks are detected
  useEffect(() => {
    if (bottleneckAlerts.length > 0) {
      setIsAlertBannerDismissed(false);
    }
  }, [bottleneckAlerts.length]);

  // Filter agents by pillar
  const filteredAgents = useMemo(() => {
    if (selectedPillar === 'all') return activeAgents;
    return activeAgents.filter((a) => a.category === selectedPillar);
  }, [activeAgents, selectedPillar]);

  // Aggregate stats
  const totalFleetPnL = useMemo(() => {
    return Math.round(activeAgents.reduce((acc, a) => acc + (a.totalPnL || 0), 0));
  }, [activeAgents]);

  const avgFleetLatency = useMemo(() => {
    if (activeAgents.length === 0) return 0;
    return (
      Math.round(
        (activeAgents.reduce((acc, a) => acc + (a.heartbeatPingMs || 0), 0) / activeAgents.length) * 10
      ) / 10
    );
  }, [activeAgents]);

  const latencyBuckets = useMemo(() => {
    let ultraFast = 0; // <4ms
    let fast = 0; // 4-8ms
    let nominal = 0; // 8-12ms
    let jitter = 0; // 12-16ms
    let high = 0; // 16-50ms
    let bottleneck = 0; // >50ms

    activeAgents.forEach((a) => {
      const ping = a.heartbeatPingMs || 0;
      if (ping > 50.0) bottleneck++;
      else if (ping < 4.0) ultraFast++;
      else if (ping < 8.0) fast++;
      else if (ping < 12.0) nominal++;
      else if (ping < 16.0) jitter++;
      else high++;
    });

    return { ultraFast, fast, nominal, jitter, high, bottleneck };
  }, [activeAgents]);

  // Color generator based on real-time latency (heartbeatPingMs)
  const getLatencyColor = (ping: number | undefined) => {
    if (ping === undefined) return '#475569';
    if (ping > 50.0) return '#ef4444'; // Flashing Red (Bottleneck spike >50ms)
    if (ping < 4.0) return '#10b981'; // Emerald (ultra-low latency HFT)
    if (ping < 8.0) return '#06b6d4'; // Cyan (sub-millisecond fast edge)
    if (ping < 12.0) return '#3b82f6'; // Blue (nominal socket)
    if (ping < 16.0) return '#f59e0b'; // Amber (network jitter)
    return '#f43f5e'; // Rose (high latency / lagging)
  };

  const getLatencyLabel = (ping: number | undefined) => {
    if (ping === undefined) return 'Unknown';
    if (ping > 50.0) return 'CRITICAL BOTTLENECK (>50ms)';
    if (ping < 4.0) return 'Ultra HFT (<4ms)';
    if (ping < 8.0) return 'Fast Edge (4-8ms)';
    if (ping < 12.0) return 'Nominal (8-12ms)';
    if (ping < 16.0) return 'Jitter (12-16ms)';
    return 'Lagging (>16ms)';
  };

  const currencySymbol = isIndianMarket ? '₹' : '$';
  const currencyCode = isIndianMarket ? 'INR' : 'USD';
  const colocationTag = isIndianMarket ? 'Indian Broker API Feed' : 'Global FX Feed';

  const categoryFriendlyNames: Record<string, string> = isIndianMarket
    ? {
        frontier_ai: 'Dalal Street High Thinking AI',
        strategy_optimizer: 'NIFTY & BANKNIFTY Strategy Autorefine',
        multi_account_dispatcher: 'Indian Broker Multi-Demat Dispatchers',
        microstructure_engine: 'NSE L2/L3 Order Flow & CVD',
        hedge_fund_director: 'Indian PMS & AIF Quant Directors',
        research_lab: 'IIT & ISI Quantitative Labs',
      }
    : {
        frontier_ai: 'Frontier AI & LLMs',
        strategy_optimizer: 'Strategy Self-Improvement',
        multi_account_dispatcher: 'Multi-Account Dispatchers',
        microstructure_engine: 'Microstructure & L2 Order Flow',
        hedge_fund_director: 'Hedge Fund Quant Directors',
        research_lab: 'Academic Quantitative Labs',
      };

  // Build D3 Treemap Layout
  const treemapLayout = useMemo(() => {
    if (!filteredAgents.length || dimensions.width <= 0 || dimensions.height <= 0) {
      return null;
    }

    // Group by category/pillar
    const categoriesMap = new Map<string, TreemapDatum[]>();
    filteredAgents.forEach((agent) => {
      const cat = agent.category || 'other';
      if (!categoriesMap.has(cat)) {
        categoriesMap.set(cat, []);
      }
      categoriesMap.get(cat)!.push({
        name: agent.name,
        id: agent.id,
        totalPnL: Math.max(50, agent.totalPnL), // Ensure strictly positive size for D3 sum
        heartbeatPingMs: agent.heartbeatPingMs,
        winRate: agent.winRate,
        maxDrawdown: agent.maxDrawdown,
        category: agent.category,
        specialization: agent.specialization,
        institutionOrOrigin: agent.institutionOrOrigin,
        scalpTrades24h: agent.scalpTrades24h,
        currentAtrSl: agent.currentAtrSl,
        currentAtrTp: agent.currentAtrTp,
        rebalanced: agent.rebalanced,
      });
    });

    const rootData: TreemapDatum = {
      name: 'Agent Fleet Swarm',
      children: Array.from(categoriesMap.entries()).map(([cat, children]) => ({
        name: categoryFriendlyNames[cat] || cat,
        category: cat,
        children,
      })),
    };

    const root = d3
      .hierarchy<TreemapDatum>(rootData)
      .sum((d) => d.totalPnL || 0)
      .sort((a, b) => (b.value || 0) - (a.value || 0));

    const treemap = d3
      .treemap<TreemapDatum>()
      .size([dimensions.width, dimensions.height])
      .paddingTop(24)
      .paddingRight(3)
      .paddingBottom(3)
      .paddingLeft(3)
      .paddingInner(2)
      .round(true);

    treemap(root);
    return root;
  }, [filteredAgents, dimensions.width, dimensions.height]);

  // Leaf nodes (individual agents)
  const leaves = useMemo(() => {
    if (!treemapLayout) return [];
    return treemapLayout.leaves() as d3.HierarchyRectangularNode<TreemapDatum>[];
  }, [treemapLayout]);

  // Pillar parent nodes
  const pillarGroups = useMemo(() => {
    if (!treemapLayout || !treemapLayout.children) return [];
    return treemapLayout.children as d3.HierarchyRectangularNode<TreemapDatum>[];
  }, [treemapLayout]);

  const handleNodeClick = (node: d3.HierarchyRectangularNode<TreemapDatum>) => {
    setSelectedNodeId(node.data.id || null);
    if (onSelectAgent && node.data.id) {
      const fullAgent = activeAgents.find((a) => a.id === node.data.id);
      if (fullAgent) onSelectAgent(fullAgent);
    }
  };

  // Trigger bottleneck simulation (>50ms spike)
  const handleSimulateBottleneckSpike = () => {
    const spiked = simulateNetworkBottleneckSpike(activeAgents, 3);
    setSimulatedAgents(spiked);
    if (onUpdateAgents) onUpdateAgents(spiked);
  };

  // Restore/reroute bottlenecked agents back to sub-4ms nominal latency
  const handleAutoRerouteBottlenecks = () => {
    const { updatedAgents } = rerouteBottleneckedAgents(activeAgents);
    setSimulatedAgents(updatedAgents);
    if (onUpdateAgents) onUpdateAgents(updatedAgents);
    setIsAlertBannerDismissed(true);
  };

  // Highlight/isolate bottlenecked nodes
  const handleIsolateBottlenecks = () => {
    if (bottleneckAlerts.length > 0) {
      setSearchQuery(bottleneckAlerts[0].agentName);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5">
      {/* Treemap Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-xs mb-2">
            <span className="relative flex h-2 w-2">
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
            </span>
            <span>D3.js Real-Time Quant Health Treemap</span>
            <span className="text-slate-500">&bull;</span>
            <span className="font-bold">{activeAgents.length} Parallel Agents</span>
            {bottleneckAlerts.length > 0 && (
              <>
                <span className="text-slate-500">&bull;</span>
                <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40 font-bold flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 text-red-400" />
                  <span>{bottleneckAlerts.length} Bottleneck (&gt;50ms)</span>
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <span>Agent Sizing by Total PnL &bull; Real-Time Latency Heatmap</span>
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl mt-1 leading-relaxed">
            Every cell represents a live scalping agent. Cell area is mathematically proportional to cumulative
            PnL ({currencySymbol} {currencyCode}), and real-time fill color indicates execution latency (HFT <span className="text-emerald-400 font-bold">&lt;4ms</span> to Lagging <span className="text-rose-400 font-bold">&gt;16ms</span>). Nodes exceeding <span className="text-red-400 font-bold">&gt;50ms</span> highlight red automatically to expose network bottlenecks.
          </p>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          {/* Bottleneck Simulation / Reroute Action */}
          {bottleneckAlerts.length > 0 ? (
            <button
              onClick={handleAutoRerouteBottlenecks}
              className="px-3.5 py-2 rounded-xl bg-red-600/30 hover:bg-red-600/50 border border-red-500/50 text-red-200 text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-lg"
            >
              <Zap className="w-3.5 h-3.5 text-red-400" />
              <span>Reroute {bottleneckAlerts.length} Bottlenecks (&lt;4ms)</span>
            </button>
          ) : (
            <button
              onClick={handleSimulateBottleneckSpike}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
              title="Inject simulated latency spike (>50ms) on 3 nodes to test real-time red flashing alert overlay"
            >
              <Radio className="w-3.5 h-3.5 text-amber-400" />
              <span>Simulate &gt;50ms Bottleneck Spike</span>
            </button>
          )}

          {onNavigateToRebalancer && (
            <button
              onClick={onNavigateToRebalancer}
              className="px-4 py-2.5 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 text-xs font-mono font-bold flex items-center gap-2 transition-all cursor-pointer shadow-lg hover:shadow-purple-500/20 active:scale-95"
            >
              <Sparkles className="w-4 h-4 text-purple-400" />
              <span>Open Automated Strategy Rebalancer</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Stats Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs font-mono">
        <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-slate-500 block">Total Fleet PnL (Size)</span>
          <div className="text-sm font-bold text-emerald-400 flex items-center gap-1">
            <span className="font-sans font-bold">{currencySymbol}</span>
            <span>{totalFleetPnL.toLocaleString()}</span>
          </div>
          <span className="text-[9px] text-slate-500 block">224 Scalping Agents</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-slate-500 block">Avg Fleet Latency</span>
          <div className="text-sm font-bold text-cyan-400 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{avgFleetLatency} ms</span>
          </div>
          <span className="text-[9px] text-slate-500 block">Edge WebSockets</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-emerald-900/40 bg-emerald-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-emerald-400/80 block">Ultra HFT (&lt;4ms)</span>
          <div className="text-sm font-bold text-emerald-400">{latencyBuckets.ultraFast} Nodes</div>
          <span className="text-[9px] text-slate-500 block">{colocationTag}</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-cyan-900/40 bg-cyan-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-cyan-400/80 block">Fast Edge (4-8ms)</span>
          <div className="text-sm font-bold text-cyan-400">{latencyBuckets.fast} Nodes</div>
          <span className="text-[9px] text-slate-500 block">Direct Fiber Cross-Connect</span>
        </div>

        <div className="bg-slate-950/80 p-3 rounded-xl border border-blue-900/40 bg-blue-950/20 flex flex-col justify-between space-y-1">
          <span className="text-[10px] text-blue-400/80 block">Nominal (8-12ms)</span>
          <div className="text-sm font-bold text-blue-400">{latencyBuckets.nominal} Nodes</div>
          <span className="text-[9px] text-slate-500 block">Standard VPS Route</span>
        </div>

        <div className={`p-3 rounded-xl border flex flex-col justify-between space-y-1 ${
          bottleneckAlerts.length > 0
            ? 'bg-red-950/40 border-red-500/60 shadow-lg shadow-red-900/20'
            : 'bg-rose-950/20 border-rose-900/40 bg-slate-950/80'
        }`}>
          <span className={`text-[10px] block ${bottleneckAlerts.length > 0 ? 'text-red-300 font-bold' : 'text-rose-400/80'}`}>
            {bottleneckAlerts.length > 0 ? 'Bottlenecks (>50ms)' : 'Jitter/Lag (>12ms)'}
          </span>
          <div className={`text-sm font-bold ${bottleneckAlerts.length > 0 ? 'text-red-400' : 'text-rose-400'}`}>
            {bottleneckAlerts.length > 0
              ? `${bottleneckAlerts.length} Bottlenecks`
              : `${latencyBuckets.jitter + latencyBuckets.high} Nodes`}
          </div>
          <span className="text-[9px] text-slate-500 block">
            {bottleneckAlerts.length > 0 ? 'Flashing Red on Treemap' : 'Rebalance Recommended'}
          </span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-950/90 border border-slate-800 p-2.5 rounded-xl text-xs font-mono">
        <div className="flex items-center gap-2 flex-1 max-w-md bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search 224 agents (e.g., DeepSeek, AlphaGnome, Claude)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent text-white text-xs focus:outline-none placeholder-slate-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="text-slate-500 hover:text-white text-xs cursor-pointer"
            >
              &times;
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-slate-400 text-xs">
            <Filter className="w-3.5 h-3.5" />
            <span>Pillar:</span>
          </div>
          <select
            value={selectedPillar}
            onChange={(e) => setSelectedPillar(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-cyan-500 cursor-pointer"
          >
            <option value="all">All 6 Swarm Pillars (224 Nodes)</option>
            <option value="frontier_ai">Frontier AI & LLMs</option>
            <option value="strategy_optimizer">Strategy Self-Improvement Swarm</option>
            <option value="multi_account_dispatcher">Multi-Account Dispatchers</option>
            <option value="microstructure_engine">Microstructure & L2 Order Flow</option>
            <option value="hedge_fund_director">Hedge Fund Quant Directors</option>
            <option value="research_lab">Academic Quantitative Labs</option>
          </select>
        </div>
      </div>

      {/* Latency Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 bg-slate-950/60 border border-slate-800/80 rounded-xl text-xs font-mono">
        <div className="flex items-center gap-2 text-slate-400 text-[11px]">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-bold text-slate-300">Heartbeat Latency Color Coding:</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-500 shadow-sm shadow-emerald-500/50 inline-block" />
            <span className="text-emerald-400">&lt;4.0 ms (Ultra HFT)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-cyan-500 shadow-sm shadow-cyan-500/50 inline-block" />
            <span className="text-cyan-400">4.0 - 8.0 ms (Fast Edge)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-blue-500 shadow-sm shadow-blue-500/50 inline-block" />
            <span className="text-blue-400">8.0 - 12.0 ms (Nominal)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-500 shadow-sm shadow-amber-500/50 inline-block" />
            <span className="text-amber-400">12.0 - 16.0 ms (Jitter)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-rose-500 shadow-sm shadow-rose-500/50 inline-block" />
            <span className="text-rose-400">&gt;16.0 ms (High Latency)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-red-600 shadow-sm shadow-red-500/80 inline-block" />
            <span className="text-red-400 font-bold">&gt;50.0 ms (Bottleneck Alert)</span>
          </div>
        </div>
      </div>

      {/* D3 Treemap SVG Canvas Container */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-xl bg-slate-950 border border-slate-800 shadow-inner select-none"
        style={{ minHeight: `${dimensions.height}px` }}
      >
        {/* ========================================================================= */}
        {/* REAL-TIME NETWORK BOTTLENECK NOTIFICATION OVERLAY (>50MS THRESHOLD) */}
        {/* ========================================================================= */}
        {bottleneckAlerts.length > 0 && !isAlertBannerDismissed && (
          <div className="absolute top-3 left-3 right-3 z-30 bg-gradient-to-r from-red-950/95 via-rose-950/95 to-red-950/95 border-2 border-red-500/90 rounded-xl p-3.5 shadow-2xl backdrop-blur-md text-xs font-mono text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start md:items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-600/30 border border-red-500/60 flex items-center justify-center shrink-0">
                <AlertOctagon className="w-5 h-5 text-red-400" />
              </div>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-white text-xs sm:text-sm tracking-tight flex items-center gap-1.5">
                    <span className="relative flex h-2.5 w-2.5">
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                    </span>
                    <span>REAL-TIME NETWORK BOTTLENECK ALERT (&gt;50ms THRESHOLD)</span>
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] bg-red-500/20 text-red-300 border border-red-500/40 font-bold">
                    {bottleneckAlerts.length} Node{bottleneckAlerts.length > 1 ? 's' : ''} Exceeding Tolerance
                  </span>
                </div>
                <p className="text-[11px] text-red-200/90 leading-relaxed">
                  Execution routes experiencing severe congestion (&gt;50.0ms limit). Flashing red cells indicate nodes requiring immediate rerouting:
                  {' '}
                  <span className="font-bold text-white underline decoration-red-400 decoration-dotted">
                    {bottleneckAlerts.map(b => `${b.agentName} (${b.heartbeatPingMs.toFixed(1)}ms)`).join(', ')}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
              <button
                onClick={handleIsolateBottlenecks}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-red-200 border border-red-500/40 text-[11px] font-bold transition-all cursor-pointer shadow-md"
              >
                Highlight Nodes
              </button>
              <button
                onClick={handleAutoRerouteBottlenecks}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-lg active:scale-95"
              >
                <Zap className="w-3.5 h-3.5 fill-slate-950" />
                <span>Auto-Reroute via {isIndianMarket ? 'Broker API Gateway' : 'Primary Gateway'}</span>
              </button>
              <button
                onClick={() => setIsAlertBannerDismissed(true)}
                className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="Dismiss Notification Overlay"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <svg
          width={dimensions.width}
          height={dimensions.height}
          viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
          className="w-full h-auto block"
        >
          <defs>
            <filter id="nodeGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>

            <style>{`
              @keyframes redBottleneckFlash {
                0%, 100% {
                  fill: #dc2626;
                  fill-opacity: 0.96;
                  stroke: #ffffff;
                  stroke-width: 3.5px;
                  filter: drop-shadow(0 0 16px rgba(255, 0, 0, 1));
                }
                50% {
                  fill: #7f1d1d;
                  fill-opacity: 0.50;
                  stroke: #fca5a5;
                  stroke-width: 1.5px;
                  filter: drop-shadow(0 0 4px rgba(220, 38, 38, 0.4));
                }
              }
              .flashing-bottleneck-node {
                animation: redBottleneckFlash 0.85s cubic-bezier(0.4, 0, 0.6, 1) infinite;
              }
            `}</style>
          </defs>

          {/* Render Pillar Header Groups */}
          {pillarGroups.map((group, gIdx) => {
            const width = Math.max(0, group.x1 - group.x0);
            const height = Math.max(0, group.y1 - group.y0);
            if (width < 20 || height < 20) return null;

            return (
              <g key={`group-${gIdx}`} transform={`translate(${group.x0}, ${group.y0})`}>
                <rect
                  width={width}
                  height={height}
                  fill="rgba(15, 23, 42, 0.65)"
                  stroke="#334155"
                  strokeWidth={1.5}
                  rx={6}
                />
                <rect
                  width={width}
                  height={22}
                  fill="rgba(30, 41, 59, 0.85)"
                  rx={6}
                />
                <text
                  x={8}
                  y={15}
                  fill="#94a3b8"
                  fontSize="10"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  {(() => {
                    const val = group.value || 0;
                    const pnlStr = `${currencySymbol}${val >= 1000 ? Math.round(val / 1000) + 'k' : val} PnL`;
                    const maxChars = Math.floor((width - 70) / 7.2);
                    const name = group.data.name;
                    const truncatedName = maxChars > 3 && name.length > maxChars ? `${name.substring(0, maxChars - 2)}..` : name;
                    return `${truncatedName} • ${pnlStr}`;
                  })()}
                </text>
              </g>
            );
          })}

          {/* Render Leaves (Agents) */}
          {leaves.map((leaf, index) => {
            const w = Math.max(0, leaf.x1 - leaf.x0);
            const h = Math.max(0, leaf.y1 - leaf.y0);
            if (w <= 1 || h <= 1) return null;

            const isSelected = selectedNodeId === leaf.data.id;
            const isHovered = hoveredNode?.agent.id === leaf.data.id;
            const isMatch =
              !searchQuery.trim() ||
              leaf.data.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
              (leaf.data.institutionOrOrigin &&
                leaf.data.institutionOrOrigin.toLowerCase().includes(searchQuery.toLowerCase()));

            const isBottleneck = (leaf.data.heartbeatPingMs || 0) > 50.0;
            const latencyColor = getLatencyColor(leaf.data.heartbeatPingMs);
            const opacity = !isMatch ? 0.2 : isHovered ? 1.0 : isSelected ? 0.95 : isBottleneck ? 0.98 : 0.82;

            // Determine what text fits
            const showName = w >= 45 && h >= 22;
            const showPnL = w >= 60 && h >= 38;
            const showPing = w >= 75 && h >= 52;

            return (
              <g
                key={`leaf-${leaf.data.id || index}`}
                transform={`translate(${leaf.x0}, ${leaf.y0})`}
                className={`cursor-pointer transition-transform duration-100 ${isBottleneck ? 'flashing-bottleneck-node' : ''}`}
                onClick={() => handleNodeClick(leaf)}
                onMouseEnter={(e) => {
                  const rect = containerRef.current?.getBoundingClientRect();
                  setHoveredNode({
                    agent: leaf.data,
                    x: e.clientX - (rect?.left || 0),
                    y: e.clientY - (rect?.top || 0),
                  });
                }}
                onMouseMove={(e) => {
                  const rect = containerRef.current?.getBoundingClientRect();
                  setHoveredNode({
                    agent: leaf.data,
                    x: e.clientX - (rect?.left || 0),
                    y: e.clientY - (rect?.top || 0),
                  });
                }}
                onMouseLeave={() => setHoveredNode(null)}
              >
                {/* Node Box */}
                <rect
                  width={w}
                  height={h}
                  fill={isBottleneck ? '#dc2626' : latencyColor}
                  fillOpacity={opacity}
                  stroke={isSelected ? '#ffffff' : isHovered ? '#38bdf8' : isBottleneck ? '#ef4444' : '#0f172a'}
                  strokeWidth={isSelected ? 2.5 : isHovered ? 1.5 : isBottleneck ? 2.0 : 0.8}
                  rx={3}
                />

                {/* Subdued Dark Gradient Overlay for Contrast */}
                <rect
                  width={w}
                  height={h}
                  fill="url(#none)"
                  className="pointer-events-none"
                  style={{
                    background: isBottleneck
                      ? 'linear-gradient(180deg, rgba(220,38,38,0.2) 0%, rgba(127,29,29,0.7) 100%)'
                      : 'linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.5) 100%)',
                  }}
                  rx={3}
                />

                {/* Node Labels if size permits */}
                {showName && (
                  <text
                    x={4}
                    y={13}
                    fill="#ffffff"
                    fontSize={w < 70 ? '8.5' : '10'}
                    fontFamily="monospace"
                    fontWeight="bold"
                    className="pointer-events-none select-none drop-shadow"
                  >
                    {leaf.data.name.length > Math.floor(w / 7)
                      ? `${leaf.data.name.substring(0, Math.max(3, Math.floor(w / 7) - 1))}..`
                      : leaf.data.name}
                  </text>
                )}

                {showPnL && (
                  <text
                    x={4}
                    y={26}
                    fill={isBottleneck ? '#fef2f2' : '#e2e8f0'}
                    fontSize="9"
                    fontFamily="monospace"
                    fontWeight={isBottleneck ? 'bold' : 'normal'}
                    className="pointer-events-none select-none drop-shadow"
                  >
                    +{currencySymbol}{Math.round(leaf.data.totalPnL || 0).toLocaleString()}
                  </text>
                )}

                {showPing && (
                  <text
                    x={4}
                    y={38}
                    fill={isBottleneck ? '#fca5a5' : '#f8fafc'}
                    fontSize="8.5"
                    fontFamily="monospace"
                    fontWeight="bold"
                    className="pointer-events-none select-none drop-shadow opacity-95"
                  >
                    {leaf.data.heartbeatPingMs?.toFixed(1)}ms {isBottleneck ? 'ALERT' : '•'} {leaf.data.winRate}% WR
                  </text>
                )}

                {/* Bottleneck Warning Banner Tag on Node */}
                {isBottleneck && w >= 60 && h >= 50 && (
                  <g className="pointer-events-none">
                    <rect
                      x={3}
                      y={Math.max(16, h - 17)}
                      width={Math.min(w - 6, 92)}
                      height={13}
                      rx={2.5}
                      fill="#7f1d1d"
                      stroke="#ef4444"
                      strokeWidth={0.8}
                    />
                    <text
                      x={6}
                      y={Math.max(16, h - 17) + 9.5}
                      fill="#fee2e2"
                      fontSize="7.5"
                      fontFamily="monospace"
                      fontWeight="bold"
                      className="select-none"
                    >
                      &gt;50ms BOTTLENECK
                    </text>
                  </g>
                )}

                {/* Red Beacon Indicator on Node */}
                {isBottleneck && (
                  <g className="pointer-events-none">
                    <circle
                      cx={w - 9}
                      cy={9}
                      r={3.5}
                      fill="#ffffff"
                      stroke="#ef4444"
                      strokeWidth={1.5}
                    />
                  </g>
                )}

                {/* Rebalanced Tag Marker */}
                {leaf.data.rebalanced && !isBottleneck && w >= 30 && h >= 30 && (
                  <circle
                    cx={w - 6}
                    cy={6}
                    r={3}
                    fill="#38bdf8"
                    className="pointer-events-none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {/* Floating Tooltip */}
        {hoveredNode && (
          <div
            className={`absolute z-40 pointer-events-none bg-slate-900/95 border rounded-xl p-3 shadow-2xl backdrop-blur-md text-xs font-mono max-w-xs transition-all duration-75 ${
              (hoveredNode.agent.heartbeatPingMs || 0) > 50
                ? 'border-red-500/80 shadow-red-950/50'
                : 'border-cyan-500/40'
            }`}
            style={{
              left: `${Math.min(dimensions.width - 240, Math.max(10, hoveredNode.x + 12))}px`,
              top: `${Math.min(dimensions.height - 180, Math.max(10, hoveredNode.y + 12))}px`,
            }}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5 mb-2">
              <span className="font-bold text-white text-[13px] truncate">
                {hoveredNode.agent.name}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                  (hoveredNode.agent.heartbeatPingMs || 0) > 50
                    ? 'bg-red-500/30 text-red-300 border border-red-500'
                    : ''
                }`}
                style={
                  (hoveredNode.agent.heartbeatPingMs || 0) <= 50
                    ? {
                        backgroundColor: `${getLatencyColor(hoveredNode.agent.heartbeatPingMs)}25`,
                        color: getLatencyColor(hoveredNode.agent.heartbeatPingMs),
                        border: `1px solid ${getLatencyColor(hoveredNode.agent.heartbeatPingMs)}50`,
                      }
                    : undefined
                }
              >
                {hoveredNode.agent.heartbeatPingMs?.toFixed(1)} ms
              </span>
            </div>

            <div className="space-y-1 text-slate-300 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Pillar:</span>
                <span className="text-slate-200 truncate max-w-[130px]">
                  {categoryFriendlyNames[hoveredNode.agent.category || ''] || hoveredNode.agent.category}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Origin:</span>
                <span className="text-cyan-300">{hoveredNode.agent.institutionOrOrigin}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total PnL:</span>
                <span className="text-emerald-400 font-bold">
                  +{currencySymbol}{Math.round(hoveredNode.agent.totalPnL || 0).toLocaleString()} {currencyCode}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">24h Win Rate:</span>
                <span className="text-white font-bold">{hoveredNode.agent.winRate}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">24h Scalp Trades:</span>
                <span className="text-slate-200">{hoveredNode.agent.scalpTrades24h} executions</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">ATR SL / TP:</span>
                <span className="text-slate-200">
                  {hoveredNode.agent.currentAtrSl?.toFixed(2)}x / {hoveredNode.agent.currentAtrTp?.toFixed(2)}x
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Latency Rating:</span>
                <span className="font-bold" style={{ color: getLatencyColor(hoveredNode.agent.heartbeatPingMs) }}>
                  {getLatencyLabel(hoveredNode.agent.heartbeatPingMs)}
                </span>
              </div>
              {(hoveredNode.agent.heartbeatPingMs || 0) > 50 && (
                <div className="pt-1 text-red-400 text-[10px] font-bold flex items-center gap-1">
                  <AlertOctagon className="w-3.5 h-3.5" />
                  <span>Network Bottleneck Alert (&gt;50ms)</span>
                </div>
              )}
              {hoveredNode.agent.rebalanced && (
                <div className="pt-1 text-cyan-400 text-[10px] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Mean-Reversion Adjusted</span>
                </div>
              )}
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800 text-[9px] text-slate-500 text-center">
              Click node to view full diagnostics
            </div>
          </div>
        )}
      </div>

      {/* Selected Node Drawer / Quick Action */}
      {selectedNodeId && (() => {
        const selectedAgent = activeAgents.find((a) => a.id === selectedNodeId);
        if (!selectedAgent) return null;
        const isBottleneck = (selectedAgent.heartbeatPingMs || 0) > 50;

        return (
          <div className={`bg-slate-950 border rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-in fade-in ${
            isBottleneck ? 'border-red-500/60 shadow-lg shadow-red-950/30' : 'border-cyan-500/30'
          }`}>
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-slate-950 font-mono text-sm ${
                  isBottleneck ? 'bg-red-500 text-white' : ''
                }`}
                style={!isBottleneck ? { backgroundColor: getLatencyColor(selectedAgent.heartbeatPingMs) } : undefined}
              >
                {selectedAgent.heartbeatPingMs.toFixed(0)}m
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">{selectedAgent.name}</h3>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300">
                    {selectedAgent.institutionOrOrigin}
                  </span>
                  {isBottleneck && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-red-500/20 text-red-300 border border-red-500/40 font-bold flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Bottleneck (&gt;50ms)</span>
                    </span>
                  )}
                  {selectedAgent.rebalanced && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                      Mean Rebalanced
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 font-mono">
                  {selectedAgent.specialization} &bull; Total PnL: <span className="text-emerald-400 font-bold">+{currencySymbol}{selectedAgent.totalPnL.toLocaleString()}</span> &bull; Win Rate: <span className="text-white font-bold">{selectedAgent.winRate}%</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end md:self-center">
              {isBottleneck && (
                <button
                  onClick={() => {
                    const { updatedAgents } = rerouteBottleneckedAgents(activeAgents, [selectedAgent.id]);
                    setSimulatedAgents(updatedAgents);
                    if (onUpdateAgents) onUpdateAgents(updatedAgents);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold cursor-pointer"
                >
                  Reroute to Low Latency (&lt;4ms)
                </button>
              )}
              <button
                onClick={() => setSelectedNodeId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-mono cursor-pointer"
              >
                Close
              </button>
              {onSelectAgent && (
                <button
                  onClick={() => onSelectAgent(selectedAgent)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-mono font-bold cursor-pointer"
                >
                  Full Agent Audit
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
