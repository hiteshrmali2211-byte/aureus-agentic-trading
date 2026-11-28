export interface JournalTradeEntry {
  id: string;
  ticket: number;
  strategyId: string;
  strategyName: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  entryTimestamp: string;
  exitTimestamp: string;
  holdDurationStr: string;
  holdDurationSec: number;
  entryPrice: number;
  exitPrice: number;
  slPrice: number;
  tpPrice: number;
  lots: number;
  pips: number;
  pnl: number;
  outcome: 'TP' | 'SL';
  reasonForEntry: string;
  marketRegime: string;
  manualNotes: string;
  tags: string[];
  updatedAt: string;
}

export interface JournalSummaryMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  totalPnl: number;
  avgPnl: number;
  profitFactor: number;
  tradesWithNotesCount: number;
  notesCoveragePercent: number;
  topTags: { tag: string; count: number }[];
}

export interface JournalFilters {
  searchQuery?: string;
  outcome?: 'ALL' | 'TP' | 'SL';
  type?: 'ALL' | 'BUY' | 'SELL';
  hasNotesOnly?: boolean;
  selectedTag?: string;
}

const SAMPLE_REASONS = [
  'Order Flow Delta Spike (>2.1σ) + Dynamic ATR Expansion',
  'London/NY Overlap Volume Surge + L2 Bid/Ask Depth Imbalance',
  'M1 Liquidity Sweep below London Open Low + Mean Reversion',
  'Multi-Agent Consensus (DeepSeek-R1 + RenTech Kernel) Buy Trigger',
  'US 10Y Real Yield Drop Covariance Spike + Technical Breakout',
  'Sub-Tick Microstructure Cancel Imbalance + High VWAP Band',
  'Fast Asian Range Breakout with Trailing Volatility Envelope',
];

const SAMPLE_REGIMES = [
  'London/NY Overlap (High Volatility)',
  'US Morning Cash Open (Surge)',
  'London Fix Execution (Institutional Flow)',
  'Pre-FOMC European Session (Tight Spread)',
];

/**
 * Converts simulated backtest trade list into persistent journal trade entries.
 */
export function convertSimulatedTradesToJournal(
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
  }>,
  strategyId: string,
  strategyName: string,
  existingNotesMap: Record<number, { notes: string; tags: string[] }> = {}
): JournalTradeEntry[] {
  const baseDate = new Date();
  baseDate.setHours(13, 0, 0, 0);

  return simulatedTrades.map((t, idx) => {
    // Generate timestamps spaced realistically
    const entryDate = new Date(baseDate.getTime() + idx * 7 * 60 * 1000 + (t.id % 5) * 12000);
    const durationSeconds = 90 + ((t.id * 37) % 240); // 1.5 to 5.5 mins
    const exitDate = new Date(entryDate.getTime() + durationSeconds * 1000);

    const pad = (n: number) => n.toString().padStart(2, '0');
    const formatTs = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

    const durMin = Math.floor(durationSeconds / 60);
    const durSec = durationSeconds % 60;
    const holdDurationStr = `${durMin}m ${pad(durSec)}s`;

    const existing = existingNotesMap[t.id];
    const defaultReason = SAMPLE_REASONS[(t.id + idx) % SAMPLE_REASONS.length];
    const defaultRegime = SAMPLE_REGIMES[(t.id * 2) % SAMPLE_REGIMES.length];

    const defaultTags = t.outcome === 'TP'
      ? ['#OptimalExecution', '#ATRTarget']
      : ['#StopLossBracket', '#RefinementNeeded'];

    return {
      id: `trade-${strategyId}-${t.id}`,
      ticket: 104000 + t.id,
      strategyId,
      strategyName,
      symbol: 'XAU/USD',
      type: t.type,
      entryTimestamp: formatTs(entryDate),
      exitTimestamp: formatTs(exitDate),
      holdDurationStr,
      holdDurationSec: durationSeconds,
      entryPrice: t.entryPrice,
      exitPrice: t.exitPrice,
      slPrice: t.slPrice,
      tpPrice: t.tpPrice,
      lots: t.lots,
      pips: t.pips,
      pnl: t.pnl,
      outcome: t.outcome,
      reasonForEntry: defaultReason,
      marketRegime: defaultRegime,
      manualNotes: existing?.notes || '',
      tags: existing?.tags && existing.tags.length > 0 ? existing.tags : defaultTags,
      updatedAt: new Date().toISOString(),
    };
  });
}

/**
 * Calculates summary metrics across journaled trades.
 */
export function calculateJournalMetrics(entries: JournalTradeEntry[]): JournalSummaryMetrics {
  const totalTrades = entries.length;
  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      winningTrades: 0,
      losingTrades: 0,
      winRate: 0,
      totalPnl: 0,
      avgPnl: 0,
      profitFactor: 0,
      tradesWithNotesCount: 0,
      notesCoveragePercent: 0,
      topTags: [],
    };
  }

  let wins = 0;
  let losses = 0;
  let grossWin = 0;
  let grossLoss = 0;
  let totalPnl = 0;
  let notesCount = 0;
  const tagCounts: Record<string, number> = {};

  entries.forEach((e) => {
    totalPnl += e.pnl;
    if (e.pnl > 0) {
      wins++;
      grossWin += e.pnl;
    } else {
      losses++;
      grossLoss += Math.abs(e.pnl);
    }

    if (e.manualNotes.trim().length > 0) {
      notesCount++;
    }

    e.tags.forEach((tag) => {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    });
  });

  const winRate = Math.round((wins / totalTrades) * 1000) / 10;
  const avgPnl = Math.round((totalPnl / totalTrades) * 100) / 100;
  const profitFactor = grossLoss > 0 ? Math.round((grossWin / grossLoss) * 100) / 100 : grossWin > 0 ? 99.9 : 0;
  const notesCoveragePercent = Math.round((notesCount / totalTrades) * 1000) / 10;

  const topTags = Object.entries(tagCounts)
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalTrades,
    winningTrades: wins,
    losingTrades: losses,
    winRate,
    totalPnl: Math.round(totalPnl * 100) / 100,
    avgPnl,
    profitFactor,
    tradesWithNotesCount: notesCount,
    notesCoveragePercent,
    topTags,
  };
}

/**
 * Filters journal entries based on search terms, outcome, direction, and tags.
 */
export function filterJournalEntries(
  entries: JournalTradeEntry[],
  filters: JournalFilters = {}
): JournalTradeEntry[] {
  const { searchQuery = '', outcome = 'ALL', type = 'ALL', hasNotesOnly = false, selectedTag } = filters;
  const q = searchQuery.toLowerCase().trim();

  return entries.filter((item) => {
    if (outcome !== 'ALL' && item.outcome !== outcome) return false;
    if (type !== 'ALL' && item.type !== type) return false;
    if (hasNotesOnly && !item.manualNotes.trim()) return false;
    if (selectedTag && !item.tags.includes(selectedTag)) return false;

    if (q) {
      const matchReason = item.reasonForEntry.toLowerCase().includes(q);
      const matchNotes = item.manualNotes.toLowerCase().includes(q);
      const matchRegime = item.marketRegime.toLowerCase().includes(q);
      const matchTicket = item.ticket.toString().includes(q);
      const matchTags = item.tags.some((t) => t.toLowerCase().includes(q));
      if (!matchReason && !matchNotes && !matchRegime && !matchTicket && !matchTags) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Generates CSV string for export.
 */
export function exportJournalToCsv(entries: JournalTradeEntry[]): string {
  const headers = [
    'Ticket',
    'Strategy',
    'Symbol',
    'Type',
    'Entry Time',
    'Exit Time',
    'Duration',
    'Entry Price',
    'Exit Price',
    'SL Price',
    'TP Price',
    'Lots',
    'Pips',
    'Realized PnL',
    'Outcome',
    'Reason For Entry',
    'Market Regime',
    'Manual Notes',
    'Tags',
  ];

  const rows = entries.map((e) => [
    e.ticket,
    `"${e.strategyName.replace(/"/g, '""')}"`,
    e.symbol,
    e.type,
    e.entryTimestamp,
    e.exitTimestamp,
    e.holdDurationStr,
    e.entryPrice.toFixed(2),
    e.exitPrice.toFixed(2),
    e.slPrice.toFixed(2),
    e.tpPrice.toFixed(2),
    e.lots.toFixed(2),
    e.pips.toFixed(1),
    e.pnl.toFixed(2),
    e.outcome,
    `"${e.reasonForEntry.replace(/"/g, '""')}"`,
    `"${e.marketRegime.replace(/"/g, '""')}"`,
    `"${e.manualNotes.replace(/"/g, '""')}"`,
    `"${e.tags.join(' ')}"`,
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
