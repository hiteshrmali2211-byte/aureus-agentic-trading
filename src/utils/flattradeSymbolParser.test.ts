import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterSearchScripContracts,
  normalizeUnderlyingSymbol,
  parseFlattradeContract,
  pickNearestExpiryContracts,
} from './flattradeSymbolParser.ts';

test('normalizeUnderlyingSymbol isolates NIFTY from BANKNIFTY/FINNIFTY/MIDCPNIFTY and NIFTYFPI', () => {
  assert.equal(normalizeUnderlyingSymbol('NIFTY'), 'NIFTY');
  assert.equal(normalizeUnderlyingSymbol('NIFTY 50'), 'NIFTY');
  assert.equal(normalizeUnderlyingSymbol('NIFTY26NOVFUT'), 'NIFTY');
  assert.equal(normalizeUnderlyingSymbol('NIFTYFPI'), 'NIFTYFPI');
  assert.equal(normalizeUnderlyingSymbol('NIFTYFPI26NOVFUT'), 'NIFTYFPI');
  assert.equal(normalizeUnderlyingSymbol('BANKNIFTY26NOV51000CE'), 'BANKNIFTY');
  assert.equal(normalizeUnderlyingSymbol('FINNIFTY26N1923500PE'), 'FINNIFTY');
  assert.equal(normalizeUnderlyingSymbol('MIDCPNIFTY26NOV12500CE'), 'MIDCPNIFTY');
  assert.equal(normalizeUnderlyingSymbol('SENSEX26D0481500PE'), 'SENSEX');
});

test('parseFlattradeContract parses SearchScrip options without optt/exp fields', () => {
  // Flattrade NFO style without optt or exp
  const ftCall = parseFlattradeContract({
    exch: 'NFO',
    token: '48123',
    tsym: 'NIFTY26NOV26C24500',
    ls: '75',
  });
  assert.equal(ftCall.underlying, 'NIFTY');
  assert.equal(ftCall.instrumentClass, 'OPTIDX');
  assert.equal(ftCall.optionType, 'CE');
  assert.equal(ftCall.strikePrice, 24500);
  assert.equal(ftCall.expiryIso, '2026-11-26');
  assert.equal(ftCall.lotSize, 75);

  // Weekly single-character month code (N = Nov, D = Dec, 1..9 = Jan..Sep)
  const weeklyPut = parseFlattradeContract({
    exch: 'BFO',
    token: '819002',
    tsym: 'SENSEX26D0380500PE',
    ls: '20',
  });
  assert.equal(weeklyPut.underlying, 'SENSEX');
  assert.equal(weeklyPut.instrumentClass, 'OPTIDX');
  assert.equal(weeklyPut.optionType, 'PE');
  assert.equal(weeklyPut.strikePrice, 80500);
  assert.equal(weeklyPut.expiryIso, '2026-12-03');
  assert.equal(weeklyPut.lotSize, 20);

  // Monthly standard FUT contract without instname/optt/exp
  const fut = parseFlattradeContract({
    exch: 'NFO',
    token: '55110',
    tsym: 'NIFTY26NOVFUT',
    dname: 'NIFTY 26NOV26 FUT',
    ls: '75',
  });
  assert.equal(fut.underlying, 'NIFTY');
  assert.equal(fut.instrumentClass, 'FUTIDX');
  assert.equal(fut.expiryIso, '2026-11-26');
  assert.equal(fut.lotSize, 75);
});

test('filterSearchScripContracts rejects wrong underlyings including NIFTYFPI and expired contracts accurately', () => {
  const rows = [
    { exch: 'NFO', token: '100', tsym: 'NIFTYFPI26NOVFUT', dname: 'NIFTYFPI 26NOV26 FUT', ls: '75' },
    { exch: 'NFO', token: '101', tsym: 'NIFTY26NOVFUT', dname: 'NIFTY 26NOV26 FUT', ls: '75' },
    { exch: 'NFO', token: '102', tsym: 'BANKNIFTY26NOVFUT', dname: 'BANKNIFTY 26NOV26 FUT', ls: '30' },
    { exch: 'NFO', token: '103', tsym: 'FINNIFTY26NOVFUT', dname: 'FINNIFTY 26NOV26 FUT', ls: '65' },
    { exch: 'NFO', token: '104', tsym: 'NIFTY12NOV26F', ls: '75' }, // Expired relative to todayIso=2026-11-24
    { exch: 'NFO', token: '105', tsym: 'NIFTY24DEC26F', ls: '75' }, // Next month futures
  ];

  const niftyFutures = filterSearchScripContracts(rows, {
    underlying: 'NIFTY',
    instrumentClass: 'FUTIDX',
    expectedExchange: 'NFO',
    todayIso: '2026-11-24',
  });

  assert.equal(niftyFutures.length, 2);
  assert.deepEqual(
    niftyFutures.map((c) => c.token),
    ['101', '105']
  );

  const nearest = pickNearestExpiryContracts(niftyFutures, '2026-11-24');
  assert.equal(nearest.expiryIso, '2026-11-26');
  assert.equal(nearest.contracts[0].token, '101');
});
