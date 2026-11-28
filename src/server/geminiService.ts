import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import dotenv from 'dotenv';
import {
  buildIndianFlagshipStrategyBlueprint,
  compileAndOptimizeUserStrategy,
  extractGroundingSources,
  extractJsonBlockFromModelText,
  formatGeminiUserError,
  isAllMarketsTarget,
  type GroundingSource,
  type IndianSearchRegimePatch,
  type StrategyConditionRule,
} from '../utils/userStrategyEngine.ts';
import type { ExhaustionReversionConfig } from '../utils/exhaustionReversionConfig.ts';

dotenv.config();

// Server-side initialization with mandatory telemetry header
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const GEMINI_PRIMARY_SEARCH_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FAST_MODEL = 'gemini-3.1-flash-lite';

export class GeminiServiceError extends Error {
  statusCode: number;
  code: 'GEMINI_KEY_MISSING' | 'UPSTREAM_GEMINI_ERROR';

  constructor(message: string, statusCode = 502, code: 'GEMINI_KEY_MISSING' | 'UPSTREAM_GEMINI_ERROR' = 'UPSTREAM_GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ResearchRequestParams {
  topic: string;
  modelMode?: 'high-thinking' | 'standard' | 'fast';
  customContext?: string;
  useSearchGrounding?: boolean;
  isIndianMarket?: boolean;
}

export interface ChatMessageParam {
  role: 'user' | 'model';
  content: string;
}

const INDIAN_QUANT_SYSTEM_INSTRUCTION = `You are Dalal Street Sovereign, an elite institutional quantitative researcher and algorithmic options systems architect specializing in Indian NSE/BSE Derivatives (NIFTY 50, BANKNIFTY, SENSEX, FINNIFTY) and MCX Commodities, executing via Zerodha Kite Connect & Angel One SmartAPI.
Always respect strict Indian market microstructure rules:
- Strictly integer NSE/BSE exchange lot sizes (NIFTY = 65 qty, BANKNIFTY = 30 qty, SENSEX = 20 qty, FINNIFTY = 60 qty; zero half-lots on exchanges).
- IST market hours (09:15 - 15:30 IST; avoid noisy opening auction 09:15-09:20 IST and square off by 15:15-15:20 IST).
- Real statutory friction: brokerage + 0.1% sell-side STT + exchange transaction fee + SEBI turnover fee + stamp duty + 18% GST, requiring minimum >= 2.0x cost coverage per expected scalp.
- Volatility and sentiment regime gates: India VIX threshold checks, Put-Call Ratio (PCR), OI concentration buildup, and option bid-ask spread caps.
- Execution safety: hard stop loss, ATR-scaled breakeven + trailing ratchets, daily loss circuit breaker, and causal tick calculation with zero look-ahead bias.

When Google Search Grounding is active, verify current NIFTY/BANKNIFTY/SENSEX spot levels, India VIX reading, recent RBI/SEBI derivative regulations, and FII/DII index positioning before structuring your report.
Include complete production Python (Kite Connect / SmartAPI compatible) signal code with strict integer lot validation and Markdown parameter tables.`;

const XAU_QUANT_SYSTEM_INSTRUCTION = `You are an elite quantitative researcher and algorithmic systems architect specializing in XAUUSD (Gold spot) high-frequency trading (HFT) and tick scalping on MetaTrader 5 (MT5/MQL5).
When compiling research, provide:
1. Executive Summary & Market Microstructure Edge (London/NY overlap, liquidity windows, spread/slippage thresholds).
2. Quantitative Signal Architecture (Order Flow Imbalance, Tick Volume Delta, VWAP variance bands, ATR dynamic brackets).
3. Systematic Stop-Loss & Take-Profit Frameworks (Dynamic ATR multiples, fractional Kelly sizing, hard daily drawdown circuit breakers).
4. Reinforcement Learning & State/Reward Design against spread toxicity.
5. Production MT5 (MQL5) Expert Advisor code using CTrade with strict risk controls.
Format output in clean, structured Markdown with tables and code blocks.`;

function hasConfiguredGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function withTimeout<T>(promise: Promise<T>, ms: number, errorMsg: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorMsg)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

function buildResearchSummary(fullReport: string): string {
  const paragraphs = fullReport
    .split('\n\n')
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith('#') && !p.startsWith('```'));
  return paragraphs.slice(0, 2).join('\n\n').slice(0, 1800) || fullReport.slice(0, 400);
}

function isRetryableQuotaOrTransientError(err: unknown): { retryable: boolean; isQuota429: boolean; isTimeout: boolean } {
  const msg =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : '';
  const status =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;
  const lower = msg.toLowerCase();
  const isTimeout = lower.includes('timed out') || lower.includes('timeout') || lower.includes('delayed');
  const isQuota429 =
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit');
  const isTransient =
    isQuota429 ||
    isTimeout ||
    status === 503 ||
    status === 500 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded');
  return { retryable: isTransient, isQuota429, isTimeout };
}

export interface ResilientCallAttempt {
  model: string;
  config: Record<string, unknown>;
  usedSearchGrounding: boolean;
  label: string;
  timeoutMs: number;
}

export interface ResilientGenerationDeps {
  generateFn?: (args: { model: string; contents: unknown; config: Record<string, unknown> }) => Promise<any>;
  sleepFn?: (ms: number) => Promise<void>;
  baseBackoffMs?: number;
  timeoutMs?: number;
}

/**
 * Executes a real `@google/genai` generateContent call with:
 * 1. Exponential backoff retry on transient 429/503 errors (never wastes time retrying the exact same slow config after a timeout).
 * 2. Immediate step-down (removing Google Search grounding or switching to `gemini-3.1-flash-lite`)
 *    if the primary model hits `429 RESOURCE_EXHAUSTED` or times out.
 * Never masks total failure with fake/simulated outputs.
 */
export async function generateWithResilience(
  params: {
    targetModel: string;
    contents: unknown;
    baseSystemInstruction: string;
    thinkingLevel?: ThinkingLevel;
    useThinkingHigh?: boolean;
    useSearchGrounding?: boolean;
    timeoutLabel: string;
  },
  deps: ResilientGenerationDeps = {}
): Promise<{
  response: any;
  modelUsed: string;
  usedSearchGrounding: boolean;
  groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE';
  fallbackNotice?: string;
}> {
  const {
    targetModel,
    contents,
    baseSystemInstruction,
    thinkingLevel,
    useThinkingHigh = false,
    useSearchGrounding = false,
    timeoutLabel,
  } = params;

  const generateFn =
    deps.generateFn ||
    ((args: { model: string; contents: unknown; config: Record<string, unknown> }) =>
      ai.models.generateContent(args as any));
  const sleepFn = deps.sleepFn || ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const baseBackoffMs = typeof deps.baseBackoffMs === 'number' ? deps.baseBackoffMs : 750;
  const primaryTimeoutMs = typeof deps.timeoutMs === 'number' ? deps.timeoutMs : 25000;

  const buildConfig = (model: string, withSearch: boolean, level?: ThinkingLevel): Record<string, unknown> => {
    const cfg: Record<string, unknown> = { systemInstruction: baseSystemInstruction };
    if (model === GEMINI_PRIMARY_SEARCH_MODEL && level) {
      cfg.thinkingConfig = { thinkingLevel: level };
    }
    if (withSearch) {
      cfg.tools = [{ googleSearch: {} }];
    }
    return cfg;
  };

  const primaryLevel = thinkingLevel ?? (useThinkingHigh ? ThinkingLevel.HIGH : undefined);

  const attempts: ResilientCallAttempt[] = [];
  attempts.push({
    model: targetModel,
    config: buildConfig(targetModel, useSearchGrounding, primaryLevel),
    usedSearchGrounding: useSearchGrounding,
    label: 'primary',
    timeoutMs: primaryTimeoutMs,
  });

  // If Search Grounding was active on the primary model, add a fast non-search step-down
  if (useSearchGrounding && targetModel === GEMINI_PRIMARY_SEARCH_MODEL) {
    attempts.push({
      model: GEMINI_PRIMARY_SEARCH_MODEL,
      config: buildConfig(GEMINI_PRIMARY_SEARCH_MODEL, false, ThinkingLevel.LOW),
      usedSearchGrounding: false,
      label: 'primary-no-search',
      timeoutMs: Math.min(primaryTimeoutMs, 15000),
    });
  }

  // Always add high-throughput Flash Lite fallback if primary model is gemini-4-hydrogen
  if (targetModel !== GEMINI_FAST_MODEL) {
    attempts.push({
      model: GEMINI_FAST_MODEL,
      config: buildConfig(GEMINI_FAST_MODEL, false),
      usedSearchGrounding: false,
      label: 'flash-lite-fallback',
      timeoutMs: Math.min(primaryTimeoutMs, 15000),
    });
  }

  let lastError: unknown;
  let lastTriggerWasTimeout = false;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    const maxRetriesForAttempt = i === 0 ? 1 : 0;

    for (let retry = 0; retry <= maxRetriesForAttempt; retry++) {
      try {
        const response = await withTimeout(
          generateFn({
            model: attempt.model,
            contents,
            config: attempt.config,
          }),
          attempt.timeoutMs,
          `${timeoutLabel} (${attempt.model})`
        );

        const text = response?.text?.trim();
        if (!text) {
          throw new GeminiServiceError(`Model ${attempt.model} returned an empty response.`, 502, 'UPSTREAM_GEMINI_ERROR');
        }

        let fallbackNotice: string | undefined;
        const groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE' = attempt.usedSearchGrounding
          ? 'LIVE_GOOGLE_SEARCH'
          : useSearchGrounding
          ? 'UNAVAILABLE'
          : 'DISABLED';

        if (i > 0) {
          const reasonLabel = lastTriggerWasTimeout ? 'timed out' : 'quota reached (429)';
          if (attempt.model !== targetModel) {
            fallbackNotice = `Primary model ${reasonLabel}; automatically completed via ${attempt.model}.`;
          } else if (useSearchGrounding && !attempt.usedSearchGrounding) {
            fallbackNotice = `Google Search grounding ${reasonLabel}; completed via ${attempt.model} without live web search.`;
          }
        }

        return {
          response,
          modelUsed: attempt.model,
          usedSearchGrounding: attempt.usedSearchGrounding,
          groundingStatus,
          fallbackNotice,
        };
      } catch (err: any) {
        lastError = err;
        const { retryable, isQuota429, isTimeout } = isRetryableQuotaOrTransientError(err);
        if (isTimeout) lastTriggerWasTimeout = true;

        // Never waste another 20-35s retrying the exact same slow config after a timeout; step down immediately
        if (!isTimeout && retry < maxRetriesForAttempt && retryable) {
          const jitter = Math.floor(Math.random() * 200);
          await sleepFn(baseBackoffMs * Math.pow(2, retry) + jitter);
          continue;
        }

        if (!isQuota429 && !retryable) {
          throw err;
        }
        break;
      }
    }
  }

  throw lastError;
}

/**
 * Conducts live Gemini 4 Hydrogen (or Flash Lite) quantitative research with optional Google Search Grounding.
 * Explicitly throws GeminiServiceError if GEMINI_API_KEY is absent or upstream Gemini fails (no silent mock disguise).
 */
export async function executeQuantResearch(
  params: ResearchRequestParams,
  deps: ResilientGenerationDeps = {}
): Promise<{
  topic: string;
  modelUsed: string;
  summary: string;
  fullReport: string;
  sourcesScanned: number;
  groundingSources: GroundingSource[];
  webSearchQueries: string[];
  groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE';
  fallbackNotice?: string;
}> {
  const {
    topic,
    modelMode = 'high-thinking',
    customContext,
    useSearchGrounding = true,
    isIndianMarket = true,
  } = params;

  if (!hasConfiguredGeminiKey() && !deps.generateFn) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Live Gemini 4 Hydrogen & Google Search grounding requires an active server-side GEMINI_API_KEY.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  const targetModel = modelMode === 'fast' ? GEMINI_FAST_MODEL : GEMINI_PRIMARY_SEARCH_MODEL;
  const systemInstruction = isIndianMarket ? INDIAN_QUANT_SYSTEM_INSTRUCTION : XAU_QUANT_SYSTEM_INSTRUCTION;

  const marketLabel = isIndianMarket
    ? 'Indian NSE/BSE Index Derivatives (NIFTY 50, BANKNIFTY, SENSEX, FINNIFTY) & Zerodha Kite / SmartAPI automation'
    : 'XAUUSD (Gold Spot) algorithmic scalping & MT5 MQL5 execution';

  const prompt = `Conduct institutional quantitative research for ${marketLabel}:
TOPIC: "${topic}"
${customContext ? `ADDITIONAL CONTEXT: ${customContext}` : ''}

${
  useSearchGrounding
    ? isIndianMarket
      ? 'Use Google Search to ground your analysis in the latest NIFTY 50 / BANKNIFTY / SENSEX spot trend, India VIX level, current SEBI/NSE/BSE derivative lot sizes & expiry calendar, FII/DII flows, and RBI macro drivers.'
      : 'Use Google Search to ground your analysis in current spot gold (XAU/USD) macro drivers, Fed rate expectations, real yields, and session volatility.'
    : ''
}

Deliver a publication-grade quantitative monograph covering:
1. Current Regime & Empirical Market Edge
2. Exact Entry/Exit Rules & Multi-Regime Filtering (zero look-ahead bias)
3. Systematic Risk, Position Sizing${isIndianMarket ? ' (strict integer NSE/BSE lots + statutory STT/brokerage gate)' : ''}, and Circuit Breakers
4. Production ${isIndianMarket ? 'Python (Zerodha Kite / SmartAPI)' : 'MQL5 Expert Advisor'} Implementation`;

  // Use MEDIUM thinking when Search Grounding is active so total request stays responsive within HTTP limits
  const researchThinkingLevel =
    targetModel !== GEMINI_PRIMARY_SEARCH_MODEL
      ? undefined
      : modelMode === 'high-thinking'
      ? useSearchGrounding
        ? ThinkingLevel.MEDIUM
        : ThinkingLevel.HIGH
      : ThinkingLevel.LOW;

  try {
    const resilient = await generateWithResilience(
      {
        targetModel,
        contents: prompt,
        baseSystemInstruction: systemInstruction,
        thinkingLevel: researchThinkingLevel,
        useSearchGrounding,
        timeoutLabel: 'Gemini model timed out while running research',
      },
      { timeoutMs: 25000, ...deps }
    );

    const fullReport = resilient.response.text?.trim();
    if (!fullReport) {
      throw new GeminiServiceError(
        `Model ${resilient.modelUsed} returned an empty research response.`,
        502,
        'UPSTREAM_GEMINI_ERROR'
      );
    }

    const { sources, searchQueries } = extractGroundingSources(resilient.response);

    return {
      topic,
      modelUsed: resilient.modelUsed,
      summary: buildResearchSummary(fullReport),
      fullReport,
      sourcesScanned: sources.length,
      groundingSources: sources,
      webSearchQueries: searchQueries,
      groundingStatus: resilient.groundingStatus,
      ...(resilient.fallbackNotice ? { fallbackNotice: resilient.fallbackNotice } : {}),
    };
  } catch (err: any) {
    if (err instanceof GeminiServiceError) throw err;
    const cleanMsg = formatGeminiUserError(err);
    const statusCode = cleanMsg.includes('429') ? 429 : 502;
    throw new GeminiServiceError(cleanMsg, statusCode, 'UPSTREAM_GEMINI_ERROR');
  }
}

/**
 * Handles multi-turn quant advisor chat via Gemini 4 Hydrogen (with optional Google Search Grounding)
 * or Gemini 3.1 Flash Lite. Throws GeminiServiceError on missing key or upstream failures.
 */
export async function executeQuantChat(
  messages: ChatMessageParam[],
  modelChoice: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' | string = GEMINI_PRIMARY_SEARCH_MODEL,
  options: { isIndianMarket?: boolean; useSearchGrounding?: boolean } = {},
  deps: ResilientGenerationDeps = {}
): Promise<{
  reply: string;
  modelUsed: string;
  groundingSources: GroundingSource[];
  webSearchQueries: string[];
  groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE';
  fallbackNotice?: string;
}> {
  if (!hasConfiguredGeminiKey() && !deps.generateFn) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Live Gemini 4 Hydrogen Quant Advisor requires an active server-side GEMINI_API_KEY.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  const { isIndianMarket = true, useSearchGrounding = true } = options;
  const targetModel =
    modelChoice === GEMINI_FAST_MODEL || modelChoice === 'fast'
      ? GEMINI_FAST_MODEL
      : GEMINI_PRIMARY_SEARCH_MODEL;

  const contents = messages.map((m) => ({
    role: m.role,
    parts: [{ text: m.content }],
  }));

  const systemInstruction = isIndianMarket
    ? `You are Aureus Indian Quant Advisor, an elite algorithmic derivatives architect specializing in NSE & BSE Index F&O (NIFTY 50 = 65 lot size, BANKNIFTY = 30, SENSEX = 20, FINNIFTY = 60), India VIX regime filtering, PCR/OI buildup, causal exhaustion mean-reversion, and Zerodha Kite / Angel One SmartAPI execution. Provide precise formulas, integer-lot position sizing math, statutory STT/brokerage break-evens, and clean Python code.`
    : `You are Aureus AI, an elite algorithmic trading and quantitative systems engineer specialized in XAUUSD (Gold) scalping, MetaTrader 5 (MT5/MQL5), and reinforcement learning. Be direct, mathematical, and actionable.`;

  // Interactive chat uses LOW thinking when Search Grounding is active (MEDIUM otherwise) to keep latency crisp
  const chatThinkingLevel =
    targetModel !== GEMINI_PRIMARY_SEARCH_MODEL
      ? undefined
      : useSearchGrounding
      ? ThinkingLevel.LOW
      : ThinkingLevel.MEDIUM;

  try {
    const resilient = await generateWithResilience(
      {
        targetModel,
        contents,
        baseSystemInstruction: systemInstruction,
        thinkingLevel: chatThinkingLevel,
        useSearchGrounding,
        timeoutLabel: 'Chat model response delayed',
      },
      { timeoutMs: 20000, ...deps }
    );

    const reply = resilient.response.text?.trim();
    if (!reply) {
      throw new GeminiServiceError(
        `Model ${resilient.modelUsed} returned an empty reply.`,
        502,
        'UPSTREAM_GEMINI_ERROR'
      );
    }

    const { sources, searchQueries } = extractGroundingSources(resilient.response);

    return {
      reply,
      modelUsed: resilient.modelUsed,
      groundingSources: sources,
      webSearchQueries: searchQueries,
      groundingStatus: resilient.groundingStatus,
      ...(resilient.fallbackNotice ? { fallbackNotice: resilient.fallbackNotice } : {}),
    };
  } catch (err: any) {
    if (err instanceof GeminiServiceError) throw err;
    const cleanMsg = formatGeminiUserError(err);
    const statusCode = cleanMsg.includes('429') ? 429 : 502;
    throw new GeminiServiceError(cleanMsg, statusCode, 'UPSTREAM_GEMINI_ERROR');
  }
}

/**
 * Synthesize or compile a quantitative strategy from flagship presets, user rules, code, or prompts.
 * Uses `gemini-4-hydrogen` + `{ googleSearch: {} }` for live Indian market context when AI/Search
 * is requested and GEMINI_API_KEY is available, while strictly validating every output through
 * `compileAndOptimizeUserStrategy` and transparently reporting grounding availability.
 */
export async function executeSynthesizeStrategy(params: {
  mode: 'prompt' | 'code' | 'conditions';
  preset?: 'INDIAN_SOVEREIGN_ALPHA';
  prompt?: string;
  code?: string;
  conditions?: StrategyConditionRule[];
  exhaustionConfig?: ExhaustionReversionConfig;
  model?: string;
  targetAsset?: string;
  isIndianMarket?: boolean;
  useSearchGrounding?: boolean;
  optimizeForHighWinRate?: boolean;
  explicitTargetPts?: number;
  explicitSlPts?: number;
  explicitTrailingPts?: number;
  explicitRiskPct?: number;
  strategyName?: string;
}): Promise<any> {
  const {
    mode,
    preset,
    prompt = '',
    code = '',
    conditions,
    exhaustionConfig,
    model = 'Direct Logic / Code Compiler (No AI - Exact Rule Execution)',
    targetAsset = 'NIFTY 50',
    isIndianMarket = true,
    useSearchGrounding = true,
    optimizeForHighWinRate = true,
    explicitTargetPts,
    explicitSlPts,
    explicitTrailingPts,
    explicitRiskPct,
    strategyName,
  } = params;

  const modelLower = (model || '').toLowerCase();
  const isSovereignPreset = preset === 'INDIAN_SOVEREIGN_ALPHA';
  const isDirectNoAi =
    !isSovereignPreset && (mode === 'conditions' || modelLower.includes('direct') || modelLower.includes('no ai'));
  const isLocalOptimizer =
    !isSovereignPreset && (modelLower.includes('aureus') || modelLower.includes('optimizer') || modelLower.includes('swarm'));

  // Fast exit for non-AI deterministic compilation/optimization
  if (isDirectNoAi || isLocalOptimizer) {
    const inputText =
      mode === 'code'
        ? code
        : mode === 'conditions' && conditions?.length
        ? conditions
            .filter((c) => c.enabled !== false)
            .map((c) =>
              c.operator === 'BETWEEN'
                ? `IF ${c.indicator} BETWEEN ${c.value} AND ${c.valueMax ?? c.value} THEN ${c.side === 'BOTH' ? 'BUY_CE/PE' : `BUY_${c.side}`}`
                : `IF ${c.indicator} ${c.operator} ${c.value} THEN ${c.side === 'BOTH' ? 'BUY_CE/PE' : `BUY_${c.side}`}`
            )
            .join('\n')
        : prompt;

    const compiled = compileAndOptimizeUserStrategy({
      inputMode: mode,
      inputText,
      targetAsset,
      engineLabel: model,
      usedAi: false,
      optimizeForHighWinRate: isDirectNoAi ? optimizeForHighWinRate : true,
      customRules: conditions,
      exhaustionConfig,
      explicitTargetPts,
      explicitSlPts,
      explicitTrailingPts,
      explicitRiskPct,
      customName: strategyName,
    });

    return formatStrategyOutput(compiled, targetAsset, model, false, {
      groundingStatus: 'DISABLED',
      groundingSources: [],
      webSearchQueries: [],
    });
  }

  // Flagship "World's Best Indian Market Strategy (Dalal Street Sovereign Alpha)" synthesis
  if (isSovereignPreset) {
    const baseBlueprint = buildIndianFlagshipStrategyBlueprint(targetAsset);
    let activeBlueprint = baseBlueprint;
    let groundingSources: GroundingSource[] = [];
    let webSearchQueries: string[] = [];
    let groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE' = useSearchGrounding ? 'UNAVAILABLE' : 'DISABLED';
    let groundingError: string | undefined;
    let marketBrief: string | undefined;
    let usedAi = false;
    let engineUsedLabel = 'Dalal Street Sovereign Alpha (Deterministic Multi-Regime Blueprint)';

    const isUniversalMarket = isAllMarketsTarget(targetAsset);
    const searchTargetLabel = isUniversalMarket
      ? 'All Markets (Universal across NIFTY 50, BANKNIFTY, SENSEX, FINNIFTY & liquid equities)'
      : targetAsset;

    if (useSearchGrounding && hasConfiguredGeminiKey()) {
      try {
        const searchPrompt = `Perform live Google Search grounding for Indian Index & Equity Derivatives (${searchTargetLabel}) today:
1. Find the latest NIFTY 50 / BANKNIFTY / SENSEX spot trend, India VIX level, FII/DII cash & index futures stance, current NSE/BSE derivative lot sizes & weekly expiry schedule, and any major RBI/macro catalysts this week.
2. Based strictly on those verified live conditions, tune regime thresholds for our institutional Dalal Street Sovereign Alpha multi-regime strategy on ${searchTargetLabel}.${isUniversalMarket ? ' Keep rules ATR-normalized and asset-agnostic so the strategy adapts cleanly across any index or equity.' : ''}

Respond with:
- A concise 3-4 sentence grounded Indian Market Regime Brief (citing India VIX, spot regime, and macro catalysts).
- A fenced \`\`\`json block matching:
{
  "indiaVixObserved": 14.5,
  "marketRegime": "Concise 5-10 word regime label",
  "macroCatalystSummary": "1 sentence on key RBI/FII/SEBI catalyst",
  "recommendedZThreshold": 2.35,
  "recommendedVixCap": 22.0,
  "recommendedSpreadCapPct": 1.0
}`;

        const response = await withTimeout(
          ai.models.generateContent({
            model: GEMINI_PRIMARY_SEARCH_MODEL,
            contents: searchPrompt,
            config: {
              systemInstruction: INDIAN_QUANT_SYSTEM_INSTRUCTION,
              thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
              tools: [{ googleSearch: {} }],
            },
          }),
          30000,
          'Gemini 4 Hydrogen Indian Market Search Grounding timed out'
        );

        const extracted = extractGroundingSources(response);
        groundingSources = extracted.sources;
        webSearchQueries = extracted.searchQueries;

        const rawText = response.text || '';
        const jsonPatch = extractJsonBlockFromModelText(rawText) as IndianSearchRegimePatch | null;

        activeBlueprint = buildIndianFlagshipStrategyBlueprint(targetAsset, jsonPatch || undefined);
        const briefText = rawText.replace(/```json[\s\S]*?```/gi, '').trim();
        if (briefText) {
          marketBrief = briefText.slice(0, 1200);
        }
        usedAi = true;
        groundingStatus = 'LIVE_GOOGLE_SEARCH';
        engineUsedLabel = `Gemini 4 Hydrogen (${GEMINI_PRIMARY_SEARCH_MODEL}) + Google Search Grounding`;
      } catch (err: any) {
        groundingStatus = 'UNAVAILABLE';
        groundingError = `${formatGeminiUserError(err)} Compiled the verified Dalal Street Sovereign Alpha multi-regime blueprint deterministically without live web citations.`;
      }
    } else if (useSearchGrounding && !hasConfiguredGeminiKey()) {
      groundingStatus = 'UNAVAILABLE';
      groundingError =
        'Live Google Search grounding is unavailable because GEMINI_API_KEY is not configured on the server. Compiled the verified Dalal Street Sovereign Alpha multi-regime blueprint deterministically without fabricating live web citations.';
    }

    const compiled = compileAndOptimizeUserStrategy({
      inputMode: 'conditions',
      inputText: activeBlueprint.pythonCode,
      targetAsset,
      engineLabel: engineUsedLabel,
      usedAi,
      optimizeForHighWinRate: false,
      customRules: activeBlueprint.rules,
      exhaustionConfig: activeBlueprint.exhaustionConfig,
      customName: strategyName?.trim() || activeBlueprint.name,
    });

    const formatted = formatStrategyOutput(compiled, targetAsset, engineUsedLabel, usedAi, {
      groundingStatus,
      groundingSources,
      webSearchQueries,
      groundingError,
      marketBrief,
    });
    formatted.category = activeBlueprint.category;
    formatted.description = activeBlueprint.description;
    formatted.codeSnippet = activeBlueprint.pythonCode;
    return formatted;
  }

  // Standard user-entered AI strategy synthesis path (Prompt or Code with Gemini 4 Hydrogen / Flash Lite)
  const inputText = mode === 'code' ? code : prompt;
  const baseCompiled = compileAndOptimizeUserStrategy({
    inputMode: mode,
    inputText,
    targetAsset,
    engineLabel: model,
    usedAi: false,
    optimizeForHighWinRate: true,
    customRules: conditions,
    exhaustionConfig,
    explicitTargetPts,
    explicitSlPts,
    explicitTrailingPts,
    explicitRiskPct,
    customName: strategyName,
  });

  if (!baseCompiled.safety.safeToTrade) {
    return formatStrategyOutput(baseCompiled, targetAsset, model, false, {
      groundingStatus: 'DISABLED',
      groundingSources: [],
      webSearchQueries: [],
    });
  }

  if (!hasConfiguredGeminiKey()) {
    return formatStrategyOutput(
      baseCompiled,
      targetAsset,
      `${model} (Local Verification Fallback - GEMINI_API_KEY not set)`,
      false,
      {
        groundingStatus: useSearchGrounding ? 'UNAVAILABLE' : 'DISABLED',
        groundingSources: [],
        webSearchQueries: [],
        groundingError:
          'GEMINI_API_KEY is not configured on the server, so live Gemini 4 Hydrogen & Google Search grounding could not run. Showing deterministically verified local compilation instead.',
      }
    );
  }

  const selectedGeminiId = modelLower.includes('lite') || modelLower.includes('fast')
    ? GEMINI_FAST_MODEL
    : GEMINI_PRIMARY_SEARCH_MODEL;

  const isUniversalMarket = isAllMarketsTarget(targetAsset);
  const promptTargetLabel = isUniversalMarket
    ? 'All Markets (Universal across all Indian Indices & Equities)'
    : targetAsset;

  const config: Record<string, unknown> = {
    systemInstruction: `You are an elite quantitative trading engineer specializing in ${isIndianMarket ? 'Indian NSE/BSE derivatives & equity F&O' : 'global algorithmic execution'}.
CRITICAL RULES:
1. NEVER substitute a generic preset if the user specified ${promptTargetLabel} or wrote their own rules/code.
2. Preserve the user's exact entry/exit thesis while tightening risk filters to maximize empirical win rate and protect capital.
3. Enforce strict Stop Loss (> 0) and healthy Risk-to-Reward (>= 1.2:1).
${isUniversalMarket ? '4. Design normalized rules using relative ATR/VWAP/RSI/Z-score thresholds so the strategy works universally across any selected market symbol.\n' : ''}${useSearchGrounding ? `${isUniversalMarket ? '5' : '4'}. Use Google Search to check current volatility/regime conditions for this market and incorporate verified risk bounds.` : ''}
Return ONLY a fenced \`\`\`json block (plus at most 2 sentences of market context before the block) matching:
\`\`\`json
{
  "name": "Specific Strategy Name for ${promptTargetLabel}",
  "category": "${isIndianMarket ? 'NSE/BSE Multi-Regime Alpha' : 'HFT / Micro-Point Scalping'}",
  "timeframe": "${baseCompiled.compiled.timeframe}",
  "symbol": "${targetAsset}",
  "description": "Concise 2-sentence summary grounded in the user's actual logic",
  "parameters": {
    "riskPercent": ${baseCompiled.compiled.parameters.riskPercent},
    "atrPeriod": 14,
    "atrSlMultiplier": ${baseCompiled.compiled.parameters.atrSlMultiplier},
    "atrTpMultiplier": ${baseCompiled.compiled.parameters.atrTpMultiplier},
    "trailingStopPts": ${baseCompiled.compiled.parameters.trailingStopPts},
    "targetPts": ${baseCompiled.compiled.parameters.targetPts},
    "slPts": ${baseCompiled.compiled.parameters.slPts}
  },
  "rules": {
    "entry": ["User entry rule 1", "Filter rule"],
    "exit": ["TP rule", "Hard SL rule"],
    "filters": ["Regime/volatility safety filter"],
    "rebalancing": ["Drawdown recalibration rule"]
  },
  "codeSnippet": "# Clean executable Python/MQL5 preserving user logic"
}
\`\`\``,
  };

  if (selectedGeminiId === GEMINI_PRIMARY_SEARCH_MODEL) {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
  }
  if (useSearchGrounding) {
    config.tools = [{ googleSearch: {} }];
  }

  const contents =
    mode === 'code'
      ? `User Custom Code for ${promptTargetLabel} (${isIndianMarket ? 'Indian NSE/BSE' : 'Global'}):\n${code}\n\nParsed Conditions:\n${baseCompiled.rules.entry.join('\n')}`
      : `User Prompt for ${promptTargetLabel} (${isIndianMarket ? 'Indian NSE/BSE' : 'Global'}):\n${prompt}`;

  try {
    const response = await withTimeout(
      ai.models.generateContent({
        model: selectedGeminiId,
        contents,
        config,
      }),
      30000,
      `Strategy synthesis timed out on ${selectedGeminiId}`
    );

    const { sources, searchQueries } = extractGroundingSources(response);
    const rawText = response.text || '';
    const parsed = extractJsonBlockFromModelText(rawText);

    if (parsed?.name && parsed?.parameters) {
      const verified = compileAndOptimizeUserStrategy({
        inputMode: mode,
        inputText: `${inputText}\n# AI Refined:\n${parsed.codeSnippet || ''}`,
        targetAsset,
        engineLabel: `${model} [${selectedGeminiId}]`,
        usedAi: true,
        optimizeForHighWinRate: true,
        customRules: conditions,
        explicitTargetPts: baseCompiled.compiled.parameters.bracketsConfiguredInScalper
          ? undefined
          : Number(parsed.parameters.targetPts) || baseCompiled.compiled.parameters.targetPts,
        explicitSlPts: baseCompiled.compiled.parameters.bracketsConfiguredInScalper
          ? undefined
          : Number(parsed.parameters.slPts) || baseCompiled.compiled.parameters.slPts,
        explicitTrailingPts: baseCompiled.compiled.parameters.bracketsConfiguredInScalper
          ? undefined
          : Number(parsed.parameters.trailingStopPts) || baseCompiled.compiled.parameters.trailingStopPts,
        explicitRiskPct: baseCompiled.compiled.parameters.bracketsConfiguredInScalper
          ? undefined
          : Number(parsed.parameters.riskPercent) || baseCompiled.compiled.parameters.riskPercent,
        customName: parsed.name,
      });

      const safeResult = verified.safety.safeToTrade ? verified : baseCompiled;
      const briefText = rawText.replace(/```json[\s\S]*?```/gi, '').trim();
      const formatted = formatStrategyOutput(
        safeResult,
        targetAsset,
        `${selectedGeminiId}${useSearchGrounding ? ' + Google Search' : ''}`,
        true,
        {
          groundingStatus: useSearchGrounding ? 'LIVE_GOOGLE_SEARCH' : 'DISABLED',
          groundingSources: sources,
          webSearchQueries: searchQueries,
          marketBrief: briefText ? briefText.slice(0, 900) : undefined,
        }
      );

      if (parsed.description) formatted.description = parsed.description;
      if (parsed.category) formatted.category = parsed.category;
      if (parsed.codeSnippet && mode !== 'code') formatted.codeSnippet = parsed.codeSnippet;
      if (Array.isArray(parsed.rules?.filters) && parsed.rules.filters.length > 0) {
        formatted.rules.filters = [...safeResult.safety.passedChecks, ...parsed.rules.filters.slice(0, 2)];
      }
      return formatted;
    }

    return formatStrategyOutput(
      baseCompiled,
      targetAsset,
      `${selectedGeminiId} (Structured JSON parse fallback - Local Verified Engine)`,
      false,
      {
        groundingStatus: useSearchGrounding ? 'UNAVAILABLE' : 'DISABLED',
        groundingSources: sources,
        webSearchQueries: searchQueries,
        groundingError: 'Model output did not include valid structured strategy parameters; preserved local verified compilation.',
      }
    );
  } catch (geminiErr: any) {
    return formatStrategyOutput(
      baseCompiled,
      targetAsset,
      `${selectedGeminiId} (Upstream Error - Local Verified Engine)`,
      false,
      {
        groundingStatus: useSearchGrounding ? 'UNAVAILABLE' : 'DISABLED',
        groundingSources: [],
        webSearchQueries: [],
        groundingError: `${formatGeminiUserError(geminiErr)} Preserved deterministically verified local compilation.`,
      }
    );
  }
}

function formatStrategyOutput(
  result: ReturnType<typeof compileAndOptimizeUserStrategy>,
  targetAsset: string,
  modelLabel: string,
  usedAi: boolean,
  grounding: {
    groundingStatus: 'LIVE_GOOGLE_SEARCH' | 'DISABLED' | 'UNAVAILABLE';
    groundingSources: GroundingSource[];
    webSearchQueries: string[];
    groundingError?: string;
    marketBrief?: string;
  }
) {
  return {
    id: result.compiled.id,
    name: result.compiled.name,
    category: 'NSE/BSE Multi-Regime Alpha',
    timeframe: result.compiled.timeframe,
    symbol: targetAsset,
    description: `${result.optimizationNote}`,
    parameters: result.compiled.parameters,
    metrics: result.metrics,
    rules: result.rules,
    codeSnippet: result.optimizedCode,
    modelUsed: modelLabel,
    usedAi,
    compiledStrategy: result.compiled,
    safetyReport: result.safety,
    simulationTrace: result.simulationTrace.slice(0, 12),
    groundingStatus: grounding.groundingStatus,
    groundingSources: grounding.groundingSources,
    webSearchQueries: grounding.webSearchQueries,
    groundingError: grounding.groundingError,
    marketBrief: grounding.marketBrief,
  };
}
