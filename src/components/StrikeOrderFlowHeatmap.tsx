import React, { useMemo, useState } from 'react';
import { Flame, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import type { IndianIndexSymbol } from '../types/index.ts';
import type { StrikeHeatmapSnapshot, StrikeSideFlowCell } from '../utils/strikeOrderFlowHeatmap.ts';

interface StrikeOrderFlowHeatmapProps {
  symbol: IndianIndexSymbol;
  snapshot: StrikeHeatmapSnapshot;
  isLiveStreaming: boolean;
  onQuickScalp: (side: 'CE' | 'PE', strikePrice: number) => void;
}

function getHeatCellClasses(cell: StrikeSideFlowCell): string {
  const isCe = cell.side === 'CE';

  if (cell.isBlast) {
    return isCe
      ? 'bg-emerald-500/25 border-amber-400 text-emerald-100 hover:bg-emerald-500/35'
      : 'bg-rose-500/25 border-amber-400 text-rose-100 hover:bg-rose-500/35';
  }

  if (cell.intensity >= 56) {
    return isCe
      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
      : 'bg-rose-500/15 border-rose-500/40 text-rose-200 hover:bg-rose-500/25';
  }

  if (cell.intensity >= 34) {
    return isCe
      ? 'bg-emerald-950/50 border-slate-800 text-slate-200 hover:border-emerald-500/40'
      : 'bg-rose-950/50 border-slate-800 text-slate-200 hover:border-rose-500/40';
  }

  return 'bg-slate-950/70 border-slate-800/80 text-slate-400 hover:border-slate-700 hover:text-slate-200';
}

export const StrikeOrderFlowHeatmap: React.FC<StrikeOrderFlowHeatmapProps> = ({
  symbol,
  snapshot,
  isLiveStreaming,
  onQuickScalp,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'blasts'>('all');

  const visibleRows = useMemo(() => {
    if (filterMode === 'blasts') {
      return snapshot.rows.filter((r) => r.hasBlast);
    }
    return snapshot.rows;
  }, [snapshot.rows, filterMode]);

  const biasText =
    snapshot.netMarketBias === 'CE_ACCUMULATION'
      ? 'Call Momentum Dominant'
      : snapshot.netMarketBias === 'PE_ACCUMULATION'
      ? 'Put Momentum Dominant'
      : 'Balanced Two-Way Flow';

  return (
    <section
      data-testid="strike-orderflow-heatmap"
      aria-label="Strike Order Flow Intensity Heatmap"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Live Strike Order-Flow Intensity Heatmap
            </h3>
            <span className="text-xs text-slate-500" aria-hidden="true">&middot;</span>
            <span className="text-xs font-mono tabular-nums text-amber-300">
              {snapshot.blastCount} Active {snapshot.blastCount === 1 ? 'Blast' : 'Blasts'}
            </span>
            <span className="text-xs text-slate-500" aria-hidden="true">&middot;</span>
            <span className="text-xs text-slate-400">
              {symbol} {isLiveStreaming ? 'Live Cadence' : 'Settled Snapshot'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Real-time CE vs PE liquidity pressure across strikes. Highlighted BLAST cells mark concentrated OI, volume, and tick surges. Click any cell to scalp.
          </p>
        </div>

        {/* Interactive Filter Segmented Control + Bias Indicator */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-xs font-mono text-slate-300 flex items-center gap-1.5">
            {snapshot.netMarketBias === 'CE_ACCUMULATION' ? (
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
            ) : snapshot.netMarketBias === 'PE_ACCUMULATION' ? (
              <ArrowDownRight className="w-3.5 h-3.5 text-rose-400" />
            ) : null}
            <span>{biasText}</span>
          </div>

          <div
            role="group"
            aria-label="Heatmap strike filter"
            className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs"
          >
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              data-testid="heatmap-filter-all"
              className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Strikes ({snapshot.rows.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('blasts')}
              data-testid="heatmap-filter-blasts"
              className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'blasts'
                  ? 'bg-slate-800 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Blasts Only ({snapshot.rows.filter((r) => r.hasBlast).length})
            </button>
          </div>
        </div>
      </div>

      {/* Strongest Liquidity Blast Summary Line */}
      {snapshot.strongestBlast ? (
        <div
          data-testid="strongest-blast-banner"
          className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-950/80 border border-amber-500/40 text-xs"
        >
          <div className="flex items-center gap-2 text-slate-200">
            <Flame className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-semibold text-amber-300">Peak Liquidity Blast:</span>
            <span className="font-mono tabular-nums font-bold text-slate-100">
              {symbol} {snapshot.strongestBlast.strikePrice} {snapshot.strongestBlast.side}
            </span>
            <span className="text-slate-500" aria-hidden="true">&middot;</span>
            <span className="font-mono tabular-nums text-slate-300">
              Intensity {snapshot.strongestBlast.intensity}/100
            </span>
            <span className="text-slate-500" aria-hidden="true">&middot;</span>
            <span className="font-mono tabular-nums text-slate-300">
              OI Imbalance {snapshot.strongestBlast.imbalancePct >= 0 ? '+' : ''}
              {snapshot.strongestBlast.imbalancePct}%
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onQuickScalp(snapshot.strongestBlast!.side, snapshot.strongestBlast!.strikePrice)
            }
            className="px-3 py-1 rounded-md text-[11px] font-semibold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
          >
            Scalp {snapshot.strongestBlast.strikePrice} {snapshot.strongestBlast.side}
          </button>
        </div>
      ) : null}

      {/* Heatmap Matrix Grid */}
      {visibleRows.length === 0 ? (
        <div className="py-8 text-center border border-slate-800/80 rounded-lg bg-slate-950/50 space-y-2">
          <p className="text-xs text-slate-400">
            No liquidity blasts detected above threshold on this tick.
          </p>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 text-amber-300 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Show All Strikes
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {/* Column Labels */}
          <div className="grid grid-cols-12 gap-2 px-1 text-[11px] font-mono text-slate-400">
            <div className="col-span-5 flex items-center justify-between pr-2">
              <span>CALL (CE) ORDER FLOW</span>
              <span>INTENSITY / DEPTH</span>
            </div>
            <div className="col-span-2 text-center">STRIKE</div>
            <div className="col-span-5 flex items-center justify-between pl-2">
              <span>INTENSITY / DEPTH</span>
              <span>PUT (PE) ORDER FLOW</span>
            </div>
          </div>

          {/* Strike Heatmap Rows */}
          <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-0.5">
            {visibleRows.map((row) => (
              <div
                key={row.strikePrice}
                data-testid={`heatmap-row-${row.strikePrice}`}
                className="grid grid-cols-12 gap-2 items-stretch"
              >
                {/* CE Heat Cell */}
                <button
                  type="button"
                  onClick={() => onQuickScalp('CE', row.strikePrice)}
                  data-testid={`heatmap-cell-ce-${row.strikePrice}`}
                  className={`col-span-5 p-2.5 rounded-lg border text-left transition-colors cursor-pointer relative overflow-hidden ${getHeatCellClasses(
                    row.ce
                  )}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold">₹{row.ce.ltp.toFixed(1)}</span>
                      <span className="text-[11px] opacity-80 truncate">
                        {row.ce.oiChange >= 0 ? '+' : ''}
                        {(row.ce.oiChange / 1000).toFixed(0)}k OI
                      </span>
                      {row.ce.isBlast && (
                        <span
                          data-testid={`heatmap-blast-ce-${row.strikePrice}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-bold tracking-tight shrink-0"
                        >
                          <Flame className="w-2.5 h-2.5" />
                          <span>BLAST</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] opacity-80">{row.ce.estimatedDepthLots}L</span>
                      <span className="font-bold text-xs w-8 text-right">{row.ce.intensity}</span>
                    </div>
                  </div>
                  {/* Proportional intensity bar */}
                  <div className="mt-1.5 h-1 w-full bg-slate-800/80 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        row.ce.isBlast ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${row.ce.intensity}%` }}
                    />
                  </div>
                </button>

                {/* Center Strike Marker */}
                <div
                  className={`col-span-2 rounded-lg border flex flex-col items-center justify-center px-1 font-mono tabular-nums ${
                    row.isAtm
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-950/90 border-slate-800 text-slate-200'
                  }`}
                >
                  <span className="text-xs font-bold">{row.strikePrice}</span>
                  <span className="text-[10px] text-slate-400">
                    {row.isAtm ? 'ATM' : row.dominantSide === 'BALANCED' ? 'EVEN' : `${row.dominantSide} LEAD`}
                  </span>
                </div>

                {/* PE Heat Cell */}
                <button
                  type="button"
                  onClick={() => onQuickScalp('PE', row.strikePrice)}
                  data-testid={`heatmap-cell-pe-${row.strikePrice}`}
                  className={`col-span-5 p-2.5 rounded-lg border text-left transition-colors cursor-pointer relative overflow-hidden ${getHeatCellClasses(
                    row.pe
                  )}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-xs w-8">{row.pe.intensity}</span>
                      <span className="text-[11px] opacity-80">{row.pe.estimatedDepthLots}L</span>
                    </div>
                    <div className="flex items-center justify-end gap-2 min-w-0">
                      {row.pe.isBlast && (
                        <span
                          data-testid={`heatmap-blast-pe-${row.strikePrice}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-bold tracking-tight shrink-0"
                        >
                          <Flame className="w-2.5 h-2.5" />
                          <span>BLAST</span>
                        </span>
                      )}
                      <span className="text-[11px] opacity-80 truncate">
                        {row.pe.oiChange >= 0 ? '+' : ''}
                        {(row.pe.oiChange / 1000).toFixed(0)}k OI
                      </span>
                      <span className="font-bold">₹{row.pe.ltp.toFixed(1)}</span>
                    </div>
                  </div>
                  {/* Proportional intensity bar */}
                  <div className="mt-1.5 h-1 w-full bg-slate-800/80 rounded-full overflow-hidden flex justify-end">
                    <div
                      className={`h-full transition-all duration-200 ${
                        row.pe.isBlast ? 'bg-amber-400' : 'bg-rose-400'
                      }`}
                      style={{ width: `${row.pe.intensity}%` }}
                    />
                  </div>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Legend Footer */}
      <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span>Scale 0 to 100:</span>
          <span className="text-slate-400">Low (&lt;34)</span>
          <span className="text-emerald-300">Elevated CE (56+)</span>
          <span className="text-rose-300">Elevated PE (56+)</span>
          <span className="text-amber-300 font-semibold">BLAST (82+ or 1.9x spike)</span>
        </div>
        <span className="font-mono tabular-nums">
          Total Flow: CE {snapshot.totalCeFlowScore} / PE {snapshot.totalPeFlowScore}
        </span>
      </div>
    </section>
  );
};
