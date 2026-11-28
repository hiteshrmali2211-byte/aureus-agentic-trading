/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Isolated Live Option Chain Matrix Panel subscribed to MarketStreamStore.
 * Updates CE/PE LTP, Bid/Ask, IV, Delta/Gamma/Theta/Vega, Volume, OI, OI Chg, and ATM highlights
 * every 75 ms when new WebSocket ticks arrive, strictly showing "N/A" for unavailable fields
 * (never showing 0 or synthetic offsets in live mode).
 */

import React from 'react';
import { AlertTriangle, Layers, RefreshCw } from 'lucide-react';
import type { IndianIndexSymbol, IndianOptionChainData } from '../../types/index.ts';
import {
  useLiveOptionChain,
  useLiveSpotsData,
  useMarketStreamDiagnostics,
} from '../../services/market/marketStreamClient.ts';

interface OptionChainMatrixPanelProps {
  selectedSymbol: IndianIndexSymbol;
  chainMode: 'top5' | 'full';
  onChangeChainMode: (mode: 'top5' | 'full') => void;
  isChainLoading: boolean;
  onManualRefresh: () => void;
  feedAuthenticated: boolean;
  sandboxReplayActive: boolean;
  fallbackChain: IndianOptionChainData | null;
  onQuickScalp: (optionType: 'CE' | 'PE', strikePrice: number) => void;
}

function fmtPrice(val: number | null | undefined, decimals: number = 1): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'N/A';
  return `₹${val.toFixed(decimals)}`;
}

function fmtBidAsk(bid: number | null | undefined, ask: number | null | undefined): string {
  const b = typeof bid === 'number' && Number.isFinite(bid) ? bid.toFixed(2) : 'N/A';
  const a = typeof ask === 'number' && Number.isFinite(ask) ? ask.toFixed(2) : 'N/A';
  if (b === 'N/A' && a === 'N/A') return 'N/A';
  return `${b} / ${a}`;
}

function fmtGreek(val: number | null | undefined, decimals: number = 2): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'N/A';
  return val.toFixed(decimals);
}

function fmtOi(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'N/A';
  if (Math.abs(val) >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return String(Math.round(val));
}

function fmtOiChg(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 'N/A';
  const prefix = val > 0 ? '+' : '';
  if (Math.abs(val) >= 1000) return `${prefix}${(val / 1000).toFixed(1)}k`;
  return `${prefix}${Math.round(val)}`;
}

export const OptionChainMatrixPanel: React.FC<OptionChainMatrixPanelProps> = React.memo(
  ({
    selectedSymbol,
    chainMode,
    onChangeChainMode,
    isChainLoading,
    onManualRefresh,
    feedAuthenticated,
    sandboxReplayActive,
    fallbackChain,
    onQuickScalp,
  }) => {
    const chainSlice = useLiveOptionChain(selectedSymbol, chainMode);
    const spotsSlice = useLiveSpotsData();
    const diagSlice = useMarketStreamDiagnostics();

    const liveChain =
      chainSlice.chain && chainSlice.chain.symbol === selectedSymbol ? chainSlice.chain : null;
    const displayChain =
      liveChain || (!feedAuthenticated && sandboxReplayActive ? fallbackChain : null);

    const strikes = displayChain?.strikes || [];
    const totalCeOi = displayChain?.totalCeOi ?? null;
    const totalPeOi = displayChain?.totalPeOi ?? null;
    const pcr = displayChain?.pcr ?? null;
    const expiryLabel = displayChain?.expiryDate || (feedAuthenticated ? 'Discovering Expiry...' : 'Expiry N/A');
    const dteLabel =
      typeof displayChain?.daysToExpiry === 'number' && Number.isFinite(displayChain.daysToExpiry)
        ? `${displayChain.daysToExpiry.toFixed(1)}d`
        : 'N/A';

    const liveSpot = spotsSlice.spots[selectedSymbol]?.price ?? displayChain?.spotPrice ?? null;

    return (
      <div
        data-testid="option-chain-matrix-panel"
        className="bg-slate-900/90 rounded-2xl border border-slate-800 p-3.5 sm:p-4 shadow-xl space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-100 whitespace-nowrap">
                {selectedSymbol} Option Chain Matrix
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-400">
              <span className="text-amber-300">
                Exp {expiryLabel} {dteLabel !== 'N/A' ? `(${dteLabel})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-cyan-300">PCR {pcr !== null ? pcr.toFixed(2) : 'N/A'}</span>
              <span aria-hidden="true">·</span>
              <span>CE OI {fmtOi(totalCeOi)}</span>
              <span aria-hidden="true">·</span>
              <span>PE OI {fmtOi(totalPeOi)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
              <button
                type="button"
                onClick={() => onChangeChainMode('top5')}
                className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  chainMode === 'top5'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Focus on ITM2, ITM1, ATM, OTM1, OTM2"
              >
                Top 5 Strikes
              </button>
              <button
                type="button"
                onClick={() => onChangeChainMode('full')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  chainMode === 'full'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Full 17 Strikes
              </button>
            </div>

            <button
              type="button"
              onClick={onManualRefresh}
              disabled={isChainLoading}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              title="Re-discover option contracts & refresh WS subscription"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChainLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {displayChain?.unavailableReason && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs font-mono flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{displayChain.unavailableReason}</span>
          </div>
        )}

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto border border-slate-800/80 rounded-xl">
          <table className="w-full text-left text-[10px] font-mono tabular-nums">
            <thead className="sticky top-0 bg-slate-950 text-slate-400 border-b border-slate-800 z-10 text-[10px]">
              <tr>
                <th className="py-2 px-1.5 text-center text-emerald-400 bg-emerald-950/20 whitespace-nowrap">CALL</th>
                <th className="py-2 px-1.5 text-right whitespace-nowrap">OI/Chg</th>
                <th className="py-2 px-1.5 text-right whitespace-nowrap">Vol</th>
                <th className="py-2 px-1.5 text-right whitespace-nowrap">IV/Δ</th>
                <th className="py-2 px-1.5 text-right whitespace-nowrap min-w-[78px]">Bid/Ask</th>
                <th className="py-2 px-1.5 text-right whitespace-nowrap min-w-[66px]">LTP</th>
                <th className="py-2 px-2 text-center bg-slate-900 text-amber-300 font-bold whitespace-nowrap min-w-[76px]">
                  STRIKE
                </th>
                <th className="py-2 px-1.5 text-left whitespace-nowrap min-w-[66px]">LTP</th>
                <th className="py-2 px-1.5 text-left whitespace-nowrap min-w-[78px]">Bid/Ask</th>
                <th className="py-2 px-1.5 text-left whitespace-nowrap">IV/Δ</th>
                <th className="py-2 px-1.5 text-left whitespace-nowrap">Vol</th>
                <th className="py-2 px-1.5 text-left whitespace-nowrap">OI/Chg</th>
                <th className="py-2 px-1.5 text-center text-rose-400 bg-rose-950/20 whitespace-nowrap">PUT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {strikes.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 px-4 text-center text-slate-400">
                    {feedAuthenticated
                      ? `Waiting for Flattrade GetOptionChain + WS stream ticks (${diagSlice.diagnostics?.wsStatus || 'CONNECTING'}). No synthetic data will be substituted.`
                      : sandboxReplayActive
                      ? 'Initializing replay chain...'
                      : 'Live Broker Feed offline & Sandbox Replay disabled. Connect Flattrade OAuth (or enable Sandbox Replay for offline testing). Spot: ' +
                        (liveSpot !== null ? `₹${liveSpot.toFixed(2)}` : 'N/A')}
                  </td>
                </tr>
              ) : (
                strikes.map((s) => {
                  const isAtm = s.isAtm;
                  const ceGreeksTitle = `IV: ${fmtGreek(s.ceIv, 1)}% | Delta: ${fmtGreek(s.ceDelta)} | Gamma: ${fmtGreek(s.ceGamma, 4)} | Theta: ${fmtGreek(s.ceTheta)} | Vega: ${fmtGreek(s.ceVega)}`;
                  const peGreeksTitle = `IV: ${fmtGreek(s.peIv, 1)}% | Delta: ${fmtGreek(s.peDelta)} | Gamma: ${fmtGreek(s.peGamma, 4)} | Theta: ${fmtGreek(s.peTheta)} | Vega: ${fmtGreek(s.peVega)}`;

                  return (
                    <tr
                      key={s.strikePrice}
                      className={`transition-colors hover:bg-slate-800/40 text-[10px] ${
                        isAtm ? 'bg-amber-500/15 font-bold' : ''
                      }`}
                    >
                      <td className="py-1.5 px-1.5 text-center bg-emerald-950/10">
                        <button
                          type="button"
                          onClick={() => onQuickScalp('CE', s.strikePrice)}
                          title={`Scalp ${selectedSymbol} ${s.strikePrice} CE`}
                          className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/30 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Buy CE
                        </button>
                      </td>

                      <td className={`py-1.5 px-1.5 text-right whitespace-nowrap tabular-nums ${s.isItmCe ? 'text-emerald-200' : 'text-slate-400'}`}>
                        <div>{fmtOi(s.ceOi)}</div>
                        <div className={`text-[9px] ${(s.ceOiChange ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtOiChg(s.ceOiChange)}
                        </div>
                      </td>

                      <td className="py-1.5 px-1.5 text-right text-slate-400 whitespace-nowrap tabular-nums">
                        {fmtOi(s.ceVolume)}
                      </td>

                      <td className="py-1.5 px-1.5 text-right text-slate-300 whitespace-nowrap tabular-nums" title={ceGreeksTitle}>
                        <div>{s.ceIv !== null && s.ceIv !== undefined ? `${s.ceIv.toFixed(1)}%` : 'N/A'}</div>
                        <div className="text-[9px] text-slate-400">Δ{fmtGreek(s.ceDelta)}</div>
                      </td>

                      <td className="py-1.5 px-1.5 text-right text-slate-400 whitespace-nowrap tabular-nums">
                        {fmtBidAsk(s.ceBid, s.ceAsk)}
                      </td>

                      <td className="py-1.5 px-1.5 text-right font-bold text-slate-100 whitespace-nowrap tabular-nums text-[11px]">
                        {fmtPrice(s.ceLtp, 2)}
                      </td>

                      <td
                        className={`py-1.5 px-2 text-center font-bold font-mono whitespace-nowrap tabular-nums text-[11px] ${
                          isAtm
                            ? 'bg-amber-500/30 text-amber-200 border-x border-amber-500/50'
                            : 'bg-slate-950/80 text-slate-200 border-x border-slate-800'
                        }`}
                      >
                        {s.strikePrice}
                        {isAtm && <span className="ml-1 text-[8px] text-amber-400">ATM</span>}
                      </td>

                      <td className="py-1.5 px-1.5 text-left font-bold text-slate-100 whitespace-nowrap tabular-nums text-[11px]">
                        {fmtPrice(s.peLtp, 2)}
                      </td>

                      <td className="py-1.5 px-1.5 text-left text-slate-400 whitespace-nowrap tabular-nums">
                        {fmtBidAsk(s.peBid, s.peAsk)}
                      </td>

                      <td className="py-1.5 px-1.5 text-left text-slate-300 whitespace-nowrap tabular-nums" title={peGreeksTitle}>
                        <div>{s.peIv !== null && s.peIv !== undefined ? `${s.peIv.toFixed(1)}%` : 'N/A'}</div>
                        <div className="text-[9px] text-slate-400">Δ{fmtGreek(s.peDelta)}</div>
                      </td>

                      <td className="py-1.5 px-1.5 text-left text-slate-400 whitespace-nowrap tabular-nums">
                        {fmtOi(s.peVolume)}
                      </td>

                      <td className={`py-1.5 px-1.5 text-left whitespace-nowrap tabular-nums ${s.isItmPe ? 'text-rose-200' : 'text-slate-400'}`}>
                        <div>{fmtOi(s.peOi)}</div>
                        <div className={`text-[9px] ${(s.peOiChange ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtOiChg(s.peOiChange)}
                        </div>
                      </td>

                      <td className="py-1.5 px-1.5 text-center bg-rose-950/10">
                        <button
                          type="button"
                          onClick={() => onQuickScalp('PE', s.strikePrice)}
                          title={`Scalp ${selectedSymbol} ${s.strikePrice} PE`}
                          className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Buy PE
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
);
