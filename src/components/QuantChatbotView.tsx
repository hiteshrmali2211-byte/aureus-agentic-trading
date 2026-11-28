import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Bot,
  User as UserIcon,
  Sparkles,
  Zap,
  Brain,
  Layers,
  Copy,
  Check,
  RotateCcw,
  Terminal,
  Globe,
  ExternalLink,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  model?: string;
  timestamp: string;
  groundingSources?: Array<{ title: string; url: string; domain?: string }>;
  fallbackNotice?: string;
  retryPrompt?: string;
}

interface QuantChatbotViewProps {
  user: User | null;
  onSaveMessageToCloud?: (role: string, content: string, model: string) => Promise<void>;
  onSendCodeToStudio?: (code: string) => void;
  isIndianMarket?: boolean;
}

const FOREX_QUESTIONS = [
  'How do I calculate optimal ATR trailing stop distance on Gold M1 charts?',
  'What PPO reward function prevents high-frequency agents from overtrading against broker spreads?',
  'Write an MQL5 function using CTrade to close 50% lot size at 1.5R and move SL to break-even.',
  'How do London/New York session overlap liquidity sweeps create false breakouts in XAUUSD?',
];

const INDIAN_QUESTIONS = [
  'How do I structure a 9 EMA + SuperTrend 1-minute scalping logic for NIFTY 50 options?',
  'What delta and gamma strike selection is optimal for capturing 10-15 point scalps on BANKNIFTY?',
  'How can I automate trailing stop losses via Zerodha Kite Connect / Angel One SmartAPI?',
  'How does India VIX below 13 affect intraday option premium decay and scalping win rates?',
];

export const QuantChatbotView: React.FC<QuantChatbotViewProps> = ({
  user,
  onSaveMessageToCloud,
  onSendCodeToStudio,
  isIndianMarket = false,
}) => {
  const presetQuestions = isIndianMarket ? INDIAN_QUESTIONS : FOREX_QUESTIONS;

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-msg',
      role: 'model',
      content: isIndianMarket
        ? `Welcome to the Aureus Indian Quant Advisor. I am your specialized algorithmic trading and options scalping systems architect for NSE & BSE Derivatives (NIFTY 50, BANKNIFTY, SENSEX, FINNIFTY) and MCX Commodities.

You can use **Gemini 4 Hydrogen (High Thinking + Google Search)** to pull live Indian market context and design multi-regime strategies, or switch to **Gemini 3.1 Flash Lite** for instant parameter checks.

How can I assist your Dalal Street F&O strategy today?`
        : `Welcome to the Aureus Quant Engine. I am your specialized algorithmic trading and MQL5 systems architect for XAU/USD (Gold).

You can use **Gemini 4 Hydrogen (High Thinking + Google Search)** for deep quantitative research or switch to **Gemini 3.1 Flash Lite** for fast parameter lookups.

How can I assist your gold scalping architecture today?`,
      model: 'gemini-4-hydrogen',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [modelChoice, setModelChoice] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>('gemini-4-hydrogen');
  const [useSearchGrounding, setUseSearchGrounding] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSendMessage = async (
    textToSend?: string,
    overrideOpts?: { modelChoice?: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'; useSearchGrounding?: boolean }
  ) => {
    const text = textToSend || input;
    if (!text.trim() || loading) return;

    const effectiveModel = overrideOpts?.modelChoice ?? modelChoice;
    const effectiveSearch = overrideOpts?.useSearchGrounding ?? useSearchGrounding;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const cleanedHistory = messages.map((m) => (m.retryPrompt ? { ...m, retryPrompt: undefined } : m));
    const newThread = [...cleanedHistory, userMsg];
    setMessages(newThread);
    if (!textToSend) setInput('');
    setLoading(true);

    if (user && onSaveMessageToCloud) {
      onSaveMessageToCloud('user', text, effectiveModel).catch(() => {});
    }

    try {
      const payloadMessages = newThread
        .filter((m) => !m.retryPrompt)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          modelChoice: effectiveModel,
          isIndianMarket,
          useSearchGrounding: effectiveSearch,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const errMessage = errorData.error || `HTTP ${res.status}`;
        const canRetry = Boolean(errorData.retryable || res.status === 429 || res.status === 503);
        const errorMsg: ChatMessage = {
          id: `err-${Date.now()}`,
          role: 'model',
          content: `Unable to complete Gemini response: ${errMessage}`,
          model: effectiveModel,
          retryPrompt: canRetry ? text : undefined,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, errorMsg]);
        return;
      }

      const data = await res.json();
      const modelReply = data.reply || 'No response generated.';

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: 'model',
        content: modelReply,
        model: data.modelUsed || effectiveModel,
        groundingSources: Array.isArray(data.groundingSources) ? data.groundingSources : undefined,
        fallbackNotice: typeof data.fallbackNotice === 'string' ? data.fallbackNotice : undefined,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, botMsg]);

      if (user && onSaveMessageToCloud) {
        onSaveMessageToCloud('model', modelReply, data.modelUsed || effectiveModel).catch(() => {});
      }
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `err-${Date.now()}`,
        role: 'model',
        content: `Network error communicating with Gemini: ${err?.message || 'Please retry shortly.'}`,
        model: effectiveModel,
        retryPrompt: text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearHistory = () => {
    setMessages([
      {
        id: 'reset-msg',
        role: 'model',
        content: 'Conversation thread reset. Ready for new quantitative queries.',
        model: modelChoice,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="bg-slate-900/80 rounded-2xl border border-purple-500/30 overflow-hidden shadow-2xl flex flex-col h-[600px] mb-8">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-slate-950 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center text-purple-400">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white">
                {isIndianMarket ? 'Aureus Indian Quant Advisor' : 'Aureus Quant AI Assistant'}
              </h2>
              <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">
                Multi-Turn Active
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {isIndianMarket
                ? 'Specialized in NSE/BSE Index F&O (NIFTY, BANKNIFTY, SENSEX), Python Kite/SmartAPI & risk'
                : 'Specialized in XAUUSD scalping, MT5 MQL5 development, and Reinforcement Learning'}
            </p>
          </div>
        </div>

        {/* Model Switcher + Search Grounding Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-cyan-300 cursor-pointer">
            <input
              type="checkbox"
              checked={useSearchGrounding}
              onChange={(e) => setUseSearchGrounding(e.target.checked)}
              className="accent-cyan-400 cursor-pointer"
            />
            <Globe className="w-3 h-3 text-cyan-400" />
            <span>Google Search</span>
          </label>

          <div className="inline-flex rounded-lg bg-slate-900 p-1 border border-slate-800">
            <button
              onClick={() => setModelChoice('gemini-4-hydrogen')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                modelChoice === 'gemini-4-hydrogen'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="gemini-4-hydrogen with ThinkingLevel.HIGH and Google Search"
            >
              <Brain className="w-3 h-3" />
              <span>Gemini 4 Hydrogen</span>
            </button>
            <button
              onClick={() => setModelChoice('gemini-3.1-flash-lite')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                modelChoice === 'gemini-3.1-flash-lite'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="gemini-3.1-flash-lite fast low-latency"
            >
              <Zap className="w-3 h-3" />
              <span>Flash Lite</span>
            </button>
          </div>

          <button
            onClick={handleClearHistory}
            className="p-1.5 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            title="Clear Chat Thread"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Scrollable Thread */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4 font-sans text-sm">
        {messages.map((m) => {
          const isUser = m.role === 'user';
          return (
            <div
              key={m.id}
              className={`flex gap-3 max-w-3xl ${isUser ? 'ml-auto flex-row-reverse' : ''}`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                  isUser
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                }`}
              >
                {isUser ? <UserIcon className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>

              <div
                className={`group relative rounded-2xl p-4 leading-relaxed ${
                  isUser
                    ? 'bg-amber-500/15 border border-amber-500/30 text-amber-50'
                    : 'bg-slate-950/80 border border-slate-800 text-slate-200'
                }`}
              >
                {!isUser && (
                  <div className="flex items-center justify-between gap-4 mb-2 pb-1.5 border-b border-slate-800 text-[10px] text-slate-500 font-mono">
                    <span>Model: {m.model || modelChoice}</span>
                    <button
                      onClick={() => handleCopyMessage(m.id, m.content)}
                      className="text-slate-400 hover:text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === m.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}

                {m.fallbackNotice && (
                  <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-amber-950/40 border border-amber-500/30 text-[11px] font-mono text-amber-200">
                    {m.fallbackNotice}
                  </div>
                )}

                {isUser ? (
                  <div className="whitespace-pre-line text-xs sm:text-sm">
                    {m.content}
                  </div>
                ) : (
                  <MarkdownRenderer content={m.content} compact />
                )}

                {m.retryPrompt && (
                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setModelChoice('gemini-3.1-flash-lite');
                        setUseSearchGrounding(false);
                        void handleSendMessage(m.retryPrompt, {
                          modelChoice: 'gemini-3.1-flash-lite',
                          useSearchGrounding: false,
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px] cursor-pointer transition-colors"
                    >
                      Retry with Flash Lite
                    </button>
                  </div>
                )}

                {!isUser && m.groundingSources && m.groundingSources.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex flex-wrap gap-1.5">
                    {m.groundingSources.map((src, sIdx) => (
                      <a
                        key={`${src.url}-${sIdx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-cyan-500/30 text-[10px] font-mono text-cyan-300"
                      >
                        <span>{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                )}

                <div className="mt-1 text-[9px] text-slate-500 text-right font-mono">
                  {m.timestamp}
                </div>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex gap-3 max-w-xl">
            <div className="w-8 h-8 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center justify-center text-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex items-center gap-2 text-xs text-purple-300 font-mono">
              <span className="w-2 h-2 rounded-full bg-purple-400" />
              <span>
                {modelChoice === 'gemini-4-hydrogen'
                  ? 'Gemini 4 Hydrogen: Grounding & evaluating multi-step quant reasoning...'
                  : 'Synthesizing response...'}
              </span>
            </div>
          </div>
        )}

        <div ref={scrollRef} />
      </div>

      {/* Preset prompt pills */}
      <div className="px-6 py-2 bg-slate-950/60 border-t border-slate-855 flex items-center gap-2 overflow-x-auto scrollbar-none">
        <span className="text-[10px] text-slate-500 whitespace-nowrap">Suggested:</span>
        {presetQuestions.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(q)}
            className="text-[11px] px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-purple-300 border border-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input bar */}
      <div className="p-4 bg-slate-950 border-t border-slate-800">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isIndianMarket
                ? 'Ask about NIFTY/BANKNIFTY lot scaling, India VIX regime rules, Python Kite API, or exhaustion exits...'
                : 'Ask anything about XAUUSD scalping rules, MQL5 EA code, or RL reward functions...'
            }
            className="flex-1 px-4 py-2.5 bg-slate-900 border border-slate-700 focus:border-purple-500 focus:ring-1 focus:ring-purple-500 rounded-xl text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-all"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2.5 rounded-xl font-bold text-xs bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-600/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
