import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Search,
  Filter,
  Download,
  Edit3,
  Check,
  X,
  Tag,
  Clock,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  Trash2,
  FileSpreadsheet,
  CheckCircle2,
  ShieldCheck,
  ChevronRight,
  MessageSquare,
} from 'lucide-react';
import {
  JournalTradeEntry,
  convertSimulatedTradesToJournal,
  calculateJournalMetrics,
  filterJournalEntries,
  exportJournalToCsv,
  JournalFilters,
} from '../utils/tradeJournalCalculations.ts';

interface TradeJournalComponentProps {
  simulatedTrades: Array<{
    id: number;
    time: string;
    type: 'BUY' | 'SELL';
    entryPrice: number;
    slPrice: number;
    tpPrice: number;
    exitPrice: number;
    outcome: 'TP' | 'SL';
    pnl: number;
    lots: number;
    pips: number;
  }>;
  strategyId: string;
  strategyName: string;
  isIndianMarket?: boolean;
}

const PRESET_TAGS = [
  '#OptimalExecution',
  '#RefinementNeeded',
  '#SpreadSpike',
  '#HighVolatility',
  '#CleanBreakout',
  '#TrailingSL',
  '#NewsEvent',
  '#MicrostructureLag',
];

export const TradeJournalComponent: React.FC<TradeJournalComponentProps> = ({
  simulatedTrades,
  strategyId,
  strategyName,
  isIndianMarket = false,
}) => {
  const curr = isIndianMarket ? '₹' : '$';
  const unitLabel = isIndianMarket ? 'pts' : 'pips';
  const storageKey = `aureus_trade_notes_${strategyId}`;

  // Load existing notes map from localStorage
  const [notesMap, setNotesMap] = useState<Record<number, { notes: string; tags: string[] }>>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Save notes map to localStorage on change
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(notesMap));
    } catch (e) {
      console.warn('Failed to save trade journal notes to localStorage', e);
    }
  }, [notesMap, storageKey]);

  // Convert simulated trades into full journal entries
  const journalEntries = useMemo(() => {
    return convertSimulatedTradesToJournal(simulatedTrades, strategyId, strategyName, notesMap);
  }, [simulatedTrades, strategyId, strategyName, notesMap]);

  // Summary Metrics
  const metrics = useMemo(() => {
    return calculateJournalMetrics(journalEntries);
  }, [journalEntries]);

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | 'TP' | 'SL'>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [hasNotesOnly, setHasNotesOnly] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | undefined>(undefined);

  // Active editing trade modal/state
  const [editingTrade, setEditingTrade] = useState<JournalTradeEntry | null>(null);
  const [tempNoteText, setTempNoteText] = useState('');
  const [tempTags, setTempTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [exportNotice, setExportNotice] = useState(false);

  // Filtered entries
  const filteredEntries = useMemo(() => {
    return filterJournalEntries(journalEntries, {
      searchQuery,
      outcome: outcomeFilter,
      type: typeFilter,
      hasNotesOnly,
      selectedTag,
    });
  }, [journalEntries, searchQuery, outcomeFilter, typeFilter, hasNotesOnly, selectedTag]);

  // Start editing note
  const handleOpenEdit = (entry: JournalTradeEntry) => {
    setEditingTrade(entry);
    setTempNoteText(entry.manualNotes);
    setTempTags([...entry.tags]);
    setCustomTagInput('');
  };

  // Save edited note
  const handleSaveNote = () => {
    if (!editingTrade) return;
    const ticketIndex = editingTrade.ticket - 104000;
    setNotesMap((prev) => ({
      ...prev,
      [ticketIndex]: {
        notes: tempNoteText.trim(),
        tags: tempTags,
      },
    }));
    setEditingTrade(null);
  };

  // Toggle tag
  const handleToggleTag = (tag: string) => {
    setTempTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  // Add custom tag
  const handleAddCustomTag = () => {
    if (!customTagInput.trim()) return;
    const formatted = customTagInput.startsWith('#') ? customTagInput.trim() : `#${customTagInput.trim()}`;
    if (!tempTags.includes(formatted)) {
      setTempTags((prev) => [...prev, formatted]);
    }
    setCustomTagInput('');
  };

  // Export CSV
  const handleExportCsv = () => {
    const csvContent = exportJournalToCsv(filteredEntries);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Aureus_Trade_Journal_${strategyId}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExportNotice(true);
    setTimeout(() => setExportNotice(false), 3000);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Journal Header Bar */}
      <div className="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800 relative z-10">
          <div className="space-y-1 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              <span>Institutional Quantitative Execution Audit</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              Backtest Trade Journal & Strategy Refinement Notes
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm">
              Automatically captures execution details (timestamps, entry reasons, SL/TP brackets, net PnL) for each backtest trade. Add manual observations and qualitative tags to refine algorithmic parameters.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={handleExportCsv}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer shadow-md"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>{exportNotice ? 'CSV Downloaded!' : 'Export CSV'}</span>
            </button>
          </div>
        </div>

        {/* Top KPI Metrics Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Logged Trades</span>
            <div className="text-base font-bold text-white font-mono mt-1">
              {metrics.totalTrades} Executions
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">{strategyName}</span>
          </div>

          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Win Rate</span>
            <div className="text-base font-bold text-emerald-400 font-mono mt-1">
              {metrics.winRate}%
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">
              {metrics.winningTrades}W / {metrics.losingTrades}L
            </span>
          </div>

          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Net Realized PnL</span>
            <div
              className={`text-base font-bold font-mono mt-1 ${
                metrics.totalPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {metrics.totalPnl >= 0 ? `+${curr}${metrics.totalPnl.toFixed(2)}` : `-${curr}${Math.abs(metrics.totalPnl).toFixed(2)}`}
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">
              Avg: {curr}{metrics.avgPnl.toFixed(2)}/trade
            </span>
          </div>

          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Profit Factor</span>
            <div className="text-base font-bold text-amber-400 font-mono mt-1">
              {metrics.profitFactor}x
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">Gross Win / Loss</span>
          </div>

          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Refinement Notes</span>
            <div className="text-base font-bold text-cyan-400 font-mono mt-1">
              {metrics.tradesWithNotesCount} / {metrics.totalTrades}
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">
              {metrics.notesCoveragePercent}% Coverage
            </span>
          </div>

          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-mono block">Active Strategy</span>
            <div className="text-xs font-bold text-slate-200 mt-1 truncate" title={strategyName}>
              {strategyName}
            </div>
            <span className="text-[9px] text-slate-500 font-mono mt-0.5 block">
              {isIndianMarket ? 'Indian F&O M1 Scalper' : 'XAU/USD M1 Scalper'}
            </span>
          </div>
        </div>

        {/* Quick Tag Pills */}
        {metrics.topTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800 text-xs font-mono">
            <span className="text-slate-400 text-[11px] mr-1">Filter by Strategy Tag:</span>
            {metrics.topTags.map((t) => (
              <button
                key={t.tag}
                onClick={() => setSelectedTag(selectedTag === t.tag ? undefined : t.tag)}
                className={`px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                  selectedTag === t.tag
                    ? 'bg-emerald-600 text-white font-bold shadow'
                    : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {t.tag} ({t.count})
              </button>
            ))}
            {selectedTag && (
              <button
                onClick={() => setSelectedTag(undefined)}
                className="text-[10px] text-slate-400 hover:text-white underline cursor-pointer ml-1"
              >
                Clear Tag Filter
              </button>
            )}
          </div>
        )}
      </div>

      {/* Journal Controls: Search & Category Filter Pills */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by notes, entry reason, ticket #, or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Outcome Filter Buttons */}
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            {(['ALL', 'TP', 'SL'] as const).map((outcome) => (
              <button
                key={outcome}
                onClick={() => setOutcomeFilter(outcome)}
                className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                  outcomeFilter === outcome
                    ? outcome === 'TP'
                      ? 'bg-emerald-600 text-white font-bold'
                      : outcome === 'SL'
                      ? 'bg-rose-600 text-white font-bold'
                      : 'bg-slate-700 text-white font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {outcome === 'ALL' ? 'All Outcomes' : outcome === 'TP' ? 'Wins (TP)' : 'Losses (SL)'}
              </button>
            ))}
          </div>

          {/* Direction Filter */}
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            {(['ALL', 'BUY', 'SELL'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  typeFilter === t
                    ? 'bg-slate-200 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Has Notes Toggle */}
          <button
            onClick={() => setHasNotesOnly(!hasNotesOnly)}
            className={`px-3 py-2 rounded-xl text-xs font-mono transition-all cursor-pointer border ${
              hasNotesOnly
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border-slate-800'
            }`}
          >
            {hasNotesOnly ? 'Showing Notes Only' : 'Notes Only'}
          </button>
        </div>

        <div className="flex items-center justify-between text-xs font-mono text-slate-400 pt-1">
          <span>
            Showing <b>{filteredEntries.length}</b> of <b>{journalEntries.length}</b> auto-logged trades
          </span>
          <span className="text-[11px] text-slate-500">
            Click &apos;Add / Edit Notes&apos; on any trade to document edge refinements
          </span>
        </div>
      </div>

      {/* Trade Journal Table / Cards View */}
      <div className="space-y-3">
        {filteredEntries.map((trade) => {
          const isWin = trade.outcome === 'TP';
          return (
            <div
              key={trade.id}
              className={`rounded-2xl p-4 sm:p-5 border transition-all ${
                isWin
                  ? 'bg-slate-900/80 border-slate-800/90 hover:border-emerald-500/40'
                  : 'bg-slate-900/80 border-slate-800/90 hover:border-rose-500/40'
              }`}
            >
              {/* Header Row: Ticket + Type + Timestamps + PnL */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono font-bold text-slate-400">
                    Ticket #{trade.ticket}
                  </span>

                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold font-mono ${
                      trade.type === 'BUY'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    {trade.type === 'BUY' ? (
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownRight className="w-3.5 h-3.5" />
                    )}
                    <span>{trade.type} {trade.lots.toFixed(2)} lots</span>
                  </span>

                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                      isWin ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {trade.outcome === 'TP' ? 'Take Profit Hit' : 'Stop Loss Hit'}
                  </span>
                </div>

                <div className="flex items-center gap-4 text-xs font-mono">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 block">{isIndianMarket ? 'Points' : 'Pips / Points'}</span>
                    <span className={`font-bold ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {trade.pips > 0 ? `+${trade.pips.toFixed(1)}` : trade.pips.toFixed(1)} {unitLabel}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-500 block">Realized PnL</span>
                    <span
                      className={`text-sm sm:text-base font-black ${
                        isWin ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {trade.pnl >= 0 ? `+${curr}${trade.pnl.toFixed(2)}` : `-${curr}${Math.abs(trade.pnl).toFixed(2)}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Execution Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 py-3 text-xs font-mono border-b border-slate-800/80">
                <div>
                  <span className="text-[10px] text-slate-500 block">Entry Timestamp</span>
                  <span className="text-slate-300 font-medium">{trade.entryTimestamp}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Exit Timestamp</span>
                  <span className="text-slate-300 font-medium">{trade.exitTimestamp}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Hold Duration</span>
                  <span className="text-slate-300 font-medium flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{trade.holdDurationStr}</span>
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Entry Price</span>
                  <span className="text-white font-bold">{curr}{trade.entryPrice.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Exit Price</span>
                  <span className="text-white font-bold">{curr}{trade.exitPrice.toFixed(2)}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">SL / TP Targets</span>
                  <span className="text-slate-400 text-[11px]">
                    {curr}{trade.slPrice.toFixed(2)} / {curr}{trade.tpPrice.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Reason for Entry & Market Regime */}
              <div className="py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono text-emerald-400 uppercase font-bold">
                    Automatic Reason for Entry:
                  </span>
                  <p className="text-slate-200 font-medium">{trade.reasonForEntry}</p>
                </div>
                <div className="space-y-0.5 shrink-0">
                  <span className="text-[10px] font-mono text-slate-400 uppercase">Market Regime:</span>
                  <span className="block px-2.5 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300">
                    {trade.marketRegime}
                  </span>
                </div>
              </div>

              {/* Strategy Refinement Notes & Tags */}
              <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-cyan-400 uppercase font-bold flex items-center gap-1">
                      <Edit3 className="w-3 h-3" />
                      <span>Strategy Refinement Notes:</span>
                    </span>
                    {trade.manualNotes && (
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 font-mono">
                        Saved
                      </span>
                    )}
                  </div>

                  {trade.manualNotes ? (
                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
                      {trade.manualNotes}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      No notes recorded yet. Click &apos;Add Refinement Note&apos; to document slippage, tick patterns, or bracket adjustments.
                    </p>
                  )}

                  {/* Tags */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {trade.tags.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-950 text-slate-300 border border-slate-800"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenEdit(trade)}
                  className="px-3 py-1.5 rounded-xl text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start mt-1"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{trade.manualNotes ? 'Edit Notes' : 'Add Refinement Note'}</span>
                </button>
              </div>
            </div>
          );
        })}

        {filteredEntries.length === 0 && (
          <div className="text-center py-12 bg-slate-900/50 rounded-2xl border border-slate-800 space-y-2">
            <BookOpen className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">No journal entries match your filters</p>
            <p className="text-xs text-slate-500 font-mono">Try adjusting your search query or reset outcome filters.</p>
          </div>
        )}
      </div>

      {/* Manual Note Editor Modal */}
      {editingTrade && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400">
                    Ticket #{editingTrade.ticket}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono ${
                      editingTrade.outcome === 'TP'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-rose-500/20 text-rose-400'
                    }`}
                  >
                    {editingTrade.outcome} ({editingTrade.pnl >= 0 ? `+${curr}${editingTrade.pnl.toFixed(2)}` : `-${curr}${Math.abs(editingTrade.pnl).toFixed(2)}`})
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">
                  Add / Edit Strategy Refinement Note
                </h3>
              </div>

              <button
                onClick={() => setEditingTrade(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Note text input */}
            <div className="space-y-2">
              <label className="text-xs font-mono text-slate-300 block">
                Observations & Strategy Refinements:
              </label>
              <textarea
                rows={4}
                value={tempNoteText}
                onChange={(e) => setTempNoteText(e.target.value)}
                placeholder={
                  isIndianMarket
                    ? 'E.g., Slippage widened by 1.2 pts during NSE market open surge; consider raising ATR SL multiple to 1.8x, or restrict entries when bid-ask spread > 2.5 pts...'
                    : 'E.g., Slippage widened to 0.8 pips during London open surge; consider raising ATR SL multiple to 1.8x, or restrict entries when tick spread > 2.0 pips...'
                }
                className="w-full p-3 bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl text-xs text-white placeholder-slate-500 outline-none resize-none leading-relaxed"
              />
            </div>

            {/* Tag Selection */}
            <div className="space-y-2">
              <label className="text-xs font-mono text-slate-300 block">
                Refinement Tags:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_TAGS.map((tag) => {
                  const isSelected = tempTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 text-white font-bold'
                          : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>

              {/* Add Custom Tag */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Add custom tag (e.g. #LateFill)..."
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddCustomTag()}
                  className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white outline-none flex-1"
                />
                <button
                  type="button"
                  onClick={handleAddCustomTag}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                >
                  Add Tag
                </button>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingTrade(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNote}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow-md flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save Refinement Note</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
