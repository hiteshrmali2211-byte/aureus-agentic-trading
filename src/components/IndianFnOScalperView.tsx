/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Shield,
  Code2,
  Zap,
  TrendingUp,
  TrendingDown,
  Activity,
  Layers,
  ArrowRight,
  RotateCcw,
  Sliders,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Server,
  Play,
  Pause,
  Download,
  Trash2,
  RefreshCw,
  Clock,
  Sparkles,
  Percent,
  Check,
  Bot,
  Cpu,
  Newspaper,
  BarChart3,
  LineChart,
  Target,
  Flame,
  ChevronRight,
  Filter,
  Settings,
} from 'lucide-react';
import {
  IndianIndexSymbol,
  IndianOptionType,
  OptionStrikeData,
  IndianOptionChainData,
  IndianScalpOrder,
} from '../types/index.ts';
import {
  getIndianIndexConfig,
  calculateAtmStrike,
  generateSyntheticOptionChain,
  getTop5LiquidOptionChain,
  calculatePutCallRatio,
  calculateMaxPain,
  calculateFnoMarginAndCapital,
  evaluateScalpOutcome,
  checkSmallCapitalAffordability,
  computeAdaptiveFractionalPositionSizing,
  type FractionalScalingMode,
  INDIAN_INDICES,
} from '../utils/indianFnoCalculations.ts';
import {
  type StrikeFlowPulse,
  advanceOrderFlowPulseState,
  computeStrikeOrderFlowHeatmap,
} from '../utils/strikeOrderFlowHeatmap.ts';
import { StrikeOrderFlowHeatmap } from './StrikeOrderFlowHeatmap.tsx';
import {
  getIndianMarketSession,
  INDIAN_SETTLEMENT_QUOTES,
  IndianMarketSessionInfo,
} from '../utils/indianMarketStatus.ts';
import {
  marketStreamClient,
  useMarketStreamDiagnostics,
} from '../services/market/marketStreamClient.ts';
import {
  LiveIndexSwitcherCards,
  LiveSpotAndFuturesBar,
} from './scalper/LiveSpotAndFuturesBar.tsx';
import { MarketDataDiagnosticsPanel } from './scalper/MarketDataDiagnosticsPanel.tsx';
import { OptionChainMatrixPanel } from './scalper/OptionChainMatrixPanel.tsx';
import {
  runIndianFnoAgenticSweep,
  INDIAN_FNO_STRATEGY_TEMPLATES,
  REAL_TIME_INDIAN_FINANCIAL_NEWS,
  IndianFnoStrategy,
  IndianFnoAgent,
  IndianNewsItem,
} from '../utils/agenticIndianFnoSwarm.ts';
import { logSessionActivity } from '../utils/sessionManager.ts';
import { StrategyPreset } from '../data/flagshipReport.ts';
import {
  calculateDrawdownMetrics,
  evaluateCircuitBreaker,
  flattenPositionsForCircuitBreaker,
  canExecuteTradeSignal,
} from '../utils/circuitBreaker.ts';
import {
  parseStrategyExecutionProfile,
  evaluateAutonomousScalpSignal,
  maskClientCode,
  getBrokerDisplayLabel,
  AlgoDirectionalMode,
} from '../utils/autonomousScalperEngine.ts';
import {
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  type ExecutionMode,
} from '../utils/exhaustionReversionConfig.ts';
import {
  ExhaustionIndicatorEngine,
  type CausalIndicatorSnapshot,
  type FeedCadenceStatus,
} from '../utils/exhaustionIndicatorEngine.ts';
import {
  computeMarketableLimitPrice,
  resolveSafeExecutionMode,
  selectOptionContractStrike,
} from '../utils/exhaustionTradeManager.ts';
import {
  INITIAL_PROFIT_LOCK_STATE,
  type ProfitLockRuntimeState,
  canExecuteUnderProfitLock,
  evaluateProfitLockStep,
} from '../utils/profitLock.ts';
import { DailyProfitShieldPanel } from './DailyProfitShieldPanel.tsx';
import { parseJsonResponse } from '../utils/safeFetchJson.ts';
import {
  type ArchivedScalpOrder,
  type PersistedScalperWorkspace,
  getIstDateKey,
  resolveRestoredScalperWorkspace,
  loadLocalScalperWorkspace,
  saveLocalScalperWorkspace,
} from '../utils/scalperPersistence.ts';

function buildStarterDemoOrders(): IndianScalpOrder[] {
  const config = getIndianIndexConfig('NIFTY');
  const settlement = INDIAN_SETTLEMENT_QUOTES.NIFTY || { settlementPrice: config.defaultSpot };
  const atm = calculateAtmStrike(settlement.settlementPrice, config.strikeInterval);
  const entryPrice = 118.5;
  const qty = 2 * config.lotSize;
  const now = Date.now();
  return [
    {
      id: 'ORD_EXEC_8910',
      broker: 'Zerodha Kite Connect',
      symbol: 'NIFTY',
      strike: atm,
      optionType: 'CE',
      action: 'BUY',
      lots: 2,
      quantity: qty,
      entryPrice,
      currentPrice: 124.2,
      targetPoints: 8,
      slPoints: 4,
      targetPrice: entryPrice + 8,
      slPrice: entryPrice - 4,
      trailingSl: true,
      trailedPrice: 121.5,
      pnl: Number(((124.2 - entryPrice) * qty).toFixed(2)),
      status: 'OPEN',
      timestamp: now - 45000,
      exchangeOrderId: 'NSE88294101',
    },
    {
      id: 'GTT_PEND_3419',
      broker: 'Zerodha Kite Connect',
      symbol: 'NIFTY',
      strike: atm + 50,
      optionType: 'CE',
      action: 'BUY',
      lots: 2,
      quantity: qty,
      entryPrice: 128.5,
      currentPrice: 121.0,
      targetPoints: 10,
      slPoints: 5,
      targetPrice: 138.5,
      slPrice: 123.5,
      triggerPrice: 128.5,
      trailingSl: true,
      pnl: 0,
      status: 'PENDING',
      timestamp: now - 120000,
      exchangeOrderId: 'GTT-TRIGGER-88390',
    },
    {
      id: 'ORD_HIST_7721',
      broker: 'Zerodha Kite Connect',
      symbol: 'NIFTY',
      strike: atm - 50,
      optionType: 'PE',
      action: 'BUY',
      lots: 2,
      quantity: qty,
      entryPrice: 96.0,
      currentPrice: 106.0,
      targetPoints: 10,
      slPoints: 4,
      targetPrice: 106.0,
      slPrice: 92.0,
      trailingSl: true,
      pnl: 500,
      status: 'TARGET_HIT',
      timestamp: now - 900000,
      exchangeOrderId: 'NSE88289012',
    },
  ];
}

function loadInitialSavedWorkspace(): Partial<PersistedScalperWorkspace> | null {
  const saved = loadLocalScalperWorkspace();
  if (saved) return saved;
  // Graceful one-time migration from standalone profit lock storage if present
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const legacy = window.localStorage.getItem('aureus_profit_lock_v1');
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (parsed && typeof parsed === 'object') {
          return {
            profitLockEnabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
            profitLockActivationPct:
              typeof parsed.activationPct === 'number' ? parsed.activationPct : 10,
            dailyState: {
              dateIst: typeof parsed.date === 'string' ? parsed.date : getIstDateKey(),
              orders: buildStarterDemoOrders(),
              circuitBreakerTripped: false,
              circuitBreakerTripReason: null,
              circuitBreakerTripTime: null,
              profitLockState: parsed.state
                ? { ...INITIAL_PROFIT_LOCK_STATE, ...parsed.state }
                : { ...INITIAL_PROFIT_LOCK_STATE },
            },
          };
        }
      }
    }
  } catch {
    // Ignore malformed legacy storage
  }
  return null;
}

interface IndianFnOScalperViewProps {
  onNavigateToSimulator?: () => void;
  onNavigateToMql5?: () => void;
  onNavigateToSynthesizer?: () => void;
  onOpenBrokerSettings?: () => void;
  configuredBroker?: string;
  configuredClientCode?: string;
  brokerConnectedStatus?: boolean;
  configuredBrokerMode?: 'PAPER' | 'LIVE';
  feedAuthenticated?: boolean;
  hasBrokerApiKey?: boolean;
  liveFeedReason?: string;
  deployedStrategy?: StrategyPreset | null;
  onClearDeployedStrategy?: () => void;
}

export const IndianFnOScalperView: React.FC<IndianFnOScalperViewProps> = ({
  onNavigateToSimulator,
  onNavigateToMql5,
  onNavigateToSynthesizer,
  onOpenBrokerSettings,
  configuredBroker,
  configuredClientCode,
  brokerConnectedStatus,
  configuredBrokerMode = 'PAPER',
  feedAuthenticated = false,
  hasBrokerApiKey = false,
  liveFeedReason,
  deployedStrategy,
  onClearDeployedStrategy,
}) => {
  // Navigation tabs within Indian F&O terminal
  const [fnoTab, setFnoTab] = useState<'scalper' | 'swarm' | 'strategies'>('scalper');

  const todayIstKey = useMemo(() => getIstDateKey(), []);
  const starterOrdersRef = useRef<IndianScalpOrder[] | null>(null);
  if (!starterOrdersRef.current) {
    starterOrdersRef.current = buildStarterDemoOrders();
  }
  const initialRestoredWorkspace = useMemo(
    () =>
      resolveRestoredScalperWorkspace(
        loadInitialSavedWorkspace(),
        todayIstKey,
        starterOrdersRef.current!
      ),
    [todayIstKey]
  );

  // Underlying Index State
  const [selectedSymbol, setSelectedSymbol] = useState<IndianIndexSymbol>(
    initialRestoredWorkspace.selectedSymbol
  );
  const indexConfig = useMemo(() => getIndianIndexConfig(selectedSymbol), [selectedSymbol]);

  // Market Session State (Real Indian Standard Time: 09:15 - 15:30 IST)
  const [sessionInfo, setSessionInfo] = useState<IndianMarketSessionInfo>(() => getIndianMarketSession());
  const [sandboxReplayActive, setSandboxReplayActive] = useState<boolean>(false);

  // Periodically refresh session time & phase
  useEffect(() => {
    const sInt = setInterval(() => {
      setSessionInfo(getIndianMarketSession());
    }, 10000);
    return () => clearInterval(sInt);
  }, []);

  // Settlement quote for selected index
  const settlementQuote = useMemo(
    () => INDIAN_SETTLEMENT_QUOTES[selectedSymbol] || INDIAN_SETTLEMENT_QUOTES.NIFTY,
    [selectedSymbol]
  );

  // Option Chain View Mode: 'top5' (default, verified Top 5 liquid strikes) vs 'full' (17 strikes)
  const [chainMode, setChainMode] = useState<'top5' | 'full'>('top5');

  // Live Spot & Chain Data State (never populated with synthetic values unless Sandbox Replay is explicitly enabled)
  const [spotPrice, setSpotPrice] = useState<number>(0);

  const [optionChain, setOptionChain] = useState<IndianOptionChainData>(() => ({
    symbol: initialRestoredWorkspace.selectedSymbol,
    spotPrice: 0,
    futuresPrice: null,
    expiryDate: '',
    lotSize: getIndianIndexConfig(initialRestoredWorkspace.selectedSymbol).lotSize,
    strikes: [],
    pcr: null,
    totalCeOi: null,
    totalPeOi: null,
    maxPain: null,
    lastUpdated: Date.now(),
    isLiveFeed: false,
  }));
  const [isChainLoading, setIsChainLoading] = useState(false);

  // Restored deployed strategy snapshot (survives reload & new trading days)
  const [restoredDeployedStrategy, setRestoredDeployedStrategy] = useState<StrategyPreset | null>(
    initialRestoredWorkspace.deployedStrategy
  );
  const effectiveDeployedStrategy = deployedStrategy ?? restoredDeployedStrategy;

  // Scalper Parameters (Micro-Point Scalping & Configurable Trailing SL)
  const [targetPoints, setTargetPoints] = useState<number>(initialRestoredWorkspace.targetPoints);
  const [slPoints, setSlPoints] = useState<number>(initialRestoredWorkspace.slPoints);
  const [trailingSl, setTrailingSl] = useState<boolean>(initialRestoredWorkspace.trailingSl);
  const [trailingTriggerPts, setTrailingTriggerPts] = useState<number>(
    initialRestoredWorkspace.trailingTriggerPts
  );
  const [trailingDistancePts, setTrailingDistancePts] = useState<number>(
    initialRestoredWorkspace.trailingDistancePts
  );
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(
    initialRestoredWorkspace.riskPerTradePct
  );
  const [lots, setLots] = useState<number>(initialRestoredWorkspace.lots);
  const [autoAdaptiveSizing, setAutoAdaptiveSizing] = useState<boolean>(
    initialRestoredWorkspace.autoAdaptiveSizing
  );
  const [fractionalScalingMode, setFractionalScalingMode] = useState<FractionalScalingMode>(
    initialRestoredWorkspace.fractionalScalingMode
  );
  const [autoScalperActive, setAutoScalperActive] = useState<boolean>(
    initialRestoredWorkspace.autoScalperActive
  );
  const [activeStrategyTitle, setActiveStrategyTitle] = useState<string>(
    initialRestoredWorkspace.activeStrategyTitle
  );
  const [algoDirectionalMode, setAlgoDirectionalMode] = useState<AlgoDirectionalMode>(
    initialRestoredWorkspace.algoDirectionalMode
  );
  const [showAppliedStrategyCode, setShowAppliedStrategyCode] = useState<boolean>(false);
  const [lastAutoExecutionInfo, setLastAutoExecutionInfo] = useState<string | null>(null);
  const lastAutoExecRef = useRef<number>(0);

  // Task 6 & 7: Causal 1s Indicator Engine, Feed Cadence Health, & Safe PAPER Default
  const activeExhaustionCfg =
    effectiveDeployedStrategy?.compiledStrategy?.exhaustionConfig || DEFAULT_EXHAUSTION_REVERSION_CONFIG;
  const isCustomExhaustionAttached = Boolean(effectiveDeployedStrategy?.compiledStrategy?.exhaustionConfig);
  const causalEngineRef = useRef<ExhaustionIndicatorEngine>(
    new ExhaustionIndicatorEngine(activeExhaustionCfg, {
      lotSize: indexConfig.lotSize,
      lots: Math.max(1, Math.round(lots)),
      expiryWeekday: selectedSymbol === 'SENSEX' ? 2 : 4,
      targetPtsFallback: isCustomExhaustionAttached ? undefined : targetPoints,
    })
  );
  const [causalSnapshot, setCausalSnapshot] = useState<CausalIndicatorSnapshot | null>(null);
  const [feedCadence, setFeedCadence] = useState<FeedCadenceStatus | null>(null);
  const [orderFlowPulseMap, setOrderFlowPulseMap] = useState<Record<number, StrikeFlowPulse>>({});
  const [explicitLiveConfirmed, setExplicitLiveConfirmed] = useState<boolean>(false);
  const [exitHaltAlert, setExitHaltAlert] = useState<string | null>(null);
  const spotPriceRef = useRef<number>(spotPrice);
  const optionChainRef = useRef<IndianOptionChainData>(optionChain);
  const pendingExitIdsRef = useRef<Set<string>>(new Set());
  spotPriceRef.current = spotPrice;
  optionChainRef.current = optionChain;

  useEffect(() => {
    causalEngineRef.current = new ExhaustionIndicatorEngine(activeExhaustionCfg, {
      lotSize: indexConfig.lotSize,
      lots: Math.max(1, Math.round(lots)),
      expiryWeekday: selectedSymbol === 'SENSEX' ? 2 : 4,
      targetPtsFallback: isCustomExhaustionAttached ? undefined : targetPoints,
    });
    setCausalSnapshot(null);
    if (activeExhaustionCfg.execution_mode === 'PAPER' && configuredBrokerMode !== 'LIVE') {
      setExplicitLiveConfirmed(false);
    }
  }, [activeExhaustionCfg, configuredBrokerMode]);

  useEffect(() => {
    causalEngineRef.current.updateContext({
      lotSize: indexConfig.lotSize,
      lots: Math.max(1, Math.round(lots)),
      expiryWeekday: selectedSymbol === 'SENSEX' ? 2 : 4,
      targetPtsFallback: isCustomExhaustionAttached ? undefined : targetPoints,
    });
  }, [indexConfig.lotSize, lots, selectedSymbol, targetPoints, isCustomExhaustionAttached]);

  const effectiveExecMode: { mode: ExecutionMode; downgradedFromLive: boolean } = resolveSafeExecutionMode(
    activeExhaustionCfg,
    explicitLiveConfirmed
  );

  // Broker Bridge Status (Credentials safely isolated in Trader Profile & Settings > Broker API & MCP Protocol)
  const [broker, setBroker] = useState<string>(getBrokerDisplayLabel(configuredBroker || 'Flattrade Pi Connect'));
  const [clientCode, setClientCode] = useState<string>(configuredClientCode || 'FT_PAPER');
  const [brokerConnected, setBrokerConnected] = useState<boolean>(brokerConnectedStatus ?? false);
  const [brokerNotice, setBrokerNotice] = useState<string | null>(null);
  // Real Live Broker Market Data State (driven by /ws/market-data WebSocket stream, zero REST polling)
  const { diagnostics: streamDiag } = useMarketStreamDiagnostics();
  const brokerWsStatus = streamDiag?.wsStatus || 'DISCONNECTED';
  const brokerFeedActive = Boolean(feedAuthenticated && brokerWsStatus === 'CONNECTED');
  const [brokerFeedError, setBrokerFeedError] = useState<string | null>(null);
  const brokerFeedProvider = feedAuthenticated ? 'Flattrade PiConnectWSAPI' : null;
  const brokerFeedActiveRef = useRef<boolean>(false);
  brokerFeedActiveRef.current = brokerFeedActive;
  const feedAuthenticatedRef = useRef<boolean>(feedAuthenticated);
  feedAuthenticatedRef.current = feedAuthenticated;
  const latencyMs =
    streamDiag?.cacheLatencyMs.sampleCount && streamDiag.cacheLatencyMs.sampleCount > 0
      ? Number(streamDiag.cacheLatencyMs.p50Ms.toFixed(3))
      : 0;

  const isLiveBrokerArmed =
    configuredBrokerMode === 'LIVE' && brokerConnected && explicitLiveConfirmed;
  const activeOrderExecutionMode: ExecutionMode = isLiveBrokerArmed ? 'LIVE' : 'PAPER';

  useEffect(() => {
    if (configuredBroker) {
      setBroker(getBrokerDisplayLabel(configuredBroker));
    }
    if (configuredClientCode) {
      setClientCode(configuredClientCode);
    }
    if (typeof brokerConnectedStatus === 'boolean') {
      setBrokerConnected(brokerConnectedStatus);
    }
    if (configuredBrokerMode !== 'LIVE') {
      setExplicitLiveConfirmed(false);
    } else if (brokerConnectedStatus) {
      // Never auto-run sandbox ticks or keep dummy seeded orders when connecting a LIVE broker
      setSandboxReplayActive(false);
      setAutoScalperActive(false);
      setOrders((prev) =>
        prev.filter((o) => !['ORD_EXEC_8910', 'GTT_PEND_3419', 'ORD_HIST_7721'].includes(o.id))
      );
      setBrokerNotice(
        'LIVE Broker session detected. Demo orders cleared and Auto-Scalper paused until you arm LIVE trading & click Start Algo.'
      );
    }
  }, [configuredBroker, configuredClientCode, brokerConnectedStatus, configuredBrokerMode]);

  // Circuit Breaker State (Daily Drawdown Protection & Automated Flattening)
  const [circuitBreakerEnabled, setCircuitBreakerEnabled] = useState<boolean>(
    initialRestoredWorkspace.circuitBreakerEnabled
  );
  const [initialMargin, setInitialMargin] = useState<number>(initialRestoredWorkspace.initialMargin);
  const [circuitBreakerThresholdPct, setCircuitBreakerThresholdPct] = useState<number>(
    initialRestoredWorkspace.circuitBreakerThresholdPct
  );
  const [circuitBreakerTripped, setCircuitBreakerTripped] = useState<boolean>(
    initialRestoredWorkspace.dailyState.circuitBreakerTripped
  );
  const [circuitBreakerTripReason, setCircuitBreakerTripReason] = useState<string | null>(
    initialRestoredWorkspace.dailyState.circuitBreakerTripReason
  );
  const [circuitBreakerTripTime, setCircuitBreakerTripTime] = useState<number | null>(
    initialRestoredWorkspace.dailyState.circuitBreakerTripTime
  );
  const [circuitBreakerCustomMargin, setCircuitBreakerCustomMargin] = useState<string>(
    String(initialRestoredWorkspace.initialMargin)
  );

  // Profit-Side Daily Trailing Profit Lock State (persisted per IST trading date)
  const [profitLockEnabled, setProfitLockEnabled] = useState<boolean>(
    initialRestoredWorkspace.profitLockEnabled
  );
  const [profitLockActivationPct, setProfitLockActivationPct] = useState<number>(
    initialRestoredWorkspace.profitLockActivationPct
  );
  const [profitLockState, setProfitLockState] = useState<ProfitLockRuntimeState>(
    initialRestoredWorkspace.dailyState.profitLockState
  );
  const profitLockStateRef = useRef<ProfitLockRuntimeState>(profitLockState);
  profitLockStateRef.current = profitLockState;

  // Previous Days Archived Orders (separated from today's active daily P&L)
  const [previousDaysHistory, setPreviousDaysHistory] = useState<ArchivedScalpOrder[]>(
    initialRestoredWorkspace.previousDaysHistory
  );
  const [executionLogView, setExecutionLogView] = useState<'today' | 'archive'>('today');

  // Requirement 7: Separate tab view for Executed orders and Pending orders
  const [orderTab, setOrderTab] = useState<'executed' | 'pending' | 'history'>('executed');

  // Pending Order Form State
  const [stagePendingStrike, setStagePendingStrike] = useState<number>(24000);
  const [stagePendingType, setStagePendingType] = useState<IndianOptionType>('CE');
  const [stagePendingTrigger, setStagePendingTrigger] = useState<number>(128.5);
  const [stagePendingLots, setStagePendingLots] = useState<number>(2);
  const [stagePendingTarget, setStagePendingTarget] = useState<number>(8);
  const [stagePendingSl, setStagePendingSl] = useState<number>(4);

  const appliedStrategyProfile = useMemo(() => {
    return parseStrategyExecutionProfile(effectiveDeployedStrategy, activeStrategyTitle);
  }, [effectiveDeployedStrategy, activeStrategyTitle]);

  // Apply strategy pushed from external synthesizer, rebalancer, or backtest simulator
  const prevDeployedPropRef = useRef<StrategyPreset | null | undefined>(deployedStrategy);
  useEffect(() => {
    if (deployedStrategy && deployedStrategy !== prevDeployedPropRef.current) {
      prevDeployedPropRef.current = deployedStrategy;
      setRestoredDeployedStrategy(deployedStrategy);
      const profile = parseStrategyExecutionProfile(deployedStrategy);
      const keepScalperBrackets = Boolean(deployedStrategy.parameters?.bracketsConfiguredInScalper);
      const activeMarketLabel = profile.isUniversalMarket
        ? `All Markets -> Active: ${selectedSymbol}`
        : profile.targetSymbol;
      if (!profile.isUniversalMarket) {
        setSelectedSymbol(profile.targetSymbol);
      }
      setActiveStrategyTitle(profile.strategyName);
      if (!keepScalperBrackets) {
        setTargetPoints(profile.targetPoints);
        setSlPoints(profile.slPoints);
        setTrailingSl(true);
        if (profile.trailingStopPoints > 0) {
          setTrailingDistancePts(profile.trailingStopPoints);
        }
      }
      setAlgoDirectionalMode(profile.directionalMode);
      setAutoScalperActive(true);
      setFnoTab('scalper');
      if (!sessionInfo.isMarketOpen && !feedAuthenticated && configuredBrokerMode !== 'LIVE') {
        setSandboxReplayActive(true);
      }
      setBrokerNotice(
        `Strategy Applied & Armed: "${profile.strategyName}" (${activeMarketLabel}) | Brackets managed in Scalper Cockpit.`
      );
      logSessionActivity({
        action: 'STRATEGY_SELECTED',
        title: `Strategy Applied to Scalper Bot: ${profile.strategyName}`,
        description: `Target: ${activeMarketLabel} | Direction: ${profile.directionalMode} | Bracket: +${keepScalperBrackets ? targetPoints : profile.targetPoints}/-${keepScalperBrackets ? slPoints : profile.slPoints} pts`,
        metadata: { id: deployedStrategy.id, source: profile.source, symbol: profile.isUniversalMarket ? selectedSymbol : profile.targetSymbol },
      });
    } else if (!deployedStrategy) {
      prevDeployedPropRef.current = deployedStrategy;
    }
  }, [deployedStrategy]);

  // Today's Orders and Positions State (Executed, Pending Trigger, and History)
  const [orders, setOrders] = useState<IndianScalpOrder[]>(
    initialRestoredWorkspace.dailyState.orders
  );

  // Comprehensive Circuit Breaker Metrics (Realized + Unrealized Drawdown against Initial Margin)
  const circuitBreakerMetrics = useMemo(() => {
    return calculateDrawdownMetrics(
      orders,
      initialMargin,
      circuitBreakerThresholdPct,
      circuitBreakerEnabled,
      circuitBreakerTripped,
      circuitBreakerTripReason,
      circuitBreakerTripTime
    );
  }, [
    orders,
    initialMargin,
    circuitBreakerThresholdPct,
    circuitBreakerEnabled,
    circuitBreakerTripped,
    circuitBreakerTripReason,
    circuitBreakerTripTime,
  ]);

  // Automated Action: Flatten all open positions and disable new trade signals
  const triggerCircuitBreaker = (drawdownInr: number, maxLimitInr: number) => {
    setCircuitBreakerTripped(true);
    const now = Date.now();
    setCircuitBreakerTripTime(now);
    const breachPct = Number(((drawdownInr / (initialMargin || 1)) * 100).toFixed(2));
    const reason = `Daily drawdown of ₹${drawdownInr.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })} (${breachPct}%) breached ${circuitBreakerThresholdPct}% limit of ₹${maxLimitInr.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })} on ₹${initialMargin.toLocaleString('en-IN')} initial margin.`;
    setCircuitBreakerTripReason(reason);

    // 1. Immediately disable Auto-Scalper signal generation
    setAutoScalperActive(false);

    // 2. Dispatch server/broker square-off for all currently OPEN positions
    const openToClose = orders.filter((o) => o.status === 'OPEN');
    for (const openOrd of openToClose) {
      if (openOrd.liveRouted || activeOrderExecutionMode === 'LIVE') {
        void dispatchOrderSquareOffToServer(openOrd, 'CIRCUIT_BREAKER_FLATTEN').then((ok) => {
          if (ok) {
            setOrders((prev) =>
              prev.map((ord) => (ord.id === openOrd.id ? { ...ord, status: 'SQUARED_OFF' } : ord))
            );
          }
        });
      }
    }

    // 3. Flatten non-live local paper orders immediately; live orders update on broker confirmation
    setOrders((prev) =>
      flattenPositionsForCircuitBreaker(
        prev.filter((o) => !(o.status === 'OPEN' && (o.liveRouted || activeOrderExecutionMode === 'LIVE')))
      ).concat(
        prev.filter((o) => o.status === 'OPEN' && (o.liveRouted || activeOrderExecutionMode === 'LIVE'))
      )
    );

    // 4. Update broker notice
    setBrokerNotice(
      `CIRCUIT BREAKER TRIGGERED: Daily loss exceeded ${circuitBreakerThresholdPct}%. All positions flattened & trade signals halted.`
    );

    // 5. Log institutional audit entry
    logSessionActivity({
      action: 'RISK_LIMIT_BREACHED',
      title: 'Circuit Breaker Activated: Positions Flattened',
      description: `Drawdown limit breached: ${reason}. Automated trade signals disabled.`,
      metadata: {
        drawdownInr,
        maxLimitInr,
        thresholdPct: circuitBreakerThresholdPct,
        initialMargin,
        timestamp: now,
      },
    });
  };

  // Sentinel Effect: Auto-trips when drawdown threshold is breached
  useEffect(() => {
    if (!circuitBreakerEnabled || circuitBreakerTripped) return;

    if (
      circuitBreakerMetrics.currentDrawdownInr >= circuitBreakerMetrics.maxAllowedDrawdownInr &&
      circuitBreakerMetrics.maxAllowedDrawdownInr > 0
    ) {
      triggerCircuitBreaker(
        circuitBreakerMetrics.currentDrawdownInr,
        circuitBreakerMetrics.maxAllowedDrawdownInr
      );
    }
  }, [
    circuitBreakerEnabled,
    circuitBreakerTripped,
    circuitBreakerMetrics.currentDrawdownInr,
    circuitBreakerMetrics.maxAllowedDrawdownInr,
  ]);

  // Reset and Re-arm Circuit Breaker
  const handleResetCircuitBreaker = () => {
    setCircuitBreakerTripped(false);
    setCircuitBreakerTripReason(null);
    setCircuitBreakerTripTime(null);
    setBrokerNotice('Circuit Breaker Reset & Re-armed. Trading signals permitted.');

    logSessionActivity({
      action: 'SETTINGS_UPDATED',
      title: 'Circuit Breaker Reset & Re-armed',
      description: `Circuit Breaker was manually reset. Initial Margin: ₹${initialMargin.toLocaleString('en-IN')}, Threshold: ${circuitBreakerThresholdPct}%.`,
      metadata: { initialMargin, thresholdPct: circuitBreakerThresholdPct },
    });

    setTimeout(() => setBrokerNotice(null), 4000);
  };

  // Test simulation for Circuit Breaker
  const handleSimulateCircuitBreakerTest = () => {
    const simulatedBreachAmount = circuitBreakerMetrics.maxAllowedDrawdownInr + 500;
    triggerCircuitBreaker(simulatedBreachAmount, circuitBreakerMetrics.maxAllowedDrawdownInr);
  };

  // Sync Daily Profit Shield lock/reset state with backend RiskManager
  const syncProfitLockToServer = async (
    locked: boolean,
    floorInr: number | null,
    reason: string | null
  ) => {
    try {
      const storedSessionId = typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedSessionId) headers['x-session-id'] = storedSessionId;
      await fetch('/api/indian/profit-lock', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ locked, floorInr, reason }),
      });
    } catch {
      // Non-fatal offline/sandbox sync
    }
  };

  // Unified Local + SQLite Workspace Persistence (survives reloads, server restarts, and new trading days)
  const lastUpdatedAtRef = useRef<number>(initialRestoredWorkspace.updatedAt);
  const hasLocalChangesRef = useRef<boolean>(false);
  const hydrationSettledRef = useRef<boolean>(false);
  const applyingRemoteRef = useRef<boolean>(false);

  const workspaceBody = useMemo(
    () => ({
      version: 1 as const,
      selectedSymbol,
      activeStrategyTitle,
      deployedStrategy: effectiveDeployedStrategy || null,
      algoDirectionalMode,
      targetPoints,
      slPoints,
      trailingSl,
      trailingTriggerPts,
      trailingDistancePts,
      riskPerTradePct,
      lots,
      autoAdaptiveSizing,
      fractionalScalingMode,
      autoScalperActive,
      initialMargin,
      circuitBreakerEnabled,
      circuitBreakerThresholdPct,
      profitLockEnabled,
      profitLockActivationPct,
      dailyState: {
        dateIst: todayIstKey,
        orders,
        circuitBreakerTripped,
        circuitBreakerTripReason,
        circuitBreakerTripTime,
        profitLockState,
      },
      previousDaysHistory,
    }),
    [
      selectedSymbol,
      activeStrategyTitle,
      effectiveDeployedStrategy,
      algoDirectionalMode,
      targetPoints,
      slPoints,
      trailingSl,
      trailingTriggerPts,
      trailingDistancePts,
      riskPerTradePct,
      lots,
      autoAdaptiveSizing,
      fractionalScalingMode,
      autoScalperActive,
      initialMargin,
      circuitBreakerEnabled,
      circuitBreakerThresholdPct,
      profitLockEnabled,
      profitLockActivationPct,
      todayIstKey,
      orders,
      circuitBreakerTripped,
      circuitBreakerTripReason,
      circuitBreakerTripTime,
      profitLockState,
      previousDaysHistory,
    ]
  );

  const lastPersistedJsonRef = useRef<string>(JSON.stringify(workspaceBody));
  const latestWorkspaceBodyRef = useRef(workspaceBody);
  latestWorkspaceBodyRef.current = workspaceBody;

  // Hydrate from local SQLite (/api/indian/workspace) on mount if newer than browser localStorage
  useEffect(() => {
    let active = true;
    const hydrateFromServer = async () => {
      if (initialRestoredWorkspace.dailyState.profitLockState.triggered) {
        void syncProfitLockToServer(
          true,
          initialRestoredWorkspace.dailyState.profitLockState.lockedFloorInr,
          initialRestoredWorkspace.dailyState.profitLockState.triggerReason
        );
      }

      try {
        const storedSessionId =
          typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
        const headers: Record<string, string> = {};
        if (storedSessionId) headers['x-session-id'] = storedSessionId;
        const res = await fetch('/api/indian/workspace', {
          method: 'GET',
          headers,
          credentials: 'include',
        });
        if (!active || !res.ok) return;
        const parsed = await parseJsonResponse(res);
        const remote = parsed.data?.workspace as Partial<PersistedScalperWorkspace> | null | undefined;
        if (!remote || typeof remote !== 'object') {
          if (active && lastUpdatedAtRef.current > 0) {
            const localSnapshot: PersistedScalperWorkspace = {
              ...latestWorkspaceBodyRef.current,
              updatedAt: lastUpdatedAtRef.current,
            };
            void fetch('/api/indian/workspace', {
              method: 'PUT',
              headers: { ...headers, 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ workspace: localSnapshot }),
            }).catch(() => {});
          }
          return;
        }

        const remoteUpdatedAt = Number(parsed.data?.updatedAt || remote.updatedAt || 0);
        if (!hasLocalChangesRef.current && remoteUpdatedAt > lastUpdatedAtRef.current) {
          const resolved = resolveRestoredScalperWorkspace(
            remote,
            getIstDateKey(),
            starterOrdersRef.current!
          );
          const { updatedAt: resolvedUpdatedAt, ...resolvedBody } = resolved;
          applyingRemoteRef.current = true;
          lastUpdatedAtRef.current = resolvedUpdatedAt;
          lastPersistedJsonRef.current = JSON.stringify(resolvedBody);
          setSelectedSymbol(resolved.selectedSymbol);
          setActiveStrategyTitle(resolved.activeStrategyTitle);
          setRestoredDeployedStrategy(resolved.deployedStrategy);
          setAlgoDirectionalMode(resolved.algoDirectionalMode);
          setTargetPoints(resolved.targetPoints);
          setSlPoints(resolved.slPoints);
          setTrailingSl(resolved.trailingSl);
          setTrailingTriggerPts(resolved.trailingTriggerPts);
          setTrailingDistancePts(resolved.trailingDistancePts);
          setRiskPerTradePct(resolved.riskPerTradePct);
          setLots(resolved.lots);
          setAutoAdaptiveSizing(resolved.autoAdaptiveSizing);
          setFractionalScalingMode(resolved.fractionalScalingMode);
          setAutoScalperActive(resolved.autoScalperActive);
          setInitialMargin(resolved.initialMargin);
          setCircuitBreakerCustomMargin(String(resolved.initialMargin));
          setCircuitBreakerEnabled(resolved.circuitBreakerEnabled);
          setCircuitBreakerThresholdPct(resolved.circuitBreakerThresholdPct);
          setCircuitBreakerTripped(resolved.dailyState.circuitBreakerTripped);
          setCircuitBreakerTripReason(resolved.dailyState.circuitBreakerTripReason);
          setCircuitBreakerTripTime(resolved.dailyState.circuitBreakerTripTime);
          setProfitLockEnabled(resolved.profitLockEnabled);
          setProfitLockActivationPct(resolved.profitLockActivationPct);
          setProfitLockState(resolved.dailyState.profitLockState);
          setOrders(resolved.dailyState.orders);
          setPreviousDaysHistory(resolved.previousDaysHistory);
          saveLocalScalperWorkspace(resolved);
          if (resolved.dailyState.profitLockState.triggered) {
            void syncProfitLockToServer(
              true,
              resolved.dailyState.profitLockState.lockedFloorInr,
              resolved.dailyState.profitLockState.triggerReason
            );
          }
          setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 0);
        }
      } catch {
        // Non-fatal offline/unauthenticated mount
      } finally {
        if (active) {
          hydrationSettledRef.current = true;
        }
      }
    };
    void hydrateFromServer();
    return () => {
      active = false;
    };
  }, []);

  // Save changes immediately to localStorage + debounced to local SQLite
  useEffect(() => {
    if (applyingRemoteRef.current) return;

    const currentJson = JSON.stringify(workspaceBody);
    if (currentJson === lastPersistedJsonRef.current) {
      return;
    }

    lastPersistedJsonRef.current = currentJson;

    // Wait for initial server hydration check before treating mount-time derived updates as user edits
    if (!hydrationSettledRef.current) {
      return;
    }

    hasLocalChangesRef.current = true;
    const now = Date.now();
    lastUpdatedAtRef.current = now;
    const snapshot: PersistedScalperWorkspace = {
      ...workspaceBody,
      updatedAt: now,
    };
    saveLocalScalperWorkspace(snapshot);

    const timer = setTimeout(() => {
      const storedSessionId =
        typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedSessionId) headers['x-session-id'] = storedSessionId;
      void fetch('/api/indian/workspace', {
        method: 'PUT',
        headers,
        credentials: 'include',
        body: JSON.stringify({ workspace: snapshot }),
      }).catch(() => {
        // Non-fatal local offline mode
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [workspaceBody]);

  // Derived Daily Profit Shield metrics for rendering
  const profitLockMetrics = useMemo(() => {
    return evaluateProfitLockStep(
      {
        enabled: profitLockEnabled,
        initialMargin,
        profitActivationPct: profitLockActivationPct,
      },
      orders,
      profitLockState
    ).metrics;
  }, [profitLockEnabled, initialMargin, profitLockActivationPct, orders, profitLockState]);

  // Automated Action: Flatten positions, halt auto-scalper & secure today's profit floor
  const triggerProfitLockHalt = (
    nextState: ProfitLockRuntimeState,
    reason: string
  ) => {
    setProfitLockState(nextState);
    setAutoScalperActive(false);

    const openToClose = orders.filter((o) => o.status === 'OPEN');
    for (const openOrd of openToClose) {
      if (openOrd.liveRouted || activeOrderExecutionMode === 'LIVE') {
        void dispatchOrderSquareOffToServer(openOrd, 'PROFIT_LOCK_SECURED').then((ok) => {
          if (ok) {
            setOrders((prev) =>
              prev.map((ord) => (ord.id === openOrd.id ? { ...ord, status: 'SQUARED_OFF' } : ord))
            );
          }
        });
      }
    }

    setOrders((prev) =>
      flattenPositionsForCircuitBreaker(
        prev.filter((o) => !(o.status === 'OPEN' && (o.liveRouted || activeOrderExecutionMode === 'LIVE')))
      ).concat(
        prev.filter((o) => o.status === 'OPEN' && (o.liveRouted || activeOrderExecutionMode === 'LIVE'))
      )
    );

    setBrokerNotice(reason);
    void syncProfitLockToServer(true, nextState.lockedFloorInr, reason);

    logSessionActivity({
      action: 'RISK_PARAMS_UPDATED',
      title: 'Daily Profit Shield Triggered: Profit Secured',
      description: reason,
      metadata: {
        lockedFloorInr: nextState.lockedFloorInr,
        peakRealizedProfitInr: nextState.peakRealizedProfitInr,
        profitActivationPct: profitLockActivationPct,
        initialMargin,
      },
    });
  };

  // Background Sentinel Effect: continuously tracks booked profit, trailing floor & open dip room
  useEffect(() => {
    if (!profitLockEnabled || profitLockStateRef.current.triggered) return;

    const evalRes = evaluateProfitLockStep(
      {
        enabled: profitLockEnabled,
        initialMargin,
        profitActivationPct: profitLockActivationPct,
      },
      orders,
      profitLockStateRef.current
    );

    if (evalRes.shouldTrigger && evalRes.recommendedReason) {
      triggerProfitLockHalt(evalRes.nextState, evalRes.recommendedReason);
      return;
    }

    const prev = profitLockStateRef.current;
    const stateChanged =
      evalRes.nextState.armed !== prev.armed ||
      evalRes.nextState.peakRealizedProfitInr !== prev.peakRealizedProfitInr ||
      evalRes.nextState.lockedFloorInr !== prev.lockedFloorInr;

    if (stateChanged) {
      setProfitLockState(evalRes.nextState);
      if (evalRes.justArmed && evalRes.nextState.lockedFloorInr !== null) {
        const armMsg = `Daily Profit Shield ARMED at ₹${evalRes.nextState.lockedFloorInr.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
        })} floor (${profitLockActivationPct}% target reached). Bot continues trading & trailing profits.`;
        setBrokerNotice(armMsg);
        setTimeout(() => setBrokerNotice(null), 5500);
        logSessionActivity({
          action: 'RISK_PARAMS_UPDATED',
          title: 'Daily Profit Shield Armed',
          description: armMsg,
          metadata: {
            lockedFloorInr: evalRes.nextState.lockedFloorInr,
            profitActivationPct: profitLockActivationPct,
          },
        });
      }
    }
  }, [orders, initialMargin, profitLockEnabled, profitLockActivationPct]);

  // Reset Daily Profit Shield for a fresh session
  const handleResetProfitLock = () => {
    setProfitLockState(INITIAL_PROFIT_LOCK_STATE);
    void syncProfitLockToServer(false, null, null);
    setBrokerNotice('Daily Profit Shield reset for a new trading session.');
    logSessionActivity({
      action: 'RISK_PARAMS_UPDATED',
      title: 'Daily Profit Shield Reset',
      description: `Profit Shield reset at ${profitLockActivationPct}% activation target on ₹${initialMargin.toLocaleString('en-IN')} capital.`,
      metadata: { initialMargin, profitActivationPct: profitLockActivationPct },
    });
    setTimeout(() => setBrokerNotice(null), 4000);
  };

  // Test Simulation for Daily Profit Shield
  const handleSimulateProfitLockTest = () => {
    const simulatedFloor = profitLockMetrics.lockedFloorInr ?? profitLockMetrics.activationTargetInr;
    const simulatedPeak = Number(
      Math.max(profitLockMetrics.peakRealizedProfitInr, simulatedFloor + profitLockMetrics.trailingCushionInr).toFixed(2)
    );
    const reason = `Daily Profit Shield triggered (Test): Booked profit trailed to locked floor ₹${simulatedFloor.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })} (Peak ₹${simulatedPeak.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
    })}). Trading locked for today.`;
    triggerProfitLockHalt(
      {
        armed: true,
        peakRealizedProfitInr: simulatedPeak,
        lockedFloorInr: simulatedFloor,
        triggered: true,
        triggerReason: reason,
        triggerTime: Date.now(),
      },
      reason
    );
  };

  // Agentic Swarm Sweep (6 Specialized Indian F&O Agents + News Sentiment)
  const agenticSweep = useMemo(() => {
    return runIndianFnoAgenticSweep(selectedSymbol, sessionInfo);
  }, [selectedSymbol, sessionInfo]);

  // Financial News State & Filter
  const [newsFilter, setNewsFilter] = useState<'ALL' | 'BULLISH' | 'BEARISH'>('ALL');
  const filteredNews = useMemo(() => {
    if (newsFilter === 'ALL') return REAL_TIME_INDIAN_FINANCIAL_NEWS;
    return REAL_TIME_INDIAN_FINANCIAL_NEWS.filter((n) => n.impact === newsFilter);
  }, [newsFilter]);

  // Custom Strategy Builder State
  const [customStratSymbol, setCustomStratSymbol] = useState<IndianIndexSymbol>('NIFTY');
  const [customStratTrigger, setCustomStratTrigger] = useState<string>('VWAP_EMA_CROSSOVER');
  const [customStratTarget, setCustomStratTarget] = useState<number>(8);
  const [customStratSl, setCustomStratSl] = useState<number>(4);
  const [customStratLots, setCustomStratLots] = useState<number>(2);
  const [customStratOptionType, setCustomStratOptionType] = useState<IndianOptionType>('CE');
  const [customStratDeployNotice, setCustomStratDeployNotice] = useState<string | null>(null);

  // Synchronize WS option-chain subscription, causal buffer, and initial spot when symbol/mode changes
  useEffect(() => {
    causalEngineRef.current.reset();
    setCausalSnapshot(null);

    if (feedAuthenticated) {
      setSandboxReplayActive(false);
      setIsChainLoading(true);
      marketStreamClient.requestChainSubscription(selectedSymbol, chainMode);
      const snap = marketStreamClient.getSpotsSnapshot();
      const liveS = snap.spots[selectedSymbol]?.price;
      if (typeof liveS === 'number' && liveS > 0) {
        spotPriceRef.current = liveS;
        setSpotPrice(liveS);
      }
      const cSnap = marketStreamClient.getChainSnapshot();
      if (cSnap.chain && cSnap.chain.symbol === selectedSymbol) {
        setOptionChain(cSnap.chain);
        optionChainRef.current = cSnap.chain;
      } else {
        setOptionChain({
          symbol: selectedSymbol,
          spotPrice: liveS && liveS > 0 ? liveS : 0,
          futuresPrice: null,
          expiryDate: 'Discovering...',
          lotSize: indexConfig.lotSize,
          strikes: [],
          pcr: null,
          totalCeOi: null,
          totalPeOi: null,
          maxPain: null,
          lastUpdated: Date.now(),
          isLiveFeed: true,
        });
      }
      setIsChainLoading(false);
    } else if (sandboxReplayActive) {
      const s = sessionInfo.isMarketOpen ? indexConfig.defaultSpot : settlementQuote.settlementPrice;
      spotPriceRef.current = s;
      setSpotPrice(s);
      setOptionChain(
        chainMode === 'top5'
          ? getTop5LiquidOptionChain(selectedSymbol, s, true)
          : generateSyntheticOptionChain(selectedSymbol, s, true)
      );
      marketStreamClient.requestChainSubscription(selectedSymbol, chainMode);
    } else {
      spotPriceRef.current = 0;
      setSpotPrice(0);
      setOptionChain({
        symbol: selectedSymbol,
        spotPrice: 0,
        futuresPrice: null,
        expiryDate: '',
        lotSize: indexConfig.lotSize,
        strikes: [],
        pcr: null,
        totalCeOi: null,
        totalPeOi: null,
        maxPain: null,
        lastUpdated: Date.now(),
        isLiveFeed: false,
      });
      marketStreamClient.requestChainSubscription(selectedSymbol, chainMode);
    }
  }, [selectedSymbol, chainMode, feedAuthenticated, sandboxReplayActive, sessionInfo.isMarketOpen]);

  const refreshOptionChain = (
    sym: IndianIndexSymbol,
    spot?: number,
    mode: 'top5' | 'full' = chainMode
  ) => {
    setIsChainLoading(true);
    if (feedAuthenticated) {
      void marketStreamClient.refreshNow(sym, mode).finally(() => {
        setIsChainLoading(false);
      });
      return;
    }

    if (!sandboxReplayActive) {
      setIsChainLoading(false);
      return;
    }

    const targetSpot = spot || spotPrice || indexConfig.defaultSpot;
    setTimeout(() => {
      const freshChain =
        mode === 'top5'
          ? getTop5LiquidOptionChain(sym, targetSpot, true)
          : generateSyntheticOptionChain(sym, targetSpot, true);
      setOptionChain(freshChain);
      setIsChainLoading(false);
    }, 150);
  };

  // Event-driven WebSocket Market Stream Consumer (zero continuous REST polling)
  const lastUiSyncAtRef = useRef<number>(0);
  useEffect(() => {
    if (!feedAuthenticated) {
      setBrokerFeedError(
        hasBrokerApiKey
          ? liveFeedReason || 'API Key saved, but Step 2 Flattrade OAuth login is required to fetch live prices.'
          : null
      );
      return;
    }

    setBrokerFeedError(null);
    let active = true;

    const processLiveStreamFrame = () => {
      if (!active) return;
      const spotsSnap = marketStreamClient.getSpotsSnapshot();
      const chainSnap = marketStreamClient.getChainSnapshot();
      const diagSnap = marketStreamClient.getDiagnosticsSnapshot();
      const liveChain =
        chainSnap.chain && chainSnap.chain.symbol === selectedSymbol ? chainSnap.chain : null;

      if (diagSnap.diagnostics?.lastError) {
        setBrokerFeedError(diagSnap.diagnostics.lastError);
      } else if (liveChain?.unavailableReason) {
        setBrokerFeedError(liveChain.unavailableReason);
      } else {
        setBrokerFeedError(null);
      }

      const activeSpot = spotsSnap.spots[selectedSymbol]?.price ?? liveChain?.spotPrice ?? null;
      const nowMs = Date.now();
      const prevSpot = spotPriceRef.current;

      if (typeof activeSpot === 'number' && activeSpot > 0) {
        spotPriceRef.current = Number(activeSpot.toFixed(2));
      }
      if (liveChain) {
        optionChainRef.current = liveChain;
      }

      const currentChain = optionChainRef.current;
      const currentSpot = spotPriceRef.current;

      // Evaluate open option positions immediately against incoming live contract LTP ticks
      if (liveChain && liveChain.strikes.length > 0) {
        const autoExitsToDispatch: Array<{ order: IndianScalpOrder; reason: string }> = [];
        setOrders((prevOrders) => {
          let anyChanged = false;
          const nextOrders = prevOrders.map((ord) => {
            if (ord.status !== 'OPEN' || ord.symbol !== selectedSymbol) return ord;
            const match = liveChain.strikes.find((s) => s.strikePrice === ord.strike);
            if (!match) return ord;
            const liveOptLtp = ord.optionType === 'CE' ? match.ceLtp : match.peLtp;
            if (typeof liveOptLtp !== 'number' || !Number.isFinite(liveOptLtp) || liveOptLtp <= 0) {
              return ord;
            }
            if (Math.abs(liveOptLtp - ord.currentPrice) < 0.001) {
              return ord;
            }
            anyChanged = true;
            const outcome = evaluateScalpOutcome(ord, liveOptLtp);
            if (outcome.event === 'TARGET_REACHED') {
              autoExitsToDispatch.push({ order: ord, reason: 'AUTO_TARGET_REACHED' });
            } else if (outcome.event === 'SL_TRIGGERED') {
              autoExitsToDispatch.push({ order: ord, reason: 'AUTO_SL_TRIGGERED' });
            }
            return outcome.updatedOrder;
          });
          return anyChanged ? nextOrders : prevOrders;
        });
        if (autoExitsToDispatch.length > 0) {
          autoExitsToDispatch.forEach(({ order, reason }) => {
            void dispatchOrderSquareOffToServer(order, reason);
          });
        }
      }

      // Throttle heavy parent dashboard recalculations (causal engine, heatmap, algo signals)
      // while LiveSpotAndFuturesBar / OptionChainMatrixPanel / DiagnosticsPanel refresh every 75ms
      if (nowMs - lastUiSyncAtRef.current < 250) {
        return;
      }
      lastUiSyncAtRef.current = nowMs;

      if (typeof activeSpot === 'number' && activeSpot > 0) {
        setSpotPrice(Number(activeSpot.toFixed(2)));
      }
      if (liveChain) {
        setOptionChain(liveChain);
      }

      if (currentSpot > 0 && currentChain.strikes.length > 0) {
        const atm = calculateAtmStrike(currentSpot, indexConfig.strikeInterval);
        const atmRow =
          currentChain.strikes.find((s) => s.strikePrice === atm) ||
          currentChain.strikes[Math.floor(currentChain.strikes.length / 2)] ||
          currentChain.strikes[0];
        const lagMs = Math.max(
          1,
          Math.round(diagSnap.diagnostics?.lastTickAgeMs ?? diagSnap.diagnostics?.cacheLatencyMs.p50Ms ?? 5)
        );
        const ceLtp = atmRow && typeof atmRow.ceLtp === 'number' && atmRow.ceLtp > 0 ? atmRow.ceLtp : null;
        const peLtp = atmRow && typeof atmRow.peLtp === 'number' && atmRow.peLtp > 0 ? atmRow.peLtp : null;

        const snap = causalEngineRef.current.pushTick({
          timestampMs: nowMs,
          spotTimestampMs: nowMs,
          spotOptionLagMs: lagMs,
          eventBlackout: false,
          spotMid: currentSpot,
          indiaVix: spotsSnap.indiaVix ?? liveChain?.indiaVix ?? 0,
          pcr: currentChain.pcr ?? 0,
          oiRatio: Number(((currentChain.totalPeOi || 1) / (currentChain.totalCeOi || 1)).toFixed(2)),
          ceQuote:
            atmRow && ceLtp !== null
              ? {
                  strike: atmRow.strikePrice,
                  optionType: 'CE',
                  bid: typeof atmRow.ceBid === 'number' && atmRow.ceBid > 0 ? atmRow.ceBid : ceLtp,
                  ask: typeof atmRow.ceAsk === 'number' && atmRow.ceAsk > 0 ? atmRow.ceAsk : ceLtp,
                  ltp: ceLtp,
                  delta: atmRow.ceDelta ?? 0.5,
                  bidQty: indexConfig.lotSize * 8,
                  askQty: indexConfig.lotSize * 8,
                  iv: atmRow.ceIv ?? 0,
                  timestampMs: nowMs - lagMs,
                }
              : undefined,
          peQuote:
            atmRow && peLtp !== null
              ? {
                  strike: atmRow.strikePrice,
                  optionType: 'PE',
                  bid: typeof atmRow.peBid === 'number' && atmRow.peBid > 0 ? atmRow.peBid : peLtp,
                  ask: typeof atmRow.peAsk === 'number' && atmRow.peAsk > 0 ? atmRow.peAsk : peLtp,
                  ltp: peLtp,
                  delta: atmRow.peDelta ?? -0.5,
                  bidQty: indexConfig.lotSize * 8,
                  askQty: indexConfig.lotSize * 8,
                  iv: atmRow.peIv ?? 0,
                  timestampMs: nowMs - lagMs,
                }
              : undefined,
        });
        setCausalSnapshot(snap);
        setFeedCadence(causalEngineRef.current.getFeedCadenceStatus());
        setOrderFlowPulseMap((prevMap) =>
          advanceOrderFlowPulseState(
            prevMap,
            currentChain.strikes,
            currentSpot - prevSpot,
            atm,
            indexConfig.strikeInterval,
            nowMs
          )
        );
      }
    };

    const unsubSpots = marketStreamClient.subscribeSpots(processLiveStreamFrame);
    const unsubChain = marketStreamClient.subscribeChain(processLiveStreamFrame);
    processLiveStreamFrame();

    return () => {
      active = false;
      unsubSpots();
      unsubChain();
    };
  }, [feedAuthenticated, hasBrokerApiKey, liveFeedReason, selectedSymbol, indexConfig.strikeInterval, indexConfig.lotSize]);

  // Paper Sandbox Micro-Tick Loop ONLY when offline/unauthenticated sandbox replay is explicitly active (NEVER in LIVE mode or when Flattrade feed is authenticated)
  useEffect(() => {
    const interval = setInterval(() => {
      if (feedAuthenticatedRef.current || brokerFeedActiveRef.current || activeOrderExecutionMode === 'LIVE') {
        return;
      }

      if (!sandboxReplayActive) {
        return;
      }

      const prevSpot = spotPriceRef.current;
      const chainNow = optionChainRef.current;
      const jitter = (Math.random() - 0.49) * (indexConfig.strikeInterval * 0.045);
      const newSpot = Number((prevSpot + jitter).toFixed(2));
      spotPriceRef.current = newSpot;
      setSpotPrice(newSpot);

      const atm = calculateAtmStrike(newSpot, indexConfig.strikeInterval);
      const atmRow =
        chainNow.strikes.find((s) => s.strikePrice === atm) ||
        chainNow.strikes[Math.floor(chainNow.strikes.length / 2)] ||
        chainNow.strikes[0];

      const nowMs = Date.now();
      const lagMs = 8;
      const ceDepthQty = atmRow
        ? Math.max(indexConfig.lotSize * 4, Math.min(indexConfig.lotSize * 20, Math.round((atmRow.ceOi || 12000) / 300)))
        : indexConfig.lotSize * 5;
      const peDepthQty = atmRow
        ? Math.max(indexConfig.lotSize * 4, Math.min(indexConfig.lotSize * 20, Math.round((atmRow.peOi || 12000) / 300)))
        : indexConfig.lotSize * 5;

      const ceLtpSim = atmRow?.ceLtp ?? 0;
      const peLtpSim = atmRow?.peLtp ?? 0;
      const snap = causalEngineRef.current.pushTick({
        timestampMs: nowMs,
        spotTimestampMs: nowMs,
        spotOptionLagMs: lagMs,
        eventBlackout: false,
        spotMid: newSpot,
        indiaVix: 13.84,
        pcr: chainNow.pcr ?? 0,
        oiRatio: Number(((chainNow.totalPeOi || 1) / (chainNow.totalCeOi || 1)).toFixed(2)),
        ceQuote:
          atmRow && ceLtpSim > 0
            ? {
                strike: atmRow.strikePrice,
                optionType: 'CE',
                bid: Math.max(0.5, Number((ceLtpSim - 0.25).toFixed(2))),
                ask: Number((ceLtpSim + 0.25).toFixed(2)),
                ltp: ceLtpSim,
                delta: atmRow.ceDelta ?? 0.5,
                bidQty: ceDepthQty,
                askQty: ceDepthQty,
                iv: atmRow.ceIv ?? 14,
                timestampMs: nowMs - lagMs,
              }
            : undefined,
        peQuote:
          atmRow && peLtpSim > 0
            ? {
                strike: atmRow.strikePrice,
                optionType: 'PE',
                bid: Math.max(0.5, Number((peLtpSim - 0.25).toFixed(2))),
                ask: Number((peLtpSim + 0.25).toFixed(2)),
                ltp: peLtpSim,
                delta: atmRow.peDelta ?? -0.5,
                bidQty: peDepthQty,
                askQty: peDepthQty,
                iv: atmRow.peIv ?? 14,
                timestampMs: nowMs - lagMs,
              }
            : undefined,
      });
      setCausalSnapshot(snap);
      setFeedCadence(causalEngineRef.current.getFeedCadenceStatus());
      setOrderFlowPulseMap((prevMap) =>
        advanceOrderFlowPulseState(
          prevMap,
          chainNow.strikes,
          newSpot - prevSpot,
          atm,
          indexConfig.strikeInterval,
          nowMs
        )
      );

      const eventsToLog: Array<{
        action: 'BACKTEST_EXECUTED';
        title: string;
        description: string;
        metadata: Record<string, any>;
      }> = [];
      const autoExitsToDispatch: Array<{ order: IndianScalpOrder; reason: string }> = [];

      setOrders((prevOrders) =>
        prevOrders.map((ord) => {
          if (ord.status !== 'OPEN') return ord;

          const delta = ord.optionType === 'CE' ? 0.52 : -0.48;
          const priceChange = (newSpot - prevSpot) * delta + (Math.random() - 0.48) * 0.25;
          const newLtp = Math.max(0.5, Number((ord.currentPrice + priceChange).toFixed(2)));

          const outcome = evaluateScalpOutcome(ord, newLtp);

          if (outcome.event === 'TARGET_REACHED') {
            autoExitsToDispatch.push({ order: ord, reason: 'AUTO_TARGET_REACHED' });
            eventsToLog.push({
              action: 'BACKTEST_EXECUTED',
              title: `Target Reached (${activeOrderExecutionMode}): ${ord.symbol} ${ord.strike} ${ord.optionType}`,
              description: `Captured +${(newLtp - ord.entryPrice).toFixed(1)} points (+₹${outcome.updatedOrder.pnl}). Executed on ${ord.broker}.`,
              metadata: { orderId: ord.id, pnl: outcome.updatedOrder.pnl, points: (newLtp - ord.entryPrice).toFixed(1) },
            });
          } else if (outcome.event === 'SL_TRIGGERED') {
            autoExitsToDispatch.push({ order: ord, reason: 'AUTO_SL_TRIGGERED' });
            eventsToLog.push({
              action: 'BACKTEST_EXECUTED',
              title: `Stop Loss Triggered (${activeOrderExecutionMode}): ${ord.symbol} ${ord.strike} ${ord.optionType}`,
              description: `Liquidated at SL (${(newLtp - ord.entryPrice).toFixed(1)} pts, P&L: -₹${Math.abs(outcome.updatedOrder.pnl)}).`,
              metadata: { orderId: ord.id, pnl: outcome.updatedOrder.pnl },
            });
          }

          return outcome.updatedOrder;
        })
      );

      if (autoExitsToDispatch.length > 0) {
        autoExitsToDispatch.forEach(({ order, reason }) => {
          void dispatchOrderSquareOffToServer(order, reason);
        });
      }

      if (eventsToLog.length > 0) {
        setTimeout(() => {
          eventsToLog.forEach((ev) => logSessionActivity(ev));
        }, 50);
      }
    }, 900);

    return () => clearInterval(interval);
  }, [indexConfig, sandboxReplayActive, activeOrderExecutionMode]);

  // Derived ATM strike
  const atmStrike = useMemo(
    () => calculateAtmStrike(spotPrice, indexConfig.strikeInterval),
    [spotPrice, indexConfig]
  );

  // ATM Option Prices
  const atmStrikeData = useMemo(() => {
    return (
      optionChain.strikes.find((s) => s.strikePrice === atmStrike) ||
      optionChain.strikes[Math.floor(optionChain.strikes.length / 2)] ||
      optionChain.strikes[0]
    );
  }, [optionChain, atmStrike]);

  // Live Strike Order-Flow Intensity Heatmap Snapshot
  const strikeHeatmapSnapshot = useMemo(
    () =>
      computeStrikeOrderFlowHeatmap({
        strikes: optionChain.strikes,
        pulseMap: orderFlowPulseMap,
        lotSize: indexConfig.lotSize,
      }),
    [optionChain.strikes, orderFlowPulseMap, indexConfig.lotSize]
  );

  const liveCeRefPrice =
    typeof atmStrikeData?.ceLtp === 'number' && atmStrikeData.ceLtp > 0
      ? atmStrikeData.ceLtp
      : !feedAuthenticated && sandboxReplayActive
      ? 115
      : 0;
  const livePeRefPrice =
    typeof atmStrikeData?.peLtp === 'number' && atmStrikeData.peLtp > 0
      ? atmStrikeData.peLtp
      : !feedAuthenticated && sandboxReplayActive
      ? 110
      : 0;

  // Margin & Capital for active scalp setup
  const fnoCapitalCe = useMemo(
    () =>
      calculateFnoMarginAndCapital(
        selectedSymbol,
        liveCeRefPrice,
        lots,
        targetPoints,
        slPoints
      ),
    [selectedSymbol, liveCeRefPrice, lots, targetPoints, slPoints]
  );

  const fnoCapitalPe = useMemo(
    () =>
      calculateFnoMarginAndCapital(
        selectedSymbol,
        livePeRefPrice,
        lots,
        targetPoints,
        slPoints
      ),
    [selectedSymbol, livePeRefPrice, lots, targetPoints, slPoints]
  );

  const fullScanStrikes = useMemo(() => {
    if (feedAuthenticated || !sandboxReplayActive) {
      return optionChain.strikes;
    }
    const targetSpot = spotPrice > 0 ? spotPrice : indexConfig.defaultSpot;
    const full = generateSyntheticOptionChain(selectedSymbol, targetSpot, true);
    const mergedMap = new Map<number, OptionStrikeData>();
    for (const s of full.strikes) mergedMap.set(s.strikePrice, s);
    for (const s of optionChain.strikes) mergedMap.set(s.strikePrice, s);
    return Array.from(mergedMap.values()).sort((a, b) => a.strikePrice - b.strikePrice);
  }, [feedAuthenticated, sandboxReplayActive, selectedSymbol, spotPrice, optionChain.strikes, indexConfig.defaultSpot]);

  const adaptiveCeSizing = useMemo(
    () =>
      computeAdaptiveFractionalPositionSizing({
        symbol: selectedSymbol,
        accountCapitalInr: initialMargin,
        requestedLots: lots,
        riskPerTradePct,
        slPoints,
        atmStrike,
        atmLtp: liveCeRefPrice,
        optionType: 'CE',
        strikes: fullScanStrikes,
        autoAdaptEnabled: autoAdaptiveSizing,
        fractionalMode: fractionalScalingMode,
        executionMode: activeOrderExecutionMode,
      }),
    [
      selectedSymbol,
      initialMargin,
      lots,
      riskPerTradePct,
      slPoints,
      atmStrike,
      liveCeRefPrice,
      fullScanStrikes,
      autoAdaptiveSizing,
      fractionalScalingMode,
      activeOrderExecutionMode,
    ]
  );

  const adaptivePeSizing = useMemo(
    () =>
      computeAdaptiveFractionalPositionSizing({
        symbol: selectedSymbol,
        accountCapitalInr: initialMargin,
        requestedLots: lots,
        riskPerTradePct,
        slPoints,
        atmStrike,
        atmLtp: livePeRefPrice,
        optionType: 'PE',
        strikes: fullScanStrikes,
        autoAdaptEnabled: autoAdaptiveSizing,
        fractionalMode: fractionalScalingMode,
        executionMode: activeOrderExecutionMode,
      }),
    [
      selectedSymbol,
      initialMargin,
      lots,
      riskPerTradePct,
      slPoints,
      atmStrike,
      livePeRefPrice,
      fullScanStrikes,
      autoAdaptiveSizing,
      fractionalScalingMode,
      activeOrderExecutionMode,
    ]
  );

  const ceAffordability = useMemo(
    () =>
      checkSmallCapitalAffordability({
        symbol: selectedSymbol,
        strikeLtp: liveCeRefPrice,
        lots: Math.max(1, Math.round(lots)),
        accountCapitalInr: initialMargin,
      }),
    [selectedSymbol, liveCeRefPrice, lots, initialMargin]
  );

  const peAffordability = useMemo(
    () =>
      checkSmallCapitalAffordability({
        symbol: selectedSymbol,
        strikeLtp: livePeRefPrice,
        lots: Math.max(1, Math.round(lots)),
        accountCapitalInr: initialMargin,
      }),
    [selectedSymbol, livePeRefPrice, lots, initialMargin]
  );

  // Live Autonomous Signal Evaluation (evaluates both CE Bullish and PE Bearish sides, or exact compiled user rules)
  const liveAlgoSignal = useMemo(() => {
    return evaluateAutonomousScalpSignal({
      spotPrice,
      referenceSpot: settlementQuote.settlementPrice,
      optionChain,
      directionalMode: algoDirectionalMode,
      orders,
      maxOpenAutoPositions: effectiveDeployedStrategy?.compiledStrategy?.parameters?.maxOpenPositions || 2,
      lastExecutionTimestamp: lastAutoExecRef.current,
      cooldownMs: (effectiveDeployedStrategy?.compiledStrategy?.parameters?.cooldownSeconds || 3) * 1000,
      now: Date.now(),
      minConfidence: 62,
      compiledStrategy: effectiveDeployedStrategy?.compiledStrategy || null,
      lotSize: indexConfig.lotSize,
      lots: Math.max(1, Math.round(lots)),
      targetPts: isCustomExhaustionAttached ? undefined : targetPoints,
      causalSnapshot,
    });
  }, [spotPrice, settlementQuote.settlementPrice, optionChain, algoDirectionalMode, orders, effectiveDeployedStrategy, causalSnapshot, indexConfig.lotSize, lots, targetPoints, isCustomExhaustionAttached]);

  // Dispatch Quick Scalp Order (Supports Autonomous Algo CE/PE & Manual Override)
  const handleQuickScalp = async (
    optionType: IndianOptionType,
    customStrike?: number,
    executionMode: 'AUTO_ALGO' | 'MANUAL' = 'MANUAL'
  ) => {
    // Pre-trade Circuit Breaker Gate: block execution if daily loss limit breached
    const gateCheck = canExecuteTradeSignal({
      enabled: circuitBreakerEnabled,
      tripped: circuitBreakerTripped,
      thresholdPercent: circuitBreakerThresholdPct,
    });
    if (!gateCheck.allowed) {
      setBrokerNotice(gateCheck.rejectionReason ?? 'Circuit breaker tripped. Execution blocked.');
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    // Pre-trade Daily Profit Shield Gate: block execution once day's profit floor is locked
    const profitGateCheck = canExecuteUnderProfitLock({
      enabled: profitLockEnabled,
      triggered: profitLockState.triggered,
      lockedFloorInr: profitLockState.lockedFloorInr,
    });
    if (!profitGateCheck.allowed) {
      setBrokerNotice(profitGateCheck.rejectionReason ?? 'Daily Profit Shield locked. Execution blocked.');
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    if (exitHaltAlert) {
      setBrokerNotice(exitHaltAlert);
      return;
    }

    const baseStrike =
      customStrike ||
      selectOptionContractStrike(
        spotPrice,
        indexConfig.strikeInterval,
        optionType,
        activeExhaustionCfg.strike_selection
      );
    const customRow = customStrike
      ? fullScanStrikes.find((s) => s.strikePrice === customStrike)
      : undefined;
    const customLtp = customRow
      ? optionType === 'CE'
        ? customRow.ceLtp
        : customRow.peLtp
      : undefined;
    const adaptiveSizing =
      customStrike && customLtp
        ? computeAdaptiveFractionalPositionSizing({
            symbol: selectedSymbol,
            accountCapitalInr: initialMargin,
            requestedLots: lots,
            riskPerTradePct,
            slPoints,
            atmStrike: customStrike,
            atmLtp: customLtp,
            optionType,
            strikes: fullScanStrikes,
            autoAdaptEnabled: autoAdaptiveSizing,
            fractionalMode: fractionalScalingMode,
            executionMode: effectiveExecMode.mode,
          })
        : optionType === 'CE'
        ? adaptiveCeSizing
        : adaptivePeSizing;

    if (!adaptiveSizing.canExecute) {
      setBrokerNotice(adaptiveSizing.explanation);
      setTimeout(() => setBrokerNotice(null), 6500);
      return;
    }

    const useAdaptedStrike = !customStrike || executionMode === 'AUTO_ALGO' || adaptiveSizing.isOtmSubstituted;
    const strikeToTrade = useAdaptedStrike
      ? adaptiveSizing.effectiveStrike || baseStrike
      : customStrike || adaptiveSizing.effectiveStrike || baseStrike;
    const strikeRow =
      fullScanStrikes.find((s) => s.strikePrice === strikeToTrade) || atmStrikeData;
    const rawLtp = optionType === 'CE' ? strikeRow?.ceLtp : strikeRow?.peLtp;
    const candidateLtp = useAdaptedStrike ? adaptiveSizing.effectiveLtp : rawLtp;

    if (
      activeOrderExecutionMode === 'LIVE' ||
      effectiveExecMode.mode === 'LIVE' ||
      feedAuthenticated
    ) {
      if (typeof candidateLtp !== 'number' || !Number.isFinite(candidateLtp) || candidateLtp <= 0) {
        setBrokerNotice(
          `Order blocked: Live ${selectedSymbol} ${strikeToTrade} ${optionType} price is N/A (waiting for valid WebSocket option tick).`
        );
        setTimeout(() => setBrokerNotice(null), 6000);
        return;
      }
    }

    if (effectiveExecMode.mode === 'LIVE' || activeOrderExecutionMode === 'LIVE') {
      if (configuredBrokerMode !== 'LIVE' || !brokerConnected) {
        setBrokerNotice(
          'LIVE mode blocked: Authenticate and connect your broker in LIVE mode inside "Broker API & MCP" first.'
        );
        setTimeout(() => setBrokerNotice(null), 6000);
        return;
      }
      if (brokerWsStatus !== 'CONNECTED') {
        setBrokerNotice(
          `LIVE mode blocked: Market data WebSocket status is ${brokerWsStatus}. Fresh connected stream required before placing LIVE orders.`
        );
        setTimeout(() => setBrokerNotice(null), 6000);
        return;
      }
    }

    const entryLtp = typeof candidateLtp === 'number' && candidateLtp > 0 ? candidateLtp : 0;
    if (entryLtp <= 0) {
      setBrokerNotice(
        `Order blocked: Option LTP unavailable for ${selectedSymbol} ${strikeToTrade} ${optionType}.`
      );
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    const effectiveLots = adaptiveSizing.effectiveLots;
    const qty = adaptiveSizing.effectiveQuantity;
    const liveBid = optionType === 'CE' ? strikeRow?.ceBid : strikeRow?.peBid;
    const liveAsk = optionType === 'CE' ? strikeRow?.ceAsk : strikeRow?.peAsk;

    const marketableLimit = computeMarketableLimitPrice(
      'BUY',
      {
        bid: typeof liveBid === 'number' && liveBid > 0 ? liveBid : entryLtp,
        ask: typeof liveAsk === 'number' && liveAsk > 0 ? liveAsk : entryLtp,
        ltp: entryLtp,
      },
      activeExhaustionCfg.limit_order_buffer_pct
    );

    const payload = {
      broker: activeOrderExecutionMode === 'PAPER' ? `${broker} [PAPER]` : broker,
      clientCode,
      symbol: selectedSymbol,
      strike: strikeToTrade,
      optionType,
      tradingSymbol: optionType === 'CE' ? strikeRow?.ceTradingSymbol : strikeRow?.peTradingSymbol,
      action: 'BUY',
      lots: effectiveLots,
      quantity: qty,
      targetPoints,
      slPoints,
      trailingSl,
      trailingTriggerPts,
      trailingDistancePts,
      orderType: 'LIMIT',
      limitPrice: marketableLimit,
      executionMode: activeOrderExecutionMode,
      circuitBreakerTripped,
      profitLockTripped: profitLockState.triggered,
    };

    if (executionMode === 'MANUAL') {
      setBrokerNotice(`Sending Adaptive ${activeOrderExecutionMode} Order (${effectiveLots}x = ${qty} qty) to ${broker} Gateway...`);
    }

    try {
      const storedSessionId = typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
      const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedSessionId) {
        reqHeaders['x-session-id'] = storedSessionId;
      }
      const res = await fetch('/api/indian/place-order', {
        method: 'POST',
        headers: reqHeaders,
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const parsed = await parseJsonResponse(res);
      const data = parsed.data;
      if (res.ok && data?.success) {
        const newOrder: IndianScalpOrder = {
          ...data.order,
          status: data.order.status || 'OPEN',
          trailingSl,
          trailingTriggerPts,
          trailingDistancePts,
          liveRouted: Boolean(data.liveRouted),
          strategyName: activeStrategyTitle,
          executionMode,
        };

        setOrders((prev) => [newOrder, ...prev]);
        const scaleTag = adaptiveSizing.isFractionalMicroLot
          ? ' [PAPER MICRO-LOT]'
          : adaptiveSizing.isOtmSubstituted
          ? ' [OTM 1-LOT DOWNSCALE]'
          : '';
        const modeTag = executionMode === 'AUTO_ALGO' ? `ALGO AUTO ${optionType}` : `MANUAL ${optionType}`;
        if (executionMode === 'AUTO_ALGO') {
          setLastAutoExecutionInfo(
            `Auto-Executed ${selectedSymbol} ${strikeToTrade} ${optionType} (${effectiveLots}x / ${qty} qty) @ ₹${entryLtp}${scaleTag}`
          );
        }
        setBrokerNotice(
          `${modeTag} Filled: ${selectedSymbol} ${strikeToTrade} ${optionType} @ ₹${entryLtp} (${effectiveLots}L / ${qty} qty)${scaleTag}`
        );

        logSessionActivity({
          action: 'MT5_BRIDGE_DISPATCH',
          title: `${modeTag} BUY: ${selectedSymbol} ${strikeToTrade} ${optionType}`,
          description: `Strategy "${activeStrategyTitle}" dispatched ${effectiveLots}x lots (${qty} qty) @ ₹${entryLtp}. Target: +${targetPoints} pts, SL: -${slPoints} pts.${scaleTag}`,
          metadata: { symbol: selectedSymbol, strike: strikeToTrade, optionType, lots: effectiveLots, qty, executionMode, strategy: activeStrategyTitle },
        });
      } else {
        setBrokerNotice(`Broker Gateway Rejected: ${data.error || data.message || 'Check margin or connection'}`);
      }
    } catch (err: any) {
      setBrokerNotice(`Gateway Dispatch Error: ${err.message}`);
    }

    setTimeout(() => setBrokerNotice(null), 5000);
  };

  // Autonomous Bot Execution Loop: executes CE or PE automatically when confluence qualifies
  useEffect(() => {
    if (!autoScalperActive || circuitBreakerTripped || profitLockState.triggered) return;
    if (!feedAuthenticated && !sandboxReplayActive) return;
    if (feedAuthenticated && !brokerFeedActive) return;
    if (isChainLoading || optionChain.symbol !== selectedSymbol || optionChain.strikes.length === 0) return;

    if (liveAlgoSignal.decision === 'BUY_CE' || liveAlgoSignal.decision === 'BUY_PE') {
      const now = Date.now();
      if (now - lastAutoExecRef.current >= 8000 && liveAlgoSignal.optionType) {
        lastAutoExecRef.current = now;
        void handleQuickScalp(liveAlgoSignal.optionType, liveAlgoSignal.strike, 'AUTO_ALGO');
      }
    }
  }, [
    autoScalperActive,
    circuitBreakerTripped,
    profitLockState.triggered,
    feedAuthenticated,
    brokerFeedActive,
    sandboxReplayActive,
    isChainLoading,
    optionChain.symbol,
    optionChain.strikes.length,
    selectedSymbol,
    liveAlgoSignal.decision,
    liveAlgoSignal.optionType,
    liveAlgoSignal.strike,
  ]);

  // Manual 1-Click Autonomous Cycle Trigger (picks CE or PE by algorithm)
  const handleRunAutonomousSignalCycle = () => {
    if (circuitBreakerTripped) {
      setBrokerNotice('Circuit Breaker is tripped. Reset before executing.');
      return;
    }
    if (profitLockState.triggered) {
      setBrokerNotice('Daily Profit Shield is locked for today. Reset Profit Shield before executing.');
      return;
    }
    const evalNow = evaluateAutonomousScalpSignal({
      spotPrice,
      referenceSpot: settlementQuote.settlementPrice,
      optionChain,
      directionalMode: algoDirectionalMode,
      orders,
      maxOpenAutoPositions: effectiveDeployedStrategy?.compiledStrategy?.parameters?.maxOpenPositions || 4,
      lastExecutionTimestamp: 0,
      cooldownMs: 0,
      now: Date.now(),
      minConfidence: 50,
      compiledStrategy: effectiveDeployedStrategy?.compiledStrategy || null,
      lotSize: indexConfig.lotSize,
      lots: Math.max(1, Math.round(lots)),
      targetPts: isCustomExhaustionAttached ? undefined : targetPoints,
      causalSnapshot,
    });
    const chosenSide: IndianOptionType =
      algoDirectionalMode === 'CE_ONLY'
        ? 'CE'
        : algoDirectionalMode === 'PE_ONLY'
        ? 'PE'
        : evalNow.optionType || (evalNow.bullishScore >= evalNow.bearishScore ? 'CE' : 'PE');
    lastAutoExecRef.current = Date.now();
    void handleQuickScalp(chosenSide, evalNow.strike, 'AUTO_ALGO');
  };

  // Master Start Algo / Stop Algo control handler
  const handleToggleAlgoEngine = () => {
    if (!autoScalperActive) {
      if (circuitBreakerTripped) {
        setBrokerNotice('Circuit Breaker is tripped. Reset Circuit Breaker before starting the Algo.');
        setTimeout(() => setBrokerNotice(null), 5000);
        return;
      }
      if (profitLockState.triggered) {
        setBrokerNotice('Daily Profit Shield secured today\'s profit. Reset Profit Shield to start a new session.');
        setTimeout(() => setBrokerNotice(null), 5000);
        return;
      }
      if (activeOrderExecutionMode === 'LIVE' && !sessionInfo.isMarketOpen) {
        setBrokerNotice(
          'LIVE Algo blocked outside NSE/BSE F&O market hours (09:15–15:30 IST). Sandbox replay is disabled in LIVE mode.'
        );
        setTimeout(() => setBrokerNotice(null), 6000);
        return;
      }
      setAutoScalperActive(true);
      if (!sessionInfo.isMarketOpen && !feedAuthenticated && activeOrderExecutionMode !== 'LIVE') {
        setSandboxReplayActive(true);
      }
      setBrokerNotice(
        `ALGO STARTED: "${activeStrategyTitle}" armed for autonomous CE & PE execution on ${selectedSymbol}.`
      );
      logSessionActivity({
        action: 'STRATEGY_SELECTED',
        title: `Algo Started: ${activeStrategyTitle}`,
        description: `Autonomous CE/PE scalper started on ${selectedSymbol} (+${targetPoints}/-${slPoints} pts).`,
        metadata: { symbol: selectedSymbol, directionalMode: algoDirectionalMode },
      });
    } else {
      setAutoScalperActive(false);
      setBrokerNotice(`ALGO STOPPED: Autonomous execution paused on ${selectedSymbol}. Manual hotkeys remain ready.`);
      logSessionActivity({
        action: 'SETTINGS_UPDATED',
        title: `Algo Stopped: ${activeStrategyTitle}`,
        description: `Autonomous CE/PE scalper paused manually on ${selectedSymbol}.`,
        metadata: { symbol: selectedSymbol },
      });
    }
    setTimeout(() => setBrokerNotice(null), 5000);
  };

  // Shared helper: dispatch exit order to backend & halt algo if live exit fails
  const dispatchOrderSquareOffToServer = async (
    targetOrder: IndianScalpOrder,
    reason: string
  ): Promise<boolean> => {
    if (pendingExitIdsRef.current.has(targetOrder.id)) {
      return true;
    }
    pendingExitIdsRef.current.add(targetOrder.id);

    const exitExecutionMode: ExecutionMode =
      targetOrder.liveRouted || activeOrderExecutionMode === 'LIVE' ? 'LIVE' : 'PAPER';

    try {
      const storedSessionId = typeof window !== 'undefined' ? localStorage.getItem('aureus_session_id') : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (storedSessionId) headers['x-session-id'] = storedSessionId;
      const res = await fetch('/api/indian/square-off', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          orderId: targetOrder.id,
          reason,
          executionMode: exitExecutionMode,
          symbol: targetOrder.symbol,
          strike: targetOrder.strike,
          optionType: targetOrder.optionType,
          tradingSymbol: targetOrder.tradingSymbol,
          quantity: targetOrder.quantity,
          action: targetOrder.action,
        }),
      });
      if (!res.ok && res.status !== 401) {
        const parsed = await parseJsonResponse(res);
        const detail = parsed?.data?.message || `HTTP ${res.status}`;
        const msg = `CRITICAL: Exit failed for ${targetOrder.id} (${detail}). Auto-trading halted.`;
        setExitHaltAlert(msg);
        setAutoScalperActive(false);
        setBrokerNotice(msg);
        return false;
      }
      return true;
    } catch (err: any) {
      const msg = `CRITICAL: Exit network failure for ${targetOrder.id} (${err?.message || 'Error'}). Auto-trading halted.`;
      setExitHaltAlert(msg);
      setAutoScalperActive(false);
      setBrokerNotice(msg);
      return false;
    } finally {
      pendingExitIdsRef.current.delete(targetOrder.id);
    }
  };

  // Emergency Panic Kill Switch: Liquidate all F&O positions
  const handlePanicSquareOffAll = async () => {
    setAutoScalperActive(false);
    const openOrders = orders.filter((o) => o.status === 'OPEN');

    let anyExitFailed = false;
    const closedIds = new Set<string>();
    for (const openOrd of openOrders) {
      const ok = await dispatchOrderSquareOffToServer(openOrd, 'PANIC_KILL_SWITCH_ALL');
      if (ok) {
        closedIds.add(openOrd.id);
      } else {
        anyExitFailed = true;
      }
    }

    if (closedIds.size > 0) {
      setOrders((prev) =>
        prev.map((ord) => (closedIds.has(ord.id) ? { ...ord, status: 'SQUARED_OFF' } : ord))
      );
    }

    if (!anyExitFailed) {
      setBrokerNotice('EMERGENCY PANIC KILL SWITCH: All open F&O positions squared off at market & Auto-Scalper halted.');
    }

    logSessionActivity({
      action: 'SETTINGS_UPDATED',
      title: 'Emergency F&O Square-Off Triggered',
      description: `Liquidated ${openOrders.length} active options contracts on ${broker} across ${selectedSymbol}.`,
      metadata: { broker, symbol: selectedSymbol, openCount: openOrders.length, timestamp: Date.now() },
    });

    setTimeout(() => setBrokerNotice(null), 6000);
  };

  // Individual Square-off with Task 7 exit-failure halt safety
  const handleSquareOffSingle = async (orderId: string) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (targetOrder) {
      const ok = await dispatchOrderSquareOffToServer(targetOrder, 'MANUAL_SQUARE_OFF_LIMIT');
      if (!ok) return;
    }

    setOrders((prev) =>
      prev.map((ord) => (ord.id === orderId ? { ...ord, status: 'SQUARED_OFF' } : ord))
    );
    setBrokerNotice(`Position ${orderId} squared off cleanly.`);
    setTimeout(() => setBrokerNotice(null), 3500);
  };

  // Cancel Pending Order
  const handleCancelPending = (orderId: string) => {
    setOrders((prev) =>
      prev.map((ord) => (ord.id === orderId ? { ...ord, status: 'CANCELLED' } : ord))
    );
    setBrokerNotice(`Pending Order ${orderId} cancelled.`);
    setTimeout(() => setBrokerNotice(null), 3000);
  };

  // Trigger Pending Order Now into Active Market Position
  const handleTriggerPendingNow = (orderId: string) => {
    const gateCheck = canExecuteTradeSignal({
      enabled: circuitBreakerEnabled,
      tripped: circuitBreakerTripped,
      thresholdPercent: circuitBreakerThresholdPct,
    });
    if (!gateCheck.allowed) {
      setBrokerNotice(gateCheck.rejectionReason ?? 'Circuit breaker tripped. Execution blocked.');
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id === orderId) {
          const entryPrice = ord.triggerPrice || ord.entryPrice;
          return {
            ...ord,
            status: 'OPEN',
            entryPrice,
            currentPrice: entryPrice,
            pnl: 0,
            timestamp: Date.now(),
          };
        }
        return ord;
      })
    );
    setBrokerNotice(`Pending order ${orderId} triggered & filled as active market position!`);
    setTimeout(() => setBrokerNotice(null), 4000);
  };

  // Stage a new Pending Limit / Trigger Order
  const handleAddPendingOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const gateCheck = canExecuteTradeSignal({
      enabled: circuitBreakerEnabled,
      tripped: circuitBreakerTripped,
      thresholdPercent: circuitBreakerThresholdPct,
    });
    if (!gateCheck.allowed) {
      setBrokerNotice(gateCheck.rejectionReason ?? 'Circuit breaker tripped. Execution blocked.');
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    const qty = stagePendingLots * indexConfig.lotSize;
    const newPendingId = `GTT_PEND_${Date.now().toString().slice(-4)}`;
    const newPendingOrder: IndianScalpOrder = {
      id: newPendingId,
      broker,
      symbol: selectedSymbol,
      strike: stagePendingStrike,
      optionType: stagePendingType,
      action: 'BUY',
      lots: stagePendingLots,
      quantity: qty,
      entryPrice: stagePendingTrigger,
      currentPrice: stagePendingTrigger - 1.5,
      targetPoints: stagePendingTarget,
      slPoints: stagePendingSl,
      targetPrice: stagePendingTrigger + stagePendingTarget,
      slPrice: stagePendingTrigger - stagePendingSl,
      triggerPrice: stagePendingTrigger,
      trailingSl,
      trailingTriggerPts,
      trailingDistancePts,
      pnl: 0,
      status: 'PENDING',
      timestamp: Date.now(),
      exchangeOrderId: `GTT-TRIG-${Math.floor(Math.random() * 90000 + 10000)}`,
    };

    setOrders((prev) => [newPendingOrder, ...prev]);
    setBrokerNotice(`Pending Order Staged: ${selectedSymbol} ${stagePendingStrike} ${stagePendingType} @ Trigger ₹${stagePendingTrigger}`);
    setTimeout(() => setBrokerNotice(null), 4000);
  };

  // Apply Agentic Swarm Recommendations to Scalper Cockpit
  const handleApplySwarmRecommendations = () => {
    setTargetPoints(agenticSweep.recommendedTargetPts);
    setSlPoints(agenticSweep.recommendedSlPts);
    setLots(2);
    setTrailingSl(true);
    setBrokerNotice(
      `Applied Swarm Parameters: Target +${agenticSweep.recommendedTargetPts} Pts, SL -${agenticSweep.recommendedSlPts} Pts, 2 Lots, Trailing SL Active.`
    );
    setFnoTab('scalper');
    setTimeout(() => setBrokerNotice(null), 5000);
  };

  // Load and Execute Strategy Template from Strategy Lab
  const handleExecuteStrategyPreset = async (strat: IndianFnoStrategy) => {
    const gateCheck = canExecuteTradeSignal({
      enabled: circuitBreakerEnabled,
      tripped: circuitBreakerTripped,
      thresholdPercent: circuitBreakerThresholdPct,
    });
    if (!gateCheck.allowed) {
      setBrokerNotice(gateCheck.rejectionReason ?? 'Circuit breaker tripped. Execution blocked.');
      setTimeout(() => setBrokerNotice(null), 5000);
      return;
    }

    setSelectedSymbol(strat.symbol);
    setTargetPoints(strat.targetPoints);
    setSlPoints(strat.slPoints);
    setLots(strat.recommendedLots);
    setActiveStrategyTitle(strat.title);

    setBrokerNotice(`Activating & Executing "${strat.title}" on ${broker}...`);

    logSessionActivity({
      action: 'STRATEGY_CREATED',
      title: `Activated Indian Scalp Strategy: ${strat.title}`,
      description: `Deployed ${strat.type} on ${strat.symbol} (Target: +${strat.targetPoints} pts, SL: -${strat.slPoints} pts, Win Rate: ${strat.winRate}%).`,
      metadata: { id: strat.id, symbol: strat.symbol, targetPoints: strat.targetPoints, slPoints: strat.slPoints },
    });

    // Execute order immediately on bot
    await handleQuickScalp(strat.preferredOptionType);
    setFnoTab('scalper');
  };

  // Deploy Custom Strategy from Builder
  const handleDeployCustomStrategy = async (e: React.FormEvent) => {
    e.preventDefault();
    const gateCheck = canExecuteTradeSignal({
      enabled: circuitBreakerEnabled,
      tripped: circuitBreakerTripped,
      thresholdPercent: circuitBreakerThresholdPct,
    });
    if (!gateCheck.allowed) {
      setCustomStratDeployNotice(gateCheck.rejectionReason ?? 'Circuit breaker tripped. Execution blocked.');
      setTimeout(() => setCustomStratDeployNotice(null), 5000);
      return;
    }

    setSelectedSymbol(customStratSymbol);
    setTargetPoints(customStratTarget);
    setSlPoints(customStratSl);
    setLots(customStratLots);
    setActiveStrategyTitle(`Custom ${customStratSymbol} ${customStratTrigger} Scalper`);

    setCustomStratDeployNotice(`Custom Scalper Deployed to ${broker}. Order dispatched.`);

    logSessionActivity({
      action: 'STRATEGY_CREATED',
      title: `Custom Indian F&O Scalper Deployed: ${customStratSymbol}`,
      description: `Trigger: ${customStratTrigger}, Target: +${customStratTarget} pts, SL: -${customStratSl} pts, ${customStratLots} lots.`,
      metadata: { symbol: customStratSymbol, trigger: customStratTrigger, target: customStratTarget, sl: customStratSl },
    });

    await handleQuickScalp(customStratOptionType);

    setTimeout(() => {
      setCustomStratDeployNotice(null);
      setFnoTab('scalper');
    }, 2000);
  };

  // Summary Metrics
  const openOrders = orders.filter((o) => o.status === 'OPEN');
  const totalOpenPnl = openOrders.reduce((sum, o) => sum + o.pnl, 0);

  // Download CSV
  const handleDownloadFnoCsv = () => {
    const headers = [
      'Order ID',
      'Exchange Order ID',
      'Broker',
      'Symbol',
      'Strike',
      'Type',
      'Lots',
      'Quantity',
      'Entry Price',
      'Exit/Current Price',
      'Target Pts',
      'SL Pts',
      'P&L (INR)',
      'Status',
      'Timestamp',
    ];
    const rows = orders.map((o) => [
      `"${o.id}"`,
      `"${o.exchangeOrderId}"`,
      `"${o.broker}"`,
      `"${o.symbol}"`,
      o.strike,
      `"${o.optionType}"`,
      o.lots,
      o.quantity,
      o.entryPrice,
      o.currentPrice,
      o.targetPoints,
      o.slPoints,
      o.pnl,
      `"${o.status}"`,
      `"${new Date(o.timestamp).toISOString()}"`,
    ]);
    const csvStr = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `aureus_indian_fno_scalp_log_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4 pb-10">
      {/* TOP HEADER: Indian Derivatives & Micro-Point Scalper */}
      <div className="bg-slate-900/90 rounded-2xl border border-orange-500/30 p-4 sm:p-5 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 relative z-10">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono text-orange-300">
              <span className={`w-2 h-2 rounded-full ${sessionInfo.isMarketOpen ? 'bg-emerald-400' : 'bg-rose-500'}`} />
              <span>NSE / BSE Direct Execution &bull; Top 5 Option Chain &bull; Paper &amp; Live Routing</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Indian Index Options Scalper &amp; Execution Desk
            </h1>
          </div>

          {/* Underlying Index Quick Switcher (WS-driven, isolated 75ms re-renders) */}
          <LiveIndexSwitcherCards
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            feedAuthenticated={feedAuthenticated}
            sandboxReplayActive={sandboxReplayActive}
          />
        </div>

        {/* Live Index Spot, Discovered Futures & Streaming Telemetry Bar */}
        <LiveSpotAndFuturesBar
          selectedSymbol={selectedSymbol}
          chainMode={chainMode}
          feedAuthenticated={feedAuthenticated}
          sandboxReplayActive={sandboxReplayActive}
          fallbackChain={!feedAuthenticated && sandboxReplayActive ? optionChain : null}
        />
      </div>

      {/* REAL INDIAN MARKET SESSION & BROKER FEED STATUS BANNER */}
      <div
        className={`p-4 rounded-2xl border text-xs font-mono shadow-xl flex flex-col md:flex-row items-center justify-between gap-4 transition-all ${
          brokerFeedActive
            ? 'bg-emerald-950/35 border-emerald-500/50 text-emerald-200'
            : sessionInfo.isMarketOpen
            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
            : 'bg-slate-900/90 border-orange-500/30 text-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-3 h-3 rounded-full ${
                brokerFeedActive ? 'bg-emerald-400' : sessionInfo.isMarketOpen ? 'bg-amber-400' : 'bg-rose-500'
              }`}
            />
            <span className="font-bold text-sm text-white">{sessionInfo.statusBadge}</span>
          </div>

          <div className="h-4 w-px bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-2 text-slate-300">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>IST Time: <strong className="text-amber-300">{sessionInfo.istTimeString}</strong></span>
          </div>

          <div className="h-4 w-px bg-slate-700 hidden sm:block" />

          <div className="text-amber-300">
            <span>&bull; {sessionInfo.nextEventText}</span>
          </div>
        </div>

        {/* Live Broker WS Status / OAuth Action & Sandbox Replay Toggle */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {brokerFeedActive ? (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold">
              {brokerFeedProvider || 'Flattrade PiConnectWSAPI'} &bull; Streaming
            </span>
          ) : feedAuthenticated ? (
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold">
              Flattrade WS: {brokerWsStatus}
            </span>
          ) : (hasBrokerApiKey || brokerFeedError) && onOpenBrokerSettings ? (
            <button
              type="button"
              onClick={onOpenBrokerSettings}
              className="px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition-all cursor-pointer"
              title={brokerFeedError || 'Click to complete Step 2 Broker OAuth Login'}
            >
              {brokerFeedError && brokerFeedError.length < 64
                ? brokerFeedError
                : 'OAuth Login Required for Live Prices (Click)'}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 font-sans hidden lg:inline">
              {sandboxReplayActive ? 'Paper Sandbox Replay Active' : 'Live Broker Feed Offline'}
            </span>
          )}
          {!feedAuthenticated && activeOrderExecutionMode !== 'LIVE' && (
            <button
              type="button"
              onClick={() => setSandboxReplayActive(!sandboxReplayActive)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                sandboxReplayActive
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>{sandboxReplayActive ? 'Replay Mode: ACTIVE' : 'Enable Sandbox Replay'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Real-time PiConnectWSAPI Market Data Diagnostics Panel */}
      <MarketDataDiagnosticsPanel feedAuthenticated={feedAuthenticated} />

      {/* THREE MAIN WORKSPACE TABS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-slate-950 p-1.5 rounded-2xl border border-slate-800">
        <button
          onClick={() => setFnoTab('scalper')}
          className={`w-full min-w-0 py-2.5 px-3 sm:px-4 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 cursor-pointer ${
            fnoTab === 'scalper'
              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span className="truncate">Live Scalper & Option Chain Matrix</span>
        </button>

        <button
          onClick={() => setFnoTab('swarm')}
          className={`w-full min-w-0 py-2.5 px-3 sm:px-4 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 cursor-pointer ${
            fnoTab === 'swarm'
              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
          }`}
        >
          <Bot className="w-4 h-4 shrink-0" />
          <span className="truncate">Agentic Research Swarm (NSE/BSE)</span>
          <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded bg-orange-950 text-orange-200 border border-orange-500/30">
            6 Agents
          </span>
        </button>

        <button
          onClick={() => setFnoTab('strategies')}
          className={`w-full min-w-0 py-2.5 px-3 sm:px-4 rounded-xl text-xs font-bold font-mono transition-all flex items-center justify-center gap-2 cursor-pointer ${
            fnoTab === 'strategies'
              ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 shadow-md'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
          }`}
        >
          <Target className="w-4 h-4 shrink-0" />
          <span className="truncate">Indian Strategy Lab & Execution Engine</span>
          <span className="shrink-0 text-[10px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-200 border border-amber-500/30">
            4 Presets
          </span>
        </button>
      </div>

      {/* Notice Toast */}
      {brokerNotice && (
        <div className="p-3.5 rounded-xl bg-orange-500/10 border border-orange-500/40 text-orange-200 text-xs flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-400 shrink-0" />
            <span>{brokerNotice}</span>
          </div>
          <button
            onClick={() => setBrokerNotice(null)}
            className="text-orange-400 hover:text-white text-xs font-mono"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: LIVE SCALPER COCKPIT & VERIFIED OPTION CHAIN MATRIX                */}
      {/* ========================================================================= */}
      {fnoTab === 'scalper' && (
        <div className="space-y-4">
          {/* ACTIVE STRATEGY IDENTIFICATION & EXECUTION BLUEPRINT BANNER */}
          <div
            data-testid="active-deployed-strategy-banner"
            className={`rounded-2xl border p-4 shadow-xl space-y-2.5 transition-colors ${
              effectiveDeployedStrategy
                ? 'bg-gradient-to-r from-orange-950/60 via-slate-900 to-emerald-950/40 border-orange-500/60 shadow-orange-950/30'
                : 'bg-slate-900/90 border-slate-800'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                      appliedStrategyProfile.source === 'synthesizer'
                        ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                        : appliedStrategyProfile.source === 'rebalancer'
                        ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    {appliedStrategyProfile.source === 'synthesizer'
                      ? 'APPLIED FROM STRATEGY SYNTHESIZER'
                      : appliedStrategyProfile.source === 'rebalancer'
                      ? 'APPLIED FROM SWARM REBALANCER'
                      : 'ACTIVE SCALPER STRATEGY'}
                  </span>

                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300">
                    ID: {appliedStrategyProfile.strategyId}
                  </span>

                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-300">
                    {appliedStrategyProfile.isUniversalMarket ? `All Markets (${selectedSymbol})` : appliedStrategyProfile.targetSymbol} &bull; {appliedStrategyProfile.timeframe}
                  </span>

                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                    {algoDirectionalMode === 'AUTO_DUAL'
                      ? 'ALGO DUAL-SIDE: AUTO CE & PE'
                      : algoDirectionalMode === 'CE_ONLY'
                      ? 'ALGO MODE: CE ONLY'
                      : 'ALGO MODE: PE ONLY'}
                  </span>
                </div>

                <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-orange-400 shrink-0" />
                  <span>{activeStrategyTitle}</span>
                </h2>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-300">
                  <span>
                    Target: <strong className="text-emerald-400">+{targetPoints} pts</strong>
                  </span>
                  <span className="text-slate-600">&bull;</span>
                  <span>
                    Stop Loss: <strong className="text-rose-400">-{slPoints} pts</strong>
                  </span>
                  <span className="text-slate-600">&bull;</span>
                  <span>
                    Trailing:{' '}
                    <strong className={trailingSl ? 'text-cyan-300' : 'text-slate-500'}>
                      {trailingSl ? `+${trailingTriggerPts} / -${trailingDistancePts} pts` : 'OFF'}
                    </strong>
                  </span>
                  <span className="text-slate-600">&bull;</span>
                  <span>
                    Risk: <strong className="text-amber-300">{riskPerTradePct}%</strong>
                  </span>
                  <span className="text-slate-600">&bull;</span>
                  <span>
                    Win Rate: <strong className="text-cyan-300">{appliedStrategyProfile.winRate}%</strong>
                  </span>
                  <span className="text-slate-600">&bull;</span>
                  <span>
                    Profit Factor: <strong className="text-amber-300">{appliedStrategyProfile.profitFactor}x</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {appliedStrategyProfile.codeSnippet && (
                  <button
                    type="button"
                    onClick={() => setShowAppliedStrategyCode((v) => !v)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>{showAppliedStrategyCode ? 'Hide Strategy Code' : 'View Strategy Code'}</span>
                  </button>
                )}

                {onNavigateToSynthesizer && (
                  <button
                    type="button"
                    onClick={onNavigateToSynthesizer}
                    className="px-3 py-1.5 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-500/40 text-orange-300 text-xs font-mono font-bold transition-all cursor-pointer"
                  >
                    Modify in Synthesizer
                  </button>
                )}

                {effectiveDeployedStrategy && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearDeployedStrategy?.();
                      setRestoredDeployedStrategy(null);
                      setActiveStrategyTitle('NIFTY 50 9-EMA + VWAP Gamma Micro-Scalper');
                      setTargetPoints(8);
                      setSlPoints(4);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-mono transition-all cursor-pointer"
                  >
                    Reset Default
                  </button>
                )}
              </div>
            </div>

            {/* Active Rules Chips */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80 text-[11px]">
              <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800/80">
                <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase block mb-1">
                  Active Entry Triggers (Auto CE &amp; PE)
                </span>
                <p className="text-slate-300 leading-relaxed">
                  {appliedStrategyProfile.entryRules[0]}
                </p>
              </div>
              <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800/80">
                <span className="text-[10px] font-mono font-bold text-amber-400 uppercase block mb-1">
                  Exit &amp; Risk Rules Enforced
                </span>
                <p className="text-slate-300 leading-relaxed">
                  {appliedStrategyProfile.exitRules[0]}
                </p>
              </div>
            </div>

            {showAppliedStrategyCode && appliedStrategyProfile.codeSnippet && (
              <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48">
                {appliedStrategyProfile.codeSnippet}
              </pre>
            )}
          </div>

          {/* Main Grid: Balanced 2-Column Cockpit & Live Matrix */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT COLUMN: Scalping Engine Cockpit & Circuit Breaker (5 Cols) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Micro-Point Scalp Cockpit */}
              <div className="bg-slate-900/90 rounded-2xl border border-amber-500/30 p-5 shadow-xl space-y-5">
                <div className="space-y-3 pb-3 border-b border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
                        <Zap className="w-4 h-4 text-amber-400" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-100">
                          Micro-Point Scalping Cockpit
                        </h2>
                        <p className="text-[11px] text-amber-300/90 font-mono truncate max-w-[230px]">
                          Strategy: {activeStrategyTitle}
                        </p>
                      </div>
                    </div>

                    {/* Prominent Master Start Algo / Stop Algo Action Button */}
                    <button
                      type="button"
                      onClick={handleToggleAlgoEngine}
                      data-testid="algo-start-stop-button"
                      className={`px-3.5 py-2 rounded-xl text-xs font-mono font-extrabold flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shrink-0 ${
                        autoScalperActive && !circuitBreakerTripped && !profitLockState.triggered
                          ? 'bg-gradient-to-r from-rose-600 to-orange-600 hover:from-rose-500 hover:to-orange-500 text-white shadow-rose-600/25 border border-rose-400/40'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-emerald-500/25 border border-emerald-300/50'
                      }`}
                    >
                      {autoScalperActive && !circuitBreakerTripped && !profitLockState.triggered ? (
                        <>
                          <Pause className="w-3.5 h-3.5 fill-white" />
                          <span>Stop Algo</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-slate-950" />
                          <span>Start Algo</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Secondary Cockpit Status & Utility Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      <span
                        data-testid="algo-status-pill"
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold border ${
                          profitLockState.triggered
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : autoScalperActive && !circuitBreakerTripped
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            profitLockState.triggered || (autoScalperActive && !circuitBreakerTripped)
                              ? 'bg-emerald-400'
                              : 'bg-slate-500'
                          }`}
                        />
                        <span>
                          {circuitBreakerTripped
                            ? 'ALGO HALTED (CB)'
                            : profitLockState.triggered
                            ? 'ALGO HALTED (PROFIT LOCK)'
                            : autoScalperActive
                            ? 'ALGO RUNNING'
                            : 'ALGO STOPPED'}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !profitLockEnabled;
                          setProfitLockEnabled(next);
                          setBrokerNotice(
                            next
                              ? `Daily Profit Shield ARMED: Target ${profitLockActivationPct}% (₹${profitLockMetrics.activationTargetInr.toLocaleString('en-IN')}).`
                              : 'Daily Profit Shield DISABLED.'
                          );
                          setTimeout(() => setBrokerNotice(null), 4000);
                        }}
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                          profitLockState.triggered
                            ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500'
                            : profitLockEnabled && profitLockState.armed
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : profitLockEnabled
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        <TrendingUp className="w-3 h-3" />
                        <span>
                          PL:{' '}
                          {profitLockState.triggered
                            ? 'LOCKED'
                            : !profitLockEnabled
                            ? 'OFF'
                            : profitLockState.armed
                            ? 'ARMED'
                            : `${profitLockActivationPct}%`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const next = !circuitBreakerEnabled;
                          setCircuitBreakerEnabled(next);
                          setBrokerNotice(
                            next
                              ? `Circuit Breaker ARMED: Enforcing ${circuitBreakerThresholdPct}% daily drawdown limit.`
                              : `Circuit Breaker DISABLED: Automated drawdown flattening paused.`
                          );
                          setTimeout(() => setBrokerNotice(null), 4000);
                        }}
                        title={
                          circuitBreakerTripped
                            ? 'Circuit Breaker TRIPPED: Positions flattened'
                            : circuitBreakerEnabled
                            ? `Circuit Breaker ARMED (${circuitBreakerThresholdPct}%) - Click to toggle`
                            : 'Circuit Breaker Disabled - Click to enable'
                        }
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                          circuitBreakerTripped
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500'
                            : circuitBreakerEnabled
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        <Shield className="w-3 h-3" />
                        <span>CB: {circuitBreakerTripped ? 'TRIPPED' : circuitBreakerEnabled ? `${circuitBreakerThresholdPct}%` : 'OFF'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Circuit Breaker Tripped Emergency Alert */}
                {circuitBreakerTripped && (
                  <div className="p-3.5 rounded-xl bg-rose-950/80 border-2 border-rose-500/80 text-xs space-y-2 shadow-lg shadow-rose-950/60 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="font-bold text-rose-200">CIRCUIT BREAKER TRIPPED: ALL POSITIONS FLATTENED</span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/30 text-rose-200 border border-rose-500/50 font-bold">
                        SIGNALS HALTED
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-200/90 font-mono leading-relaxed">
                      {circuitBreakerTripReason}
                    </p>
                    <div className="flex items-center justify-between pt-1 border-t border-rose-800/60 text-[10px] font-mono">
                      <span className="text-slate-400">
                        Halted at {circuitBreakerTripTime ? new Date(circuitBreakerTripTime).toLocaleTimeString('en-IN') : 'N/A'}
                      </span>
                      <button
                        type="button"
                        onClick={handleResetCircuitBreaker}
                        className="px-3 py-1 rounded-lg text-xs font-bold bg-rose-500 hover:bg-rose-400 text-slate-950 flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset & Re-arm Circuit Breaker</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Daily Profit Shield Locked Banner */}
                {profitLockState.triggered && (
                  <div
                    data-testid="profit-shield-locked-banner"
                    className="p-3.5 rounded-xl bg-emerald-950/80 border-2 border-emerald-500/80 text-xs space-y-2 shadow-lg shadow-emerald-950/50 animate-fade-in"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-bold text-emerald-200">
                          DAILY PROFIT SHIELD: DAY PROFIT SECURED
                        </span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/30 text-emerald-200 border border-emerald-500/50 font-bold">
                        DAY LOCKED
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-200/90 font-mono leading-relaxed">
                      {profitLockState.triggerReason}
                    </p>
                    <div className="flex items-center justify-between pt-1 border-t border-emerald-800/60 text-[10px] font-mono">
                      <span className="text-slate-400">
                        Locked at{' '}
                        {profitLockState.triggerTime
                          ? new Date(profitLockState.triggerTime).toLocaleTimeString('en-IN')
                          : 'N/A'}
                      </span>
                      <button
                        type="button"
                        onClick={handleResetProfitLock}
                        className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Profit Shield</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Target Points Selector (Preset + Custom) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Target Profit Points</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label="Custom Target Points"
                        min={1}
                        step="0.5"
                        value={targetPoints}
                        onChange={(e) => setTargetPoints(Math.max(1, Number(e.target.value) || 1))}
                        className="w-16 px-2 py-0.5 bg-slate-950 border border-slate-800 rounded text-xs font-mono font-bold text-emerald-400 text-right outline-none focus:border-emerald-500"
                      />
                      <span className="text-[11px] font-mono text-emerald-400 font-bold">pts</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[5, 8, 12, 18].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setTargetPoints(pts)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
                          targetPoints === pts
                            ? 'bg-emerald-500 text-slate-950 font-bold shadow-md shadow-emerald-500/20'
                            : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
                        }`}
                      >
                        +{pts} Pts
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stop Loss Points Selector (Preset + Custom) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
                      <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                      <span>Hard Stop Loss Ceiling</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        aria-label="Custom Stop Loss Points"
                        min={1}
                        step="0.5"
                        value={slPoints}
                        onChange={(e) => setSlPoints(Math.max(1, Number(e.target.value) || 1))}
                        className="w-16 px-2 py-0.5 bg-slate-950 border border-slate-800 rounded text-xs font-mono font-bold text-rose-400 text-right outline-none focus:border-rose-500"
                      />
                      <span className="text-[11px] font-mono text-rose-400 font-bold">pts</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[3, 4, 6, 9].map((pts) => (
                      <button
                        key={pts}
                        type="button"
                        onClick={() => setSlPoints(pts)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-mono font-semibold transition-all cursor-pointer ${
                          slPoints === pts
                            ? 'bg-rose-500 text-white font-bold shadow-md shadow-rose-500/20'
                            : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700'
                        }`}
                      >
                        -{pts} Pts
                      </button>
                    ))}
                  </div>
                </div>

                {/* Configurable Trailing Stop Loss Module */}
                <div className="rounded-xl bg-slate-950/90 border border-emerald-500/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Trailing SL Ratchet</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setTrailingSl(!trailingSl)}
                      data-testid="trailing-sl-toggle"
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                        trailingSl
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-800/80 border-slate-700 text-slate-400'
                      }`}
                    >
                      <span>{trailingSl ? 'ON' : 'OFF'}</span>
                      <Check className={`w-3 h-3 ${trailingSl ? 'opacity-100' : 'opacity-20'}`} />
                    </button>
                  </div>

                  {trailingSl && (
                    <div className="grid grid-cols-2 gap-3 text-[11px] font-mono">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-slate-400">
                          <span>Start Trail @ (+Pts)</span>
                          <span className="text-cyan-300 font-bold">+{trailingTriggerPts}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[2, 4, 6].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setTrailingTriggerPts(v)}
                              className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                trailingTriggerPts === v
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                              }`}
                            >
                              +{v}
                            </button>
                          ))}
                          <input
                            type="number"
                            aria-label="Trailing Start Trigger Points"
                            min={0.5}
                            step="0.5"
                            value={trailingTriggerPts}
                            onChange={(e) => setTrailingTriggerPts(Math.max(0.5, Number(e.target.value) || 0.5))}
                            className="w-12 px-1.5 py-1 bg-slate-900 border border-slate-700 rounded text-[10px] text-cyan-300 text-right outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-slate-400">
                          <span>Trail Gap (Pts)</span>
                          <span className="text-amber-300 font-bold">{trailingDistancePts}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {[1.5, 2.5, 4].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setTrailingDistancePts(v)}
                              className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer ${
                                trailingDistancePts === v
                                  ? 'bg-amber-500 text-slate-950'
                                  : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                              }`}
                            >
                              {v}
                            </button>
                          ))}
                          <input
                            type="number"
                            aria-label="Trailing Gap Distance Points"
                            min={0.5}
                            step="0.5"
                            value={trailingDistancePts}
                            onChange={(e) => setTrailingDistancePts(Math.max(0.5, Number(e.target.value) || 0.5))}
                            className="w-12 px-1.5 py-1 bg-slate-900 border border-slate-700 rounded text-[10px] text-amber-300 text-right outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <p className="text-[10px] font-mono text-slate-400">
                    {trailingSl
                      ? `When option gain reaches +${trailingTriggerPts} pts, SL locks ${trailingDistancePts} pts behind peak LTP (ratchets up only).`
                      : 'Trailing stop disabled. Hard Stop Loss ceiling remains active.'}
                  </p>
                </div>

                {/* Lots Selector (Supports Fractional Micro-Lots + Integer Exchange Lots) and Capital Risk % */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-300">
                        Requested Lots ({indexConfig.lotSize} Qty/Lot)
                      </label>
                      <span className="text-[10px] font-mono text-amber-300 font-bold">
                        Target: {lots}x ({Math.max(1, Math.round(lots * indexConfig.lotSize))} qty)
                      </span>
                    </div>
                    <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1">
                      {(fractionalScalingMode === 'PAPER_MICRO_LOT' && effectiveExecMode.mode === 'PAPER'
                        ? [0.25, 0.5, 1, 2, 5]
                        : [1, 2, 5, 10]
                      ).map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => setLots(l)}
                          className={`flex-1 py-1 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
                            lots === l ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {l}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-medium text-slate-300">Risk % / Trade</label>
                      <span className="text-[11px] font-mono text-cyan-300 font-bold">
                        ₹{Math.round((initialMargin * riskPerTradePct) / 100).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1">
                      {[0.5, 1.0, 2.0, 5.0].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRiskPerTradePct(r)}
                          className={`flex-1 py-1 rounded text-[11px] font-mono font-bold transition-all cursor-pointer ${
                            riskPerTradePct === r ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {r}%
                        </button>
                      ))}
                      <input
                        type="number"
                        aria-label="Custom Risk Percent"
                        min={0.2}
                        max={20}
                        step="0.5"
                        value={riskPerTradePct}
                        onChange={(e) => setRiskPerTradePct(Math.max(0.2, Math.min(20, Number(e.target.value) || 1)))}
                        className="w-12 px-1 py-0.5 bg-slate-900 border border-slate-700 rounded text-[11px] font-mono text-cyan-300 text-right outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Adaptive Fractional Lot Scaling Panel (Small Capital / ₹3K Account Adaptation) */}
                <div
                  data-testid="adaptive-fractional-sizing-panel"
                  className="rounded-xl bg-slate-950/90 border border-amber-500/30 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-xs font-bold text-slate-100">
                        Adaptive Fractional Lot Scaling
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-amber-300">
                        Pool: ₹{initialMargin.toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {initialMargin !== 3000 && (
                        <button
                          type="button"
                          onClick={() => {
                            setInitialMargin(3000);
                            setCircuitBreakerCustomMargin('3000');
                          }}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 cursor-pointer"
                        >
                          Test ₹3K
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="toggle-auto-adaptive-sizing"
                        onClick={() => setAutoAdaptiveSizing(!autoAdaptiveSizing)}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border cursor-pointer transition-all ${
                          autoAdaptiveSizing
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {autoAdaptiveSizing ? 'Auto-Scale: ON' : 'Auto-Scale: OFF'}
                      </button>
                    </div>
                  </div>

                  {/* Mode Switcher: Real NSE/BSE Integer 1L + OTM Shift (Default) vs Sandbox Micro-Unit Sim */}
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => {
                        setFractionalScalingMode('EXCHANGE_OTM_FLOOR');
                        if (lots < 1) setLots(1);
                      }}
                      className={`py-1 px-2 rounded font-bold transition-all cursor-pointer ${
                        fractionalScalingMode === 'EXCHANGE_OTM_FLOOR' || activeOrderExecutionMode === 'LIVE'
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      NSE/BSE 1L Integer + OTM Shift
                    </button>
                    <button
                      type="button"
                      onClick={() => setFractionalScalingMode('PAPER_MICRO_LOT')}
                      disabled={activeOrderExecutionMode === 'LIVE'}
                      className={`py-1 px-2 rounded font-bold transition-all cursor-pointer ${
                        fractionalScalingMode === 'PAPER_MICRO_LOT' && activeOrderExecutionMode === 'PAPER'
                          ? 'bg-cyan-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      } disabled:opacity-40`}
                    >
                      Sandbox Micro-Lot Sim (Non-NSE)
                    </button>
                  </div>

                  <p className="text-[10px] font-mono text-slate-400">
                    NSE/BSE exchanges strictly enforce 1 full integer lot min ({indexConfig.lotSize} qty for {selectedSymbol}) and never allow half or fractional quantities. Default mode keeps whole lots via OTM strike downscaling; Sandbox Sim is for hypothetical paper backtesting only.
                  </p>

                  {/* Live 4-Metric Fractional Calculation Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono">
                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block">CAPITAL RATIO</span>
                      <span className="text-cyan-300 font-bold text-xs">
                        {adaptiveCeSizing.capitalFractionalLots}x Lot
                      </span>
                      <span className="text-[9px] text-slate-400 block">
                        Max Prem: ₹{adaptiveCeSizing.maxAffordablePremiumPerUnit}/u
                      </span>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block">RISK RATIO ({riskPerTradePct}%)</span>
                      <span className="text-amber-300 font-bold text-xs">
                        {adaptiveCeSizing.riskFractionalLots}x Lot
                      </span>
                      <span className="text-[9px] text-slate-400 block">
                        Cap ₹{adaptiveCeSizing.riskBudgetInr} / ₹{adaptiveCeSizing.slRiskPerFullLotInr}
                      </span>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block">ALGO EXECUTED SIZE</span>
                      <span
                        className={`font-bold text-xs ${
                          adaptiveCeSizing.canExecute ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {adaptiveCeSizing.effectiveLots}x ({adaptiveCeSizing.effectiveQuantity} qty)
                      </span>
                      <span className="text-[9px] text-slate-400 block">
                        Std 1L = {adaptiveCeSizing.lotSize} qty
                      </span>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2">
                      <span className="text-slate-400 block">STRIKE &amp; COST</span>
                      <span className="text-slate-100 font-bold text-xs">
                        {liveCeRefPrice > 0 && adaptiveCeSizing.effectiveStrike > 0
                          ? `₹${adaptiveCeSizing.effectiveCostInr.toLocaleString('en-IN')}`
                          : 'N/A'}
                      </span>
                      <span className="text-[9px] text-slate-400 block">
                        {liveCeRefPrice > 0 && adaptiveCeSizing.effectiveStrike > 0
                          ? `${adaptiveCeSizing.effectiveStrike} CE @ ₹${adaptiveCeSizing.effectiveLtp}`
                          : 'Waiting for Feed'}
                      </span>
                    </div>
                  </div>

                  {/* Explicit Plain-English Explanation of Adaptation */}
                  <div
                    className={`rounded-lg px-2.5 py-1.5 text-[10px] font-mono border ${
                      adaptiveCeSizing.status === 'PAPER_MICRO_LOT_SCALED' ||
                      adaptiveCeSizing.status === 'SCALED_DOWN_INTEGER_LOTS' ||
                      adaptiveCeSizing.status === 'OTM_1_LOT_DOWNSCALE'
                        ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
                        : adaptiveCeSizing.canExecute
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    }`}
                  >
                    {adaptiveCeSizing.explanation}
                  </div>
                </div>

                {/* AUTONOMOUS ALGO DUAL-SIDE SIGNAL & EXECUTION ENGINE (CE & PE AUTO-SELECTION) */}
                <div className="rounded-xl bg-slate-950/90 border border-cyan-500/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Cpu className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-bold text-cyan-200 font-mono">
                        Autonomous Bot Signal Engine
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                        liveAlgoSignal.indicatorSnapshot.biasLabel.includes('CE')
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : liveAlgoSignal.indicatorSnapshot.biasLabel.includes('PE')
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {liveAlgoSignal.indicatorSnapshot.biasLabel}
                    </span>
                  </div>

                  {/* Algo Direction Switcher: Auto Dual CE & PE vs CE Only vs PE Only */}
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800 text-[10px] font-mono">
                    {[
                      { id: 'AUTO_DUAL' as AlgoDirectionalMode, label: 'Auto Both (CE/PE)' },
                      { id: 'CE_ONLY' as AlgoDirectionalMode, label: 'Bullish CE Only' },
                      { id: 'PE_ONLY' as AlgoDirectionalMode, label: 'Bearish PE Only' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAlgoDirectionalMode(opt.id)}
                        className={`py-1.5 px-2 rounded-md font-bold transition-all cursor-pointer ${
                          algoDirectionalMode === opt.id
                            ? 'bg-cyan-500 text-slate-950 shadow'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Bullish CE vs Bearish PE Confluence Gauge */}
                  <div className="space-y-1 text-[10px] font-mono">
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="text-emerald-400 font-bold">CALL (CE): {liveAlgoSignal.bullishScore}%</span>
                      <span className="text-slate-400">
                        PCR {liveAlgoSignal.indicatorSnapshot.pcr ?? 'N/A'} &bull; Δ{' '}
                        {liveAlgoSignal.indicatorSnapshot.spotDeltaPts >= 0
                          ? `+${liveAlgoSignal.indicatorSnapshot.spotDeltaPts}`
                          : liveAlgoSignal.indicatorSnapshot.spotDeltaPts}
                      </span>
                      <span className="text-rose-400 font-bold">PUT (PE): {liveAlgoSignal.bearishScore}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden flex border border-slate-800">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{
                          width: `${Math.round(
                            (liveAlgoSignal.bullishScore /
                              Math.max(1, liveAlgoSignal.bullishScore + liveAlgoSignal.bearishScore)) *
                              100
                          )}%`,
                        }}
                      />
                      <div
                        className="h-full bg-rose-500 transition-all duration-300"
                        style={{
                          width: `${Math.round(
                            (liveAlgoSignal.bearishScore /
                              Math.max(1, liveAlgoSignal.bullishScore + liveAlgoSignal.bearishScore)) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-slate-400 truncate">
                      {liveAlgoSignal.reasons[0]}
                    </span>
                    <button
                      type="button"
                      onClick={handleRunAutonomousSignalCycle}
                      className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-black text-[10px] shrink-0 cursor-pointer transition-all shadow"
                    >
                      Auto-Execute Signal
                    </button>
                  </div>

                  {liveAlgoSignal.usedCompiledUserRules && liveAlgoSignal.evaluatedConditions && liveAlgoSignal.evaluatedConditions.length > 0 && (
                    <div className="bg-slate-950/90 border border-cyan-500/30 rounded-lg p-2.5 space-y-2">
                      <div className="text-[10px] font-mono font-bold text-cyan-300 flex flex-wrap items-center justify-between gap-2">
                        <span>DIRECT COMPILED LOGIC ({activeOrderExecutionMode} MODE &bull; MARKETABLE LIMIT)</span>
                        <span>{liveAlgoSignal.decision === 'HOLD' ? 'SCANNING' : liveAlgoSignal.decision}</span>
                      </div>

                      {/* Task 6 & 7: Safe PAPER/LIVE flag, Feed Cadence & Causal Metrics strip */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-300 bg-slate-900/90 border border-slate-800 rounded px-2 py-1">
                        <span>
                          burst_z: <strong>{causalSnapshot?.burst_z ?? 'null (<30)'}</strong> | atr_1m: <strong>{causalSnapshot?.atr_1m ?? 'null'}</strong> | rv_ratio: <strong>{causalSnapshot?.rv_ratio ?? 'null'}</strong> | tick_age: <strong>{causalSnapshot?.tick_age_ms ?? 0}ms</strong>
                        </span>
                        <span className={feedCadence?.healthy === false ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                          {feedCadence?.healthy === false
                            ? `ALERT: ${feedCadence.message}`
                            : `Feed: ${feedCadence?.avgIntervalMs ?? 900}ms (<=1s OK)`}
                        </span>
                      </div>

                      {liveAlgoSignal.firstFailure && liveAlgoSignal.decision === 'HOLD' && (
                        <div className="text-[10px] font-mono text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded px-2 py-1">
                          First Filter Block: <strong>{liveAlgoSignal.firstFailure.label}</strong> &rarr; actual: {liveAlgoSignal.firstFailure.actual}
                        </div>
                      )}

                     <div className="flex flex-wrap content-start gap-1.5 max-h-[240px] overflow-y-auto overscroll-contain pr-1"> 
                        {liveAlgoSignal.evaluatedConditions.map((chk, idx) => (
                          <span
                            key={idx}
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              chk.passed
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-slate-900 text-slate-400 border-slate-800'
                            }`}
                          >
                            {chk.passed ? '[OK]' : '[--]'} {chk.side}: {chk.label} ({chk.actual})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {(configuredBrokerMode === 'LIVE' || activeExhaustionCfg.execution_mode === 'LIVE') && (
                    <div className="bg-rose-950/40 border border-rose-500/40 rounded-lg p-2.5 space-y-1.5">
                      <label className="flex items-center gap-2 text-[10px] font-mono text-rose-200 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={explicitLiveConfirmed}
                          onChange={(e) => setExplicitLiveConfirmed(e.target.checked)}
                          className="accent-rose-500"
                        />
                        <span>
                          Explicit Live Execution Confirmation ({isLiveBrokerArmed ? 'LIVE BROKER ARMED' : 'SAFE PAPER HOLD'})
                        </span>
                      </label>
                      <p className="text-[10px] font-mono text-rose-300/90 leading-relaxed">
                        Target/SL/Trailing exits are monitored while this terminal tab and broker session stay active. Keep the workspace open or maintain protective broker SL-M/GTT orders for any open position.
                      </p>
                    </div>
                  )}

                  {exitHaltAlert && (
                    <div className="text-[11px] font-mono text-rose-200 bg-rose-950/80 border border-rose-500 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <span>{exitHaltAlert}</span>
                      <button
                        type="button"
                        onClick={() => setExitHaltAlert(null)}
                        className="px-2 py-0.5 rounded bg-rose-500 text-slate-950 font-bold text-[10px] cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    </div>
                  )}

                  {lastAutoExecutionInfo && (
                    <div className="text-[10px] font-mono text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 rounded-lg px-2.5 py-1">
                      {lastAutoExecutionInfo}
                    </div>
                  )}
                </div>

                {/* Manual Override Hotkeys + Adaptive Capital Breakdown */}
                <div className="pt-1 space-y-2.5">
                  <div className="text-[11px] text-slate-400 font-mono flex items-center justify-between">
                    <span className="text-slate-300 font-semibold">
                      Manual Override Hotkeys ({adaptiveCeSizing.effectiveLots}x / {adaptiveCeSizing.effectiveQuantity} Qty)
                    </span>
                    <span>
                      Est Cost:{' '}
                      {liveCeRefPrice > 0 && adaptiveCeSizing.effectiveStrike > 0
                        ? `₹${adaptiveCeSizing.effectiveCostInr.toLocaleString('en-IN')}`
                        : 'N/A'}{' '}
                      / ₹{initialMargin.toLocaleString('en-IN')}
                    </span>
                  </div>

                  {liveCeRefPrice > 0 && !adaptiveCeSizing.canExecute && (!ceAffordability.affordable || !peAffordability.affordable) && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-[11px] font-mono text-amber-200 flex items-center justify-between gap-2">
                      <span>
                        Low Capital Alert (₹{initialMargin.toLocaleString('en-IN')}): {lots}L {selectedSymbol} needs ₹{Math.max(ceAffordability.totalRequiredInr, peAffordability.totalRequiredInr).toLocaleString('en-IN')}. Max affordable premium @ 1L: ₹{adaptiveCeSizing.maxAffordablePremiumPerUnit}/unit.
                      </span>
                      {lots > 1 && (
                        <button
                          type="button"
                          onClick={() => setLots(1)}
                          className="px-2 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[10px] shrink-0 cursor-pointer"
                        >
                          Set 1 Lot
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    {/* 1-Click Scalp BUY CE */}
                    <button
                      type="button"
                      onClick={() => handleQuickScalp('CE', undefined, 'MANUAL')}
                      className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 fill-white" />
                        <span className="text-sm">SCALP BUY CE</span>
                      </div>
                      <span className="text-[11px] font-mono opacity-90">
                        {adaptiveCeSizing.effectiveStrike > 0 && adaptiveCeSizing.effectiveLtp > 0
                          ? `${adaptiveCeSizing.effectiveStrike} CE @ ₹${adaptiveCeSizing.effectiveLtp}`
                          : `${selectedSymbol} CE @ N/A`} ({adaptiveCeSizing.effectiveQuantity} qty)
                      </span>
                    </button>

                    {/* 1-Click Scalp BUY PE */}
                    <button
                      type="button"
                      onClick={() => handleQuickScalp('PE', undefined, 'MANUAL')}
                      className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 hover:from-rose-500 hover:to-red-400 text-white font-bold text-xs shadow-lg shadow-rose-600/20 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 fill-white" />
                        <span className="text-sm">SCALP BUY PE</span>
                      </div>
                      <span className="text-[11px] font-mono opacity-90">
                        {adaptivePeSizing.effectiveStrike > 0 && adaptivePeSizing.effectiveLtp > 0
                          ? `${adaptivePeSizing.effectiveStrike} PE @ ₹${adaptivePeSizing.effectiveLtp}`
                          : `${selectedSymbol} PE @ N/A`} ({adaptivePeSizing.effectiveQuantity} qty)
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Quantitative Risk Manager: Daily Drawdown Circuit Breaker */}
              <div
                className={`rounded-2xl border p-5 shadow-xl space-y-4 transition-all ${
                  circuitBreakerTripped
                    ? 'bg-rose-950/40 border-rose-500/60 shadow-rose-950/40'
                    : circuitBreakerEnabled
                    ? 'bg-slate-900/90 border-slate-800'
                    : 'bg-slate-900/60 border-slate-800/80 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                        circuitBreakerTripped
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                          : circuitBreakerEnabled
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : 'bg-slate-800 border-slate-700 text-slate-500'
                      }`}
                    >
                      <Shield className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-100">Capital Circuit Breaker</h3>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-md font-mono font-bold ${
                            circuitBreakerTripped
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                              : circuitBreakerEnabled
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          {circuitBreakerTripped
                            ? 'TRIPPED: FLATTENED'
                            : circuitBreakerEnabled
                            ? `ARMED (${circuitBreakerThresholdPct}%)`
                            : 'DISABLED'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Auto-flattens all positions & disables signals if daily loss exceeds limit
                      </p>
                    </div>
                  </div>

                  {/* Toggle Switch */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !circuitBreakerEnabled;
                        setCircuitBreakerEnabled(next);
                        setBrokerNotice(
                          next
                            ? `Circuit Breaker ARMED: Enforcing ${circuitBreakerThresholdPct}% daily drawdown limit.`
                            : `Circuit Breaker DISABLED: Automated drawdown flattening paused.`
                        );
                        setTimeout(() => setBrokerNotice(null), 4000);
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        circuitBreakerEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                      }`}
                      aria-pressed={circuitBreakerEnabled}
                      title={circuitBreakerEnabled ? 'Toggle Circuit Breaker Off' : 'Toggle Circuit Breaker On'}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          circuitBreakerEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Configurable Initial Margin & Threshold % */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {/* Initial Margin / Account Capital Pool (supports small deposits like ₹3,000) */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
                        <DollarSign className="w-3 h-3 text-amber-400" />
                        <span>Account Deposit / Margin</span>
                      </label>
                      <span className="text-[11px] font-mono font-bold text-amber-300">
                        ₹{initialMargin.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[3000, 5000, 10000, 50000, 100000].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => {
                            setInitialMargin(val);
                            setCircuitBreakerCustomMargin(String(val));
                          }}
                          className={`flex-1 py-1 px-1.5 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                            initialMargin === val
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800'
                          }`}
                        >
                          {val >= 100000 ? `₹${val / 100000}L` : `₹${val / 1000}K`}
                        </button>
                      ))}
                      <input
                        type="number"
                        aria-label="Custom Deposit Capital INR"
                        min={500}
                        step="500"
                        value={circuitBreakerCustomMargin}
                        onChange={(e) => {
                          setCircuitBreakerCustomMargin(e.target.value);
                          const num = Number(e.target.value);
                          if (Number.isFinite(num) && num >= 500) {
                            setInitialMargin(num);
                          }
                        }}
                        className="w-20 px-1.5 py-1 bg-slate-950 border border-slate-700 rounded text-[10px] font-mono text-amber-300 text-right outline-none focus:border-amber-500"
                        placeholder="Custom ₹"
                      />
                    </div>
                  </div>

                  {/* Max Drawdown Threshold % */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
                        <Percent className="w-3 h-3 text-rose-400" />
                        <span>Max Daily Drawdown %</span>
                      </label>
                      <span className="text-[11px] font-mono font-bold text-rose-400">
                        {circuitBreakerThresholdPct}% (₹{circuitBreakerMetrics.maxAllowedDrawdownInr.toLocaleString('en-IN')})
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {[3, 5, 8, 10, 15, 20].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          disabled={!circuitBreakerEnabled}
                          onClick={() => setCircuitBreakerThresholdPct(pct)}
                          className={`py-1 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                            circuitBreakerThresholdPct === pct
                              ? 'bg-rose-500 text-white font-bold'
                              : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800'
                          } disabled:opacity-50`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Real-time Drawdown Risk Gauge */}
                <div className="space-y-1.5 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs font-mono">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">DAILY DRAWDOWN METER:</span>
                    <span
                      className={`font-bold ${
                        circuitBreakerMetrics.currentDrawdownInr > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {circuitBreakerMetrics.currentDrawdownInr > 0
                        ? `₹${circuitBreakerMetrics.currentDrawdownInr.toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                          })} (${circuitBreakerMetrics.currentDrawdownPct}%)`
                        : '₹0.00 (0.00%)'}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-slate-900 h-2.5 rounded-full overflow-hidden border border-slate-800 relative">
                    <div
                      className={`h-full transition-all duration-300 ${
                        circuitBreakerTripped
                          ? 'bg-rose-500'
                          : circuitBreakerMetrics.drawdownRatio >= 0.8
                          ? 'bg-rose-500'
                          : circuitBreakerMetrics.drawdownRatio >= 0.5
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            circuitBreakerMetrics.currentDrawdownInr > 0 ? 5 : 0,
                            circuitBreakerMetrics.drawdownRatio * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                    <span>
                      Buffer Left: ₹
                      {circuitBreakerMetrics.bufferRemainingInr.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                    <span>
                      Max Loss Cap: -₹
                      {circuitBreakerMetrics.maxAllowedDrawdownInr.toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                </div>

                {/* Circuit Breaker Actions */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                    <Lock className="w-3 h-3 text-cyan-400" />
                    <span>Auto-Liquidates Open Orders on Breach</span>
                  </span>

                  <div className="flex items-center gap-2">
                    {circuitBreakerTripped ? (
                      <button
                        type="button"
                        onClick={handleResetCircuitBreaker}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-500 hover:bg-rose-400 text-slate-950 flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Circuit Breaker</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSimulateCircuitBreakerTest}
                        title="Simulate loss breach to test instantaneous position flattening and signal blocking"
                        className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer"
                      >
                        <span>Test Circuit Breaker Trip</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

            </div>

            {/* RIGHT COLUMN: Real 1m Chart, Option Chain, Profit Shield, Gateway & Order-Flow Heatmap (7 Cols) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Native Real-Time 1-Minute Candlestick & Causal EMA Chart */}
              <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 shadow-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-orange-400" />
                    <span className="font-bold text-white">{selectedSymbol} Spot Tick Stream &bull; 1-Min Causal Chart</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums whitespace-nowrap">
                    <span className="text-amber-400">
                      EMA(9): {causalSnapshot && Number.isFinite(causalSnapshot.liveEma9) ? `₹${causalSnapshot.liveEma9.toFixed(1)}` : 'N/A'}
                    </span>
                    <span className="text-cyan-400">
                      EMA(25): {causalSnapshot && Number.isFinite(causalSnapshot.liveEma25) ? `₹${causalSnapshot.liveEma25.toFixed(1)}` : 'N/A'}
                    </span>
                    <span className="text-purple-400">
                      EMA(50): {causalSnapshot && Number.isFinite(causalSnapshot.liveEma50) ? `₹${causalSnapshot.liveEma50.toFixed(1)}` : 'N/A'}
                    </span>
                    <span className="text-emerald-400">
                      RSI(14): {causalSnapshot?.rsi14 !== null && causalSnapshot?.rsi14 !== undefined ? causalSnapshot.rsi14.toFixed(1) : 'Warming'}
                    </span>
                    <span className="text-slate-300">
                      ATR(14): {causalSnapshot?.atr_1m !== null && causalSnapshot?.atr_1m !== undefined ? causalSnapshot.atr_1m.toFixed(2) : 'Warming'}
                    </span>
                  </div>
                </div>

                {/* Genuine Causal 1m Candlestick + EMA SVG Engine (Strictly suppressed when offline and not replaying) */}
                <div className="h-44 w-full bg-slate-950 rounded-xl p-2 border border-slate-800/80 relative overflow-hidden flex items-center justify-center">
                  {spotPrice > 0 && (feedAuthenticated || sandboxReplayActive) ? (
                    (() => {
                      const completed = causalEngineRef.current.getCompletedBars().slice(-32);
                      const forming = causalEngineRef.current.getFormingBar();
                      const bars = [
                        ...completed.map((b) => ({
                          key: `c-${b.minuteBucket}`,
                          open: b.open,
                          high: b.high,
                          low: b.low,
                          close: b.close,
                          ema9: b.ema9,
                          ema25: b.ema25,
                          forming: false,
                        })),
                        ...(forming
                          ? [
                              {
                                key: `f-${forming.minuteBucket}`,
                                open: forming.open,
                                high: forming.high,
                                low: forming.low,
                                close: forming.close,
                                ema9: causalSnapshot?.liveEma9 ?? forming.close,
                                ema25: causalSnapshot?.liveEma25 ?? forming.close,
                                forming: true,
                              },
                            ]
                          : []),
                      ];

                      if (bars.length === 0) {
                        return (
                          <div className="text-center space-y-1 font-mono text-xs text-slate-400 px-4">
                            <p className="text-slate-200 font-bold tabular-nums">
                              {selectedSymbol} Live Spot: ₹{spotPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                            <p className="text-[11px]">
                              Waiting for first 1-minute candle ticks from stream...
                            </p>
                          </div>
                        );
                      }

                      const allPrices = bars.flatMap((b) => [b.high, b.low, b.ema9, b.ema25]);
                      const rawMin = Math.min(...allPrices);
                      const rawMax = Math.max(...allPrices);
                      const pad = Math.max(2, (rawMax - rawMin) * 0.15);
                      const minP = rawMin - pad;
                      const maxP = rawMax + pad;
                      const span = Math.max(0.01, maxP - minP);
                      const toY = (price: number) => 145 - ((price - minP) / span) * 125;

                      const chartW = 630;
                      const slotCount = Math.max(bars.length, 16);
                      const stepX = chartW / slotCount;
                      const candleW = Math.max(5, Math.min(14, stepX * 0.58));
                      const startOffset = (slotCount - bars.length) * stepX;

                      const ema9Points = bars
                        .map((b, idx) => `${(startOffset + idx * stepX + stepX / 2).toFixed(1)},${toY(b.ema9).toFixed(1)}`)
                        .join(' ');
                      const ema25Points = bars
                        .map((b, idx) => `${(startOffset + idx * stepX + stepX / 2).toFixed(1)},${toY(b.ema25).toFixed(1)}`)
                        .join(' ');
                      const lastBar = bars[bars.length - 1];
                      const lastX = startOffset + (bars.length - 1) * stepX + stepX / 2;
                      const lastY = toY(lastBar.close);

                      return (
                        <svg viewBox="0 0 700 160" className="w-full h-full select-none font-mono">
                          <line x1="0" y1="35" x2="635" y2="35" stroke="#1e293b" strokeDasharray="3 3" />
                          <line x1="0" y1="80" x2="635" y2="80" stroke="#1e293b" strokeDasharray="3 3" />
                          <line x1="0" y1="125" x2="635" y2="125" stroke="#1e293b" strokeDasharray="3 3" />

                          {bars.map((bar, idx) => {
                            const cx = startOffset + idx * stepX + stepX / 2;
                            const isBull = bar.close >= bar.open;
                            const color = isBull ? '#10b981' : '#ef4444';
                            const yOpen = toY(bar.open);
                            const yClose = toY(bar.close);
                            const bodyTop = Math.min(yOpen, yClose);
                            const bodyH = Math.max(2, Math.abs(yOpen - yClose));
                            const yHigh = toY(bar.high);
                            const yLow = toY(bar.low);
                            return (
                              <g key={bar.key} opacity={bar.forming ? 0.92 : 1}>
                                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.4" />
                                <rect
                                  x={cx - candleW / 2}
                                  y={bodyTop}
                                  width={candleW}
                                  height={bodyH}
                                  fill={color}
                                  stroke={bar.forming ? '#f8fafc' : 'none'}
                                  strokeWidth={bar.forming ? 0.7 : 0}
                                  rx={1}
                                />
                              </g>
                            );
                          })}

                          {bars.length > 1 && (
                            <>
                              <polyline fill="none" stroke="#f59e0b" strokeWidth="1.6" points={ema9Points} />
                              <polyline fill="none" stroke="#06b6d4" strokeWidth="1.3" strokeDasharray="4 2" points={ema25Points} />
                            </>
                          )}

                          <line x1="0" y1={lastY} x2="635" y2={lastY} stroke="#10b981" strokeOpacity="0.35" strokeDasharray="2 2" />
                          <circle cx={lastX} cy={lastY} r="3.2" fill="#10b981" />
                          <text x="640" y="24" fill="#94a3b8" fontSize="9">{maxP.toFixed(0)}</text>
                          <text x="640" y={Math.max(36, Math.min(138, lastY + 3))} fill="#10b981" fontSize="10" fontWeight="bold">
                            {lastBar.close.toFixed(1)}
                          </text>
                          <text x="640" y="148" fill="#94a3b8" fontSize="9">{minP.toFixed(0)}</text>
                          <text x="8" y="16" fill="#94a3b8" fontSize="9">
                            {bars.length}m ({completed.length} closed{forming ? ' + 1 live' : ''})
                          </text>
                        </svg>
                      );
                    })()
                  ) : (
                    <div className="text-center space-y-1 font-mono text-xs text-slate-400 px-4">
                      <p className="text-slate-300 font-bold">
                        {selectedSymbol} Live Tick Stream Offline (Spot: N/A)
                      </p>
                      <p className="text-[11px]">
                        Authenticate Flattrade OAuth (PiConnectWSAPI) or enable Paper Sandbox Replay to plot live candles.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Isolated Live Option Chain Matrix (WS 75ms Incremental Updates, Strict N/A Rules) */}
              <OptionChainMatrixPanel
                selectedSymbol={selectedSymbol}
                chainMode={chainMode}
                onChangeChainMode={(nextMode) => {
                  setChainMode(nextMode);
                }}
                isChainLoading={isChainLoading}
                onManualRefresh={() => refreshOptionChain(selectedSymbol, spotPrice, chainMode)}
                feedAuthenticated={feedAuthenticated}
                sandboxReplayActive={sandboxReplayActive}
                fallbackChain={!feedAuthenticated && sandboxReplayActive ? optionChain : null}
                onQuickScalp={(side, strike) => {
                  void handleQuickScalp(side, strike);
                }}
              />

              {/* Profit Shield + Execution Gateway Side-by-Side (Eliminates Vertical Column Void) */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                <DailyProfitShieldPanel
                  enabled={profitLockEnabled}
                  profitActivationPct={profitLockActivationPct}
                  metrics={profitLockMetrics}
                  onToggleEnabled={() => {
                    const next = !profitLockEnabled;
                    setProfitLockEnabled(next);
                    setBrokerNotice(
                      next
                        ? `Daily Profit Shield ARMED at ${profitLockActivationPct}% (₹${profitLockMetrics.activationTargetInr.toLocaleString('en-IN')}).`
                        : 'Daily Profit Shield DISABLED.'
                    );
                    setTimeout(() => setBrokerNotice(null), 4000);
                  }}
                  onChangeActivationPct={(pct) => setProfitLockActivationPct(pct)}
                  onReset={handleResetProfitLock}
                  onSimulateTest={handleSimulateProfitLockTest}
                />

                {/* Execution Gateway Status & Emergency Kill-Switch Panel */}
                <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl flex flex-col justify-between space-y-4">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Server className="w-4 h-4 text-cyan-400" />
                        <h3 className="text-sm font-bold text-slate-100">Execution Gateway &amp; Safety</h3>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-md font-mono font-bold border whitespace-nowrap ${
                          brokerFeedActive
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            : brokerConnected
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {brokerFeedActive ? 'LIVE FEED' : brokerConnected ? 'PAPER READY' : 'STANDBY'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono text-slate-400 block">Active Broker &amp; Masked UCC</span>
                          <span className="font-bold text-slate-100 font-mono truncate block">
                            {broker} &bull; <span className="text-amber-300">{maskClientCode(clientCode)}</span>
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1 shrink-0">
                          <Lock className="w-3 h-3" />
                          <span>Keys Secret</span>
                        </span>
                      </div>

                      {!brokerFeedActive && (hasBrokerApiKey || brokerFeedError) && (
                        <div className="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                          {brokerFeedError || 'API Key saved, complete Step 2 OAuth login to enable live prices.'}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                        <span className="text-[11px] text-slate-400">
                          API Key, Secret &amp; OAuth managed privately
                        </span>
                        {onOpenBrokerSettings && (
                          <button
                            type="button"
                            onClick={onOpenBrokerSettings}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[11px] font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <Settings className="w-3 h-3" />
                            <span>{hasBrokerApiKey && !brokerFeedActive ? 'Complete OAuth Login' : 'Manage Broker API'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Emergency Panic Square-Off All Button */}
                  <div>
                    <button
                      type="button"
                      onClick={handlePanicSquareOffAll}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-500 text-white shadow-lg shadow-red-600/20 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-4 h-4 text-white shrink-0" />
                      <span>PANIC KILL-SWITCH: SQUARE OFF ALL F&amp;O POSITIONS</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Order-Flow Intensity Heatmap Grid Across Strike Prices */}
              <StrikeOrderFlowHeatmap
                symbol={selectedSymbol}
                snapshot={strikeHeatmapSnapshot}
                isLiveStreaming={brokerFeedActive || (!feedAuthenticated && sandboxReplayActive)}
                onQuickScalp={(side, strikePrice) => {
                  void handleQuickScalp(side, strikePrice);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: AGENTIC RESEARCH & STRATEGY SWARM (NSE/BSE HEURISTICS & NEWS)       */}
      {/* ========================================================================= */}
      {fnoTab === 'swarm' && (
        <div className="space-y-6">
          {/* Swarm Executive Summary Banner */}
          <div className="bg-slate-900/90 rounded-2xl border border-orange-500/30 p-5 shadow-xl space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Bot className="w-5 h-5 text-orange-400" />
                  <h2 className="text-base font-bold text-white">
                    NSE / BSE Agentic Research Swarm Intelligence
                  </h2>
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono">
                    6 Specialized Agents Live
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Continuous multi-agent sweep tracking index volatility, Call/Put writing walls, India VIX pricing, and breaking financial news from Moneycontrol, Economic Times, and Livemint.
                </p>
              </div>

              {/* 1-Click Apply Swarm Parameters Button */}
              <button
                type="button"
                onClick={handleApplySwarmRecommendations}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-lg shadow-orange-500/20 transition-all cursor-pointer flex items-center gap-2"
              >
                <Zap className="w-4 h-4 fill-slate-950" />
                <span>Apply Swarm Parameters to Scalper</span>
              </button>
            </div>

            {/* Composite Metric Badges */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800 text-xs font-mono">
              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[10px] block">COMPOSITE SENTIMENT:</span>
                <span className="text-sm font-bold text-emerald-400">
                  {agenticSweep.compositeSentimentScore}/100 (Strong Bullish)
                </span>
              </div>

              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[10px] block">RECOMMENDED ACTION:</span>
                <span className="text-sm font-bold text-amber-300">
                  {(agenticSweep?.recommendedAction || 'BUY ATM CE').replace(/_/g, ' ')}
                </span>
              </div>

              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[10px] block">OPTIMAL SCALP BRACKET:</span>
                <span className="text-sm font-bold text-slate-100">
                  Target: +{agenticSweep.recommendedTargetPts} pts / SL: -{agenticSweep.recommendedSlPts} pts
                </span>
              </div>

              <div className="bg-slate-950/70 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[10px] block">PRIME STRIKE SELECTION:</span>
                <span className="text-sm font-bold text-cyan-300">
                  {agenticSweep.recommendedStrike}
                </span>
              </div>
            </div>

            {/* Swarm Insight Message */}
            <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-orange-200 text-xs flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-orange-400 shrink-0" />
              <span>{agenticSweep.summaryInsight}</span>
            </div>
          </div>

          {/* Grid of 6 Specialized Indian F&O Agents */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {agenticSweep.agents.map((agent) => (
              <div
                key={agent.id}
                className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 shadow-xl flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{agent.avatar}</span>
                      <div>
                        <h4 className="text-xs font-bold text-white">{agent.name}</h4>
                        <span className="text-[10px] text-slate-400">{agent.role}</span>
                      </div>
                    </div>
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-md font-mono font-bold ${
                        agent.status === 'ACTIVE'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {agent.status}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800/80 text-xs">
                    <span className="text-[10px] text-slate-400 font-mono block mb-1">
                      SIGNAL INTELLIGENCE:
                    </span>
                    <p className="text-slate-200 text-xs">{agent.lastSignal}</p>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-800/60 text-xs">
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-slate-400">Confidence:</span>
                    <span className="text-emerald-400 font-bold">{agent.confidenceScore}%</span>
                  </div>

                  {/* Agent Metrics Strip */}
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                    {Object.entries(agent.metrics).map(([k, v]) => (
                      <div key={k} className="p-1.5 rounded bg-slate-950/60 border border-slate-800/60">
                        <span className="text-slate-500 block truncate">{k}:</span>
                        <span className="text-slate-200 font-bold">{v}</span>
                      </div>
                    ))}
                  </div>

                  <div className="text-[11px] text-amber-300/90 bg-amber-500/5 p-2 rounded-lg border border-amber-500/20">
                    <strong>Rec:</strong> {agent.recommendation}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Real-Time Indian Financial News Stream */}
          <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-orange-400" />
                <h3 className="text-sm font-bold text-slate-100">
                  Dalal Street Real-Time News Stream & Sentiment Scoring
                </h3>
              </div>

              {/* News Filter */}
              <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
                {(['ALL', 'BULLISH', 'BEARISH'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setNewsFilter(f)}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      newsFilter === f
                        ? 'bg-orange-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {filteredNews.map((news) => (
                <div
                  key={news.id}
                  className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-slate-700 transition-all space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {news.source}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{news.timeAgo}</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold ${
                          news.impact === 'BULLISH'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {news.impact}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
                      <span>Affected:</span>
                      {news.affectedIndices.map((idx) => (
                        <span key={idx} className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-200">
                          {idx}
                        </span>
                      ))}
                    </div>
                  </div>

                  <h4 className="text-xs sm:text-sm font-bold text-white">{news.headline}</h4>
                  <p className="text-xs text-slate-300 leading-relaxed">{news.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: INDIAN STRATEGY LAB & EXECUTION ENGINE                            */}
      {/* ========================================================================= */}
      {fnoTab === 'strategies' && (
        <div className="space-y-6">
          {/* Header */}
          <div className="bg-slate-900/90 rounded-2xl border border-amber-500/30 p-5 shadow-xl space-y-2">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-amber-400" />
              <h2 className="text-base font-bold text-white">
                Indian Market Algorithmic Strategy Execution Engine
              </h2>
            </div>
            <p className="text-xs text-slate-300">
              Select verified quantitative scalp presets designed for NSE/BSE options or build custom scalping logic to execute micro-point captures on your broker.
            </p>
          </div>

          {/* 4 Verified Strategy Templates */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {INDIAN_FNO_STRATEGY_TEMPLATES.map((strat) => (
              <div
                key={strat.id}
                className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl flex flex-col justify-between space-y-4 hover:border-amber-500/40 transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 rounded font-mono font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                        {strat.symbol}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-400">
                        {(strat?.type || 'SCALP').replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="text-emerald-400 font-bold">{strat.winRate}% Win Rate</span>
                      <span className="text-slate-500">&bull;</span>
                      <span className="text-amber-300 font-bold">{strat.profitFactor} PF</span>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-white">{strat.title}</h3>
                  <p className="text-xs text-slate-300">{strat.description}</p>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-2 border-t border-slate-800">
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">TARGET POINTS:</span>
                      <span className="text-emerald-400 font-bold">+{strat.targetPoints} Pts</span>
                    </div>
                    <div className="bg-slate-950 p-2 rounded-lg border border-slate-800">
                      <span className="text-[10px] text-slate-400 block">STOP LOSS:</span>
                      <span className="text-rose-400 font-bold">-{strat.slPoints} Pts</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs font-mono bg-slate-950 p-3 rounded-xl border border-slate-800">
                    <div>
                      <span className="text-slate-400 text-[10px] block">ENTRY TRIGGER:</span>
                      <span className="text-slate-200 text-[11px]">{strat.entryRule}</span>
                    </div>
                    <div className="pt-1 border-t border-slate-800/80">
                      <span className="text-slate-400 text-[10px] block">EXIT CONDITION:</span>
                      <span className="text-slate-200 text-[11px]">{strat.exitRule}</span>
                    </div>
                  </div>
                </div>

                {/* 1-Click Execution */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => handleExecuteStrategyPreset(strat)}
                    className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 fill-slate-950" />
                    <span>Execute on Bot</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Custom Scalper Strategy Builder Form */}
          <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
              <Settings className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">
                Custom Indian F&O Scalper Strategy Builder
              </h3>
            </div>

            {customStratDeployNotice && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">
                {customStratDeployNotice}
              </div>
            )}

            <form onSubmit={handleDeployCustomStrategy} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="text-slate-300 block mb-1">Index Instrument</label>
                  <select
                    value={customStratSymbol}
                    onChange={(e) => setCustomStratSymbol(e.target.value as IndianIndexSymbol)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  >
                    <option value="NIFTY">NIFTY 50 (Lot: 65)</option>
                    <option value="BANKNIFTY">BANK NIFTY (Lot: 30)</option>
                    <option value="SENSEX">BSE SENSEX (Lot: 20)</option>
                    <option value="FINNIFTY">FIN NIFTY (Lot: 60)</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-300 block mb-1">Algorithmic Trigger Logic</label>
                  <select
                    value={customStratTrigger}
                    onChange={(e) => setCustomStratTrigger(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  >
                    <option value="VWAP_EMA_CROSSOVER">VWAP + 9-EMA Momentum Cross</option>
                    <option value="OPENING_RANGE_SWEEP">15-Min Opening Range Liquidity Sweep</option>
                    <option value="PCR_EXTREME_REVERSAL">Put/Call Ratio Extreme Reversal</option>
                    <option value="MAX_PAIN_MAGNET">Max Pain Gravity Scalp</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-300 block mb-1">Preferred Execution</label>
                  <select
                    value={customStratOptionType}
                    onChange={(e) => setCustomStratOptionType(e.target.value as IndianOptionType)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  >
                    <option value="CE">BUY ATM Call (CE)</option>
                    <option value="PE">BUY ATM Put (PE)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="text-slate-300 block mb-1">Target Points (+Pts)</label>
                  <input
                    type="number"
                    min={3}
                    max={50}
                    value={customStratTarget}
                    onChange={(e) => setCustomStratTarget(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-300 block mb-1">Stop Loss Points (-Pts)</label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={customStratSl}
                    onChange={(e) => setCustomStratSl(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-300 block mb-1">Lot Multiplier</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={customStratLots}
                    onChange={(e) => setCustomStratLots(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-200 font-mono"
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>Deploy & Execute Custom Strategy on Bot</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* BOTTOM SECTION: Live Open F&O Positions & Trade Audit Log                 */}
      {/* ========================================================================= */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-100">
                F&O Trade Executions & Live Scalp Tracker
              </h3>
              <button
                type="button"
                onClick={() => setExecutionLogView('today')}
                className={`text-[10px] px-2.5 py-0.5 rounded-md font-mono cursor-pointer transition-colors ${
                  executionLogView === 'today'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'bg-slate-800 text-slate-300 border border-slate-700 hover:text-white'
                }`}
              >
                Today ({orders.length})
              </button>
              {previousDaysHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExecutionLogView('archive')}
                  className={`text-[10px] px-2.5 py-0.5 rounded-md font-mono cursor-pointer transition-colors ${
                    executionLogView === 'archive'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                      : 'bg-slate-800 text-slate-300 border border-slate-700 hover:text-white'
                  }`}
                >
                  Previous Days Archive ({previousDaysHistory.length})
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Real-time mark-to-market (MTM), exchange order acknowledgments, and automatic day-over-day trade history
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right border-r border-slate-800 pr-3 hidden sm:block">
              <span className="text-[10px] text-slate-400 font-mono block">DAILY NET P&L:</span>
              <span
                className={`text-sm font-bold font-mono ${
                  circuitBreakerMetrics.dailyNetPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {circuitBreakerMetrics.dailyNetPnl >= 0
                  ? `+₹${circuitBreakerMetrics.dailyNetPnl.toFixed(2)}`
                  : `-₹${Math.abs(circuitBreakerMetrics.dailyNetPnl).toFixed(2)}`}
              </span>
            </div>

            <div className="text-right border-r border-slate-800 pr-3 hidden md:block">
              <span className="text-[10px] text-slate-400 font-mono block">CIRCUIT BREAKER:</span>
              <span
                className={`text-[10px] font-bold font-mono px-2 py-0.5 rounded ${
                  circuitBreakerTripped
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    : circuitBreakerEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {circuitBreakerTripped
                  ? 'TRIPPED: FLATTENED'
                  : circuitBreakerEnabled
                  ? `ACTIVE (${circuitBreakerThresholdPct}%)`
                  : 'DISABLED'}
              </span>
            </div>

            <div className="text-right">
              <span className="text-[10px] text-slate-400 font-mono block">UNREALIZED P&L:</span>
              <span
                className={`text-sm font-bold font-mono ${
                  totalOpenPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {totalOpenPnl >= 0 ? `+₹${totalOpenPnl.toFixed(2)}` : `-₹${Math.abs(totalOpenPnl).toFixed(2)}`}
              </span>
            </div>

            <button
              onClick={handleDownloadFnoCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Download CSV</span>
            </button>
          </div>
        </div>

        {/* Positions Table (Today vs Previous Days Archive) */}
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto rounded-xl border border-slate-800/80">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead className="sticky top-0 z-10 bg-slate-950 text-slate-400 border-b border-slate-800 text-[10px] whitespace-nowrap">
              <tr>
                <th className="py-2.5 px-3">{executionLogView === 'archive' ? 'DATE / ORDER ID' : 'ORDER / EXCH ID'}</th>
                <th className="py-2.5 px-3">INSTRUMENT</th>
                <th className="py-2.5 px-3">BROKER</th>
                <th className="py-2.5 px-3 text-right">LOTS / QTY</th>
                <th className="py-2.5 px-3 text-right">ENTRY</th>
                <th className="py-2.5 px-3 text-right">LTP</th>
                <th className="py-2.5 px-3 text-right">TARGET / SL</th>
                <th className="py-2.5 px-3 text-right">TRAILING</th>
                <th className="py-2.5 px-3 text-right">P&L (INR)</th>
                <th className="py-2.5 px-3 text-center">STATUS</th>
                <th className="py-2.5 px-3 text-center">ACTION</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {executionLogView === 'archive' ? (
                previousDaysHistory.map((ord) => {
                  const isWinning = ord.pnl >= 0;
                  return (
                    <tr key={`${ord.archivedDateIst}-${ord.id}`} className="hover:bg-slate-800/30 transition-colors opacity-85">
                      <td className="py-2.5 px-3">
                        <span className="text-amber-300 block font-bold">{ord.archivedDateIst}</span>
                        <span className="text-[10px] text-slate-400">{ord.id}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[9px] px-1 py-0.2 rounded font-bold ${
                              ord.optionType === 'CE'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {ord.optionType}
                          </span>
                          <span className="text-slate-200 font-bold">
                            {ord.symbol} {ord.strike}
                          </span>
                        </div>
                        {ord.strategyName && (
                          <span className="text-[9px] text-slate-400 block truncate max-w-[190px]">
                            {ord.strategyName}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">{ord.broker.split(' ')[0]}</td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {ord.lots}L ({ord.quantity})
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">₹{ord.entryPrice.toFixed(1)}</td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-100">₹{ord.currentPrice.toFixed(1)}</td>
                      <td className="py-2.5 px-3 text-right text-[11px]">
                        <span className="text-emerald-400">+{ord.targetPoints}</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-rose-400">-{ord.slPoints}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
                        {ord.trailedPrice ? `₹${ord.trailedPrice.toFixed(1)}` : ord.trailingSl ? 'On' : 'Off'}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold text-xs ${isWinning ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isWinning ? `+₹${ord.pnl.toFixed(2)}` : `-₹${Math.abs(ord.pnl).toFixed(2)}`}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className="text-[9px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider bg-slate-800 text-slate-300">
                          {(ord.status || 'SQUARED_OFF').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[10px] text-slate-500">Archived</span>
                      </td>
                    </tr>
                  );
                })
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500 text-xs">
                    No F&O orders placed yet today. Click "SCALP BUY CE" or "SCALP BUY PE" above to fire an order.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const isWinning = ord.pnl >= 0;
                  const isOpen = ord.status === 'OPEN';

                  return (
                    <tr
                      key={ord.id}
                      className={`hover:bg-slate-800/30 transition-colors ${
                        isOpen ? 'bg-slate-900/40' : 'opacity-70'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <span className="text-slate-200 block font-bold">{ord.id}</span>
                        <span className="text-[10px] text-slate-500">{ord.exchangeOrderId}</span>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[9px] px-1 py-0.2 rounded font-bold ${
                              ord.optionType === 'CE'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {ord.optionType}
                          </span>
                          <span className="text-slate-200 font-bold">
                            {ord.symbol} {ord.strike}
                          </span>
                          {ord.executionMode === 'AUTO_ALGO' && (
                            <span className="text-[9px] px-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                              AUTO
                            </span>
                          )}
                        </div>
                        {ord.strategyName && (
                          <span className="text-[9px] text-slate-400 block truncate max-w-[190px]">
                            {ord.strategyName}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-slate-400">{ord.broker.split(' ')[0]}</td>

                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {ord.lots}L ({ord.quantity})
                      </td>

                      <td className="py-2.5 px-3 text-right text-slate-200">
                        ₹{ord.entryPrice.toFixed(1)}
                      </td>

                      <td className="py-2.5 px-3 text-right font-bold text-slate-100">
                        ₹{ord.currentPrice.toFixed(1)}
                      </td>

                      <td className="py-2.5 px-3 text-right text-[11px]">
                        <span className="text-emerald-400">+{ord.targetPoints}</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-rose-400">-{ord.slPoints}</span>
                      </td>

                      <td className="py-2.5 px-3 text-right text-[11px] text-slate-400">
                        {ord.trailedPrice ? (
                          <span className="text-cyan-300 font-bold">₹{ord.trailedPrice.toFixed(1)}</span>
                        ) : ord.trailingSl ? (
                          <span>+{ord.trailingTriggerPts ?? 4} / -{ord.trailingDistancePts ?? 2.5}</span>
                        ) : (
                          'Off'
                        )}
                      </td>

                      <td
                        className={`py-2.5 px-3 text-right font-bold text-xs ${
                          isWinning ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isWinning ? `+₹${ord.pnl.toFixed(2)}` : `-₹${Math.abs(ord.pnl).toFixed(2)}`}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider ${
                            ord.status === 'OPEN'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : ord.status === 'TARGET_HIT'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : ord.status === 'SL_HIT'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {(ord.status || 'OPEN').replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        {isOpen ? (
                          <button
                            type="button"
                            onClick={() => handleSquareOffSingle(ord.id)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 transition-all cursor-pointer"
                          >
                            Square Off
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-500">Closed</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
