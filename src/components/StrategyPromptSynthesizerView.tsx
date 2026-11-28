/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  Sparkles,
  Code2,
  Play,
  Zap,
  TrendingUp,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Cpu,
  Sliders,
  Copy,
  Check,
  ArrowRight,
  FileCode,
  Upload,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  ListChecks,
  AlertTriangle,
  Lock,
  Globe,
  Database,
  ExternalLink,
  Award,
  Search,
  ChevronDown,
  Info,
  Save,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { StrategyPreset } from '../data/flagshipReport.ts';
import { parseJsonResponse } from '../utils/safeFetchJson.ts';
import {
  buildExhaustionReversionPresetRules,
  buildIndianFlagshipStrategyBlueprint,
  buildZetaUltraScalperV3Blueprint,
  compileAndOptimizeUserStrategy,
  isAllMarketsTarget,
  resolveIndianIndexSymbol,
  STRATEGY_CONDITION_METADATA_MAP,
  type CompiledStrategySpec,
  type ConditionCheckStatus,
  type ConditionIndicator,
  type ConditionOperator,
  type GroundingSource,
  type MarketTelemetrySnapshot,
  type SafetyValidationReport,
  type SimulatedConditionTrade,
  type StrategyConditionRule,
} from '../utils/userStrategyEngine.ts';
import {
  applyIndicatorMetadataToRow,
  buildDefaultConditionRow,
  conditionBuilderRowsToRules,
  evaluateBuilderRowLive,
  groupConditionCatalogByCategory,
  rulesToConditionBuilderRows,
  STANDARD_CONDITION_OPERATORS,
  type ConditionBuilderRow,
} from '../utils/conditionBuilderModel.ts';
import {
  useLiveOptionChain,
  useLiveSpotsData,
  useMarketStreamDiagnostics,
} from '../services/market/marketStreamClient.ts';
import {
  ExhaustionIndicatorEngine,
  type CausalIndicatorSnapshot,
} from '../utils/exhaustionIndicatorEngine.ts';
import {
  DEFAULT_EXHAUSTION_REVERSION_CONFIG,
  type ExhaustionReversionConfig,
} from '../utils/exhaustionReversionConfig.ts';
import {
  generateExhaustionReplayTicks,
  runExhaustionTickReplay,
  type ExhaustionReplaySummary,
} from '../utils/exhaustionTradeManager.ts';

interface SynthesizedStrategyOutput {
  id: string;
  name: string;
  category: string;
  timeframe: string;
  symbol: string;
  description: string;
  parameters: {
    riskPercent: number;
    atrPeriod: number;
    atrSlMultiplier: number;
    atrTpMultiplier: number;
    trailingStopPts: number;
    targetPts: number;
    slPts: number;
  };
  metrics: {
    winRate: number;
    profitFactor: number;
    sharpeRatio: number;
    maxDrawdown: number;
    expectancyPts?: number;
    totalTrades?: number;
    expectedReturn: string;
  };
  rules: {
    entry: string[];
    exit: string[];
    filters: string[];
    rebalancing: string[];
  };
  codeSnippet: string;
  modelUsed: string;
  usedAi?: boolean;
  compiledStrategy?: CompiledStrategySpec;
  safetyReport?: SafetyValidationReport;
  simulationTrace?: SimulatedConditionTrade[];
  groundingStatus?: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE';
  groundingSources?: GroundingSource[];
  webSearchQueries?: string[];
  groundingError?: string;
  marketBrief?: string;
}

interface StrategyPromptSynthesizerViewProps {
  isIndianMarket?: boolean;
  user?: User | null;
  onSendToSimulator: (strategy: StrategyPreset) => void;
  onDeployToScalper?: (strategy: StrategyPreset) => void;
  onSendToRebalancer?: (strategy: StrategyPreset) => void;
  onSaveToCloud?: (strategy: StrategyPreset) => Promise<void> | void;
}

const PRESET_INDIAN_PROMPTS = [
  {
    label: 'NIFTY 1-Min 9-EMA + VWAP Scalper',
    targetAsset: 'NIFTY 50',
    prompt:
      '1-minute NIFTY 50 options scalper: buy CE when price > VWAP and price > EMA9 and PCR > 1.05; buy PE when price < VWAP and price < EMA9 and PCR < 0.90. Target 12 points, SL 5 points, trailing stop 5 points, risk 1%.',
  },
  {
    label: 'BANKNIFTY RSI Oversold / Overbought Scalp',
    targetAsset: 'BANKNIFTY',
    prompt:
      '3-minute BANKNIFTY weekly options strategy: buy CE when RSI < 34 and PCR > 1.02; buy PE when RSI > 66 and PCR < 0.95. Target 28 points, SL 11 points, trailing 12 points.',
  },
  {
    label: 'TRENT Volume Breakout Momentum',
    targetAsset: 'TRENT',
    prompt:
      '5-minute TRENT momentum breakout: buy when price > VWAP and volume_ratio > 1.8 and RSI > 55. Target 18 points, SL 7 points, trailing 6 points.',
  },
  {
    label: 'SENSEX 0DTE ORB Scalper',
    targetAsset: 'SENSEX',
    prompt:
      'SENSEX 0DTE opening range breakout: buy CE on breakout with spot delta >= 5 and PCR > 1.04; buy PE on breakdown with PCR < 0.92. Target 42 points, SL 16 points.',
  },
];

const ENGINE_OPTIONS = [
  {
    value: 'Gemini 4 Hydrogen (Search-Grounded Indian Strategist)',
    label: 'Gemini 4 Hydrogen (Search-Grounded + High Thinking)',
    hint: 'Calls Gemini 4 Hydrogen with live Google Search Grounding (NSE/BSE indices, India VIX, expiry & FII flows) paired with mandatory local safety verification.',
  },
  {
    value: 'Direct Logic / Code Compiler (No AI - Exact Rule Execution)',
    label: 'Direct Logic / Code Compiler (No AI - Exact Execution)',
    hint: 'Zero LLM calls. Compiles your exact conditions or uploaded code deterministically, validates safety guards, and runs live in the bot.',
  },
  {
    value: 'Aureus Quant Optimizer (High-Win-Rate Parameter Sweep)',
    label: 'Aureus Quant Optimizer (High-Win-Rate Sweep - Local)',
    hint: 'Preserves your exact rules while sweeping SL/Target/Trailing brackets across multi-regime ticks to maximize win probability.',
  },
  {
    value: 'Gemini 3.1 Flash Lite (Low-Latency Rule Synthesizer)',
    label: 'Gemini 3.1 Flash Lite (Low-Latency Synthesizer)',
    hint: 'Fast Gemini 3.1 Flash Lite rule synthesis paired with mandatory local safety verification.',
  },
];

const SAMPLE_CODE_TEMPLATE = `# Custom Python Strategy (Runs Direct Non-AI Compiler OR High-Win-Rate Optimizer)
def on_tick(price, vwap, ema9, rsi, pcr, volume_ratio, india_vix):
    if india_vix > 21.0:
        return None
    if price > vwap and rsi < 38 and pcr > 1.03 and volume_ratio > 1.4:
        return {
            "action": "BUY_CE",
            "target_pts": 14.0,
            "sl_pts": 5.0,
            "trailing_pts": 5.0,
            "risk_pct": 1.0
        }
    elif price < vwap and rsi > 62 and pcr < 0.94:
        return {
            "action": "BUY_PE",
            "target_pts": 14.0,
            "sl_pts": 5.0,
            "trailing_pts": 5.0,
            "risk_pct": 1.0
        }
    return None`;

const CONDITION_DRAFT_STORAGE_KEY = 'aureus_condition_builder_draft_v1';
const SAVED_STRATEGIES_STORAGE_KEY = 'aureus_saved_custom_strategies_v1';

const INITIAL_BUILDER_RULES: StrategyConditionRule[] = [
  { id: 'rule-1', indicator: 'RSI', operator: '<=', value: 38, side: 'CE', label: 'RSI(14) <= 38', enabled: true },
  { id: 'rule-2', indicator: 'PRICE_VS_VWAP', operator: '>', value: 0, side: 'CE', label: 'Spot > VWAP', enabled: true },
  { id: 'rule-3', indicator: 'RSI', operator: '>=', value: 62, side: 'PE', label: 'RSI(14) >= 62', enabled: true },
  { id: 'rule-4', indicator: 'PRICE_VS_VWAP', operator: '<', value: 0, side: 'PE', label: 'Spot < VWAP', enabled: true },
];

const STATUS_BADGE_CLASS: Record<ConditionCheckStatus, string> = {
  PASS: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  FAIL: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  WARMING_UP: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  STALE: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  UNAVAILABLE: 'bg-slate-800 text-slate-400 border-slate-700',
  DISABLED: 'bg-slate-900 text-slate-500 border-slate-800',
};

export const StrategyPromptSynthesizerView: React.FC<StrategyPromptSynthesizerViewProps> = ({
  isIndianMarket = true,
  user = null,
  onSendToSimulator,
  onDeployToScalper,
  onSendToRebalancer,
  onSaveToCloud,
}) => {
  // 3 clean modes: Direct Condition Builder (No AI), Code / Upload, Natural Language Prompt
  const [inputMode, setInputMode] = useState<'conditions' | 'code' | 'prompt'>('conditions');

  // Optional Quick Prompt Presets - UNSELECTED by default so user gets a blank canvas (Point 5)
  const [showQuickPresets, setShowQuickPresets] = useState(false);
  const [selectedPresetLabel, setSelectedPresetLabel] = useState<string | null>(null);

  const [strategyTitleInput, setStrategyTitleInput] = useState('');
  const [targetAsset, setTargetAsset] = useState<string>('NIFTY 50');
  const [customAssetText, setCustomAssetText] = useState<string>('');

  // Prompt & Code start clean/explicit so predefined templates never override user logic
  const [userPrompt, setUserPrompt] = useState('');
  const [userCode, setUserCode] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Condition-based Rule Builder state (9-column unified CE/PE/BOTH representation)
  const [conditionRows, setConditionRows] = useState<ConditionBuilderRow[]>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(CONDITION_DRAFT_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.rows) && parsed.rows.length > 0) {
          return parsed.rows as ConditionBuilderRow[];
        }
      }
    } catch {
      // Ignore corrupt local draft
    }
    return rulesToConditionBuilderRows(INITIAL_BUILDER_RULES);
  });

  const conditionRules = useMemo(() => conditionBuilderRowsToRules(conditionRows), [conditionRows]);
  const [openDropdownRowId, setOpenDropdownRowId] = useState<string | null>(null);
  const [indicatorSearchQuery, setIndicatorSearchQuery] = useState('');
  const [expandedInfoRowId, setExpandedInfoRowId] = useState<string | null>(null);
  const [builderNotice, setBuilderNotice] = useState<{ type: 'success' | 'info' | 'warning'; text: string } | null>(null);

  const [selectedModel, setSelectedModel] = useState(ENGINE_OPTIONS[1].value);
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);
  const [optimizeHighWinRate, setOptimizeHighWinRate] = useState(true);

  const [isGenerating, setIsGenerating] = useState(false);
  const [isSynthesizingSovereign, setIsSynthesizingSovereign] = useState(false);
  const [generatedStrategy, setGeneratedStrategy] = useState<SynthesizedStrategyOutput | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [deploymentNotice, setDeploymentNotice] = useState<string | null>(null);
  const [savingToCloud, setSavingToCloud] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const [exhaustionConfig, setExhaustionConfig] = useState<ExhaustionReversionConfig>(DEFAULT_EXHAUSTION_REVERSION_CONFIG);
  const [replayPreview, setReplayPreview] = useState<ExhaustionReplaySummary | null>(null);

  const effectiveAsset = customAssetText.trim() || targetAsset;
  const isUniversalMarket = isAllMarketsTarget(effectiveAsset);
  const effectiveAssetDisplay = isUniversalMarket ? 'All Markets (Universal)' : effectiveAsset;
  const liveSymbol = resolveIndianIndexSymbol(effectiveAsset);

  // Live WebSocket telemetry feeds for Condition Builder Column 8 (strictly honest offline -> UNAVAILABLE)
  const liveSpots = useLiveSpotsData();
  const liveChainSlice = useLiveOptionChain(liveSymbol, 'top5');
  const diagSlice = useMarketStreamDiagnostics();

  const builderCausalRef = useRef<ExhaustionIndicatorEngine | null>(null);
  if (!builderCausalRef.current) {
    builderCausalRef.current = new ExhaustionIndicatorEngine(DEFAULT_EXHAUSTION_REVERSION_CONFIG, { lotSize: 65, lots: 1 });
  }
  const [liveCausalSnapshot, setLiveCausalSnapshot] = useState<CausalIndicatorSnapshot | null>(null);
  const lastProcessedSpotTsRef = useRef<number>(0);

  useEffect(() => {
    const spotEntry = liveSpots.spots[liveSymbol];
    const chain = liveChainSlice.chain;
    const isFeedOnline = Boolean(
      (liveSpots.feedAuthenticated || diagSlice.diagnostics?.feedOperational) &&
      spotEntry &&
      spotEntry.price > 0
    );
    if (!isFeedOnline || !spotEntry) {
      setLiveCausalSnapshot(null);
      return;
    }

    const ts = spotEntry.timestamp || Date.now();
    if (ts <= lastProcessedSpotTsRef.current) return;
    lastProcessedSpotTsRef.current = ts;

    const atmRow = chain?.strikes?.find((s) => s.isAtm) ?? chain?.strikes?.[0];
    const ceQuote = atmRow && typeof atmRow.ceLtp === 'number' && atmRow.ceLtp > 0
      ? {
          strike: atmRow.strikePrice,
          optionType: 'CE' as const,
          bid: atmRow.ceBid ?? atmRow.ceLtp,
          ask: atmRow.ceAsk ?? atmRow.ceLtp,
          ltp: atmRow.ceLtp,
          delta: atmRow.ceDelta ?? undefined,
          iv: atmRow.ceIv ?? undefined,
        }
      : undefined;
    const peQuote = atmRow && typeof atmRow.peLtp === 'number' && atmRow.peLtp > 0
      ? {
          strike: atmRow.strikePrice,
          optionType: 'PE' as const,
          bid: atmRow.peBid ?? atmRow.peLtp,
          ask: atmRow.peAsk ?? atmRow.peLtp,
          ltp: atmRow.peLtp,
          delta: atmRow.peDelta ?? undefined,
          iv: atmRow.peIv ?? undefined,
        }
      : undefined;

    const snap = builderCausalRef.current!.pushTick({
      timestampMs: ts,
      spotMid: spotEntry.price,
      spotTimestampMs: ts,
      tickAgeMs: spotEntry.ageMs,
      indiaVix: liveSpots.indiaVix ?? undefined,
      pcr: chain?.pcr ?? undefined,
      ceQuote,
      peQuote,
    });
    setLiveCausalSnapshot(snap);
  }, [liveSpots, liveChainSlice, diagSlice.diagnostics?.feedOperational, liveSymbol]);

  const liveTelemetrySnapshot = useMemo<MarketTelemetrySnapshot | null>(() => {
    const spotEntry = liveSpots.spots[liveSymbol];
    const chain = liveChainSlice.chain;
    const isFeedOnline = Boolean(
      (liveSpots.feedAuthenticated || diagSlice.diagnostics?.feedOperational) &&
      spotEntry &&
      spotEntry.price > 0
    );
    if (!isFeedOnline || !spotEntry) return null;

    return {
      spotPrice: spotEntry.price,
      referenceSpot: spotEntry.prevClose ?? spotEntry.open ?? spotEntry.price,
      vwap: liveCausalSnapshot?.vwap ?? null,
      ema9: liveCausalSnapshot?.liveEma9 ?? null,
      rsi14: liveCausalSnapshot?.rsi14 ?? null,
      pcr: chain?.pcr ?? liveCausalSnapshot?.pcr ?? null,
      indiaVix: liveSpots.indiaVix ?? liveCausalSnapshot?.indiaVix ?? null,
      causal: liveCausalSnapshot,
    };
  }, [liveSpots, liveChainSlice, diagSlice.diagnostics?.feedOperational, liveSymbol, liveCausalSnapshot]);

  const isStreamStale = Boolean(diagSlice.diagnostics && diagSlice.diagnostics.lastTickAgeMs !== null && diagSlice.diagnostics.lastTickAgeMs > 2500);

  const handleTogglePreset = (preset: (typeof PRESET_INDIAN_PROMPTS)[number]) => {
    if (selectedPresetLabel === preset.label) {
      // Unselect preset and clear back to pure blank user strategy
      setSelectedPresetLabel(null);
      setUserPrompt('');
      setStrategyTitleInput('');
    } else {
      setSelectedPresetLabel(preset.label);
      setUserPrompt(preset.prompt);
      setTargetAsset(preset.targetAsset);
      setCustomAssetText('');
      setStrategyTitleInput(preset.label);
    }
  };

  const handleAddConditionRow = () => {
    const row = buildDefaultConditionRow('PCR');
    setConditionRows((prev) => [...prev, row]);
    setBuilderNotice(null);
  };

  const handleUpdateConditionRow = (id: string, patch: Partial<ConditionBuilderRow>) => {
    setConditionRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        if (patch.indicator && patch.indicator !== row.indicator) {
          return applyIndicatorMetadataToRow(row, patch.indicator);
        }
        const next: ConditionBuilderRow = { ...row, ...patch };
        if (next.ceOperator === 'BETWEEN' && next.ceValueMax === undefined) {
          next.ceValueMax = Number((next.ceValue + 10).toFixed(2));
        }
        if (next.peOperator === 'BETWEEN' && next.peValueMax === undefined) {
          next.peValueMax = Number((next.peValue + 10).toFixed(2));
        }
        return next;
      })
    );
  };

  const handleDuplicateConditionRow = (row: ConditionBuilderRow) => {
    const clone: ConditionBuilderRow = {
      ...row,
      id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    setConditionRows((prev) => {
      const idx = prev.findIndex((r) => r.id === row.id);
      if (idx === -1) return [...prev, clone];
      return [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)];
    });
  };

  const handleRemoveConditionRow = (id: string) => {
    setConditionRows((prev) => prev.filter((r) => r.id !== id));
    if (openDropdownRowId === id) setOpenDropdownRowId(null);
  };

  const handleLoadExisting24Conditions = () => {
    const rules24 = buildExhaustionReversionPresetRules(exhaustionConfig).slice(0, 24);
    const rows = rulesToConditionBuilderRows(rules24);
    setConditionRows(rows);
    setOptimizeHighWinRate(false);
    if (!strategyTitleInput.trim()) {
      setStrategyTitleInput(`Exhaustion Mean-Reversion 24-Rule Set (${effectiveAssetDisplay})`);
    }
    setOpenDropdownRowId(null);
    setBuilderNotice({
      type: 'info',
      text: `Loaded 24 preset conditions (${rows.length} unified rows: 10 CE + 10 PE active, 4 optional disabled).`,
    });
  };

  const handleLoadZetaUltraV3 = () => {
    const blueprint = buildZetaUltraScalperV3Blueprint(effectiveAsset);
    const rows = rulesToConditionBuilderRows(blueprint.rules);
    setExhaustionConfig(blueprint.exhaustionConfig);
    setConditionRows(rows);
    setOptimizeHighWinRate(false);
    setStrategyTitleInput(blueprint.name);
    setOpenDropdownRowId(null);
    setBuilderNotice({
      type: 'success',
      text: `Loaded ${blueprint.name} (${rows.length} unified rows, ${blueprint.rules.length} compiled rules, PAPER default).`,
    });
  };

  const handleSaveConditionStrategy = async () => {
    if (conditionRows.length === 0) {
      setBuilderNotice({ type: 'warning', text: 'Add at least one condition before saving.' });
      return;
    }
    const name = strategyTitleInput.trim() || `Custom Condition Strategy (${effectiveAssetDisplay})`;
    const draftPayload = {
      name,
      targetAsset: effectiveAsset,
      rows: conditionRows,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(CONDITION_DRAFT_STORAGE_KEY, JSON.stringify(draftPayload));
      const existingRaw = window.localStorage.getItem(SAVED_STRATEGIES_STORAGE_KEY);
      const existingList = existingRaw ? (JSON.parse(existingRaw) as any[]) : [];
      const filtered = Array.isArray(existingList) ? existingList.filter((s) => s?.name !== name) : [];
      window.localStorage.setItem(SAVED_STRATEGIES_STORAGE_KEY, JSON.stringify([draftPayload, ...filtered].slice(0, 20)));
    } catch {
      // Ignore storage quota issues
    }

    if (user && onSaveToCloud && generatedStrategy && generatedStrategy.safetyReport?.safeToTrade) {
      await handleSaveStrategyCloud();
    }

    setBuilderNotice({
      type: 'success',
      text: `Saved "${name}" (${conditionRows.length} rows / ${conditionRules.length} compiled rules) to local strategy library.`,
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setUserCode(content);
      setUploadedFileName(file.name);
      setInputMode('code');
      setSelectedPresetLabel(null);
    };
    reader.readAsText(file);
  };

  const buildPresetFromOutput = (out: SynthesizedStrategyOutput): StrategyPreset => ({
    id: out.id,
    name: out.name,
    category: (out.category || 'HFT / Scalping') as StrategyPreset['category'],
    timeframe: out.timeframe,
    winRate: out.metrics.winRate,
    profitFactor: out.metrics.profitFactor,
    sharpeRatio: out.metrics.sharpeRatio,
    maxDrawdown: out.metrics.maxDrawdown,
    expectedReturn: out.metrics.expectedReturn,
    description: out.description,
    symbol: out.symbol,
    source: 'synthesizer',
    rules: out.rules,
    compiledStrategy: out.compiledStrategy,
    safetyReport: out.safetyReport,
    parameters: {
      magicNumber: Math.floor(100000 + Math.random() * 900000),
      riskPercent: out.parameters.riskPercent,
      atrPeriod: out.parameters.atrPeriod,
      atrSlMultiplier: out.parameters.atrSlMultiplier,
      atrTpMultiplier: out.parameters.atrTpMultiplier,
      maxSpreadPips: 0.1,
      maxSlippagePips: 2,
      trailingStopPips: out.parameters.trailingStopPts,
      trailingStepPips: 2.0,
      breakEvenPips: 4.0,
      targetPts: out.parameters.targetPts,
      slPts: out.parameters.slPts,
      trailingStopPts: out.parameters.trailingStopPts,
      bracketsConfiguredInScalper: out.compiledStrategy?.parameters?.bracketsConfiguredInScalper ?? true,
    },
    mql5Code: out.codeSnippet,
  });

  // STEP 1: Compile / Synthesize + Run Mandatory Safety Gate & Empirical Simulation
  const handleStep1CompileAndVerify = async () => {
    setIsGenerating(true);
    setDeploymentNotice(null);

    const usesExhaustionAtrConfig = conditionRules.some(
      (r) =>
        r.enabled !== false &&
        ['MOVE_N_SEC', 'BURST_Z', 'ATR_1M', 'BURST_ATR', 'EMA9_DIST_ATR', 'EMA50_DIST_ATR', 'EMA50_SLOPE_ATR', 'RETRACE_PCT', 'LAST_K_TICKS_DIR'].includes(
          r.indicator
        )
    );
    const activeExhaustionCfg = inputMode === 'conditions' && usesExhaustionAtrConfig ? exhaustionConfig : undefined;

    const payload = {
      mode: inputMode,
      prompt: inputMode === 'prompt' ? userPrompt : '',
      code: inputMode === 'code' ? userCode : '',
      conditions: inputMode === 'conditions' ? conditionRules : undefined,
      exhaustionConfig: activeExhaustionCfg,
      model: selectedModel,
      targetAsset: effectiveAsset,
      isIndianMarket,
      useSearchGrounding,
      optimizeForHighWinRate: inputMode === 'conditions' || selectedModel.includes('Direct') ? optimizeHighWinRate : true,
      strategyName: strategyTitleInput.trim() || undefined,
    };

    try {
      const res = await fetch('/api/gemini/synthesize-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const parsed = await parseJsonResponse(res);
      if (parsed.ok && parsed.data?.strategy) {
        setGeneratedStrategy(parsed.data.strategy);
        if (parsed.data.strategy?.compiledStrategy?.exhaustionConfig) {
          const sym = resolveIndianIndexSymbol(effectiveAsset);
          const replayLot = sym === 'BANKNIFTY' ? 30 : sym === 'SENSEX' ? 20 : sym === 'FINNIFTY' ? 60 : 65;
          const replayTicks = generateExhaustionReplayTicks(
            sym === 'BANKNIFTY' ? 51200 : sym === 'SENSEX' ? 81400 : 24000,
            2600,
            replayLot
          );
          setReplayPreview(
            runExhaustionTickReplay(
              replayTicks,
              parsed.data.strategy.compiledStrategy,
              parsed.data.strategy.compiledStrategy.exhaustionConfig,
              { symbol: sym }
            )
          );
        } else {
          setReplayPreview(null);
        }
        setIsGenerating(false);
        return;
      }
    } catch {
      // Fall through cleanly to local deterministic compiler & safety gate (never replaces user logic with generic preset)
    }

    const inputText =
      inputMode === 'code'
        ? userCode
        : inputMode === 'conditions'
        ? conditionRules
            .filter((c) => c.enabled !== false)
            .map((c) =>
              c.operator === 'BETWEEN'
                ? `IF ${c.indicator} BETWEEN ${c.value} AND ${c.valueMax ?? c.value} THEN BUY_${c.side}`
                : `IF ${c.indicator} ${c.operator} ${c.value} THEN BUY_${c.side}`
            )
            .join('\n')
        : userPrompt;

    const result = compileAndOptimizeUserStrategy({
      inputMode,
      inputText,
      targetAsset: effectiveAsset,
      engineLabel: `${selectedModel} (Local Verified Engine)`,
      usedAi: false,
      optimizeForHighWinRate: optimizeHighWinRate,
      customRules: inputMode === 'conditions' ? conditionRules : undefined,
      exhaustionConfig: activeExhaustionCfg,
      customName: strategyTitleInput.trim() || undefined,
    });

    setGeneratedStrategy({
      id: result.compiled.id,
      name: result.compiled.name,
      category: 'HFT / Micro-Point Scalping',
      timeframe: result.compiled.timeframe,
      symbol: effectiveAsset,
      description: result.optimizationNote,
      parameters: result.compiled.parameters,
      metrics: result.metrics,
      rules: result.rules,
      codeSnippet: result.optimizedCode,
      modelUsed: result.compiled.engineUsed,
      usedAi: false,
      compiledStrategy: result.compiled,
      safetyReport: result.safety,
      simulationTrace: result.simulationTrace.slice(0, 12),
    });
    if (result.compiled.exhaustionConfig && result.safety.safeToTrade) {
      const sym = resolveIndianIndexSymbol(effectiveAsset);
      const replayLot = sym === 'BANKNIFTY' ? 30 : sym === 'SENSEX' ? 20 : sym === 'FINNIFTY' ? 60 : 65;
      const replayTicks = generateExhaustionReplayTicks(
        sym === 'BANKNIFTY' ? 51200 : sym === 'SENSEX' ? 81400 : 24000,
        2600,
        replayLot
      );
      setReplayPreview(
        runExhaustionTickReplay(replayTicks, result.compiled, result.compiled.exhaustionConfig, { symbol: sym })
      );
    } else {
      setReplayPreview(null);
    }
    setIsGenerating(false);
  };

  // Sovereign Alpha: Flagship Multi-Regime Indian Market Strategy + Gemini 4 Hydrogen Google Search Grounding
  const handleSynthesizeSovereignAlpha = async () => {
    setIsSynthesizingSovereign(true);
    setDeploymentNotice(null);
    setCloudNotice(null);

    const blueprint = buildIndianFlagshipStrategyBlueprint(effectiveAsset);
    setInputMode('conditions');
    setConditionRows(rulesToConditionBuilderRows(blueprint.rules));
    setExhaustionConfig(blueprint.exhaustionConfig);
    setOptimizeHighWinRate(false);
    setSelectedModel(ENGINE_OPTIONS[0].value);
    setStrategyTitleInput(blueprint.name);

    try {
      const res = await fetch('/api/gemini/synthesize-strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'conditions',
          preset: 'INDIAN_SOVEREIGN_ALPHA',
          targetAsset: effectiveAsset,
          isIndianMarket: true,
          useSearchGrounding,
          model: ENGINE_OPTIONS[0].value,
          strategyName: blueprint.name,
        }),
      });
      const parsed = await parseJsonResponse(res);
      if (parsed.ok && parsed.data?.strategy) {
        const strat = parsed.data.strategy as SynthesizedStrategyOutput;
        if (strat.compiledStrategy?.exhaustionConfig) {
          setExhaustionConfig(strat.compiledStrategy.exhaustionConfig);
        }
        if (strat.compiledStrategy?.allConfiguredRules?.length) {
          setConditionRows(rulesToConditionBuilderRows(strat.compiledStrategy.allConfiguredRules));
        }
        setGeneratedStrategy(strat);
        if (strat.compiledStrategy?.exhaustionConfig && (strat.safetyReport?.safeToTrade ?? true)) {
          const sym = resolveIndianIndexSymbol(effectiveAsset);
          const replayTicks = generateExhaustionReplayTicks(
            sym === 'BANKNIFTY' ? 51200 : sym === 'SENSEX' ? 81400 : 24000,
            2600
          );
          setReplayPreview(
            runExhaustionTickReplay(replayTicks, strat.compiledStrategy, strat.compiledStrategy.exhaustionConfig, { symbol: sym })
          );
        }
        setIsSynthesizingSovereign(false);
        return;
      }
    } catch {
      // Fallback transparently below while preserving zero fake grounding claim
    }

    const verifiedLocal = compileAndOptimizeUserStrategy({
      inputMode: 'conditions',
      inputText: blueprint.pythonCode,
      targetAsset: effectiveAsset,
      engineLabel: 'Dalal Street Sovereign Alpha (Deterministic Multi-Regime Blueprint)',
      usedAi: false,
      optimizeForHighWinRate: false,
      customRules: blueprint.rules,
      exhaustionConfig: blueprint.exhaustionConfig,
      customName: blueprint.name,
    });

    setGeneratedStrategy({
      id: verifiedLocal.compiled.id,
      name: blueprint.name,
      category: blueprint.category,
      timeframe: blueprint.timeframe,
      symbol: effectiveAsset,
      description: blueprint.description,
      parameters: verifiedLocal.compiled.parameters,
      metrics: verifiedLocal.metrics,
      rules: verifiedLocal.rules,
      codeSnippet: blueprint.pythonCode,
      modelUsed: verifiedLocal.compiled.engineUsed,
      usedAi: false,
      compiledStrategy: verifiedLocal.compiled,
      safetyReport: verifiedLocal.safety,
      simulationTrace: verifiedLocal.simulationTrace.slice(0, 12),
      groundingStatus: useSearchGrounding ? 'UNAVAILABLE' : 'DISABLED',
      groundingSources: [],
      webSearchQueries: [],
      groundingError: useSearchGrounding
        ? 'Live Google Search Grounding unavailable (API offline or GEMINI_API_KEY unset). Compiled deterministic Sovereign Alpha blueprint locally.'
        : undefined,
    });

    if (verifiedLocal.safety.safeToTrade) {
      const sym = resolveIndianIndexSymbol(effectiveAsset);
      const replayTicks = generateExhaustionReplayTicks(
        sym === 'BANKNIFTY' ? 51200 : sym === 'SENSEX' ? 81400 : 24000,
        2600
      );
      setReplayPreview(
        runExhaustionTickReplay(replayTicks, verifiedLocal.compiled, blueprint.exhaustionConfig, { symbol: sym })
      );
    }
    setIsSynthesizingSovereign(false);
  };

  // Save verified strategy directly to Firebase Firestore
  const handleSaveStrategyCloud = async () => {
    if (!generatedStrategy || !onSaveToCloud) return;
    if (!generatedStrategy.safetyReport?.safeToTrade) {
      setCloudNotice({ type: 'warning', text: 'Resolve Step 1 safety blockers before saving this strategy to Firestore.' });
      return;
    }
    if (!user) {
      setCloudNotice({ type: 'warning', text: 'Sign in with Google in the top bar to save strategies to your Firestore Cloud Library.' });
      return;
    }

    setSavingToCloud(true);
    setCloudNotice(null);
    try {
      await onSaveToCloud(buildPresetFromOutput(generatedStrategy));
      setCloudNotice({ type: 'success', text: `Saved "${generatedStrategy.name}" to your Firestore Cloud Library.` });
      setTimeout(() => setCloudNotice(null), 4000);
    } catch (err: any) {
      setCloudNotice({ type: 'error', text: `Firestore save failed: ${err?.message || 'Permission or validation error.'}` });
    } finally {
      setSavingToCloud(false);
    }
  };

  // STEP 2: Deploy Verified Logic to Trading Bot (Blocked if safetyReport.safeToTrade === false)
  const handleStep2DeployAndTrade = () => {
    if (!generatedStrategy) return;
    if (generatedStrategy.safetyReport && !generatedStrategy.safetyReport.safeToTrade) {
      setDeploymentNotice('BLOCKED: Resolve all critical safety blockers before deploying to the trading bot.');
      return;
    }
    const preset = buildPresetFromOutput(generatedStrategy);
    if (onDeployToScalper) {
      onDeployToScalper(preset);
    } else {
      onSendToSimulator(preset);
    }
  };

  const handleSendToSimulator = () => {
    if (!generatedStrategy) return;
    onSendToSimulator(buildPresetFromOutput(generatedStrategy));
  };

  const handleCopyCode = () => {
    if (!generatedStrategy) return;
    navigator.clipboard.writeText(generatedStrategy.codeSnippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const isSubmitDisabled =
    isGenerating ||
    (inputMode === 'prompt'
      ? !userPrompt.trim()
      : inputMode === 'code'
      ? !userCode.trim()
      : conditionRules.length === 0);

  const isSafeToTrade = generatedStrategy ? (generatedStrategy.safetyReport?.safeToTrade ?? true) : false;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-slate-900/90 border border-orange-500/30 rounded-2xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-mono bg-orange-500/10 text-orange-300 border border-orange-500/30">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>2-Step Strategy Compiler, Safety Gate & Autonomous Bot Pipeline</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Strategy Synthesizer &amp; Direct Logic Code Lab
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              <strong>Step 1:</strong> Enter condition-based rules, upload/paste your own code (without AI), or optimize a strategy concept for higher win probability. Every rule passes a strict capital-safety &amp; empirical trade check.{' '}
              <strong>Step 2:</strong> Deploy verified logic straight into the autonomous trading bot.
            </p>
          </div>

          <div className="flex flex-col gap-2 w-full lg:w-[340px] min-w-0 shrink-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-xs font-mono text-slate-400 shrink-0">Target Asset:</span>
              <select
                value={targetAsset}
                onChange={(e) => {
                  setTargetAsset(e.target.value);
                  setCustomAssetText('');
                }}
                className="flex-1 min-w-0 w-full px-3 py-1.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs font-mono text-white outline-none cursor-pointer truncate"
              >
                <option value="ALL_MARKETS">All Markets (Universal - Works Across All Indices &amp; Equities)</option>
                <option value="NIFTY 50">NIFTY 50 (NSE)</option>
                <option value="BANKNIFTY">BANKNIFTY (NSE)</option>
                <option value="SENSEX">SENSEX (BSE)</option>
                <option value="FINNIFTY">FINNIFTY (NSE)</option>
                <option value="TRENT">TRENT (Equity)</option>
                <option value="DIXON">DIXON (Equity)</option>
              </select>
            </div>
            <input
              type="text"
              value={customAssetText}
              onChange={(e) => setCustomAssetText(e.target.value)}
              placeholder="Or type custom symbol (e.g. RELIANCE, HAL)"
              className="w-full min-w-0 px-3 py-1.5 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs font-mono text-white placeholder:text-slate-600 outline-none"
            />
            {isUniversalMarket && (
              <span className="text-[11px] font-mono text-emerald-300">
                Universal Mode: Adapts dynamically to whichever market you trade in the Scalper Bot.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* INSTITUTIONAL INDIAN MARKET STRATEGY LAUNCHPAD (DALAL STREET SOVEREIGN ALPHA + GOOGLE SEARCH) */}
      <div className="bg-gradient-to-r from-emerald-950/60 via-slate-900 to-amber-950/40 border border-emerald-500/35 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 font-bold">
            <Award className="w-3.5 h-3.5 text-amber-300" />
            <span>NSE / BSE Institutional Flagship Blueprint</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white">
            Dalal Street Sovereign Alpha (Multi-Regime Indian Index Strategy)
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Combines causal N-sec Z-score burst exhaustion, EMA50 slope anti-crash regime guard, India VIX volatility gating, IST 09:20-15:00 window, strict integer NSE/BSE lot compliance, ATR breakeven ratchet, and a 2.0x statutory STT/brokerage profit hurdle. Grounded live with Gemini 4 Hydrogen &amp; Google Search market context.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
          <label className="flex items-center gap-2 text-xs font-mono text-cyan-200 bg-slate-950/80 border border-cyan-500/30 px-3 py-1.5 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={useSearchGrounding}
              onChange={(e) => setUseSearchGrounding(e.target.checked)}
              className="accent-cyan-400 cursor-pointer"
            />
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>Use Live Google Search Data (Gemini 4 Hydrogen)</span>
          </label>

          <button
            type="button"
            onClick={handleSynthesizeSovereignAlpha}
            disabled={isSynthesizingSovereign || isGenerating}
            className="px-5 py-3 rounded-xl font-extrabold text-xs bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 hover:from-emerald-400 hover:to-amber-300 text-slate-950 shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isSynthesizingSovereign ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>Synthesizing Sovereign Alpha ({effectiveAssetDisplay})...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-slate-950" />
                <span>Generate Best Indian Market Strategy ({effectiveAssetDisplay})</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* STEP 1 INPUT CONTAINER */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
        {/* Mode Switcher + Engine Selector */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-medium gap-1">
            <button
              type="button"
              onClick={() => setInputMode('conditions')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 font-bold ${
                inputMode === 'conditions'
                  ? 'bg-emerald-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5" />
              <span>Condition Builder (No AI)</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('code')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 font-bold ${
                inputMode === 'code'
                  ? 'bg-orange-500 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Code / Upload File</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('prompt')}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 font-bold ${
                inputMode === 'prompt'
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Natural Language Prompt</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs font-mono">
            <div className="flex items-center gap-1.5 text-slate-400 shrink-0">
              <Cpu className="w-4 h-4 text-orange-400" />
              <span>Engine:</span>
            </div>
            <select
              aria-label="Execution or Synthesis Engine"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-orange-300 font-mono outline-none cursor-pointer max-w-full"
            >
              {ENGINE_OPTIONS.map((eng) => (
                <option key={eng.value} value={eng.value}>
                  {eng.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active Engine Transparency Banner (Answers Q6 clearly in UI) */}
        <div className="px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px] font-mono text-slate-400 flex items-center justify-between gap-3 flex-wrap">
          <span>
            <strong className="text-slate-200">Active Engine Behavior:</strong>{' '}
            {ENGINE_OPTIONS.find((e) => e.value === selectedModel)?.hint}
          </span>
          <label className="flex items-center gap-2 text-slate-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={optimizeHighWinRate}
              onChange={(e) => setOptimizeHighWinRate(e.target.checked)}
              className="accent-emerald-500 cursor-pointer"
            />
            <span>Optimize Strategy Filters for Higher Win Probability</span>
          </label>
        </div>

        {/* Strategy Custom Name + Bracket Handoff Note */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-slate-400">Your Strategy Name (Optional)</label>
            <input
              type="text"
              value={strategyTitleInput}
              onChange={(e) => setStrategyTitleInput(e.target.value)}
              placeholder={`e.g. My ${effectiveAssetDisplay} VWAP Scalper`}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs font-mono text-white placeholder:text-slate-600 outline-none"
            />
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] font-mono text-slate-400">
            Target (pts), Hard Stop Loss, Trailing SL &amp; Capital Risk % are configured live in the <span className="text-amber-300 font-semibold">NIFTY/BANKNIFTY Scalper &amp; Option Matrix</span>.
          </div>
        </div>

        {/* MODE 1: 9-COLUMN CONDITION BUILDER (NO AI) */}
        {inputMode === 'conditions' && (
          <div className="space-y-3 bg-slate-950/70 border border-emerald-500/25 rounded-xl p-3.5 sm:p-4">
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-mono font-bold text-emerald-300 uppercase tracking-wider">
                  Condition-Based Strategy Logic (9-Column Matrix &bull; Executed Directly Without AI)
                </h3>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {conditionRows.length} rows ({conditionRules.length} side rules: {conditionRules.filter((r) => r.enabled !== false).length} active) &bull; Telemetry:{' '}
                  <span className={liveTelemetrySnapshot ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                    {liveTelemetrySnapshot ? `${liveSymbol} ₹${liveTelemetrySnapshot.spotPrice.toFixed(2)} LIVE` : 'OFFLINE (Honest UNAVAILABLE)'}
                  </span>
                </p>
              </div>

              {/* 5 Action Buttons: Add Condition, Load Existing 24 Conditions, Load Zeta Ultra Scalper V3, Save Strategy, Validate Strategy */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddConditionRow}
                  data-testid="cb-add-condition"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Condition</span>
                </button>

                <button
                  type="button"
                  onClick={handleLoadExisting24Conditions}
                  data-testid="cb-load-24"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-mono font-bold cursor-pointer transition-colors"
                >
                  Load Existing 24 Conditions
                </button>

                <button
                  type="button"
                  onClick={handleLoadZetaUltraV3}
                  data-testid="cb-load-zeta-v3"
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-mono font-bold cursor-pointer transition-colors"
                >
                  Load Zeta Ultra Scalper V3
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleSaveConditionStrategy();
                  }}
                  data-testid="cb-save-strategy"
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Strategy</span>
                </button>

                <button
                  type="button"
                  onClick={handleStep1CompileAndVerify}
                  disabled={isSubmitDisabled}
                  data-testid="cb-validate-strategy"
                  className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-mono font-extrabold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Validate Strategy</span>
                </button>
              </div>
            </div>

            {builderNotice && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs font-mono flex items-center justify-between gap-2 ${
                  builderNotice.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
                    : builderNotice.type === 'warning'
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                    : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200'
                }`}
              >
                <span>{builderNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setBuilderNotice(null)}
                  className="text-[11px] opacity-80 hover:opacity-100 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* 9-Column Condition Builder Table */}
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60">
              <table className="w-full text-left text-xs font-mono border-collapse table-fixed min-w-[960px]">
                <thead className="sticky top-0 z-20 bg-slate-950 text-slate-400 border-b border-slate-800 text-[10px] uppercase tracking-wider whitespace-nowrap">
                  <tr>
                    <th className="py-2 px-1.5 text-center w-[36px]">On</th>
                    <th className="py-2 px-1.5 w-[74px]">Apply</th>
                    <th className="py-2 px-2 w-[235px]">Indicator (39 Metrics)</th>
                    <th className="py-2 px-1 w-[74px]">CE Op</th>
                    <th className="py-2 px-1.5 w-[108px]">CE Thresh</th>
                    <th className="py-2 px-1 w-[74px]">PE Op</th>
                    <th className="py-2 px-1.5 w-[108px]">PE Thresh</th>
                    <th className="py-2 px-2 w-[178px]">Live Value &amp; Status</th>
                    <th className="py-2 px-1.5 text-center w-[70px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {conditionRows.map((row) => {
                    const meta = STRATEGY_CONDITION_METADATA_MAP.get(row.indicator);
                    const isBool = meta?.valueType === 'boolean';
                    const ceActive = row.applyAs === 'CE' || row.applyAs === 'BOTH';
                    const peActive = row.applyAs === 'PE' || row.applyAs === 'BOTH';
                    const liveEval = evaluateBuilderRowLive(row, liveTelemetrySnapshot, isStreamStale);
                    const isDropdownOpen = openDropdownRowId === row.id;
                    const isInfoExpanded = expandedInfoRowId === row.id;
                    const groupedCatalog = isDropdownOpen ? groupConditionCatalogByCategory(indicatorSearchQuery) : [];

                    return (
                      <React.Fragment key={row.id}>
                        <tr
                          className={`transition-colors ${
                            row.enabled
                              ? 'bg-slate-900/80 hover:bg-slate-900'
                              : 'bg-slate-950/70 opacity-60'
                          }`}
                        >
                          {/* 1. Enabled Checkbox */}
                          <td className="py-2 px-1.5 text-center align-top pt-3">
                            <input
                              type="checkbox"
                              aria-label={`Enable ${meta?.label || row.indicator}`}
                              checked={row.enabled}
                              onChange={(e) => handleUpdateConditionRow(row.id, { enabled: e.target.checked })}
                              className="accent-emerald-500 cursor-pointer w-4 h-4"
                            />
                          </td>

                          {/* 2. Apply As (CE / PE / BOTH) */}
                          <td className="py-2 px-1.5 align-top">
                            <select
                              aria-label="Apply As Side"
                              value={row.applyAs}
                              onChange={(e) =>
                                handleUpdateConditionRow(row.id, {
                                  applyAs: e.target.value as 'CE' | 'PE' | 'BOTH',
                                })
                              }
                              className="w-full px-1.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-amber-300 outline-none cursor-pointer"
                            >
                              <option value="BOTH">BOTH</option>
                              <option value="CE">CE</option>
                              <option value="PE">PE</option>
                            </select>
                          </td>

                          {/* 3. Searchable Grouped Indicator Dropdown + Formula Info Toggle */}
                          <td className="py-2 px-2 align-top relative">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenDropdownRowId(isDropdownOpen ? null : row.id);
                                  setIndicatorSearchQuery('');
                                }}
                                data-testid={`cb-indicator-btn-${row.id}`}
                                className="flex-1 min-w-0 px-2 py-1.5 bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-lg text-left text-xs text-white flex items-center justify-between gap-1.5 cursor-pointer"
                              >
                                <span className="truncate font-semibold">{meta?.label || row.indicator}</span>
                                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              </button>
                              <button
                                type="button"
                                aria-label="Toggle indicator formula info"
                                onClick={() => setExpandedInfoRowId(isInfoExpanded ? null : row.id)}
                                className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
                                  isInfoExpanded
                                    ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-cyan-300'
                                }`}
                                title="View formula, unit, lookback & timeframe"
                              >
                                <Info className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {meta && (
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                                {meta.category} &bull; {meta.unit} &bull; {meta.timeframe}
                              </div>
                            )}

                            {isDropdownOpen && (
                              <div className="absolute left-2 top-11 z-40 w-[330px] max-w-[85vw] bg-slate-950 border border-slate-700 rounded-xl shadow-2xl p-2 space-y-2">
                                <div className="flex items-center gap-1.5 px-2 py-1.5 bg-slate-900 border border-slate-800 rounded-lg">
                                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <input
                                    type="text"
                                    autoFocus
                                    value={indicatorSearchQuery}
                                    onChange={(e) => setIndicatorSearchQuery(e.target.value)}
                                    placeholder="Search 39 metrics (burst, ema, spread, vix)..."
                                    className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 outline-none"
                                  />
                                </div>
                                <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                                  {groupedCatalog.length === 0 ? (
                                    <p className="text-[11px] text-slate-400 px-2 py-2">No matching indicators.</p>
                                  ) : (
                                    groupedCatalog.map((group) => (
                                      <div key={group.category} className="space-y-1">
                                        <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-300 bg-slate-900/90 rounded">
                                          {group.category} ({group.items.length})
                                        </div>
                                        {group.items.map((item) => (
                                          <button
                                            key={item.value}
                                            type="button"
                                            onClick={() => {
                                              handleUpdateConditionRow(row.id, { indicator: item.value });
                                              setOpenDropdownRowId(null);
                                              setIndicatorSearchQuery('');
                                            }}
                                            className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] transition-colors cursor-pointer ${
                                              row.indicator === item.value
                                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                                : 'text-slate-200 hover:bg-slate-800'
                                            }`}
                                          >
                                            <div className="font-bold">{item.label}</div>
                                            <div className="text-[10px] text-slate-400 truncate">
                                              {item.formula} &bull; {item.lookback}
                                            </div>
                                          </button>
                                        ))}
                                      </div>
                                    ))
                                  )}
                                </div>
                              </div>
                            )}
                          </td>

                          {/* 4. CE Operator */}
                          <td className="py-2 px-1 align-top">
                            <select
                              aria-label="CE Operator"
                              disabled={!ceActive}
                              value={row.ceOperator}
                              onChange={(e) =>
                                handleUpdateConditionRow(row.id, {
                                  ceOperator: e.target.value as ConditionOperator,
                                })
                              }
                              className="w-full px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-emerald-300 outline-none cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              {(isBool ? STANDARD_CONDITION_OPERATORS.filter((o) => o.value === '==' || o.value === '!=') : STANDARD_CONDITION_OPERATORS).map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* 5. CE Threshold */}
                          <td className="py-2 px-1.5 align-top tabular-nums">
                            {!ceActive ? (
                              <span className="text-[11px] text-slate-500 inline-block py-1.5">—</span>
                            ) : isBool ? (
                              <select
                                aria-label="CE Boolean Value"
                                value={row.ceValue}
                                onChange={(e) => handleUpdateConditionRow(row.id, { ceValue: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                              >
                                <option value={0}>0 (False)</option>
                                <option value={1}>1 (True)</option>
                              </select>
                            ) : row.ceOperator === 'BETWEEN' ? (
                              <div className="flex items-center gap-1">
                                <input
                                  aria-label="CE Minimum Value"
                                  type="number"
                                  step="0.05"
                                  value={row.ceValue}
                                  onChange={(e) => handleUpdateConditionRow(row.id, { ceValue: Number(e.target.value) })}
                                  className="w-1/2 min-w-0 px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                                />
                                <input
                                  aria-label="CE Maximum Value"
                                  type="number"
                                  step="0.05"
                                  value={row.ceValueMax ?? row.ceValue}
                                  onChange={(e) => handleUpdateConditionRow(row.id, { ceValueMax: Number(e.target.value) })}
                                  className="w-1/2 min-w-0 px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                                />
                              </div>
                            ) : (
                              <input
                                aria-label="CE Threshold Value"
                                type="number"
                                step="0.05"
                                value={row.ceValue}
                                onChange={(e) => handleUpdateConditionRow(row.id, { ceValue: Number(e.target.value) })}
                                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                              />
                            )}
                          </td>

                          {/* 6. PE Operator */}
                          <td className="py-2 px-1 align-top">
                            <select
                              aria-label="PE Operator"
                              disabled={!peActive}
                              value={row.peOperator}
                              onChange={(e) =>
                                handleUpdateConditionRow(row.id, {
                                  peOperator: e.target.value as ConditionOperator,
                                })
                              }
                              className="w-full px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-rose-300 outline-none cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              {(isBool ? STANDARD_CONDITION_OPERATORS.filter((o) => o.value === '==' || o.value === '!=') : STANDARD_CONDITION_OPERATORS).map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>
                          </td>

                          {/* 7. PE Threshold */}
                          <td className="py-2 px-1.5 align-top tabular-nums">
                            {!peActive ? (
                              <span className="text-[11px] text-slate-500 inline-block py-1.5">—</span>
                            ) : isBool ? (
                              <select
                                aria-label="PE Boolean Value"
                                value={row.peValue}
                                onChange={(e) => handleUpdateConditionRow(row.id, { peValue: Number(e.target.value) })}
                                className="w-full px-1.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                              >
                                <option value={0}>0 (False)</option>
                                <option value={1}>1 (True)</option>
                              </select>
                            ) : row.peOperator === 'BETWEEN' ? (
                              <div className="flex items-center gap-1">
                                <input
                                  aria-label="PE Minimum Value"
                                  type="number"
                                  step="0.05"
                                  value={row.peValue}
                                  onChange={(e) => handleUpdateConditionRow(row.id, { peValue: Number(e.target.value) })}
                                  className="w-1/2 min-w-0 px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                                />
                                <input
                                  aria-label="PE Maximum Value"
                                  type="number"
                                  step="0.05"
                                  value={row.peValueMax ?? row.peValue}
                                  onChange={(e) => handleUpdateConditionRow(row.id, { peValueMax: Number(e.target.value) })}
                                  className="w-1/2 min-w-0 px-1 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                                />
                              </div>
                            ) : (
                              <input
                                aria-label="PE Threshold Value"
                                type="number"
                                step="0.05"
                                value={row.peValue}
                                onChange={(e) => handleUpdateConditionRow(row.id, { peValue: Number(e.target.value) })}
                                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none"
                              />
                            )}
                          </td>

                          {/* 8. Live Value & Status */}
                          <td className="py-2 px-2 align-top tabular-nums">
                            <div className="flex flex-col gap-1">
                              {ceActive && (
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] text-slate-300 truncate max-w-[88px]" title={liveEval.ceActual}>
                                    CE: {liveEval.ceActual}
                                  </span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded-md border font-bold whitespace-nowrap shrink-0 ${STATUS_BADGE_CLASS[liveEval.ceStatus]}`}
                                  >
                                    {liveEval.ceStatus.replace('_', ' ')}
                                  </span>
                                </div>
                              )}
                              {peActive && (
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[10px] text-slate-300 truncate max-w-[88px]" title={liveEval.peActual}>
                                    PE: {liveEval.peActual}
                                  </span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.5 rounded-md border font-bold whitespace-nowrap shrink-0 ${STATUS_BADGE_CLASS[liveEval.peStatus]}`}
                                  >
                                    {liveEval.peStatus.replace('_', ' ')}
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 9. Actions (Duplicate + Remove) */}
                          <td className="py-2 px-1.5 align-top">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                aria-label="Duplicate Condition"
                                onClick={() => handleDuplicateConditionRow(row)}
                                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer"
                                title="Duplicate row"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Remove Condition"
                                onClick={() => handleRemoveConditionRow(row.id)}
                                className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 cursor-pointer"
                                title="Remove row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isInfoExpanded && meta && (
                          <tr className="bg-slate-950/90 border-t border-slate-800/60">
                            <td colSpan={9} className="px-4 py-2 text-[11px] text-slate-300">
                              <div className="flex flex-wrap items-center gap-4">
                                <span><strong className="text-cyan-300">Formula:</strong> {meta.formula}</span>
                                <span><strong className="text-amber-300">Unit:</strong> {meta.unit}</span>
                                <span><strong className="text-emerald-300">Lookback:</strong> {meta.lookback}</span>
                                <span><strong className="text-purple-300">Timeframe:</strong> {meta.timeframe}</span>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>

              {conditionRows.length === 0 && (
                <p className="text-xs font-mono text-rose-300 p-4 text-center">
                  Add at least one entry condition rule or load a preset before validating.
                </p>
              )}
            </div>
          </div>
        )}

        {/* MODE 2: STRATEGY CODE PASTE OR FILE UPLOAD */}
        {inputMode === 'code' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".py,.pine,.mq5,.txt,.js,.ts,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-cyan-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Strategy File (.py / .pine / .mq5 / .txt)</span>
                </button>
                {uploadedFileName && (
                  <span className="text-[11px] font-mono text-emerald-300">
                    Loaded: {uploadedFileName}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUserCode(SAMPLE_CODE_TEMPLATE);
                    setUploadedFileName(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-[11px] font-mono text-slate-300 cursor-pointer"
                >
                  Insert Example Code
                </button>
                {userCode && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserCode('');
                      setUploadedFileName(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-rose-500/40 text-[11px] font-mono text-rose-300 cursor-pointer"
                  >
                    Clear Code
                  </button>
                )}
              </div>
            </div>

            <textarea
              rows={9}
              value={userCode}
              onChange={(e) => setUserCode(e.target.value)}
              placeholder="Paste your Python, PineScript, MQL5, or rule snippet here (zero predefined presets injected)..."
              className="w-full p-4 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-600 outline-none leading-relaxed"
            />
          </div>
        )}

        {/* MODE 3: NATURAL LANGUAGE PROMPT (WITH OPTIONAL TOGGLEABLE PRESETS - POINT 5) */}
        {inputMode === 'prompt' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="text-slate-300 font-bold">Quick Prompt Presets (Optional):</span>
                <span className="text-[11px] text-slate-400">
                  {selectedPresetLabel ? `Selected: ${selectedPresetLabel}` : 'Unselected - Pure Custom Input Active'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {selectedPresetLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPresetLabel(null);
                      setUserPrompt('');
                      setStrategyTitleInput('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-mono cursor-pointer"
                  >
                    Unselect Preset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowQuickPresets((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-[11px] font-mono flex items-center gap-1 cursor-pointer"
                >
                  {showQuickPresets ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showQuickPresets ? 'Hide Presets' : 'Show Presets'}</span>
                </button>
              </div>
            </div>

            {showQuickPresets && (
              <div className="flex flex-wrap gap-2">
                {PRESET_INDIAN_PROMPTS.map((p) => {
                  const isActive = selectedPresetLabel === p.label;
                  return (
                    <button
                      type="button"
                      key={p.label}
                      onClick={() => handleTogglePreset(p)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-orange-500/20 text-orange-300 border-orange-500/40 font-bold'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {isActive ? 'Selected: ' : ''}
                      {p.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-mono text-slate-300 flex items-center justify-between">
                <span>Your Pure Custom Strategy Concept &amp; Quantitative Rules</span>
                {userPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      setUserPrompt('');
                      setSelectedPresetLabel(null);
                    }}
                    className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                  >
                    Clear Text
                  </button>
                )}
              </label>
              <textarea
                rows={4}
                value={userPrompt}
                onChange={(e) => {
                  setUserPrompt(e.target.value);
                  if (selectedPresetLabel) setSelectedPresetLabel(null);
                }}
                placeholder="Write your own exact entry/exit logic (e.g. For TRENT, buy when RSI < 36 and Price > VWAP and Volume > 1.8x. Target 15 pts, SL 5 pts, trailing 4 pts)..."
                className="w-full p-4 bg-slate-950 border border-slate-800 focus:border-orange-500 rounded-xl text-xs font-mono text-slate-100 placeholder:text-slate-600 outline-none leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* Step 1 Primary CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span>Step 1 compiles your exact logic, blocks unsafe SL/contradictions, and runs empirical simulation</span>
          </span>

          <button
            type="button"
            onClick={handleStep1CompileAndVerify}
            disabled={isSubmitDisabled}
            className="px-6 py-3 rounded-xl font-bold text-xs bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            {isGenerating ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-slate-950 border-t-transparent animate-spin" />
                <span>Compiling &amp; Verifying Safety...</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 text-slate-950" />
                <span>Step 1: Compile, Safety-Verify &amp; Optimize Strategy</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* VERIFIED OUTPUT + SAFETY REPORT + STEP 2 DEPLOYMENT */}
      {generatedStrategy && (
        <div
          className={`bg-slate-900/90 border rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 relative overflow-hidden ${
            isSafeToTrade ? 'border-emerald-500/40' : 'border-rose-500/60'
          }`}
        >
          {/* Header & Step 2 CTA */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {isSafeToTrade ? (
                  <span className="text-xs px-2.5 py-0.5 rounded-md font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>
                      {generatedStrategy.safetyReport?.riskRating === 'CAUTION'
                        ? 'Step 1 Verified (Caution)'
                        : 'Step 1 Verified Safe to Trade'}
                    </span>
                  </span>
                ) : (
                  <span className="text-xs px-2.5 py-0.5 rounded-md font-mono bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>BLOCKED BY SAFETY GATE</span>
                  </span>
                )}
                <span className="text-xs font-mono text-slate-400">
                  Engine: {generatedStrategy.modelUsed}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                {generatedStrategy.name}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                {generatedStrategy.description}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              {onSaveToCloud && (
                <button
                  type="button"
                  onClick={handleSaveStrategyCloud}
                  disabled={!isSafeToTrade || savingToCloud}
                  className="px-4 py-3.5 rounded-xl font-bold text-xs bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {savingToCloud ? (
                    <div className="w-4 h-4 rounded-full border-2 border-amber-300 border-t-transparent animate-spin" />
                  ) : (
                    <Database className="w-4 h-4 text-amber-300" />
                  )}
                  <span>{savingToCloud ? 'Saving...' : 'Save to Firestore'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleStep2DeployAndTrade}
                disabled={!isSafeToTrade}
                className="px-5 py-3.5 rounded-xl font-extrabold text-xs bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 hover:from-emerald-400 hover:to-cyan-300 text-slate-950 shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSafeToTrade ? <Zap className="w-4 h-4 text-slate-950" /> : <Lock className="w-4 h-4 text-slate-950" />}
                <span>Step 2: Deploy to Bot &amp; Trade</span>
                <ArrowRight className="w-4 h-4 text-slate-950" />
              </button>
            </div>
          </div>

          {cloudNotice && (
            <div
              className={`p-3 rounded-xl border text-xs font-mono ${
                cloudNotice.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : cloudNotice.type === 'warning'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              }`}
            >
              {cloudNotice.text}
            </div>
          )}

          {deploymentNotice && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-mono text-rose-200">
              {deploymentNotice}
            </div>
          )}

          {/* Google Search Grounding Citations & Market Regime Brief */}
          {(generatedStrategy.groundingStatus === 'LIVE_GOOGLE_SEARCH' ||
            generatedStrategy.groundingError ||
            (generatedStrategy.groundingSources && generatedStrategy.groundingSources.length > 0)) && (
            <div
              className={`p-4 rounded-xl border space-y-2.5 text-xs font-mono ${
                generatedStrategy.groundingStatus === 'LIVE_GOOGLE_SEARCH'
                  ? 'bg-cyan-950/30 border-cyan-500/35 text-cyan-100'
                  : 'bg-amber-950/30 border-amber-500/35 text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <Globe className="w-4 h-4 text-cyan-400" />
                  <span>
                    {generatedStrategy.groundingStatus === 'LIVE_GOOGLE_SEARCH'
                      ? 'Live Google Search Grounding Active (Gemini 4 Hydrogen)'
                      : 'Google Search Grounding Status Notice'}
                  </span>
                </div>
                {generatedStrategy.groundingSources && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-cyan-300">
                    {generatedStrategy.groundingSources.length} Web Citations
                  </span>
                )}
              </div>

              {generatedStrategy.groundingError && (
                <p className="text-[11px] leading-relaxed text-amber-200">{generatedStrategy.groundingError}</p>
              )}

              {generatedStrategy.marketBrief && (
                <p className="text-[11px] leading-relaxed text-slate-200 bg-slate-950/70 p-3 rounded-lg border border-slate-800">
                  {generatedStrategy.marketBrief}
                </p>
              )}

              {generatedStrategy.webSearchQueries && generatedStrategy.webSearchQueries.length > 0 && (
                <div className="text-[11px] text-slate-400">
                  Search Queries: {generatedStrategy.webSearchQueries.join(' | ')}
                </div>
              )}

              {generatedStrategy.groundingSources && generatedStrategy.groundingSources.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {generatedStrategy.groundingSources.map((src, idx) => (
                    <a
                      key={`${src.url}-${idx}`}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-cyan-500/30 text-[11px] text-cyan-300 transition-colors"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Safety Blockers & Warnings Banner (Point 4) */}
          {generatedStrategy.safetyReport && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {generatedStrategy.safetyReport.blockers.length > 0 && (
                <div className="md:col-span-2 p-4 rounded-xl bg-rose-500/10 border border-rose-500/40 space-y-2">
                  <div className="text-xs font-mono font-bold text-rose-300 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Capital Protection Blockers - Step 2 Trading Disabled Until Fixed:</span>
                  </div>
                  <ul className="space-y-1 text-xs font-mono text-rose-200 list-disc pl-5">
                    {generatedStrategy.safetyReport.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {generatedStrategy.safetyReport.warnings.length > 0 && (
                <div className="md:col-span-2 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                  <div className="text-xs font-mono font-bold text-amber-300 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Risk Warnings</span>
                  </div>
                  <ul className="space-y-1 text-xs font-mono text-amber-200 list-disc pl-5">
                    {generatedStrategy.safetyReport.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Metrics Grid (Real Empirical Results) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono text-slate-400 block">Simulated Win Rate</span>
              <span className="text-lg font-bold font-mono text-emerald-400">
                {generatedStrategy.metrics.winRate}%
              </span>
            </div>

            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono text-slate-400 block">Profit Factor</span>
              <span className="text-lg font-bold font-mono text-cyan-400">
                {generatedStrategy.metrics.profitFactor}
              </span>
            </div>

            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono text-slate-400 block">Sharpe Ratio</span>
              <span className="text-lg font-bold font-mono text-amber-300">
                {generatedStrategy.metrics.sharpeRatio}
              </span>
            </div>

            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800">
              <span className="text-[10px] font-mono text-slate-400 block">Max Drawdown</span>
              <span className="text-lg font-bold font-mono text-rose-400">
                {generatedStrategy.metrics.maxDrawdown}%
              </span>
            </div>
          </div>

          {/* Rules & Safety Checks */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-xs font-mono font-bold text-orange-400 uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Compiled Entry &amp; Exit Conditions</span>
              </h4>
              <div className="space-y-2 text-xs text-slate-300 font-mono">
                {generatedStrategy.rules.entry.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="text-emerald-400 font-bold">[IN]</span>
                    <span>{r}</span>
                  </div>
                ))}
                {generatedStrategy.rules.exit.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="text-amber-400 font-bold">[OUT]</span>
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5" />
                <span>Verified Safety Guards &amp; Optimization</span>
              </h4>
              <div className="space-y-2 text-xs text-slate-300 font-mono">
                {generatedStrategy.rules.filters.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className={`font-bold ${isSafeToTrade ? 'text-cyan-400' : 'text-rose-400'}`}>
                      {isSafeToTrade ? '[SAFE]' : '[BLOCKED]'}
                    </span>
                    <span>{r}</span>
                  </div>
                ))}
                {generatedStrategy.rules.rebalancing.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <span className="text-purple-400 font-bold">→</span>
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Empirical Verification Trace */}
          {generatedStrategy.simulationTrace && generatedStrategy.simulationTrace.length > 0 && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-mono font-bold text-emerald-300 uppercase tracking-wider">
                Empirical Verification Trace ({generatedStrategy.metrics.totalTrades ?? generatedStrategy.simulationTrace.length} Triggered Trades)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px] font-mono">
                {generatedStrategy.simulationTrace.slice(0, 6).map((t) => (
                  <div
                    key={t.tradeNo}
                    className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="truncate">
                      <span className={t.side === 'CE' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        #{t.tradeNo} BUY_{t.side}
                      </span>{' '}
                      <span className="text-slate-400 truncate">{t.triggerReason}</span>
                    </div>
                    <span className={t.pnlPts >= 0 ? 'text-emerald-400 font-bold shrink-0' : 'text-rose-400 font-bold shrink-0'}>
                      {t.pnlPts >= 0 ? '+' : ''}
                      {t.pnlPts} pts ({t.outcome})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tick-by-Tick Replay Report (Net P&L after Charges & Filter Rejections - Backtest/Paper Only) */}
          {replayPreview && (
            <div className="bg-slate-950/90 border border-cyan-500/30 rounded-xl p-4 space-y-3 text-xs font-mono">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-cyan-300 uppercase tracking-wider">
                  Causal 1s Tick Replay Report ({replayPreview.executionMode} Simulation - {replayPreview.totalTicksProcessed} ticks)
                </span>
                <span className="text-[11px] text-slate-400">
                  Backtest/Paper output only - charges &amp; slippage deducted
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Replay Trades</span>
                  <span className="font-bold text-white">{replayPreview.totalTrades} ({replayPreview.winRate}% win)</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Gross P&amp;L</span>
                  <span className="font-bold text-emerald-300">₹{replayPreview.grossPnlInr}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Round-Trip Charges</span>
                  <span className="font-bold text-amber-300">-₹{replayPreview.totalChargesInr}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Net P&amp;L (Paper)</span>
                  <span className={`font-bold ${replayPreview.netPnlInr >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    ₹{replayPreview.netPnlInr}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-[10px] text-slate-400 block">Exit Breakdown</span>
                  <span className="text-[11px] text-slate-200">
                    TP:{replayPreview.exitReasons.TP} TR:{replayPreview.exitReasons.TRAIL} SL:{replayPreview.exitReasons.SL} ST:{replayPreview.exitReasons.STAGNATION}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Executable Code Block */}
          <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border-b border-slate-800 text-xs font-mono">
              <div className="flex items-center gap-2 text-slate-300">
                <FileCode className="w-4 h-4 text-orange-400" />
                <span>Compiled Executable Logic ({isAllMarketsTarget(generatedStrategy.symbol) ? 'All Markets - Universal' : generatedStrategy.symbol})</span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Copied!' : 'Copy Code'}</span>
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-amber-200/90 overflow-x-auto leading-relaxed max-h-60 scrollbar-thin">
              {generatedStrategy.codeSnippet}
            </pre>
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-[11px] font-mono text-slate-400">
              Strategy ID: <span className="text-slate-300">{generatedStrategy.id}</span>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {onSendToRebalancer && (
                <button
                  type="button"
                  disabled={!isSafeToTrade}
                  onClick={() => onSendToRebalancer(buildPresetFromOutput(generatedStrategy))}
                  className="px-3.5 py-2 rounded-xl text-xs font-mono font-bold bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 transition-all cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  <span>Send to Swarm Rebalancer</span>
                </button>
              )}

              <button
                type="button"
                disabled={!isSafeToTrade}
                onClick={handleSendToSimulator}
                className="px-4 py-2 rounded-xl text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 transition-all cursor-pointer flex items-center gap-1.5 shadow-md disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400" />
                <span>Test in Simulator</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
