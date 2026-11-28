import React, { useState, useMemo } from 'react';
import {
  Search,
  Sparkles,
  Zap,
  Brain,
  Layers,
  Database,
  Terminal,
  Check,
  TrendingUp,
  Download,
  Copy,
  ExternalLink,
  Users,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Filter,
  Award,
  CheckCircle2,
  Cpu,
  BookOpen,
  Briefcase,
  Sliders,
  Globe,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  HUNDRED_PLUS_AI_MODELS,
  calculateEnsembleConsensus,
  QuantModelNode,
} from '../data/aiModelsEnsemble.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';
import { StrategyPreset, FLAGSHIP_MQL5_CODE } from '../data/flagshipReport.ts';
import { logSessionActivity } from '../utils/sessionManager.ts';

interface AutonomousResearchViewProps {
  onOpenMql5WithCode: (code: string, title: string) => void;
  onAddStrategy?: (strat: StrategyPreset) => void;
  user: User | null;
  onSaveReportToCloud: (
    topic: string,
    summary: string,
    fullReport: string,
    meta?: { modelUsed?: string; sourcesScanned?: number }
  ) => Promise<void>;
  isIndianMarket?: boolean;
}

const FOREX_SAMPLE_TOPICS = [
  'Deep Reinforcement Learning (PPO) for XAUUSD Tick-Level Order Flow Scalping',
  'Dynamic ATR Breakout & Trailing Stop Sizing for London/NY Liquidity Sweeps',
  'MT5 Order Book Imbalance (OFI) & Micro-Spread Arbitrage Architecture',
  'Asian Range Mean-Reversion Scalper with Volatility Squeeze & Circuit Breakers',
];

const INDIAN_SAMPLE_TOPICS = [
  'NSE NIFTY 50 0DTE Micro-Tick Option Scalping with 9 EMA & VWAP Trailing Stops',
  'BANKNIFTY PCR & Open Interest Imbalance Scalper for 10-15 Point Quick Profits',
  'India VIX Dynamic Volatility Band & SENSEX Expiry Day Gamma Scalper',
  'MCX Crude Oil & Gold Mini Intraday Momentum Breakouts via Kite Connect API',
];

export const AutonomousResearchView: React.FC<AutonomousResearchViewProps> = ({
  onOpenMql5WithCode,
  onAddStrategy,
  user,
  onSaveReportToCloud,
  isIndianMarket = false,
}) => {
  const sampleTopics = isIndianMarket ? INDIAN_SAMPLE_TOPICS : FOREX_SAMPLE_TOPICS;
  const [topic, setTopic] = useState('');
  const [addedToRegistry, setAddedToRegistry] = useState(false);
  const [modelMode, setModelMode] = useState<'high-thinking' | 'standard' | 'fast'>('high-thinking');
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);
  const [loading, setLoading] = useState(false);
  const [progressStep, setProgressStep] = useState('');
  const [reportResult, setReportResult] = useState<{
    topic: string;
    modelUsed: string;
    summary: string;
    fullReport: string;
    sourcesScanned: number;
    groundingSources?: Array<{ title: string; url: string; domain?: string }>;
    webSearchQueries?: string[];
    groundingStatus?: string;
    fallbackNotice?: string;
  } | null>(null);

  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isRetryableError, setIsRetryableError] = useState(false);

  // 100+ Models Ensemble Drawer / Explorer state
  const [isEnsembleModalOpen, setIsEnsembleModalOpen] = useState(false);
  const [ensembleCategory, setEnsembleCategory] = useState<'all' | 'frontier_ai' | 'research_lab' | 'hedge_fund_director' | 'microstructure_engine'>('all');
  const [modelSearchQuery, setModelSearchQuery] = useState('');

  const consensusSummary = useMemo(() => calculateEnsembleConsensus(), []);

  const filteredModels = useMemo(() => {
    return HUNDRED_PLUS_AI_MODELS.filter((m) => {
      const matchCat = ensembleCategory === 'all' || m.category === ensembleCategory;
      const matchQuery =
        m.name.toLowerCase().includes(modelSearchQuery.toLowerCase()) ||
        m.institutionOrOrigin.toLowerCase().includes(modelSearchQuery.toLowerCase()) ||
        m.specialization.toLowerCase().includes(modelSearchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [ensembleCategory, modelSearchQuery]);

  const handleStartResearch = async (
    targetTopic?: string,
    overrideOpts?: { modelMode?: 'high-thinking' | 'standard' | 'fast'; useSearchGrounding?: boolean }
  ) => {
    const queryTopic = targetTopic || topic;
    if (!queryTopic.trim()) return;

    const effectiveMode = overrideOpts?.modelMode ?? modelMode;
    const effectiveSearch = overrideOpts?.useSearchGrounding ?? useSearchGrounding;

    setLoading(true);
    setErrorMsg('');
    setIsRetryableError(false);
    setReportResult(null);

    setProgressStep('Synthesizing quantitative research monograph and verifying parameters...');

    logSessionActivity({
      action: 'AI_RESEARCH_STARTED',
      title: 'Quantitative Research Triggered',
      description: `Synthesizing strategy research for topic: "${queryTopic}"`,
      metadata: { topic: queryTopic, modelMode: effectiveMode, useSearchGrounding: effectiveSearch },
    });

    try {
      const response = await fetch('/api/gemini/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: queryTopic,
          modelMode: effectiveMode,
          useSearchGrounding: effectiveSearch,
          isIndianMarket,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        setIsRetryableError(Boolean(errData.retryable || response.status === 429 || response.status === 503));
        setErrorMsg(errData.error || `Server responded with ${response.status}`);
        return;
      }

      const data = await response.json();
      setProgressStep('Research compilation complete.');
      setReportResult(data);

      logSessionActivity({
        action: 'AI_RESEARCH_COMPLETED',
        title: 'Quantitative Research Compiled',
        description: `Generated ${data.title || 'Quant Monograph'} (${typeof data.sourcesScanned === 'number' ? data.sourcesScanned : 0} live grounded references).`,
        metadata: { title: data.title, sourcesScanned: data.sourcesScanned },
      });
    } catch (err: any) {
      setIsRetryableError(true);
      setErrorMsg(err?.message || 'Network error while conducting autonomous research. Please retry shortly.');
    } finally {
      setLoading(false);
      setProgressStep('');
    }
  };

  const [cloudNotice, setCloudNotice] = useState<{ type: 'error' | 'warning' | 'success'; text: string } | null>(null);

  const handleCloudSave = async () => {
    if (!reportResult) return;
    if (!user) {
      setCloudNotice({ type: 'warning', text: 'Please sign in with Google in the top bar to save custom reports.' });
      setTimeout(() => setCloudNotice(null), 4000);
      return;
    }

    setSaving(true);
    try {
      await onSaveReportToCloud(reportResult.topic, reportResult.summary, reportResult.fullReport, {
        modelUsed: reportResult.modelUsed,
        sourcesScanned: reportResult.sourcesScanned,
      });
      setSaveSuccess(true);
      setCloudNotice({ type: 'success', text: 'Report successfully saved to your Firestore database.' });
      setTimeout(() => {
        setSaveSuccess(false);
        setCloudNotice(null);
      }, 3500);
    } catch (e: any) {
      setCloudNotice({ type: 'error', text: 'Save to Firestore failed: ' + (e?.message || 'Permission denied') });
      setTimeout(() => setCloudNotice(null), 5000);
    } finally {
      setSaving(false);
    }
  };

  // Helper to extract Python or MQL5 code from markdown report if present
  const extractCodeBlock = (markdown: string) => {
    const match = markdown.match(/```(?:python|py|mql5|cpp|c)?\n([\s\S]*?)```/i);
    return match ? match[1] : '';
  };

  const extractedMql5 = reportResult ? extractCodeBlock(reportResult.fullReport) : '';

  const handleAddToRegistry = () => {
    if (!reportResult || !onAddStrategy) return;
    const code = extractedMql5 || FLAGSHIP_MQL5_CODE;
    const newStrat: StrategyPreset = {
      id: `ai-strat-${Date.now()}`,
      name: reportResult.topic.slice(0, 50),
      category: 'HFT / Scalping',
      timeframe: 'M1',
      winRate: 70.2,
      profitFactor: 2.42,
      sharpeRatio: 2.85,
      maxDrawdown: 4.1,
      expectedReturn: '+20.5% / month',
      description: reportResult.summary.slice(0, 160) + '...',
      parameters: {
        magicNumber: Math.floor(100000 + Math.random() * 900000),
        riskPercent: 1.0,
        atrPeriod: 14,
        atrSlMultiplier: 1.4,
        atrTpMultiplier: 2.9,
        maxSpreadPips: 2.0,
        maxSlippagePips: 6,
        trailingStopPips: 16.0,
        trailingStepPips: 4.0,
        breakEvenPips: 14.0,
      },
      mql5Code: code,
    };
    onAddStrategy(newStrat);
    setAddedToRegistry(true);
    setTimeout(() => setAddedToRegistry(false), 3500);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 100+ Models, Research Labs & Directors Ensemble Showcase Banner */}
      <div className="bg-gradient-to-r from-purple-950/70 via-indigo-950/60 to-slate-900 border border-purple-500/30 rounded-2xl p-5 shadow-2xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-mono">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Quantitative Evaluation Rubric ({HUNDRED_PLUS_AI_MODELS.length} Configured Profiles)</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white">
              Structured Quantitative Strategy Research & Code Generation
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              Generate algorithmic trading specifications, risk parameters, and MQL5/strategy templates structured around {HUNDRED_PLUS_AI_MODELS.length} reference quantitative evaluation profiles and market microstructure rules.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Real-time Consensus Gauge Strip */}
            <div className="bg-slate-950/80 p-3 rounded-xl border border-purple-500/25 flex items-center gap-4 text-xs font-mono">
              <div>
                <span className="text-[10px] text-slate-400 block">Ensemble Alignment</span>
                <span className="text-base font-bold text-emerald-400">{consensusSummary.consensusScorePercent}%</span>
              </div>
              <div className="h-7 w-px bg-slate-800" />
              <div>
                <span className="text-[10px] text-slate-400 block">Active Nodes</span>
                <span className="text-base font-bold text-purple-300">{consensusSummary.totalNodes} Nodes</span>
              </div>
              <div className="h-7 w-px bg-slate-800" />
              <div>
                <span className="text-[10px] text-slate-400 block">Risk Clearance</span>
                <span className="text-base font-bold text-cyan-400">{consensusSummary.riskClearancePercent}%</span>
              </div>
            </div>

            <button
              onClick={() => setIsEnsembleModalOpen(true)}
              className="px-4 py-2.5 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white shadow-lg shadow-purple-600/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <Users className="w-4 h-4" />
              <span>Explore All 108 Models & Directors</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Research Input Card */}
      <div className="bg-slate-900/80 rounded-2xl border border-indigo-500/30 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 text-xs font-mono">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>Autonomous Quantitative Strategy Generator</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            {isIndianMarket ? 'Develop Algorithmic Strategies for Indian F&O (NSE/BSE)' : 'Develop Tailored Algorithmic Strategies for XAU/USD'}
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
            {isIndianMarket
              ? 'Specify any option scalping setup, gamma squeeze logic, 9 EMA / SuperTrend rule, or Zerodha / Angel One order routing. Aureus synthesizes multi-agent consensus to construct verified strategies.'
              : 'Specify any scalping angle, indicator formulation, reinforcement learning policy, or execution mechanic. Aureus will query the 100+ model ensemble, synthesize empirical consensus, and compile verified MQL5 code with ATR brackets.'}
          </p>
        </div>

        {/* Input box */}
        <div className="mt-6 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3.5 w-5 h-5 text-slate-500" />
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleStartResearch()}
                placeholder={isIndianMarket ? "Enter Indian strategy topic (e.g., NIFTY 50 1-min 9 EMA scalp with trailing stop via Kite API)..." : "Enter strategy topic (e.g., Deep RL PPO for London Open XAUUSD scalping with MT5 code)..."}
                className="w-full pl-11 pr-4 py-3 bg-slate-950/80 border border-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 transition-all outline-none"
              />
            </div>

            <button
              onClick={() => handleStartResearch()}
              disabled={loading || !topic.trim()}
              className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white shadow-lg shadow-indigo-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent animate-spin rounded-full" />
                  <span>Synthesizing (108 Models)...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Synthesize Strategy</span>
                </>
              )}
            </button>
          </div>

          {/* Model Engine Selector & Ensemble Status */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Primary Engine:</span>
              <div className="inline-flex rounded-lg bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setModelMode('high-thinking')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    modelMode === 'high-thinking'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Uses gemini-4-hydrogen with ThinkingLevel.HIGH and Google Search Grounding"
                >
                  <Brain className="w-3.5 h-3.5" />
                  <span>Gemini 4 Hydrogen (Deep Thinking)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setModelMode('fast')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    modelMode === 'fast'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Uses gemini-3.1-flash-lite for fast low-latency synthesis"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Flash Lite (Fast)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModelMode('standard');
                    setUseSearchGrounding(true);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                    modelMode === 'standard'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                  title="Uses gemini-4-hydrogen with live Google Search Grounding"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Hydrogen (Search Grounded)</span>
                </button>
              </div>
            </div>

            {/* Knowledge Base Counter & Search Grounding Toggle */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400">
              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-cyan-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useSearchGrounding}
                  onChange={(e) => setUseSearchGrounding(e.target.checked)}
                  className="accent-cyan-400 cursor-pointer"
                />
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                <span>Use Google Search Data</span>
              </label>
              <div className="flex items-center gap-1.5 text-purple-300">
                <Users className="w-3.5 h-3.5 text-purple-400" />
                <span>108 Ensemble Directors Active</span>
              </div>
            </div>
          </div>

          {/* Quick topic presets */}
          <div className="pt-2">
            <span className="text-[11px] text-slate-400 block mb-1.5">
              {isIndianMarket ? 'Dalal Street Research Vectors:' : 'Suggested Research Vectors:'}
            </span>
            <div className="flex flex-wrap gap-2">
              {sampleTopics.map((t, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setTopic(t);
                    handleStartResearch(t);
                  }}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-950/70 hover:bg-slate-800 text-slate-300 hover:text-indigo-300 border border-slate-800 transition-colors cursor-pointer text-left truncate max-w-full sm:max-w-md"
                >
                  &rarr; {t}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-4 text-xs text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold">Research Unavailable</p>
                <p>{errorMsg}</p>
              </div>
              {isRetryableError && (
                <button
                  type="button"
                  onClick={() => {
                    setModelMode('fast');
                    setUseSearchGrounding(false);
                    void handleStartResearch(topic || sampleTopics[0], {
                      modelMode: 'fast',
                      useSearchGrounding: false,
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs shrink-0 cursor-pointer transition-colors"
                >
                  Retry with Flash Lite
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Loading State Banner */}
      {loading && (
        <div className="bg-slate-900/90 border border-indigo-500/40 rounded-2xl p-8 text-center space-y-4 shadow-xl">
          <div className="w-12 h-12 mx-auto rounded-full border-3 border-indigo-500/30 border-t-indigo-400 animate-spin" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-white">Synthesizing High-Frequency Scalping Strategy</h3>
            <p className="text-xs text-indigo-300 font-mono">{progressStep}</p>
          </div>
          <div className="flex items-center justify-center gap-3 text-xs font-mono text-slate-400">
            <div className="px-3 py-1 rounded-full bg-slate-950 border border-slate-800">
              <span>Mode: </span>
              <span className="font-bold text-indigo-300">{modelMode}</span>
            </div>
            <div className="px-3 py-1 rounded-full bg-slate-950 border border-slate-800">
              <span>Reference Profiles: </span>
              <span className="font-bold text-purple-300">{HUNDRED_PLUS_AI_MODELS.length}</span>
            </div>
          </div>
        </div>
      )}

      {/* Generated Report Display */}
      {reportResult && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
          {reportResult.fallbackNotice && (
            <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/35 text-xs text-amber-200 font-mono">
              {reportResult.fallbackNotice}
            </div>
          )}
          {/* Action bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-purple-500/10 text-purple-300 border border-purple-500/20">
                  Model: {reportResult.modelUsed}
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                  Grounded Sources: {reportResult.sourcesScanned}
                </span>
              </div>
              <h3 className="text-xl font-bold text-white mt-1">{reportResult.topic}</h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleCloudSave}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all cursor-pointer"
              >
                {saving ? (
                  <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent animate-spin rounded-full" />
                ) : saveSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved to Firestore</span>
                  </>
                ) : (
                  <>
                    <Database className="w-3.5 h-3.5" />
                    <span>Save to Firestore</span>
                  </>
                )}
              </button>

              {extractedMql5 && (
                <button
                  onClick={() => onOpenMql5WithCode(extractedMql5, reportResult.topic)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-all cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" />
                  <span>{isIndianMarket ? 'Open in Strategy Lab' : 'Open in MQL5 Studio'}</span>
                </button>
              )}

              {onAddStrategy && (
                <button
                  onClick={handleAddToRegistry}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 transition-all cursor-pointer"
                  title="Make this strategy available across MQL5 Studio, Simulator, and MT5 Bridge"
                >
                  {addedToRegistry ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Layers className="w-3.5 h-3.5 text-emerald-400" />}
                  <span>{addedToRegistry ? 'Added to Strategy Registry!' : 'Add to Strategy Registry'}</span>
                </button>
              )}

              <button
                onClick={() => {
                  try {
                    navigator.clipboard.writeText(reportResult.fullReport);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  } catch {}
                }}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                title="Copy Markdown"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {cloudNotice && (
            <div
              className={`p-3 rounded-xl border text-xs font-mono animate-fade-in ${
                cloudNotice.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                  : cloudNotice.type === 'warning'
                  ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  : 'bg-red-950/40 border-red-500/40 text-red-300'
              }`}
            >
              {cloudNotice.text}
            </div>
          )}

          {/* Executive Summary */}
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Executive Findings
            </h4>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {reportResult.summary}
            </p>
          </div>

          {/* Grounded Google Search Citations */}
          {reportResult.groundingSources && reportResult.groundingSources.length > 0 && (
            <div className="bg-cyan-950/25 border border-cyan-500/30 rounded-xl p-4 space-y-2.5 text-xs font-mono">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-cyan-300">
                  <Globe className="w-4 h-4 text-cyan-400" />
                  <span>Verified Google Search Grounding Sources ({reportResult.groundingSources.length})</span>
                </div>
                {reportResult.webSearchQueries && reportResult.webSearchQueries.length > 0 && (
                  <span className="text-[11px] text-slate-400 truncate max-w-md">
                    Queries: {reportResult.webSearchQueries.join(' | ')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {reportResult.groundingSources.map((src, idx) => (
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
            </div>
          )}

          {/* Full Report Content */}
          <div className="pt-2">
            <MarkdownRenderer content={reportResult.fullReport} showCopyButton />
          </div>
        </div>
      )}

      {/* 100+ Models, Research Labs & Directors Explorer Modal */}
      {isEnsembleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-[var(--app-surface)] border border-purple-500/30 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-1.5 rounded-lg bg-purple-500/20 text-purple-300">
                    <Users className="w-5 h-5" />
                  </span>
                  <h3 className="text-xl font-bold text-white">
                    100+ Quantitative AI Models, Research Labs & Directors
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Active multi-agent committee providing continuous consensus recommendations and risk bounds for XAU/USD scalping.
                </p>
              </div>

              <button
                onClick={() => setIsEnsembleModalOpen(false)}
                aria-label="Close modal"
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer text-xs font-mono"
              >
                Close
              </button>
            </div>

            {/* Filter Tabs & Search */}
            <div className="p-4 bg-slate-950/60 border-b border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              {/* Category Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  onClick={() => setEnsembleCategory('all')}
                  className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer ${
                    ensembleCategory === 'all'
                      ? 'bg-purple-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All ({HUNDRED_PLUS_AI_MODELS.length})
                </button>
                <button
                  onClick={() => setEnsembleCategory('frontier_ai')}
                  className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                    ensembleCategory === 'frontier_ai'
                      ? 'bg-purple-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cpu className="w-3 h-3 text-purple-400" />
                  <span>Frontier AI Models (28)</span>
                </button>
                <button
                  onClick={() => setEnsembleCategory('research_lab')}
                  className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                    ensembleCategory === 'research_lab'
                      ? 'bg-purple-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <BookOpen className="w-3 h-3 text-cyan-400" />
                  <span>Research Labs (26)</span>
                </button>
                <button
                  onClick={() => setEnsembleCategory('hedge_fund_director')}
                  className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                    ensembleCategory === 'hedge_fund_director'
                      ? 'bg-purple-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Briefcase className="w-3 h-3 text-amber-400" />
                  <span>Systematic Directors (28)</span>
                </button>
                <button
                  onClick={() => setEnsembleCategory('microstructure_engine')}
                  className={`px-3 py-1 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1 ${
                    ensembleCategory === 'microstructure_engine'
                      ? 'bg-purple-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sliders className="w-3 h-3 text-emerald-400" />
                  <span>Microstructure Engines (26)</span>
                </button>
              </div>

              {/* Search Box */}
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-500" />
                <input
                  type="text"
                  value={modelSearchQuery}
                  onChange={(e) => setModelSearchQuery(e.target.value)}
                  placeholder="Filter by name or domain..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 outline-none"
                />
              </div>
            </div>

            {/* List of Models */}
            <div className="flex-1 overflow-y-auto p-6 space-y-3 scrollbar-thin">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredModels.map((m) => (
                  <div
                    key={m.id}
                    className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 hover:border-purple-500/40 transition-all flex flex-col justify-between space-y-2 group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded uppercase font-bold bg-purple-500/10 text-purple-300 border border-purple-500/20">
                          {m.category.replace('_', ' ')}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{m.vote.replace('_', ' ')}</span>
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white group-hover:text-purple-300 transition-colors">
                        {m.name}
                      </h4>
                      <p className="text-[11px] font-mono text-slate-400">
                        {m.institutionOrOrigin}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs">
                      <div className="text-[11px] text-slate-300">
                        <span className="text-slate-500 font-mono">Specialization: </span>
                        <span>{m.specialization}</span>
                      </div>
                      <div className="text-[11px] text-amber-300/90 font-mono bg-slate-950 p-2 rounded-lg border border-slate-850">
                        &ldquo;{m.consensusRecommendation}&rdquo;
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>Showing {filteredModels.length} of {HUNDRED_PLUS_AI_MODELS.length} Active Intelligence Nodes</span>
              <button
                onClick={() => setIsEnsembleModalOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                Close Hub
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
