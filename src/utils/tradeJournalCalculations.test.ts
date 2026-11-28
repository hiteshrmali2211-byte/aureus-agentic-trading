import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertSimulatedTradesToJournal,
  calculateJournalMetrics,
  filterJournalEntries,
  exportJournalToCsv,
} from './tradeJournalCalculations.ts';

const mockTrades = [
  {
    id: 1,
    time: '13:07',
    type: 'BUY' as const,
    entryPrice: 2650.0,
    slPrice: 2646.0,
    tpPrice: 2658.0,
    exitPrice: 2658.0,
    outcome: 'TP' as const,
    pnl: 180.5,
    lots: 0.25,
    pips: 80.0,
  },
  {
    id: 2,
    time: '13:14',
    type: 'SELL' as const,
    entryPrice: 2657.0,
    slPrice: 2661.0,
    tpPrice: 2649.0,
    exitPrice: 2661.0,
    outcome: 'SL' as const,
    pnl: -100.0,
    lots: 0.25,
    pips: -40.0,
  },
];

test('tradeJournalCalculations: convertSimulatedTradesToJournal creates valid entries with entry/exit timestamps', () => {
  const journal = convertSimulatedTradesToJournal(mockTrades, 'test-strat', 'Test Strategy');
  assert.equal(journal.length, 2);
  assert.equal(journal[0].ticket, 104001);
  assert.ok(journal[0].entryTimestamp.includes('13:'));
  assert.ok(journal[0].exitTimestamp.length > 0);
  assert.ok(journal[0].reasonForEntry.length > 0);
  assert.equal(journal[0].outcome, 'TP');
  assert.equal(journal[0].pnl, 180.5);
  assert.ok(journal[0].tags.length > 0);
});

test('tradeJournalCalculations: calculateJournalMetrics computes accurate win rates and PnL', () => {
  const journal = convertSimulatedTradesToJournal(mockTrades, 'test-strat', 'Test Strategy', {
    1: { notes: 'Great breakout execution', tags: ['#CleanFollowthrough'] },
  });
  const metrics = calculateJournalMetrics(journal);

  assert.equal(metrics.totalTrades, 2);
  assert.equal(metrics.winningTrades, 1);
  assert.equal(metrics.losingTrades, 1);
  assert.equal(metrics.winRate, 50.0);
  assert.equal(metrics.totalPnl, 80.5);
  assert.equal(metrics.tradesWithNotesCount, 1);
  assert.equal(metrics.notesCoveragePercent, 50.0);
});

test('tradeJournalCalculations: filterJournalEntries correctly filters by outcome, type, and search', () => {
  const journal = convertSimulatedTradesToJournal(mockTrades, 'test-strat', 'Test Strategy', {
    1: { notes: 'Spread was 1.8 pips', tags: ['#SpreadCheck'] },
  });

  const tpOnly = filterJournalEntries(journal, { outcome: 'TP' });
  assert.equal(tpOnly.length, 1);
  assert.equal(tpOnly[0].outcome, 'TP');

  const notesOnly = filterJournalEntries(journal, { hasNotesOnly: true });
  assert.equal(notesOnly.length, 1);
  assert.equal(notesOnly[0].ticket, 104001);

  const searchHit = filterJournalEntries(journal, { searchQuery: 'Spread was' });
  assert.equal(searchHit.length, 1);
});

test('tradeJournalCalculations: exportJournalToCsv outputs valid formatted CSV string', () => {
  const journal = convertSimulatedTradesToJournal(mockTrades, 'test-strat', 'Test Strategy');
  const csv = exportJournalToCsv(journal);
  assert.ok(csv.startsWith('Ticket,Strategy,Symbol'));
  assert.ok(csv.includes('104001'));
  assert.ok(csv.includes('104002'));
});
