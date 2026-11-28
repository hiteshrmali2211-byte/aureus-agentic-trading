import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer } from 'ws';
import { MarketDataCache } from './marketDataCache.ts';
import { FlattradeWsEngine } from './flattradeWsEngine.ts';
import { DatabaseService } from './db/database.ts';
import { blackScholesPrice } from '../utils/optionGreeks.ts';

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCondition(fn: () => boolean, timeoutMs = 4000, stepMs = 20): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return;
    await wait(stepMs);
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

test('MarketDataCache performs O(1) key lookup, non-destructive partial tick merge, stale checks, and latency telemetry', () => {
  const cache = new MarketDataCache();
  cache.registerMeta({
    key: 'NFO|48001',
    exchange: 'NFO',
    token: '48001',
    tradingSymbol: 'NIFTY26NOV26C24200',
    underlying: 'NIFTY',
    instrumentClass: 'OPTIDX',
    optionType: 'CE',
    strikePrice: 24200,
  });
  cache.markSubscribed(['NFO|48001', 'NFO|48002'], 1000);

  // Full acknowledgement frame `tk`
  const first = cache.ingestTick(
    {
      t: 'tk',
      e: 'NFO',
      tk: '48001',
      ts: 'NIFTY26NOV26C24200',
      lp: '142.50',
      c: '130.00',
      bp1: '142.10',
      sp1: '142.80',
      v: '950000',
      oi: '4200000',
      poi: '4000000',
    },
    'WS_TK',
    2000
  );
  assert.equal(first.key, 'NFO|48001');
  assert.equal(first.quote?.ltp, 142.5);
  assert.equal(first.quote?.oi, 4200000);
  assert.equal(first.quote?.oiChange, 200000);
  assert.equal(first.quote?.bid, 142.1);
  assert.equal(first.quote?.ask, 142.8);

  // Partial delta frame `tf` with ONLY lp and volume must preserve bid, ask, oi, prevClose, oiChange
  const partial = cache.ingestTick(
    {
      t: 'tf',
      e: 'NFO',
      tk: '48001',
      lp: '146.00',
      v: '954000',
    },
    'WS_TF',
    2050
  );
  assert.equal(partial.quote?.ltp, 146.0);
  assert.equal(partial.quote?.volume, 954000);
  assert.equal(partial.quote?.oi, 4200000);
  assert.equal(partial.quote?.oiChange, 200000);
  assert.equal(partial.quote?.bid, 142.1);
  assert.equal(partial.quote?.ask, 142.8);
  assert.equal(partial.quote?.prevClose, 130);

  // Stale & NEVER_TICKED detection
  const staleNow = cache.getStaleInstruments(5000, 15_000, 5000);
  assert.equal(staleNow.length, 2);
  assert.ok(staleNow.some((s) => s.key === 'NFO|48001' && s.reason === 'STALE_AGE'));
  assert.ok(staleNow.some((s) => s.key === 'NFO|48002' && s.reason === 'NEVER_TICKED'));

  // Measure real internal cache processing latency over 2,100 ticks (fills 2048-sample ring buffer)
  for (let i = 0; i < 2100; i++) {
    cache.ingestTick(
      {
        t: 'tf',
        e: 'NFO',
        tk: '48001',
        lp: String(145 + (i % 20) * 0.05),
      },
      'WS_TF',
      2100 + i
    );
  }
  const percentiles = cache.getLatencyPercentiles();
  assert.equal(percentiles.sampleCount, 2048);
  assert.ok(percentiles.p50Ms >= 0);
  assert.ok(percentiles.p95Ms >= percentiles.p50Ms);
  assert.ok(percentiles.p99Ms >= percentiles.p95Ms);

  const lookupTimesMs: number[] = [];
  for (let i = 0; i < 2000; i++) {
    const tStart = performance.now();
    const hit = cache.getByKey('NFO', '48001');
    lookupTimesMs.push(performance.now() - tStart);
    assert.ok(hit && typeof hit.ltp === 'number' && hit.ltp >= 145);
  }
  lookupTimesMs.sort((a, b) => a - b);
  const lookupP95 = lookupTimesMs[Math.floor(lookupTimesMs.length * 0.95)];
  assert.ok(lookupP95 <= 0.10, `Cache lookup p95 (${lookupP95.toFixed(4)}ms) must remain <= 0.10ms`);
  console.log(
    `[Benchmark] Cache ingest (${percentiles.sampleCount} samples): p50=${percentiles.p50Ms}ms p95=${percentiles.p95Ms}ms p99=${percentiles.p99Ms}ms | lookup p95=${lookupP95.toFixed(4)}ms`
  );
});

test('FlattradeWsEngine streams PiConnectWSAPI, discovers GetOptionChain+Futures, tracks ATM shifts, reconnects, and enforces LIVE order gate', async () => {
  const receivedFrames: any[] = [];
  const connectedSockets = new Set<any>();

  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => wss.once('listening', resolve));
  const addr = wss.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${addr.port}/PiConnectWSAPI/`;

  const subscribedBatches: string[] = [];

  wss.on('connection', (socket) => {
    connectedSockets.add(socket);
    socket.on('close', () => connectedSockets.delete(socket));
    socket.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      receivedFrames.push(msg);

      if (msg.t === 'a') {
        assert.equal(msg.uid, 'FT_TEST_USER');
        assert.equal(msg.actid, 'FT_TEST_USER');
        assert.equal(msg.source, 'API');
        assert.equal(msg.accesstoken, 'real_jkey_token_123');
        assert.equal(msg.susertoken, undefined);
        socket.send(JSON.stringify({ t: 'ak', s: 'OK', uid: msg.uid }));
      } else if (msg.t === 't') {
        subscribedBatches.push(msg.k);
      }
    });
  });

  // Dynamically shift expiry 7 days ahead so Greeks calculate cleanly against system clock
  const futureDate = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const yyyy = futureDate.getUTCFullYear();
  const mm = String(futureDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(futureDate.getUTCDate()).padStart(2, '0');
  const futureIso = `${yyyy}-${mm}-${dd}`;
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const futDname = `${dd}${months[futureDate.getUTCMonth()]}${String(yyyy).slice(-2)}`;

  // Build strikes covering 23600..24600 step 50 so ATM shift test can trigger rediscovery cleanly
  const allStrikes = Array.from({ length: 21 }, (_, idx) => 23600 + idx * 50);

  const mockFetch = (async (url: string, init?: RequestInit) => {
    const endpoint = String(url);
    const bodyText = String(init?.body || '');
    const jDataMatch = /jData=([^&]+)/.exec(bodyText);
    const jData = jDataMatch ? JSON.parse(decodeURIComponent(jDataMatch[1])) : {};

    if (endpoint.endsWith('/GetQuotes')) {
      if (jData.exch === 'NSE' && jData.token === '26000') {
        return new Response(
          JSON.stringify({ stat: 'Ok', exch: 'NSE', token: '26000', lp: '24000.00', c: '23920.00' }),
          { status: 200 }
        );
      }
      if (jData.exch === 'NSE' && jData.token === '26017') {
        return new Response(JSON.stringify({ stat: 'Ok', lp: '14.20' }), { status: 200 });
      }
      if (jData.exch === 'NFO' && jData.token === '55001') {
        return new Response(
          JSON.stringify({ stat: 'Ok', exch: 'NFO', token: '55001', lp: '24048.50', c: '23970.00', oi: '910000', v: '120000' }),
          { status: 200 }
        );
      }
      const strikeMatch = /^(CE|PE)(\d+)$/.exec(String(jData.token));
      const cp = strikeMatch?.[1] || 'CE';
      const strikeNum = Number(strikeMatch?.[2] || 24000);
      const theo =
        blackScholesPrice({
          spot: 24000,
          strike: strikeNum,
          timeYears: 7 / 365,
          ivDecimal: 0.16,
          optionType: cp as 'CE' | 'PE',
        }) ?? 50;
      return new Response(
        JSON.stringify({
          stat: 'Ok',
          exch: 'NFO',
          token: String(jData.token),
          lp: theo.toFixed(2),
          bp1: Math.max(0.5, theo - 0.15).toFixed(2),
          sp1: (theo + 0.15).toFixed(2),
          oi: cp === 'PE' ? '2500000' : '2000000',
          poi: cp === 'PE' ? '2300000' : '1950000',
          v: '540000',
        }),
        { status: 200 }
      );
    }

    if (endpoint.endsWith('/SearchScrip')) {
      const sym = String(jData.stext || '').toUpperCase();
      if (sym.includes('NIFTY')) {
        return new Response(
          JSON.stringify({
            stat: 'Ok',
            values: [
              // Futures with omitted optt & exp fields (Requirement 4!)
              { exch: 'NFO', token: '55001', tsym: 'NIFTY26NOVFUT', dname: `NIFTY ${futDname} FUT`, ls: '75' },
              { exch: 'NFO', token: '55002', tsym: 'BANKNIFTY26NOVFUT', dname: `BANKNIFTY ${futDname} FUT`, ls: '30' },
              // Nearest option contract returned so GetOptionChain resolves canonical expiry
              { exch: 'NFO', token: 'CE24000', tsym: `NIFTY${futDname}C24000`, dname: `NIFTY ${futDname} 24000 CE`, ls: '75' },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ stat: 'Ok', values: [] }), { status: 200 });
    }

    if (endpoint.endsWith('/GetOptionChain')) {
      const center = Number(jData.strprc || 24000);
      const count = Number(jData.cnt || 10);
      const subset = allStrikes.filter(
        (s) => Math.abs(s - center) <= count * 50
      );
      const values: any[] = [];
      for (const k of subset) {
        values.push({
          exch: 'NFO',
          token: `CE${k}`,
          tsym: `NIFTY${futDname}C${k}`,
          optt: 'CE',
          strprc: String(k),
          exp: futureIso,
          ls: '75',
        });
        values.push({
          exch: 'NFO',
          token: `PE${k}`,
          tsym: `NIFTY${futDname}P${k}`,
          optt: 'PE',
          strprc: String(k),
          exp: futureIso,
          ls: '75',
        });
      }
      return new Response(JSON.stringify({ stat: 'Ok', values }), { status: 200 });
    }

    return new Response(JSON.stringify({ stat: 'Not_Ok' }), { status: 404 });
  }) as typeof fetch;

  const engine = new FlattradeWsEngine({
    wsUrl,
    fetchImpl: mockFetch,
    staleThresholdMs: 250,
  });

  try {
    await engine.start({
      brokerType: 'FLATTRADE',
      mode: 'PAPER', // Live WS feed authenticated even when order routing is PAPER (Requirement 20!)
      apiKey: 'ft_key',
      apiSecret: 'ft_secret',
      clientId: 'FT_TEST_USER',
      sessionToken: 'real_jkey_token_123',
    });

    await waitForCondition(
      () =>
        engine.getStatus() === 'CONNECTED' &&
        subscribedBatches.some((b) => b.includes('NFO|CE24000') && b.includes('NFO|55001'))
    );

    const preTickDiag = engine.getDiagnostics();
    assert.equal(preTickDiag.oauthAuthenticated, true);
    assert.equal(preTickDiag.wsAuthenticated, true);
    assert.equal(preTickDiag.liveTickReceived, false);
    assert.equal(preTickDiag.feedOperational, false);

    const chain1 = engine.getOptionChainSnapshot('NIFTY', 'top5');
    assert.ok(chain1 && chain1.strikes.length === 5);
    assert.equal(chain1.spotPrice, 24000);
    assert.equal(chain1.futuresPrice, 24048.5);
    assert.equal(chain1.futuresTradingSymbol, 'NIFTY26NOVFUT');
    assert.equal(chain1.expiryIso, futureIso);
    assert.ok(chain1.pcr && chain1.pcr > 1);
    const atm24000 = chain1.strikes.find((s) => s.strikePrice === 24000);
    assert.ok(atm24000?.isAtm);
    assert.ok(atm24000?.ceIv && atm24000.ceIv > 10 && atm24000.ceIv < 25);
    assert.ok(atm24000?.ceDelta && atm24000.ceDelta > 0.4 && atm24000.ceDelta < 0.65);

    // Push live WS spot shift to 24100 and live option partial update
    const activeSock = Array.from(connectedSockets)[0];
    assert.ok(activeSock);
    const ce24100Price = blackScholesPrice({
      spot: 24100,
      strike: 24100,
      timeYears: 7 / 365,
      ivDecimal: 0.17,
      optionType: 'CE',
    })!;

    activeSock.send(
      JSON.stringify({ t: 'tf', e: 'NSE', tk: '26000', lp: '24102.00' })
    );
    activeSock.send(
      JSON.stringify({
        t: 'tf',
        e: 'NFO',
        tk: 'CE24100',
        lp: ce24100Price.toFixed(2),
        bp1: (ce24100Price - 0.1).toFixed(2),
        sp1: (ce24100Price + 0.1).toFixed(2),
      })
    );

    await waitForCondition(() => engine.getOptionChainSnapshot('NIFTY', 'top5')?.spotPrice === 24102);

    const liveTickDiag = engine.getDiagnostics();
    assert.equal(liveTickDiag.liveTickReceived, true);
    assert.equal(liveTickDiag.feedOperational, true);
    assert.ok((liveTickDiag.confirmedSubscriptionCount ?? 0) >= 1);

    const chainAfterShift = engine.getOptionChainSnapshot('NIFTY', 'top5')!;
    const newAtm = chainAfterShift.strikes.find((s) => s.strikePrice === 24100);
    assert.ok(newAtm?.isAtm, 'ATM should dynamically shift to 24100 on live spot tick');
    assert.equal(newAtm?.ceLtp, Number(ce24100Price.toFixed(2)));
    assert.equal(newAtm?.ceBid, Number((ce24100Price - 0.1).toFixed(2)));

    // LIVE order market-data validation should pass right now while fresh
    const validOrderCheck = engine.validateOrderMarketData({
      symbol: 'NIFTY',
      strike: 24100,
      optionType: 'CE',
    });
    assert.equal(validOrderCheck.valid, true, validOrderCheck.reason);

    // Wait > 250ms stale threshold to simulate dead/stale feed failure
    await wait(320);
    const staleOrderCheck = engine.validateOrderMarketData({
      symbol: 'NIFTY',
      strike: 24100,
      optionType: 'CE',
    });
    assert.equal(staleOrderCheck.valid, false);
    assert.match(staleOrderCheck.reason || '', /stale/i);

    // Simulate forced WebSocket disconnection & verify auto-reconnect + automatic resubscription
    const countBeforeDrop = subscribedBatches.length;
    activeSock.terminate();
    const disconnOrderCheck = engine.validateOrderMarketData({
      symbol: 'NIFTY',
      strike: 24100,
      optionType: 'CE',
    });
    assert.equal(disconnOrderCheck.valid, false);

    await waitForCondition(
      () => engine.getStatus() === 'CONNECTED' && subscribedBatches.length > countBeforeDrop,
      5000
    );
    assert.ok(engine.getDiagnostics().reconnectCount >= 1);
  } finally {
    engine.resetForTests();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  }
});

test('DatabaseService persists encrypted broker config across re-instantiation without leaking plaintext secrets', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aureus-vault-test-'));
  const prevDbPath = process.env.SQLITE_DB_PATH;
  const prevVaultKey = process.env.BROKER_VAULT_ENCRYPTION_KEY;

  process.env.SQLITE_DB_PATH = path.join(tmpDir, 'aureus-test.db');
  process.env.BROKER_VAULT_ENCRYPTION_KEY = 'test-master-secret-key-for-docker-vault-persistence';

  try {
    const db1 = DatabaseService.createForTesting(process.env.SQLITE_DB_PATH);
    db1.saveEncryptedBrokerConfig(
      {
        brokerType: 'FLATTRADE',
        mode: 'PAPER',
        apiKey: 'super_secret_api_key_xyz',
        apiSecret: 'ultra_secret_api_secret_999',
        clientId: 'FT_DOCKER_01',
        sessionToken: 'persisted_oauth_jkey_token',
      },
      'default'
    );

    // Inspect raw DB file to verify plaintext secrets never appear
    const rawBytes = fs.readFileSync(process.env.SQLITE_DB_PATH, 'utf8');
    assert.equal(rawBytes.includes('ultra_secret_api_secret_999'), false);
    assert.equal(rawBytes.includes('persisted_oauth_jkey_token'), false);

    // Recreate DatabaseService pointing to the same SQLite path (simulating Docker container recreation)
    const db2 = DatabaseService.createForTesting(process.env.SQLITE_DB_PATH);
    const restored = db2.loadEncryptedBrokerConfig<any>('default');
    assert.ok(restored);
    assert.equal(restored.apiKey, 'super_secret_api_key_xyz');
    assert.equal(restored.apiSecret, 'ultra_secret_api_secret_999');
    assert.equal(restored.clientId, 'FT_DOCKER_01');
    assert.equal(restored.sessionToken, 'persisted_oauth_jkey_token');
  } finally {
    if (prevDbPath === undefined) delete process.env.SQLITE_DB_PATH;
    else process.env.SQLITE_DB_PATH = prevDbPath;
    if (prevVaultKey === undefined) delete process.env.BROKER_VAULT_ENCRYPTION_KEY;
    else process.env.BROKER_VAULT_ENCRYPTION_KEY = prevVaultKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
