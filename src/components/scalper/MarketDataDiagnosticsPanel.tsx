/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Real-time Market Data Engine Diagnostics card.
 * Displays live connection status, tick rate, WebSocket subscription count,
 * measured internal cache p50/p95/p99 processing latency, last tick age, and stale symbols.
 */

import React, { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Radio } from 'lucide-react';
import { useMarketStreamDiagnostics } from '../../services/market/marketStreamClient.ts';

interface MarketDataDiagnosticsPanelProps {
  feedAuthenticated: boolean;
}

export const MarketDataDiagnosticsPanel: React.FC<MarketDataDiagnosticsPanelProps> = React.memo(
  ({ feedAuthenticated }) => {
    const { diagnostics, clientWsConnected } = useMarketStreamDiagnostics();
    const [showStaleDetails, setShowStaleDetails] = useState(false);

    const wsStatus = diagnostics?.wsStatus || 'DISCONNECTED';
    const staleList = diagnostics?.staleInstruments || [];
    const lat = diagnostics?.cacheLatencyMs;
    const oauthReady = diagnostics?.oauthAuthenticated ?? feedAuthenticated;
    const wsAuthed = diagnostics?.wsAuthenticated ?? wsStatus === 'CONNECTED';
    const confirmedSubs = diagnostics?.confirmedSubscriptionCount ?? diagnostics?.subscriptionCount ?? 0;
    const liveTicksReady = diagnostics?.liveTickReceived ?? (diagnostics?.totalTicksProcessed ?? 0) > 0;
    const feedOperational = diagnostics?.feedOperational ?? (oauthReady && wsAuthed && confirmedSubs > 0 && liveTicksReady);

    const statusBadgeClass =
      wsStatus === 'CONNECTED'
        ? staleList.length > 0
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
        : wsStatus === 'AUTH_FAILED'
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
        : wsStatus === 'CONNECTING' || wsStatus === 'RECONNECTING' || wsStatus === 'AUTHENTICATING'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
        : 'bg-slate-800 text-slate-400 border-slate-700';

    const lastTickTimeText = diagnostics?.lastTickAt
      ? new Date(diagnostics.lastTickAt).toLocaleTimeString('en-IN', { hour12: false })
      : 'N/A';

    return (
      <div
        data-testid="market-data-diagnostics-panel"
        className="bg-slate-900/90 rounded-2xl border border-slate-800 p-3 shadow-xl space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Radio className="w-4 h-4 text-cyan-400 shrink-0" />
            <h3 className="text-xs font-bold text-slate-100 uppercase tracking-wider font-mono whitespace-nowrap">
              PiConnectWSAPI Feed Diagnostics
            </h3>
            <span className={`text-[10px] px-2 py-0.5 rounded-md font-mono font-bold border whitespace-nowrap ${statusBadgeClass}`}>
              {feedAuthenticated ? `BROKER WS: ${wsStatus}` : 'BROKER WS: OFFLINE'}
            </span>
            <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap tabular-nums">
              OAuth {oauthReady ? 'OK' : 'OFF'} · WS Auth {wsAuthed ? 'OK' : 'NO'} · Subs {confirmedSubs} · Ticks {liveTicksReady ? 'LIVE' : 'WAIT'} · Stream {clientWsConnected ? 'LINKED' : 'RETRY'} · {feedOperational ? 'OPERATIONAL' : 'STANDBY'}
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
            <span className="whitespace-nowrap">
              Last Tick <strong className="text-slate-200">{lastTickTimeText}</strong>
            </span>
            <span className="whitespace-nowrap min-w-[78px] text-right">
              Age{' '}
              <strong
                className={
                  diagnostics?.lastTickAgeMs != null && diagnostics.lastTickAgeMs > (diagnostics?.staleThresholdMs ?? 5000)
                    ? 'text-rose-400'
                    : 'text-emerald-400'
                }
              >
                {diagnostics?.lastTickAgeMs !== null && diagnostics?.lastTickAgeMs !== undefined
                  ? `${diagnostics.lastTickAgeMs} ms`
                  : 'N/A'}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px] font-mono tabular-nums">
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">TICK RATE</span>
            <span className="font-bold text-emerald-300 whitespace-nowrap block">
              {diagnostics ? `${diagnostics.tickRatePerSec.toFixed(1)} / sec` : 'N/A'}
            </span>
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">
              Total {diagnostics ? diagnostics.totalTicksProcessed.toLocaleString('en-IN') : '0'}
            </span>
          </div>

          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">SUBSCRIPTIONS</span>
            <span className="font-bold text-cyan-300 whitespace-nowrap block">
              {confirmedSubs} / {diagnostics ? diagnostics.subscriptionCount : 0} tokens
            </span>
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">
              Reconnects {diagnostics?.reconnectCount ?? 0}
            </span>
          </div>

          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">CACHE p50 LATENCY</span>
            <span className="font-bold text-amber-300 whitespace-nowrap block">
              {lat && lat.sampleCount > 0 ? `${lat.p50Ms.toFixed(3)} ms` : 'N/A'}
            </span>
            <span className="text-[10px] text-slate-500 block truncate">Internal parse/cache</span>
          </div>

          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">CACHE p95 / p99</span>
            <span className="font-bold text-amber-300 whitespace-nowrap block">
              {lat && lat.sampleCount > 0
                ? `${lat.p95Ms.toFixed(3)} / ${lat.p99Ms.toFixed(3)} ms`
                : 'N/A'}
            </span>
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">
              Max {lat && lat.sampleCount > 0 ? `${lat.maxMs.toFixed(3)} ms` : 'N/A'}
            </span>
          </div>

          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">LAST HEARTBEAT</span>
            <span className="font-bold text-slate-200 whitespace-nowrap block">
              {diagnostics?.lastHeartbeatAt
                ? new Date(diagnostics.lastHeartbeatAt).toLocaleTimeString('en-IN', { hour12: false })
                : 'N/A'}
            </span>
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">15s WS Keepalive</span>
          </div>

          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2 min-w-0">
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">STALE TOKENS</span>
            <div className="flex items-center justify-between gap-1">
              <span className={`font-bold whitespace-nowrap ${staleList.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {staleList.length} stale
              </span>
              {staleList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStaleDetails((v) => !v)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  {showStaleDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
            <span className="text-[10px] text-slate-500 block whitespace-nowrap">
              Cutoff &gt; {diagnostics?.staleThresholdMs ?? 5000} ms
            </span>
          </div>
        </div>

        {diagnostics?.lastError && (
          <div className="px-3 py-1.5 rounded-lg bg-rose-950/40 border border-rose-500/30 text-[11px] font-mono text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{diagnostics.lastError}</span>
          </div>
        )}

        {showStaleDetails && staleList.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80 text-[10px] font-mono">
            {staleList.slice(0, 12).map((item) => (
              <span
                key={item.key}
                className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/30 whitespace-nowrap"
              >
                {item.tradingSymbol || item.key} ({item.ageMs !== null ? `${item.ageMs}ms` : 'never ticked'})
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }
);
