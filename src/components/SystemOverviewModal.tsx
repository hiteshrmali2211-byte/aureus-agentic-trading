/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  X,
  Shield,
  Zap,
  TrendingUp,
  Cpu,
  Layers,
  Server,
  ArrowRight,
  CheckCircle2,
  Sparkles,
  Bot,
  Play,
  Flame,
  LineChart,
} from 'lucide-react';

interface SystemOverviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartTrading?: () => void;
  onNavigateToTab?: (tab: any) => void;
  isIndianMarket?: boolean;
}

const OVERVIEW_STEPS = [
  {
    step: 1,
    title: 'Indian Index Option Scalper',
    badge: 'NSE / BSE',
    icon: Zap,
    color: 'text-amber-400',
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/30',
    description:
      'Option-buying cockpit (BUY_CE and BUY_PE) for NIFTY 50, BANKNIFTY, and SENSEX with Top 5 ATM/ITM strikes, trailing stops, and Paper Mode default.',
    highlights: [
      'Top 5 Strikes centered around ATM',
      '1-Click Manual BUY CE & BUY PE Tickets',
      'ATR Brackets, Auto-Breakeven & Trailing SL',
      'Circuit Breaker & Square-Off Controls',
    ],
  },
  {
    step: 2,
    title: 'Order Flow & Breakout Watchlist',
    badge: 'Market Depth View',
    icon: Flame,
    color: 'text-orange-400',
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/30',
    description:
      'Displays bid/ask depth bars, Cumulative Volume Delta (CVD) metrics, and a 10-stock breakout watchlist routed through local Broker API and MCP settings.',
    highlights: [
      '5-Tier Bid/Ask Volume Depth Display',
      'Buy vs Sell Volume Pressure Meter',
      '10-Stock Breakout Watchlist',
      'Cumulative Volume Delta (CVD) Tracker',
    ],
  },
  {
    step: 3,
    title: 'Multi-Agent Parameter Tuner',
    badge: '6 Strategy Modules',
    icon: Bot,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    description:
      'Six rule-evaluation modules review option-chain Open Interest, India VIX volatility ranges, opening levels, and macro headlines to suggest bracket parameters.',
    highlights: [
      'Call/Put OI Imbalance & Max Pain Checks',
      'Market News & VIX Range Filtering',
      'ATM Strike Liquidity & Delta Comparison',
      '1-Click Parameter Transfer to Cockpit',
    ],
  },
  {
    step: 4,
    title: 'Strategy Synthesizer & Condition Builder',
    badge: 'Deterministic No-AI Mode',
    icon: Cpu,
    color: 'text-purple-400',
    bg: 'bg-purple-500/10',
    border: 'border-purple-500/30',
    description:
      'Build exact BUY_CE and BUY_PE condition rows without AI, paste Python/MQL5 logic, validate JSON risk configs, run 1-second replay tests, and deploy to Paper Mode.',
    highlights: [
      'No-AI Condition Builder (20+ Indicators)',
      'Python / MQL5 Code & Rule Validator',
      '1-Second Causal Tick Replay & Cost Gate',
      'Deploy Verified Rules to Scalper Cockpit',
    ],
  },
  {
    step: 5,
    title: 'Broker API & Local Bridge Settings',
    badge: 'Paper Default',
    icon: Server,
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/10',
    border: 'border-cyan-500/30',
    description:
      'Configure Flattrade Pi or Zerodha Kite Connect adapters and local MCP endpoints in Workspace Settings with zero third-party key retention.',
    highlights: [
      'Flattrade Pi & Zerodha Kite Adapters',
      'Local Model Context Protocol (MCP) Bridge',
      'Paper Fills with Configurable Slippage & Fees',
      'Session-Scoped Credential Management',
    ],
  },
];

export const SystemOverviewModal: React.FC<SystemOverviewModalProps> = ({
  isOpen,
  onClose,
  onStartTrading,
}) => {
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  if (!isOpen) return null;

  const currentStep = OVERVIEW_STEPS[activeStepIndex];
  const StepIcon = currentStep.icon;

  const handleNext = () => {
    if (activeStepIndex < OVERVIEW_STEPS.length - 1) {
      setActiveStepIndex(activeStepIndex + 1);
    } else {
      if (typeof onStartTrading === 'function') {
        onStartTrading();
      } else {
        onClose();
      }
    }
  };

  const handlePrev = () => {
    if (activeStepIndex > 0) {
      setActiveStepIndex(activeStepIndex - 1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-orange-500/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 border border-orange-500/30 flex items-center justify-center text-orange-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white">
                  Aureus Workspace Guide
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/10 text-orange-300 border border-orange-500/30 font-bold">
                  5 Modules
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Strategy Construction, Replay Testing &amp; Paper Execution Overview
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (typeof onStartTrading === 'function') {
                  onStartTrading();
                } else {
                  onClose();
                }
              }}
              className="px-3 py-1.5 bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/40 rounded-xl text-xs font-mono font-bold transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Start Scalping</span>
            </button>
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 text-xs font-mono font-medium transition-colors cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>

        {/* Step Indicator Tabs */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-4 py-2 overflow-x-auto scrollbar-thin">
          {OVERVIEW_STEPS.map((s, idx) => (
            <button
              key={s.step}
              onClick={() => setActiveStepIndex(idx)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono transition-all cursor-pointer whitespace-nowrap ${
                activeStepIndex === idx
                  ? 'bg-orange-500/20 text-orange-300 border border-orange-500/40 font-bold'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center font-bold ${
                activeStepIndex === idx ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-400'
              }`}>
                {s.step}
              </span>
              <span className="hidden sm:inline">{s.title.split(' ')[0]}</span>
            </button>
          ))}
        </div>

        {/* Active Step Content */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[calc(90vh-200px)]">
          <div className="flex items-start gap-4">
            <div className={`w-14 h-14 rounded-2xl ${currentStep.bg} border ${currentStep.border} flex items-center justify-center ${currentStep.color} shrink-0`}>
              <StepIcon className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${currentStep.bg} ${currentStep.color} border ${currentStep.border} font-bold`}>
                  {currentStep.badge}
                </span>
                <span className="text-xs font-mono text-slate-500">Step {currentStep.step} of 5</span>
              </div>
              <h3 className="text-xl font-bold text-white">{currentStep.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{currentStep.description}</p>
            </div>
          </div>

          {/* Highlights Grid */}
          <div className="space-y-2 pt-2">
            <span className="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider block">
              Core Capabilities:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {currentStep.highlights.map((h, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center gap-2 text-xs text-slate-200 font-mono"
                >
                  <CheckCircle2 className={`w-4 h-4 ${currentStep.color} shrink-0`} />
                  <span>{h}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Skip Overview
          </button>

          <div className="flex items-center gap-2">
            {activeStepIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="px-4 py-2 rounded-xl text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
              >
                Previous
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl text-xs font-mono font-bold bg-gradient-to-r from-orange-500 to-amber-400 hover:from-orange-400 hover:to-amber-300 text-slate-950 shadow-lg shadow-orange-500/20 flex items-center gap-2 transition-all cursor-pointer"
            >
              <span>{activeStepIndex === OVERVIEW_STEPS.length - 1 ? 'Start Algorithmic Scalping' : 'Next Module'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
