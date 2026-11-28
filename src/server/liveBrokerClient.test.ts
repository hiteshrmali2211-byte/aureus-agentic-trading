import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLATTRADE_API_BASE,
  extractBrokerAuthCode,
  fetchFlattradeQuote,
  fetchLiveIndexSpots,
  fetchLiveOptionChainFromBroker,
  flattradePost,
  placeLiveBrokerOrder,
  type LiveBrokerVaultCredentials,
} from './liveBrokerClient.ts';
import { brokerVault } from './brokerCredentialVault.ts';

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('extractBrokerAuthCode extracts code and client from raw strings or full callback URLs', () => {
  assert.deepEqual(extractBrokerAuthCode('raw_req_code_99'), { code: 'raw_req_code_99' });

  assert.deepEqual(
    extractBrokerAuthCode('http://127.0.0.1:3000/api/broker/callback?code=ft_abc123&client=FT10293'),
    { code: 'ft_abc123', clientId: 'FT10293' }
  );

  assert.deepEqual(
    extractBrokerAuthCode('?request_token=kite_req_888&status=success'),
    { code: 'kite_req_888', clientId: undefined }
  );
});

test('fetchFlattradeQuote calls PiConnectAPI/GetQuotes with raw JSON jData serialization', async () => {
  const creds: LiveBrokerVaultCredentials = {
    brokerType: 'FLATTRADE',
    mode: 'PAPER',
    apiKey: 'ft_key',
    apiSecret: 'ft_secret',
    clientId: 'FT001',
    sessionToken: 'jkey_live_123',
  };

  let requestedUrl = '';
  let requestedBody = '';
  let contentType = '';
  const mockFetch: typeof fetch = async (input, init) => {
    requestedUrl = String(input);
    requestedBody = String(init?.body || '');
    contentType = String((init?.headers as Record<string, string>)?.['Content-Type'] || '');
    return jsonResponse({
      stat: 'Ok',
      exch: 'NSE',
      token: '26000',
      tsym: 'Nifty 50',
      lp: '24125.75',
      c: '24010.00',
      o: '24030.00',
      h: '24150.00',
      l: '24005.00',
      pc: '0.48',
      v: '0',
      oi: '0',
    });
  };

  const res = await fetchFlattradeQuote(creds, { exchange: 'NSE', token: '26000' }, mockFetch);
  assert.equal(requestedUrl, `${FLATTRADE_API_BASE}/GetQuotes`);
  assert.equal(contentType, 'application/x-www-form-urlencoded');
  assert.equal(
    requestedBody,
    'jData={"uid":"FT001","exch":"NSE","token":"26000"}&jKey=jkey_live_123'
  );
  assert.equal(requestedBody.includes('%7B'), false, 'jData must not be URL-encoded');
  assert.equal(res.success, true);
  assert.equal(res.quote?.lastPrice, 24125.75);
  assert.equal(res.quote?.close, 24010);
  assert.equal(res.quote?.changePercent, 0.48);
});

test('placeLiveBrokerOrder validates serialization with mockFetch and blocks LIVE routing when PAPER mode is active', async () => {
  const paperCreds: LiveBrokerVaultCredentials = {
    brokerType: 'FLATTRADE',
    mode: 'PAPER',
    apiKey: 'ft_key',
    apiSecret: 'ft_secret',
    clientId: 'FT001',
    sessionToken: 'jkey_live_123',
  };
  let called = false;
  const blockedRes = await placeLiveBrokerOrder(
    paperCreds,
    { symbol: 'NIFTY', strike: 24100, optionType: 'CE', side: 'BUY', quantity: 75, orderType: 'LIMIT', limitPrice: 120 },
    (async () => {
      called = true;
      return jsonResponse({});
    }) as typeof fetch
  );
  assert.equal(called, false);
  assert.equal(blockedRes.success, false);
  assert.equal(blockedRes.status, 'REJECTED');

  // Verify Flattrade PlaceOrder payload serialization via mockFetch (no real order network call)
  let capturedBody = '';
  const mockLiveRes = await placeLiveBrokerOrder(
    { ...paperCreds, mode: 'LIVE' },
    {
      symbol: 'NIFTY',
      tradingSymbolOverride: 'NIFTY26NOV26C24100',
      exchange: 'NFO',
      side: 'BUY',
      quantity: 75,
      orderType: 'LIMIT',
      limitPrice: 125.5,
      product: 'MIS',
    },
    (async (_url, init) => {
      capturedBody = String(init?.body || '');
      return jsonResponse({ stat: 'Ok', norenordno: 'MOCK_ORD_1' });
    }) as typeof fetch
  );
  assert.equal(mockLiveRes.success, true);
  assert.equal(mockLiveRes.brokerOrderId, 'MOCK_ORD_1');
  assert.ok(capturedBody.startsWith('jData={"uid":"FT001"'));
  assert.ok(capturedBody.includes('&jKey=jkey_live_123'));
  assert.equal(capturedBody.includes('%7B'), false);

  const invalidPayload = await flattradePost('GetQuotes', null as any, 'tok');
  assert.equal(invalidPayload.ok, false);
  assert.match(invalidPayload.json.emsg, /jData/i);
});

test('fetchFlattradeQuote surfaces explicit Flattrade rejection without fabricating fallback price', async () => {
  const creds: LiveBrokerVaultCredentials = {
    brokerType: 'FLATTRADE',
    mode: 'LIVE',
    apiKey: 'ft_key',
    apiSecret: 'ft_secret',
    clientId: 'FT001',
    sessionToken: 'expired_jkey',
  };

  const mockFetch: typeof fetch = async () =>
    jsonResponse({ stat: 'Not_Ok', emsg: 'Session Expired : Invalid Session Key' }, 200);

  const res = await fetchFlattradeQuote(creds, { exchange: 'NSE', token: '26000' }, mockFetch);
  assert.equal(res.success, false);
  assert.equal(res.quote, undefined);
  assert.match(res.error || '', /Session Expired/i);
});

test('fetchLiveIndexSpots fetches NIFTY, BANKNIFTY, SENSEX, FINNIFTY, and INDIA VIX', async () => {
  const creds: LiveBrokerVaultCredentials = {
    brokerType: 'FLATTRADE',
    mode: 'PAPER',
    apiKey: 'ft_key',
    apiSecret: 'ft_secret',
    clientId: 'FT001',
    sessionToken: 'jkey_live_123',
  };

  const tokenPrices: Record<string, { lp: string; c: string }> = {
    '26000': { lp: '24210.40', c: '24100.00' },
    '26009': { lp: '51890.25', c: '51500.00' },
    '1': { lp: '79450.10', c: '79100.00' },
    '26037': { lp: '23415.80', c: '23300.00' },
    '26017': { lp: '14.22', c: '14.50' },
  };

  const mockFetch: typeof fetch = async (_input, init) => {
    const params = new URLSearchParams(String(init?.body || ''));
    const jData = JSON.parse(params.get('jData') || '{}');
    const row = tokenPrices[String(jData.token)] || { lp: '0', c: '0' };
    return jsonResponse({
      stat: 'Ok',
      exch: jData.exch,
      token: jData.token,
      lp: row.lp,
      c: row.c,
    });
  };

  const spotRes = await fetchLiveIndexSpots(creds, mockFetch);
  assert.equal(spotRes.success, true);
  assert.equal(spotRes.spots.NIFTY?.price, 24210.4);
  assert.equal(spotRes.spots.BANKNIFTY?.price, 51890.25);
  assert.equal(spotRes.spots.SENSEX?.price, 79450.1);
  assert.equal(spotRes.spots.FINNIFTY?.price, 23415.8);
  assert.equal(spotRes.indiaVix, 14.22);
});

test('fetchLiveOptionChainFromBroker runs SearchScrip -> GetOptionChain -> GetQuotes pipeline', async () => {
  const creds: LiveBrokerVaultCredentials = {
    brokerType: 'FLATTRADE',
    mode: 'PAPER',
    apiKey: 'ft_key',
    apiSecret: 'ft_secret',
    clientId: 'FT001',
    sessionToken: 'jkey_live_123',
  };

  const futureExpiry = '28-NOV-2099';
  const mockFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    const params = new URLSearchParams(String(init?.body || ''));
    const jData = JSON.parse(params.get('jData') || '{}');

    if (url.endsWith('/GetQuotes')) {
      const tok = String(jData.token);
      if (tok === '26000') return jsonResponse({ stat: 'Ok', token: tok, lp: '24105.00', c: '24000.00' });
      if (tok === '26009') return jsonResponse({ stat: 'Ok', token: tok, lp: '51200.00', c: '51000.00' });
      if (tok === '1') return jsonResponse({ stat: 'Ok', token: tok, lp: '79000.00', c: '78800.00' });
      if (tok === '26037') return jsonResponse({ stat: 'Ok', token: tok, lp: '23100.00', c: '23000.00' });
      if (tok === '26017') return jsonResponse({ stat: 'Ok', token: tok, lp: '13.45', c: '13.80' });
      if (tok === 'CE24100') {
        return jsonResponse({ stat: 'Ok', exch: 'NFO', token: tok, tsym: 'NIFTY28NOV99C24100', lp: '142.35', c: '118.00', oi: '125000', v: '950000', iv: '14.2' });
      }
      if (tok === 'PE24100') {
        return jsonResponse({ stat: 'Ok', exch: 'NFO', token: tok, tsym: 'NIFTY28NOV99P24100', lp: '121.80', c: '130.00', oi: '148000', v: '840000', iv: '15.1' });
      }
      return jsonResponse({ stat: 'Ok', exch: 'NFO', token: tok, lp: '85.00', c: '80.00', oi: '90000', v: '50000' });
    }

    if (url.endsWith('/SearchScrip')) {
      return jsonResponse({
        stat: 'Ok',
        values: [
          { exch: 'NFO', token: 'CE24100', tsym: 'NIFTY28NOV99C24100', optt: 'CE', strprc: '24100', exp: futureExpiry, ls: '65' },
          { exch: 'NFO', token: 'PE24100', tsym: 'NIFTY28NOV99P24100', optt: 'PE', strprc: '24100', exp: futureExpiry, ls: '65' },
        ],
      });
    }

    if (url.endsWith('/GetOptionChain')) {
      return jsonResponse({
        stat: 'Ok',
        values: [
          { exch: 'NFO', token: 'CE24050', tsym: 'NIFTY28NOV99C24050', optt: 'CE', strprc: '24050' },
          { exch: 'NFO', token: 'PE24050', tsym: 'NIFTY28NOV99P24050', optt: 'PE', strprc: '24050' },
          { exch: 'NFO', token: 'CE24100', tsym: 'NIFTY28NOV99C24100', optt: 'CE', strprc: '24100' },
          { exch: 'NFO', token: 'PE24100', tsym: 'NIFTY28NOV99P24100', optt: 'PE', strprc: '24100' },
          { exch: 'NFO', token: 'CE24150', tsym: 'NIFTY28NOV99C24150', optt: 'CE', strprc: '24150' },
          { exch: 'NFO', token: 'PE24150', tsym: 'NIFTY28NOV99P24150', optt: 'PE', strprc: '24150' },
        ],
      });
    }

    return jsonResponse({ stat: 'Not_Ok', emsg: 'Unexpected endpoint' }, 404);
  };

  const chainRes = await fetchLiveOptionChainFromBroker(creds, 'NIFTY', { mode: 'top5' }, mockFetch);
  assert.equal(chainRes.success, true);
  assert.equal(chainRes.data?.isLiveFeed, true);
  assert.equal(chainRes.data?.spotPrice, 24105);
  assert.equal(chainRes.data?.indiaVix, 13.45);
  assert.equal(chainRes.data?.lotSize, 65);
  const atmStrike = chainRes.data?.strikes.find((s) => s.strikePrice === 24100);
  assert.ok(atmStrike);
  assert.equal(atmStrike?.ceLtp, 142.35);
  assert.equal(atmStrike?.peLtp, 121.8);
  assert.equal(atmStrike?.ceTradingSymbol, 'NIFTY28NOV99C24100');
  assert.equal(atmStrike?.peTradingSymbol, 'NIFTY28NOV99P24100');
});

test('brokerVault supports real OAuth live feed readiness even in PAPER mode', () => {
  brokerVault.clearCredentials();
  brokerVault.setCredentials({
    brokerType: 'FLATTRADE',
    mode: 'PAPER',
    apiKey: 'demo_ft_key',
    apiSecret: 'demo_ft_secret',
    clientId: 'FT999',
  });

  // Before OAuth login: key saved, feed NOT live yet
  const beforeOAuth = brokerVault.hasLiveMarketDataSession();
  assert.equal(beforeOAuth.ready, false);
  assert.match(beforeOAuth.reason || '', /OAuth/i);

  // Paper dummy token must not count as live feed session
  brokerVault.setCredentials({ sessionToken: 'sess_paper_12345', sessionExpiry: Date.now() + 3600_000 });
  assert.equal(brokerVault.hasLiveMarketDataSession().ready, false);
  assert.equal(brokerVault.getRedactedConfig().feedAuthenticated, false);

  // Real OAuth jKey token activates live feed even while order routing remains PAPER
  brokerVault.setCredentials({ sessionToken: 'real_jkey_token_xyz', sessionExpiry: Date.now() + 3600_000 });
  assert.equal(brokerVault.hasLiveMarketDataSession().ready, true);
  assert.equal(brokerVault.getRedactedConfig().feedAuthenticated, true);
  assert.equal(brokerVault.isLiveSessionReady().ready, false); // PAPER mode still blocks live orders!

  brokerVault.clearCredentials();
});
