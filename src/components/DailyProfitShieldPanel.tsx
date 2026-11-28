/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Lock, Percent, RotateCcw, Shield, TrendingUp } from 'lucide-react';
import type { ProfitLockMetrics } from '../utils/profitLock.ts';

interface DailyProfitShieldPanelProps {
  enabled: boolean;
  profitActivationPct: number;
  metrics: ProfitLockMetrics;
  onToggleEnabled: () => void;
  onChangeActivationPct: (pct: number) => void;
  onReset: () => void;
  onSimulateTest: () => void;
}

const PRESET_PROFIT_PCTS = [5, 8, 10, 15, 20];

export const DailyProfitShieldPanel: React.FC<DailyProfitShieldPanelProps> = ({
  enabled,
  profitActivationPct,
  metrics,
  onToggleEnabled,
  onChangeActivationPct,
  onReset,
  onSimulateTest,
}) => {
  const statusBadgeText = metrics.triggered
    ? `PROFIT SECURED (₹${(metrics.lockedFloorInr ?? metrics.realizedPnl).toLocaleString('en-IN')})`
    : !enabled
    ? 'DISABLED'
    : metrics.armed && metrics.lockedFloorInr !== null
    ? `LOCK ARMED (₹${metrics.lockedFloorInr.toLocaleString('en-IN')})`
    : `SCANNING (${profitActivationPct}%)`;

  const meterWidthPct = metrics.triggered
    ? 100
    : metrics.armed
    ? Math.min(
        100,
        Math.max(
          15,
          metrics.trailingCushionInr > 0
            ? (metrics.cushionAboveFloorInr / metrics.trailingCushionInr) * 100
            : 100
        )
      )
    : Math.min(100, Math.max(metrics.realizedPnl > 0 ? 5 : 0, metrics.progressToArmRatio * 100));

  return (
    <div
      data-testid="daily-profit-shield-panel"
      className={`rounded-2xl border p-5 shadow-xl space-y-4 transition-all ${
        metrics.triggered
          ? 'bg-emerald-950/35 border-emerald-500/60 shadow-emerald-950/30'
          : enabled && metrics.armed
          ? 'bg-slate-900/95 border-cyan-500/40'
          : enabled
          ? 'bg-slate-900/90 border-slate-800'
          : 'bg-slate-900/60 border-slate-800/80 opacity-80'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
              metrics.triggered
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                : enabled && metrics.armed
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-400'
                : enabled
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-slate-800 border-slate-700 text-slate-500'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-100">Daily Profit Shield</h3>
              <span
                data-testid="profit-shield-status-badge"
                className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                  metrics.triggered
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : !enabled
                    ? 'bg-slate-800 text-slate-400 border border-slate-700'
                    : metrics.armed
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                {statusBadgeText}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Trails profit in background after target hit &amp; stops day on pullback to floor
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleEnabled}
          aria-pressed={enabled}
          aria-label="Toggle Daily Profit Shield"
          title={enabled ? 'Disable Daily Profit Shield' : 'Enable Daily Profit Shield'}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
            enabled ? 'bg-emerald-500' : 'bg-slate-700'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
              enabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Single User Control: Profit Limit % (5% - 20% or Custom) */}
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
            <Percent className="w-3 h-3 text-emerald-400" />
            <span>Daily Profit Target %</span>
          </label>
          <span
            data-testid="profit-shield-goal-readout"
            className="text-[11px] font-mono font-bold text-emerald-400"
          >
            {metrics.profitActivationPct}% (₹
            {metrics.activationTargetInr.toLocaleString('en-IN', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
            )
          </span>
        </div>

        <div className="grid grid-cols-6 gap-1">
          {PRESET_PROFIT_PCTS.map((pct) => (
            <button
              key={pct}
              type="button"
              disabled={!enabled}
              onClick={() => onChangeActivationPct(pct)}
              className={`py-1 rounded text-[10px] font-mono font-semibold transition-all cursor-pointer ${
                profitActivationPct === pct
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800'
              } disabled:opacity-50`}
            >
              {pct}%
            </button>
          ))}
          <input
            type="number"
            aria-label="Custom Daily Profit Limit %"
            disabled={!enabled}
            min={1}
            max={100}
            step="1"
            value={profitActivationPct}
            onChange={(e) => {
              const num = Number(e.target.value);
              if (Number.isFinite(num) && num >= 1 && num <= 100) {
                onChangeActivationPct(num);
              }
            }}
            className="px-1.5 py-1 bg-slate-950 border border-slate-700 rounded text-[10px] font-mono text-emerald-300 text-right outline-none focus:border-emerald-500 disabled:opacity-50"
          />
        </div>
      </div>

      {/* Live Background Profit Tracking Meter */}
      <div className="space-y-2 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs font-mono">
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <div>
            <span className="text-[10px] text-slate-400 block">BOOKED P&amp;L</span>
            <span
              className={`font-bold ${
                metrics.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {metrics.realizedPnl >= 0
                ? `+₹${metrics.realizedPnl.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                : `-₹${Math.abs(metrics.realizedPnl).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
            </span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 block">PEAK BOOKED</span>
            <span className="font-bold text-cyan-300">
              +₹{metrics.peakRealizedProfitInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-slate-400 block">LOCKED FLOOR</span>
            <span
              data-testid="profit-shield-locked-floor"
              className={`font-bold ${
                metrics.lockedFloorInr !== null ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {metrics.lockedFloorInr !== null
                ? `₹${metrics.lockedFloorInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                : `Wait ₹${metrics.activationTargetInr.toLocaleString('en-IN')}`}
            </span>
          </div>
        </div>

        {/* Progress / Cushion Bar */}
        <div className="w-full bg-slate-900 h-2.5 rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full transition-all duration-300 ${
              metrics.triggered
                ? 'bg-emerald-400'
                : metrics.armed
                ? 'bg-cyan-400'
                : 'bg-emerald-500/80'
            }`}
            style={{ width: `${meterWidthPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-0.5">
          <span>
            Trailing Cushion: ₹{metrics.trailingCushionInr.toLocaleString('en-IN')} ({metrics.trailingCushionPct}%)
          </span>
          <span>
            Open Dip Room: -₹{metrics.openDipAllowanceInr.toLocaleString('en-IN')} ({metrics.openDipAllowancePct}%)
          </span>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
          {metrics.armed ? (
            <Lock className="w-3 h-3 text-emerald-400" />
          ) : (
            <Shield className="w-3 h-3 text-cyan-400" />
          )}
          <span>
            {metrics.triggered
              ? 'Day Trading Locked Until Reset'
              : metrics.armed
              ? 'Trailing Profit Floor Active'
              : 'Arms Automatically at Profit Goal'}
          </span>
        </span>

        {metrics.triggered ? (
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-all cursor-pointer shadow-md"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Profit Shield</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSimulateTest}
            disabled={!enabled}
            title="Simulate hitting daily profit target and locking the floor for the day"
            className="px-2.5 py-1 rounded-lg text-[10px] font-mono font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-all cursor-pointer disabled:opacity-50"
          >
            <span>Test Profit Lock</span>
          </button>
        )}
      </div>
    </div>
  );
};
