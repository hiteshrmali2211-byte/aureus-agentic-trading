/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Isolated WebSocket-driven Index Switcher + Live Spot & Futures Metrics Bar.
 * Subscribes directly to MarketStreamStore slices via useSyncExternalStore so
 * 50-100ms tick bursts only re-render this compact strip instead of the entire dashboard.
 */

import React from 'react';
import type { IndianIndexSymbol, IndianOptionChainData } from '../../types/index.ts';
import { INDIAN_INDICES, calculateAtmStrike } from '../../utils/indianFnoCalculations.ts';
import {
  useLiveOptionChain,
  useLiveSpotsData,
  useMarketStreamDiagnostics,
} from '../../services/market/marketStreamClient.ts';

interface LiveIndexSwitcherProps {
  selectedSymbol: IndianIndexSymbol;
  onSelectSymbol: (sym: IndianIndexSymbol) => void;
  feedAuthenticated: boolean;
  sandboxReplayActive: boolean;
}

export const LiveIndexSwitcherCards: React.FC<LiveIndexSwitcherProps> = React.memo(
  ({ selectedSymbol, onSelectSymbol, feedAuthenticated, sandboxReplayActive }) => {
    const spotsSlice = useLiveSpotsData();

    return (
      <div className="w-full lg:w-[360px] shrink-0 grid grid-cols-2 gap-2">
        {(['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY'] as IndianIndexSymbol[]).map((sym) => {
          const cfg = INDIAN_INDICES[sym];
          const liveSpot = spotsSlice.spots[sym];
          const hasLivePrice = typeof liveSpot?.price === 'number' && liveSpot.price > 0;
          const displayText = hasLivePrice
            ? `₹${liveSpot!.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : !feedAuthenticated && sandboxReplayActive
            ? `₹${cfg.defaultSpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : 'N/A';
          const isSelected = selectedSymbol === sym;
          return (
            <button
              key={sym}
              type="button"
              onClick={() => onSelectSymbol(sym)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors flex flex-col items-start min-w-0 cursor-pointer border ${
                isSelected
                  ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-slate-950 border-amber-400 shadow-md shadow-orange-500/15'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
            >
              <div className="w-full flex items-center justify-between gap-1.5 min-w-0">
                <span className="truncate">{sym}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] opacity-75 font-mono">({cfg.exchange})</span>
                  {hasLivePrice && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${liveSpot?.isStale ? 'bg-amber-400' : 'bg-emerald-400'}`}
                      title={liveSpot?.isStale ? 'Stale WS Tick' : 'Live WS Tick'}
                    />
                  )}
                </div>
              </div>
              <span
                className={`w-full truncate text-left text-[10px] font-mono tabular-nums whitespace-nowrap mt-0.5 ${
                  isSelected ? 'text-slate-900 font-black' : 'text-slate-400'
                }`}
              >
                Lot {cfg.lotSize} · {displayText}
              </span>
            </button>
          );
        })}
      </div>
    );
  }
);

interface LiveSpotAndFuturesBarProps {
  selectedSymbol: IndianIndexSymbol;
  chainMode: 'top5' | 'full';
  feedAuthenticated: boolean;
  sandboxReplayActive: boolean;
  fallbackChain: IndianOptionChainData | null;
}

export const LiveSpotAndFuturesBar: React.FC<LiveSpotAndFuturesBarProps> = React.memo(
  ({ selectedSymbol, chainMode, feedAuthenticated, sandboxReplayActive, fallbackChain }) => {
    const spotsSlice = useLiveSpotsData();
    const chainSlice = useLiveOptionChain(selectedSymbol, chainMode);
    const diagSlice = useMarketStreamDiagnostics();
    const indexConfig = INDIAN_INDICES[selectedSymbol];

    const liveChain =
      chainSlice.chain && chainSlice.chain.symbol === selectedSymbol ? chainSlice.chain : null;
    const effectiveChain = liveChain || (!feedAuthenticated && sandboxReplayActive ? fallbackChain : null);

    const liveSpotEntry = spotsSlice.spots[selectedSymbol];
    const spotVal =
      (liveSpotEntry?.price && liveSpotEntry.price > 0 ? liveSpotEntry.price : null) ??
      (effectiveChain?.spotPrice && effectiveChain.spotPrice > 0 ? effectiveChain.spotPrice : null);

    const liveFuturesEntry = spotsSlice.futures[selectedSymbol];
    const futuresVal =
      (liveFuturesEntry?.ltp && liveFuturesEntry.ltp > 0 ? liveFuturesEntry.ltp : null) ??
      (effectiveChain?.futuresPrice && effectiveChain.futuresPrice > 0 ? effectiveChain.futuresPrice : null);
    const futuresSymbol = liveFuturesEntry?.tradingSymbol || effectiveChain?.futuresTradingSymbol || null;

    const atmVal = spotVal !== null ? calculateAtmStrike(spotVal, indexConfig.strikeInterval) : null;
    const pcrVal = effectiveChain?.pcr ?? null;
    const maxPainVal = effectiveChain?.maxPain ?? null;
    const vixVal = spotsSlice.indiaVix ?? effectiveChain?.indiaVix ?? null;

    const diag = diagSlice.diagnostics;
    const cacheP50 = diag?.cacheLatencyMs.sampleCount ? diag.cacheLatencyMs.p50Ms : null;

    return (
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-4 border-t border-slate-800/80 text-xs font-mono">
        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0" data-testid="live-spot-metric">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">SPOT PRICE</span>
          <span className="text-sm font-bold text-slate-100 tabular-nums whitespace-nowrap block">
            {spotVal !== null
              ? `₹${spotVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : 'N/A'}
          </span>
          <span
            className={`block text-[10px] tabular-nums whitespace-nowrap truncate ${
              liveSpotEntry?.changePercent !== undefined && spotVal !== null
                ? liveSpotEntry.changePercent >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
                : 'text-slate-500'
            }`}
          >
            {liveSpotEntry?.changePercent !== undefined && spotVal !== null
              ? `${liveSpotEntry.changePercent >= 0 ? '+' : ''}${liveSpotEntry.changePercent.toFixed(2)}%`
              : sandboxReplayActive && !feedAuthenticated
              ? 'Sandbox Replay'
              : 'Feed Standby'}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0" data-testid="live-futures-metric">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">ACTIVE FUTURES</span>
          <span className="text-sm font-bold text-emerald-300 tabular-nums whitespace-nowrap block">
            {futuresVal !== null
              ? `₹${futuresVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-400 block truncate" title={futuresSymbol || undefined}>
            {futuresSymbol || 'No FUT Contract'}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">ATM / PCR</span>
          <span className="text-sm font-bold text-amber-300 tabular-nums whitespace-nowrap block truncate">
            {atmVal !== null ? atmVal : 'N/A'}{' '}
            <span className={pcrVal === null ? 'text-slate-400 text-xs' : pcrVal >= 1 ? 'text-emerald-400 text-xs' : 'text-rose-400 text-xs'}>
              {pcrVal !== null ? `· ${pcrVal.toFixed(2)}` : '· N/A'}
            </span>
          </span>
          <span className="text-[10px] text-slate-400 block tabular-nums whitespace-nowrap">
            Gap {indexConfig.strikeInterval}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">MAX PAIN LEVEL</span>
          <span className="text-sm font-bold text-cyan-300 tabular-nums whitespace-nowrap block">
            {maxPainVal !== null && maxPainVal > 0 ? maxPainVal : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-400 block truncate">
            {effectiveChain?.expiryDate ? effectiveChain.expiryDate : 'Expiry N/A'}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">INDIA VIX</span>
          <span className="text-sm font-bold text-purple-300 tabular-nums whitespace-nowrap block">
            {vixVal !== null ? vixVal.toFixed(2) : 'N/A'}
          </span>
          <span className="text-[10px] text-slate-400 block truncate">
            {vixVal !== null ? 'Live Index Feed' : 'Unavailable'}
          </span>
        </div>

        <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800 min-w-0">
          <span className="text-slate-400 block text-[10px] whitespace-nowrap">WS / CACHE p50</span>
          <span className="text-sm font-bold text-emerald-400 flex items-center gap-1.5 tabular-nums whitespace-nowrap">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                diag?.wsStatus === 'CONNECTED'
                  ? diag.staleCount > 0
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
                  : diag?.wsStatus === 'AUTH_FAILED'
                  ? 'bg-rose-400'
                  : diag?.wsStatus === 'CONNECTING' || diag?.wsStatus === 'RECONNECTING' || diag?.wsStatus === 'AUTHENTICATING'
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="truncate">
              {diag?.wsStatus === 'CONNECTED'
                ? cacheP50 !== null
                  ? `${cacheP50.toFixed(3)} ms`
                  : 'LIVE'
                : diag?.wsStatus || 'OFFLINE'}
            </span>
          </span>
          <span className="text-[10px] text-slate-400 block tabular-nums whitespace-nowrap">
            {diag ? `${diag.tickRatePerSec.toFixed(1)} ticks/s` : 'Standby'}
          </span>
        </div>
      </div>
    );
  }
);
