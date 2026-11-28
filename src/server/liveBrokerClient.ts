/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Live Indian Broker HTTP Client (Zerodha Kite Connect v3 & Flattrade Pi Connect / PiConnectAPI).
 * Never fabricates live tokens, live quotes, or live fills on failure; returns explicit broker errors.
 */

import crypto from 'node:crypto';
import type { BrokerType, ExecutionMode, Instrument, Quote } from '../types/broker.ts';
import type { IndianIndexSymbol, IndianOptionChainData, OptionStrikeData } from '../types/index.ts';
import {
  calculateAtmStrike,
  calculateMaxPain,
  getIndianIndexConfig,
} from '../utils/indianFnoCalculations.ts';
import {
  filterSearchScripContracts,
  formatIsoExpiryDisplay,
  parseFlattradeContract,
  pickNearestExpiryContracts,
  type ParsedFlattradeContract,
} from '../utils/flattradeSymbolParser.ts';
import {
  computeDaysToExpiryIst,
  computeValidatedOptionGreeks,
} from '../utils/optionGreeks.ts';

export const FLATTRADE_API_BASE = 'https://piconnect.flattrade.in/PiConnectAPI';

export interface LiveBrokerVaultCredentials {
  brokerType: BrokerType;
  mode: ExecutionMode;
  apiKey: string;
  apiSecret: string;
  clientId: string;
  sessionToken?: string;
  sessionExpiry?: number;
}

export interface LiveBrokerOrderParams {
  symbol: string;
  strike?: number;
  optionType?: 'CE' | 'PE';
  tradingSymbolOverride?: string;
  exchange?: 'NFO' | 'BFO' | 'NSE' | 'BSE';
  side: 'BUY' | 'SELL';
  quantity: number;
  orderType: 'LIMIT' | 'MARKET' | 'SL' | 'SL-M';
  limitPrice?: number;
  triggerPrice?: number;
  product?: 'MIS' | 'NRML' | 'CNC';
  tag?: string;
}

export interface LiveBrokerOrderResponse {
  success: boolean;
  brokerOrderId?: string;
  exchangeOrderId?: string;
  tradingSymbol: string;
  exchange: string;
  executedPrice?: number;
  status: string;
  error?: string;
  raw?: unknown;
}

export interface LiveIndexSpotQuote {
  symbol: IndianIndexSymbol;
  price: number;
  change: number;
  changePercent: number;
  open?: number;
  high?: number;
  low?: number;
  prevClose?: number;
  exchange: 'NSE' | 'BSE';
  token: string;
  timestamp: number;
}

export const INDIAN_INDEX_BROKER_TOKENS: Record<
  IndianIndexSymbol | 'INDIAVIX',
  {
    symbol: IndianIndexSymbol | 'INDIAVIX';
    exchange: 'NSE' | 'BSE';
    token: string;
    fnoExchange: 'NFO' | 'BFO';
    kiteInstrument: string;
    flattradeSymbol: string;
  }
> = {
  NIFTY: {
    symbol: 'NIFTY',
    exchange: 'NSE',
    token: '26000',
    fnoExchange: 'NFO',
    kiteInstrument: 'NSE:NIFTY 50',
    flattradeSymbol: 'Nifty 50',
  },
  BANKNIFTY: {
    symbol: 'BANKNIFTY',
    exchange: 'NSE',
    token: '26009',
    fnoExchange: 'NFO',
    kiteInstrument: 'NSE:NIFTY BANK',
    flattradeSymbol: 'Nifty Bank',
  },
  FINNIFTY: {
    symbol: 'FINNIFTY',
    exchange: 'NSE',
    token: '26037',
    fnoExchange: 'NFO',
    kiteInstrument: 'NSE:NIFTY FIN SERVICE',
    flattradeSymbol: 'Nifty Fin Service',
  },
  SENSEX: {
    symbol: 'SENSEX',
    exchange: 'BSE',
    token: '1',
    fnoExchange: 'BFO',
    kiteInstrument: 'BSE:SENSEX',
    flattradeSymbol: 'SENSEX',
  },
  INDIAVIX: {
    symbol: 'INDIAVIX',
    exchange: 'NSE',
    token: '26017',
    fnoExchange: 'NFO',
    kiteInstrument: 'NSE:INDIA VIX',
    flattradeSymbol: 'India VIX',
  },
};

const MONTHS_ZERODHA = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Extracts raw auth code / request_token if the user pasted either the bare code OR the full callback URL.
 */
export function extractBrokerAuthCode(rawInput: string): { code: string; clientId?: string } {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return { code: '' };

  if (trimmed.includes('://') || trimmed.includes('code=') || trimmed.includes('request_token=')) {
    try {
      const normalized = trimmed.includes('://') ? trimmed : `https://localhost/callback?${trimmed.replace(/^\?/, '')}`;
      const url = new URL(normalized);
      const code = url.searchParams.get('code') || url.searchParams.get('request_token') || '';
      const clientId = url.searchParams.get('client') || url.searchParams.get('client_id') || undefined;
      if (code) {
        return {
          code: code.trim(),
          clientId: clientId ? clientId.trim() : undefined,
        };
      }
    } catch {
      // Fallback regex extraction
      const match = trimmed.match(/(?:code|request_token)=([^&\s]+)/i);
      const clientMatch = trimmed.match(/(?:client|client_id)=([^&\s]+)/i);
      if (match?.[1]) {
        return {
          code: decodeURIComponent(match[1]).trim(),
          clientId: clientMatch?.[1] ? decodeURIComponent(clientMatch[1]).trim() : undefined,
        };
      }
    }
  }

  return { code: trimmed };
}

/**
 * Formats an unambiguous default trading symbol when an explicit broker symbol override is not supplied.
 */
export function formatBrokerOptionSymbol(
  brokerType: BrokerType,
  underlying: string,
  strike: number,
  optionType: 'CE' | 'PE',
  referenceDate: Date = new Date()
): { tradingSymbol: string; exchange: 'NFO' | 'BFO' } {
  const cleanUnderlying = underlying.toUpperCase().trim();
  const exchange: 'NFO' | 'BFO' = cleanUnderlying === 'SENSEX' || cleanUnderlying === 'BANKEX' ? 'BFO' : 'NFO';
  const yy = String(referenceDate.getFullYear()).slice(-2);
  const mon = MONTHS_ZERODHA[referenceDate.getMonth()];
  const dd = String(referenceDate.getDate()).padStart(2, '0');
  const strikeStr = Math.round(strike).toString();

  if (String(brokerType).toUpperCase() === 'FLATTRADE') {
    const optCode = optionType === 'CE' ? 'C' : 'P';
    return {
      tradingSymbol: `${cleanUnderlying}${dd}${mon}${yy}${optCode}${strikeStr}`,
      exchange,
    };
  }

  return {
    tradingSymbol: `${cleanUnderlying}${yy}${mon}${strikeStr}${optionType}`,
    exchange,
  };
}

/**
 * Computes Kite / Flattrade SHA-256 request signature.
 */
export function computeBrokerAuthChecksum(apiKey: string, requestCode: string, apiSecret: string): string {
  return crypto.createHash('sha256').update(`${apiKey}${requestCode}${apiSecret}`).digest('hex');
}

// Coalesce identical concurrent read-only broker REST calls & respect broker rate limits
const inflightReadCalls = new Map<string, Promise<any>>();
let rateLimitCooldownUntil = 0;

function getRateLimitStatus(): { blocked: boolean; retryAfterMs: number } {
  const now = Date.now();
  if (now < rateLimitCooldownUntil) {
    return { blocked: true, retryAfterMs: rateLimitCooldownUntil - now };
  }
  return { blocked: false, retryAfterMs: 0 };
}

export async function runSingleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflightReadCalls.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fn().finally(() => {
    inflightReadCalls.delete(key);
  });
  inflightReadCalls.set(key, promise);
  return promise;
}

export async function flattradePost(
  endpoint: string,
  jData: Record<string, unknown>,
  sessionToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; status: number; json: any }> {
  const isReadEndpoint =
    endpoint === 'GetQuotes' ||
    endpoint === 'SearchScrip' ||
    endpoint === 'GetOptionChain' ||
    endpoint === 'UserDetails' ||
    endpoint === 'PositionBook';

  if (isReadEndpoint) {
    const rl = getRateLimitStatus();
    if (rl.blocked) {
      return {
        ok: false,
        status: 429,
        json: {
          stat: 'Not_Ok',
          emsg: `Broker REST rate-limit cooldown active (${Math.ceil(rl.retryAfterMs / 1000)}s remaining). Using WebSocket cache.`,
        },
      };
    }
  }

  const execute = async () => {
    if (!jData || typeof jData !== 'object' || Array.isArray(jData)) {
      return {
        ok: false,
        status: 400,
        json: { stat: 'Not_Ok', emsg: 'Invalid Input : jData is not valid json object' },
      };
    }
    const serializedJson = JSON.stringify(jData);
    const body = `jData=${serializedJson}&jKey=${sessionToken}`;
    const res = await fetchImpl(`${FLATTRADE_API_BASE}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (res.status === 429) {
      const retryAfterSec = Number(res.headers.get('retry-after')) || 10;
      rateLimitCooldownUntil = Date.now() + Math.min(60, Math.max(2, retryAfterSec)) * 1000;
    }
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  };

  if (isReadEndpoint && fetchImpl === fetch) {
    const dedupKey = `${endpoint}:${JSON.stringify(jData)}`;
    return runSingleFlight(dedupKey, execute);
  }
  return execute();
}

function toFiniteNumber(val: unknown, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function toFinitePositiveOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function toFiniteNonNegativeOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Exchanges an OAuth request_token / auth code with the real broker REST API.
 */
export async function exchangeLiveTokenWithBroker(params: {
  brokerType: BrokerType;
  apiKey: string;
  apiSecret: string;
  requestCode: string;
  fetchImpl?: typeof fetch;
}): Promise<{ success: boolean; sessionToken?: string; clientId?: string; error?: string }> {
  const { brokerType, apiKey, apiSecret, requestCode, fetchImpl = fetch } = params;
  const parsed = extractBrokerAuthCode(requestCode);
  const cleanCode = parsed.code;
  const checksum = computeBrokerAuthChecksum(apiKey, cleanCode, apiSecret);
  const normalizedBroker = String(brokerType).toUpperCase();

  try {
    if (normalizedBroker === 'ZERODHA') {
      const body = new URLSearchParams({
        api_key: apiKey,
        request_token: cleanCode,
        checksum,
      });

      const res = await fetchImpl('https://api.kite.trade/session/token', {
        method: 'POST',
        headers: {
          'X-Kite-Version': '3',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });

      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.status !== 'success' || !json?.data?.access_token) {
        return {
          success: false,
          error: json?.message || `Zerodha Kite token exchange failed (HTTP ${res.status}).`,
        };
      }

      return {
        success: true,
        sessionToken: String(json.data.access_token),
        clientId: json.data.user_id ? String(json.data.user_id) : undefined,
      };
    }

    if (normalizedBroker === 'FLATTRADE') {
      const res = await fetchImpl('https://authapi.flattrade.in/trade/apitoken', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          request_code: cleanCode,
          api_secret: checksum,
        }),
      });

      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.stat === 'Not_Ok' || !json?.token) {
        return {
          success: false,
          error: json?.emsg || json?.message || `Flattrade token exchange failed (HTTP ${res.status}).`,
        };
      }

      return {
        success: true,
        sessionToken: String(json.token),
        clientId: json.client ? String(json.client) : parsed.clientId,
      };
    }

    return { success: false, error: `Unsupported live broker type: ${brokerType}` };
  } catch (err: any) {
    return {
      success: false,
      error: `Broker token exchange network error: ${err?.message || 'Unable to reach broker gateway'}`,
    };
  }
}

/**
 * Verifies real live session validity & measures broker API latency.
 */
export async function pingLiveBrokerAccount(
  creds: LiveBrokerVaultCredentials,
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; latencyMs: number; message: string; userName?: string }> {
  const start = performance.now();
  if (!creds.sessionToken) {
    return {
      success: false,
      latencyMs: 0,
      message: 'No live broker session token found. Complete OAuth login first.',
    };
  }

  const normalizedBroker = String(creds.brokerType).toUpperCase();

  try {
    if (normalizedBroker === 'ZERODHA') {
      const res = await fetchImpl('https://api.kite.trade/user/profile', {
        method: 'GET',
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${creds.apiKey}:${creds.sessionToken}`,
        },
      });
      const latencyMs = Math.round(performance.now() - start);
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.status !== 'success') {
        return {
          success: false,
          latencyMs,
          message: json?.message || `Zerodha session check failed (HTTP ${res.status}).`,
        };
      }
      return {
        success: true,
        latencyMs,
        userName: json?.data?.user_name || json?.data?.user_id,
        message: `Zerodha Kite live session verified for ${json?.data?.user_id || creds.clientId} in ${latencyMs}ms.`,
      };
    }

    if (normalizedBroker === 'FLATTRADE') {
      const { ok, status, json } = await flattradePost(
        'UserDetails',
        { uid: creds.clientId },
        creds.sessionToken,
        fetchImpl
      );
      const latencyMs = Math.round(performance.now() - start);
      if (!ok || json?.stat !== 'Ok') {
        return {
          success: false,
          latencyMs,
          message: json?.emsg || `Flattrade session check failed (HTTP ${status}).`,
        };
      }
      return {
        success: true,
        latencyMs,
        userName: json?.uname || creds.clientId,
        message: `Flattrade Pi live session verified for ${json?.actid || creds.clientId} in ${latencyMs}ms.`,
      };
    }

    return {
      success: false,
      latencyMs: Math.round(performance.now() - start),
      message: `Live ping not implemented for ${creds.brokerType}`,
    };
  } catch (err: any) {
    return {
      success: false,
      latencyMs: Math.round(performance.now() - start),
      message: `Broker connectivity failure: ${err?.message || 'Network error'}`,
    };
  }
}

/**
 * Fetches a single real quote from Flattrade Pi Connect (GetQuotes).
 */
export async function fetchFlattradeQuote(
  creds: LiveBrokerVaultCredentials,
  params: { exchange: string; token: string },
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; quote?: Quote; raw?: any; error?: string }> {
  if (!creds.sessionToken) {
    return { success: false, error: 'Missing Flattrade session token (jKey).' };
  }
  try {
    const { ok, status, json } = await flattradePost(
      'GetQuotes',
      {
        uid: creds.clientId,
        exch: params.exchange,
        token: String(params.token),
      },
      creds.sessionToken,
      fetchImpl
    );

    if (!ok || json?.stat !== 'Ok') {
      return {
        success: false,
        raw: json,
        error: json?.emsg || `Flattrade GetQuotes failed (HTTP ${status}).`,
      };
    }

    const ltp = toFinitePositiveOrNull(json.lp) ?? toFinitePositiveOrNull(json.c) ?? 0;
    const prevClose = toFinitePositiveOrNull(json.c) ?? undefined;
    const bid = toFinitePositiveOrNull(json.bp1) ?? undefined;
    const ask = toFinitePositiveOrNull(json.sp1) ?? undefined;
    const changePct =
      json.pc !== undefined && json.pc !== '' && Number.isFinite(Number(json.pc))
        ? Number(json.pc)
        : prevClose && prevClose > 0 && ltp > 0
        ? Number((((ltp - prevClose) / prevClose) * 100).toFixed(2))
        : 0;
    const now = Date.now();

    const quote: Quote = {
      symbol: String(json.tsym || params.token),
      instrumentToken: String(json.token || params.token),
      exchange: String(json.exch || params.exchange),
      lastPrice: ltp,
      ltp,
      ...(bid !== undefined ? { bid, bidPrice: bid } : {}),
      ...(toFiniteNonNegativeOrNull(json.bq1) !== null ? { bidQty: toFiniteNonNegativeOrNull(json.bq1)! } : {}),
      ...(ask !== undefined ? { ask, askPrice: ask } : {}),
      ...(toFiniteNonNegativeOrNull(json.sq1) !== null ? { askQty: toFiniteNonNegativeOrNull(json.sq1)! } : {}),
      open: toFinitePositiveOrNull(json.o ?? json.op) ?? undefined,
      high: toFinitePositiveOrNull(json.h) ?? undefined,
      low: toFinitePositiveOrNull(json.l) ?? undefined,
      close: prevClose,
      volume: toFiniteNonNegativeOrNull(json.v) ?? undefined,
      openInterest: toFiniteNonNegativeOrNull(json.oi) ?? undefined,
      changePercent: changePct,
      timestampExchange: now,
      timestampLocalReceived: now,
      localReceiptTimestamp: now,
      quoteAgeMs: 0,
      isStale: ltp <= 0,
      feedState: ltp > 0 ? 'FRESH' : 'STALE',
      provider: 'Flattrade Pi Connect Live',
    };

    return { success: true, quote, raw: json };
  } catch (err: any) {
    return {
      success: false,
      error: `Flattrade GetQuotes network error: ${err?.message || 'Unknown error'}`,
    };
  }
}

/**
 * Searches instruments/contracts using Flattrade SearchScrip.
 */
export async function searchFlattradeScrips(
  creds: LiveBrokerVaultCredentials,
  params: { exchange: string; searchText: string },
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; instruments: Instrument[]; rawValues?: any[]; error?: string }> {
  if (!creds.sessionToken) {
    return { success: false, instruments: [], error: 'Missing Flattrade session token.' };
  }

  try {
    const { ok, status, json } = await flattradePost(
      'SearchScrip',
      {
        uid: creds.clientId,
        exch: params.exchange,
        stext: params.searchText,
      },
      creds.sessionToken,
      fetchImpl
    );

    if (!ok || json?.stat !== 'Ok') {
      return {
        success: false,
        instruments: [],
        error: json?.emsg || `Flattrade SearchScrip failed (HTTP ${status}).`,
      };
    }

    const values: any[] = Array.isArray(json.values) ? json.values : [];
    const parsedContracts: ParsedFlattradeContract[] = [];
    const instruments: Instrument[] = values.map((v) => {
      const parsed = parseFlattradeContract({ exch: params.exchange, ...v });
      parsedContracts.push(parsed);
      const exch = (parsed.exchange || params.exchange) as Instrument['exchange'];
      const instType =
        parsed.optionType === 'CE' || parsed.optionType === 'PE'
          ? parsed.optionType
          : parsed.instrumentClass === 'FUTIDX'
          ? 'FUT'
          : parsed.instrumentClass === 'OPTIDX'
          ? 'OPTIDX'
          : 'EQ';

      return {
        token: parsed.token,
        symbol: parsed.tradingSymbol,
        tradingSymbol: parsed.tradingSymbol,
        name: String(v.cname || v.dname || parsed.tradingSymbol),
        exchange: exch,
        segment: exch === 'NFO' ? 'NSE_FNO' : exch === 'BFO' ? 'BSE_FNO' : exch === 'MCX' ? 'MCX_FUT' : 'NSE_EQ',
        lotSize: parsed.lotSize || Math.max(1, Math.round(toFiniteNumber(v.ls, 1))),
        tickSize: toFiniteNumber(v.ti, 0.05) || 0.05,
        instrumentType: instType,
        strikePrice: parsed.strikePrice ?? undefined,
        expiryDate: parsed.expiryIso ?? (v.exp ? String(v.exp) : undefined),
        optionType: parsed.optionType ?? undefined,
      };
    });

    return { success: true, instruments, rawValues: values };
  } catch (err: any) {
    return {
      success: false,
      instruments: [],
      error: err?.message || 'SearchScrip network error',
    };
  }
}

/**
 * Fetches live spot quotes for Indian F&O benchmark indices (NIFTY, BANKNIFTY, SENSEX, FINNIFTY, INDIA VIX).
 */
export async function fetchLiveIndexSpots(
  creds: LiveBrokerVaultCredentials,
  fetchImpl: typeof fetch = fetch
): Promise<{
  success: boolean;
  provider?: string;
  latencyMs: number;
  timestamp: number;
  spots: Partial<Record<IndianIndexSymbol, LiveIndexSpotQuote>>;
  indiaVix?: number;
  error?: string;
}> {
  const start = performance.now();
  if (!creds.sessionToken || !creds.apiKey) {
    return {
      success: false,
      latencyMs: 0,
      timestamp: Date.now(),
      spots: {},
      error: 'Live broker session token is not configured.',
    };
  }

  const normalizedBroker = String(creds.brokerType).toUpperCase();
  const symbols: IndianIndexSymbol[] = ['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY'];

  try {
    if (normalizedBroker === 'FLATTRADE') {
      const entries = await Promise.all(
        ([...symbols, 'INDIAVIX'] as const).map(async (sym) => {
          const meta = INDIAN_INDEX_BROKER_TOKENS[sym];
          const res = await fetchFlattradeQuote(
            creds,
            { exchange: meta.exchange, token: meta.token },
            fetchImpl
          );
          return { sym, meta, res };
        })
      );

      const latencyMs = Math.round(performance.now() - start);
      const spots: Partial<Record<IndianIndexSymbol, LiveIndexSpotQuote>> = {};
      let indiaVix: number | undefined;
      let firstError: string | undefined;

      for (const item of entries) {
        if (item.res.success && item.res.quote && item.res.quote.lastPrice > 0) {
          const q = item.res.quote;
          if (item.sym === 'INDIAVIX') {
            indiaVix = Number(q.lastPrice.toFixed(2));
          } else {
            const prevClose = q.close || q.lastPrice;
            const change = Number((q.lastPrice - prevClose).toFixed(2));
            const changePercent =
              q.changePercent !== undefined
                ? q.changePercent
                : prevClose > 0
                ? Number(((change / prevClose) * 100).toFixed(2))
                : 0;
            spots[item.sym] = {
              symbol: item.sym,
              price: Number(q.lastPrice.toFixed(2)),
              change,
              changePercent,
              open: q.open,
              high: q.high,
              low: q.low,
              prevClose,
              exchange: item.meta.exchange,
              token: item.meta.token,
              timestamp: Date.now(),
            };
          }
        } else if (!firstError && item.res.error) {
          firstError = item.res.error;
        }
      }

      if (Object.keys(spots).length === 0) {
        return {
          success: false,
          latencyMs,
          timestamp: Date.now(),
          spots: {},
          error: firstError || 'Flattrade GetQuotes returned empty index data.',
        };
      }

      return {
        success: true,
        provider: 'Flattrade Pi Connect Live',
        latencyMs,
        timestamp: Date.now(),
        spots,
        indiaVix,
      };
    }

    if (normalizedBroker === 'ZERODHA') {
      const queryParams = ([...symbols, 'INDIAVIX'] as const)
        .map((s) => `i=${encodeURIComponent(INDIAN_INDEX_BROKER_TOKENS[s].kiteInstrument)}`)
        .join('&');
      const res = await fetchImpl(`https://api.kite.trade/quote?${queryParams}`, {
        method: 'GET',
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${creds.apiKey}:${creds.sessionToken}`,
        },
      });
      const latencyMs = Math.round(performance.now() - start);
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.status !== 'success' || !json?.data) {
        return {
          success: false,
          latencyMs,
          timestamp: Date.now(),
          spots: {},
          error: json?.message || `Zerodha Kite quote failed (HTTP ${res.status}).`,
        };
      }

      const spots: Partial<Record<IndianIndexSymbol, LiveIndexSpotQuote>> = {};
      for (const sym of symbols) {
        const meta = INDIAN_INDEX_BROKER_TOKENS[sym];
        const row = json.data[meta.kiteInstrument];
        if (row && toFiniteNumber(row.last_price) > 0) {
          const ltp = toFiniteNumber(row.last_price);
          const prevClose = toFiniteNumber(row.ohlc?.close, ltp);
          const change = Number((ltp - prevClose).toFixed(2));
          const changePercent = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
          spots[sym] = {
            symbol: sym,
            price: ltp,
            change,
            changePercent,
            open: toFiniteNumber(row.ohlc?.open, ltp),
            high: toFiniteNumber(row.ohlc?.high, ltp),
            low: toFiniteNumber(row.ohlc?.low, ltp),
            prevClose,
            exchange: meta.exchange,
            token: meta.token,
            timestamp: Date.now(),
          };
        }
      }
      const vixRow = json.data[INDIAN_INDEX_BROKER_TOKENS.INDIAVIX.kiteInstrument];
      const vixVal = vixRow ? toFinitePositiveOrNull(vixRow.last_price) : null;
      const indiaVix = vixVal !== null ? Number(vixVal.toFixed(2)) : undefined;

      return {
        success: Object.keys(spots).length > 0,
        provider: 'Zerodha Kite Connect Live',
        latencyMs,
        timestamp: Date.now(),
        spots,
        indiaVix,
        ...(Object.keys(spots).length === 0 ? { error: 'Zerodha quote payload had no index prices.' } : {}),
      };
    }

    return {
      success: false,
      latencyMs: Math.round(performance.now() - start),
      timestamp: Date.now(),
      spots: {},
      error: `Live quotes not supported for ${creds.brokerType}`,
    };
  } catch (err: any) {
    return {
      success: false,
      latencyMs: Math.round(performance.now() - start),
      timestamp: Date.now(),
      spots: {},
      error: err?.message || 'Failed to reach broker quote server',
    };
  }
}

export interface DiscoveredOptionChainContracts {
  symbol: IndianIndexSymbol;
  fnoExchange: 'NFO' | 'BFO';
  anchorTradingSymbol: string;
  expiryIso: string | null;
  expiryDisplay: string;
  lotSize: number;
  strikes: Array<{
    strikePrice: number;
    ce?: { token: string; tsym: string; exchange: string; expiryIso: string | null };
    pe?: { token: string; tsym: string; exchange: string; expiryIso: string | null };
  }>;
  futuresContract: ParsedFlattradeContract | null;
}

/**
 * Discovers nearest non-expired Futures contract for NIFTY, BANKNIFTY, SENSEX, or FINNIFTY
 * using Flattrade SearchScrip without assuming undocumented optt/exp fields.
 */
export async function discoverActiveFuturesContract(
  creds: LiveBrokerVaultCredentials,
  symbol: IndianIndexSymbol,
  fetchImpl: typeof fetch = fetch
): Promise<ParsedFlattradeContract | null> {
  if (!creds.sessionToken) return null;
  const meta = INDIAN_INDEX_BROKER_TOKENS[symbol] || INDIAN_INDEX_BROKER_TOKENS.NIFTY;
  const searchQueries = [`${symbol} FUT`, symbol];

  for (const stext of searchQueries) {
    const res = await searchFlattradeScrips(
      creds,
      { exchange: meta.fnoExchange, searchText: stext },
      fetchImpl
    );
    if (!res.success || !res.rawValues?.length) continue;

    const futContracts = filterSearchScripContracts(res.rawValues, {
      underlying: symbol,
      instrumentClass: 'FUTIDX',
      expectedExchange: meta.fnoExchange,
    });
    if (futContracts.length > 0) {
      const nearest = pickNearestExpiryContracts(futContracts);
      return nearest.contracts[0] || futContracts[0] || null;
    }
  }
  return null;
}

/**
 * Discovers active option contracts & strike tokens via SearchScrip -> GetOptionChain
 * without relying on undocumented optt/exp fields on SearchScrip rows.
 */
export async function discoverOptionChainContracts(
  creds: LiveBrokerVaultCredentials,
  symbol: IndianIndexSymbol,
  centerAtmStrike: number,
  strikeCountHalfWindow: number = 8,
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; data?: DiscoveredOptionChainContracts; error?: string }> {
  if (!creds.sessionToken) {
    return { success: false, error: 'Missing Flattrade session token.' };
  }

  const cfg = getIndianIndexConfig(symbol);
  const meta = INDIAN_INDEX_BROKER_TOKENS[symbol] || INDIAN_INDEX_BROKER_TOKENS.NIFTY;

  // Query both strike-anchored search and broad symbol search cleanly
  const searchAttempts = [`${symbol} ${centerAtmStrike}`, symbol];
  let optionPool: ParsedFlattradeContract[] = [];

  for (const stext of searchAttempts) {
    const searchRes = await searchFlattradeScrips(
      creds,
      { exchange: meta.fnoExchange, searchText: stext },
      fetchImpl
    );
    if (!searchRes.success || !searchRes.rawValues?.length) continue;

    const filtered = filterSearchScripContracts(searchRes.rawValues, {
      underlying: symbol,
      instrumentClass: 'OPTIDX',
      expectedExchange: meta.fnoExchange,
    });
    if (filtered.length > 0) {
      optionPool = filtered;
      break;
    }
  }

  if (optionPool.length === 0) {
    return {
      success: false,
      error: `No active ${meta.fnoExchange} option contracts found via Flattrade SearchScrip for ${symbol}.`,
    };
  }

  const nearestBatch = pickNearestExpiryContracts(optionPool);
  const anchor = nearestBatch.contracts[0] || optionPool[0];
  const expiryIso = anchor.expiryIso || nearestBatch.expiryIso;
  const expiryDisplay = formatIsoExpiryDisplay(expiryIso) || 'Active Expiry';
  const liveLotSize = anchor.lotSize || cfg.lotSize;

  const chainRes = await flattradePost(
    'GetOptionChain',
    {
      uid: creds.clientId,
      exch: meta.fnoExchange,
      tsym: anchor.tradingSymbol,
      strprc: String(centerAtmStrike),
      cnt: String(Math.max(3, strikeCountHalfWindow + 1)),
    },
    creds.sessionToken,
    fetchImpl
  );

  if (!chainRes.ok || chainRes.json?.stat !== 'Ok' || !Array.isArray(chainRes.json?.values)) {
    return {
      success: false,
      error: chainRes.json?.emsg || `Flattrade GetOptionChain failed for ${anchor.tradingSymbol}.`,
    };
  }

  const strikeMap = new Map<
    number,
    {
      ce?: { token: string; tsym: string; exchange: string; expiryIso: string | null };
      pe?: { token: string; tsym: string; exchange: string; expiryIso: string | null };
    }
  >();

  for (const item of chainRes.json.values) {
    const parsed = parseFlattradeContract({ exch: meta.fnoExchange, ...item });
    const strikeNum = parsed.strikePrice ? Math.round(parsed.strikePrice) : 0;
    if (!strikeNum || !parsed.token || !parsed.tradingSymbol || !parsed.optionType) continue;

    const entry = strikeMap.get(strikeNum) || {};
    const legInfo = {
      token: parsed.token,
      tsym: parsed.tradingSymbol,
      exchange: parsed.exchange || meta.fnoExchange,
      expiryIso: parsed.expiryIso || expiryIso,
    };
    if (parsed.optionType === 'CE') entry.ce = legInfo;
    else if (parsed.optionType === 'PE') entry.pe = legInfo;
    strikeMap.set(strikeNum, entry);
  }

  const strikes = Array.from(strikeMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([strikePrice, pair]) => ({ strikePrice, ...pair }));

  if (strikes.length === 0) {
    return {
      success: false,
      error: `Flattrade GetOptionChain returned 0 valid option strikes around ${centerAtmStrike}.`,
    };
  }

  // Discover active futures contract in parallel/best-effort
  const futuresContract = await discoverActiveFuturesContract(creds, symbol, fetchImpl).catch(() => null);

  return {
    success: true,
    data: {
      symbol,
      fnoExchange: meta.fnoExchange,
      anchorTradingSymbol: anchor.tradingSymbol,
      expiryIso,
      expiryDisplay,
      lotSize: liveLotSize,
      strikes,
      futuresContract,
    },
  };
}

/**
 * Fetches an initial/on-demand option chain snapshot via Flattrade REST APIs
 * (SearchScrip -> GetOptionChain -> GetQuotes) with zero fabricated fallback values.
 */
export async function fetchLiveOptionChainFromBroker(
  creds: LiveBrokerVaultCredentials,
  symbol: IndianIndexSymbol,
  options: { mode?: 'top5' | 'full' } = {},
  fetchImpl: typeof fetch = fetch
): Promise<{
  success: boolean;
  data?: IndianOptionChainData;
  latencyMs: number;
  error?: string;
}> {
  const start = performance.now();
  const normalizedBroker = String(creds.brokerType).toUpperCase();
  const cfg = getIndianIndexConfig(symbol);

  if (!creds.sessionToken || !creds.apiKey) {
    return { success: false, latencyMs: 0, error: 'Live broker session not authenticated.' };
  }

  try {
    const spotRes = await fetchLiveIndexSpots(creds, fetchImpl);
    const liveSpot = spotRes.spots[symbol]?.price;
    if (!spotRes.success || !liveSpot || liveSpot <= 0) {
      return {
        success: false,
        latencyMs: Math.round(performance.now() - start),
        error: spotRes.error || `Could not fetch live spot quote for ${symbol}.`,
      };
    }

    const atm = calculateAtmStrike(liveSpot, cfg.strikeInterval);
    const halfWindow = options.mode === 'full' ? 6 : 2;

    if (normalizedBroker !== 'FLATTRADE') {
      return {
        success: false,
        latencyMs: Math.round(performance.now() - start),
        error: `Live option chain REST lookup is configured for Flattrade Pi Connect (spot fetched: ₹${liveSpot}).`,
      };
    }

    const discovery = await discoverOptionChainContracts(creds, symbol, atm, halfWindow, fetchImpl);
    if (!discovery.success || !discovery.data) {
      return {
        success: false,
        latencyMs: Math.round(performance.now() - start),
        error: discovery.error || 'Option chain contract discovery failed.',
      };
    }

    const chainMeta = discovery.data;
    const selectedStrikes = chainMeta.strikes.slice(0, halfWindow * 2 + 1);

    // Fetch quotes for selected option legs + futures leg (never invent futures offsets)
    const quoteJobs: Array<Promise<void>> = [];
    const strikeDataMap = new Map<number, { ceQuote?: Quote; peQuote?: Quote; ceRaw?: any; peRaw?: any }>();
    let futuresQuote: Quote | null = null;

    if (chainMeta.futuresContract?.token) {
      quoteJobs.push(
        fetchFlattradeQuote(
          creds,
          { exchange: chainMeta.futuresContract.exchange, token: chainMeta.futuresContract.token },
          fetchImpl
        ).then((q) => {
          if (q.success && q.quote) futuresQuote = q.quote;
        })
      );
    }

    for (const row of selectedStrikes) {
      const record: { ceQuote?: Quote; peQuote?: Quote; ceRaw?: any; peRaw?: any } = {};
      strikeDataMap.set(row.strikePrice, record);

      if (row.ce) {
        quoteJobs.push(
          fetchFlattradeQuote(creds, { exchange: row.ce.exchange, token: row.ce.token }, fetchImpl).then((q) => {
            if (q.success && q.quote) {
              record.ceQuote = q.quote;
              record.ceRaw = q.raw;
            }
          })
        );
      }
      if (row.pe) {
        quoteJobs.push(
          fetchFlattradeQuote(creds, { exchange: row.pe.exchange, token: row.pe.token }, fetchImpl).then((q) => {
            if (q.success && q.quote) {
              record.peQuote = q.quote;
              record.peRaw = q.raw;
            }
          })
        );
      }
    }

    await Promise.allSettled(quoteJobs);

    const nowMs = Date.now();
    const vix = spotRes.indiaVix ?? null;
    let totalCeOi = 0;
    let totalPeOi = 0;
    let anyOiSeen = false;

    const strikes: OptionStrikeData[] = selectedStrikes.map((pair) => {
      const strikePrice = pair.strikePrice;
      const qRec = strikeDataMap.get(strikePrice) || {};
      const ceQ = qRec.ceQuote;
      const peQ = qRec.peQuote;

      const ceLtp = ceQ && ceQ.lastPrice > 0 ? ceQ.lastPrice : null;
      const peLtp = peQ && peQ.lastPrice > 0 ? peQ.lastPrice : null;

      const ceOi = ceQ?.openInterest !== undefined ? ceQ.openInterest : null;
      const peOi = peQ?.openInterest !== undefined ? peQ.openInterest : null;
      if (ceOi !== null) {
        totalCeOi += ceOi;
        anyOiSeen = true;
      }
      if (peOi !== null) {
        totalPeOi += peOi;
        anyOiSeen = true;
      }

      const cePoi = toFiniteNonNegativeOrNull(qRec.ceRaw?.poi);
      const pePoi = toFiniteNonNegativeOrNull(qRec.peRaw?.poi);

      const ceGreeks = computeValidatedOptionGreeks({
        spot: liveSpot,
        strike: strikePrice,
        marketPrice: ceLtp,
        expiryStr: pair.ce?.expiryIso || chainMeta.expiryIso,
        optionType: 'CE',
        brokerIvPercent: toFinitePositiveOrNull(qRec.ceRaw?.iv),
        nowMs,
      });

      const peGreeks = computeValidatedOptionGreeks({
        spot: liveSpot,
        strike: strikePrice,
        marketPrice: peLtp,
        expiryStr: pair.pe?.expiryIso || chainMeta.expiryIso,
        optionType: 'PE',
        brokerIvPercent: toFinitePositiveOrNull(qRec.peRaw?.iv),
        nowMs,
      });

      return {
        strikePrice,
        ceTradingSymbol: pair.ce?.tsym,
        peTradingSymbol: pair.pe?.tsym,
        ceToken: pair.ce?.token,
        peToken: pair.pe?.token,
        ceLtp,
        ceBid: ceQ?.bid ?? null,
        ceAsk: ceQ?.ask ?? null,
        ceChange: ceQ?.changePercent !== undefined ? ceQ.changePercent : null,
        ceOi,
        ceOiChange: ceOi !== null && cePoi !== null ? ceOi - cePoi : null,
        ceVolume: ceQ?.volume !== undefined ? ceQ.volume : null,
        ceIv: ceGreeks.ivPercent,
        ceDelta: ceGreeks.delta,
        ceGamma: ceGreeks.gamma,
        ceTheta: ceGreeks.theta,
        ceVega: ceGreeks.vega,
        peLtp,
        peBid: peQ?.bid ?? null,
        peAsk: peQ?.ask ?? null,
        peChange: peQ?.changePercent !== undefined ? peQ.changePercent : null,
        peOi,
        peOiChange: peOi !== null && pePoi !== null ? peOi - pePoi : null,
        peVolume: peQ?.volume !== undefined ? peQ.volume : null,
        peIv: peGreeks.ivPercent,
        peDelta: peGreeks.delta,
        peGamma: peGreeks.gamma,
        peTheta: peGreeks.theta,
        peVega: peGreeks.vega,
        isAtm: strikePrice === atm,
        isItmCe: strikePrice < liveSpot,
        isItmPe: strikePrice > liveSpot,
      };
    });

    const pcr = anyOiSeen && totalCeOi > 0 ? Number((totalPeOi / totalCeOi).toFixed(2)) : null;
    const maxPain = anyOiSeen ? calculateMaxPain(strikes) : null;
    const daysToExpiry = computeDaysToExpiryIst(chainMeta.expiryIso, nowMs);
    const futuresLtp = futuresQuote && (futuresQuote as Quote).lastPrice > 0 ? (futuresQuote as Quote).lastPrice : null;
    const latencyMs = Math.round(performance.now() - start);

    return {
      success: true,
      latencyMs,
      data: {
        symbol,
        spotPrice: liveSpot,
        futuresPrice: futuresLtp,
        futuresTradingSymbol: chainMeta.futuresContract?.tradingSymbol,
        futuresToken: chainMeta.futuresContract?.token,
        futuresChangePct: futuresQuote ? (futuresQuote as Quote).changePercent ?? null : null,
        expiryDate: chainMeta.expiryDisplay,
        expiryIso: chainMeta.expiryIso,
        daysToExpiry: daysToExpiry !== null ? Number(daysToExpiry.toFixed(2)) : null,
        lotSize: chainMeta.lotSize,
        pcr,
        maxPain,
        totalCeOi: anyOiSeen ? totalCeOi : null,
        totalPeOi: anyOiSeen ? totalPeOi : null,
        strikes,
        isLiveFeed: true,
        feedProvider: 'Flattrade Pi Connect Live',
        feedStatus: 'REST_SNAPSHOT',
        indiaVix: vix,
        lastUpdated: nowMs,
      },
    };
  } catch (err: any) {
    return {
      success: false,
      latencyMs: Math.round(performance.now() - start),
      error: err?.message || 'Failed to fetch live Flattrade option chain.',
    };
  }
}

/**
 * Resolves and fetches live Quote[] for a list of display/subscribed symbols (indices or F&O symbols).
 */
export async function fetchLiveBrokerSymbolQuotes(
  creds: LiveBrokerVaultCredentials,
  symbols: string[],
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; quotes: Quote[]; error?: string }> {
  if (!creds.sessionToken || !creds.apiKey) {
    return { success: false, quotes: [], error: 'Live broker session not connected.' };
  }

  const spotRes = await fetchLiveIndexSpots(creds, fetchImpl);
  if (!spotRes.success && spotRes.error) {
    return { success: false, quotes: [], error: spotRes.error };
  }

  const normalizedBroker = String(creds.brokerType).toUpperCase();
  const quotes: Quote[] = [];

  for (const sym of symbols) {
    const upper = sym.toUpperCase().trim();
    const mappedSpotKey: IndianIndexSymbol | null =
      upper.includes('BANK') || upper === 'BANKNIFTY'
        ? 'BANKNIFTY'
        : upper.includes('SENSEX')
        ? 'SENSEX'
        : upper.includes('FIN')
        ? 'FINNIFTY'
        : upper === 'NIFTY' || upper === 'NIFTY 50'
        ? 'NIFTY'
        : null;

    if (mappedSpotKey && !upper.includes('CE') && !upper.includes('PE') && spotRes.spots[mappedSpotKey]) {
      const s = spotRes.spots[mappedSpotKey]!;
      quotes.push({
        symbol: sym,
        instrumentToken: s.token,
        exchange: s.exchange,
        lastPrice: s.price,
        ltp: s.price,
        open: s.open,
        high: s.high,
        low: s.low,
        close: s.prevClose,
        changePercent: s.changePercent,
        timestampExchange: s.timestamp,
        timestampLocalReceived: Date.now(),
        localReceiptTimestamp: Date.now(),
        quoteAgeMs: 0,
        isStale: false,
        feedState: 'FRESH',
        provider: spotRes.provider || `${normalizedBroker} Live`,
      });
      continue;
    }

    if (normalizedBroker === 'FLATTRADE') {
      const fnoExch = upper.startsWith('SENSEX') ? 'BFO' : 'NFO';
      const search = await searchFlattradeScrips(creds, { exchange: fnoExch, searchText: upper }, fetchImpl);
      const matched = search.instruments[0];
      if (matched?.token) {
        const qRes = await fetchFlattradeQuote(
          creds,
          { exchange: matched.exchange, token: matched.token },
          fetchImpl
        );
        if (qRes.success && qRes.quote) {
          quotes.push({ ...qRes.quote, symbol: sym });
        }
      }
    }
  }

  return { success: true, quotes };
}

/**
 * Places a genuine LIVE order via Zerodha Kite Connect v3 or Flattrade Pi Connect.
 */
export async function placeLiveBrokerOrder(
  creds: LiveBrokerVaultCredentials,
  order: LiveBrokerOrderParams,
  fetchImpl: typeof fetch = fetch
): Promise<LiveBrokerOrderResponse> {
  const formatted =
    order.tradingSymbolOverride
      ? {
          tradingSymbol: order.tradingSymbolOverride,
          exchange: order.exchange || (order.symbol.toUpperCase() === 'SENSEX' ? 'BFO' : 'NFO'),
        }
      : formatBrokerOptionSymbol(
          creds.brokerType,
          order.symbol,
          order.strike || 0,
          order.optionType || 'CE'
        );

  if (creds.mode !== 'LIVE' || !creds.sessionToken || !creds.apiKey) {
    return {
      success: false,
      tradingSymbol: formatted.tradingSymbol,
      exchange: formatted.exchange,
      status: 'REJECTED',
      error: 'Live broker session is not authenticated in vault.',
    };
  }

  if (creds.sessionExpiry && Date.now() > creds.sessionExpiry) {
    return {
      success: false,
      tradingSymbol: formatted.tradingSymbol,
      exchange: formatted.exchange,
      status: 'REJECTED',
      error: 'Broker session token has expired. Please re-authenticate before trading live.',
    };
  }

  const normalizedBroker = String(creds.brokerType).toUpperCase();

  try {
    if (normalizedBroker === 'ZERODHA') {
      const form = new URLSearchParams({
        exchange: formatted.exchange,
        tradingsymbol: formatted.tradingSymbol,
        transaction_type: order.side,
        quantity: String(Math.round(order.quantity)),
        product: order.product || 'MIS',
        order_type: order.orderType,
        validity: 'DAY',
      });

      if ((order.orderType === 'LIMIT' || order.orderType === 'SL') && order.limitPrice) {
        form.set('price', String(Number(order.limitPrice.toFixed(2))));
      }
      if ((order.orderType === 'SL' || order.orderType === 'SL-M') && order.triggerPrice) {
        form.set('trigger_price', String(Number(order.triggerPrice.toFixed(2))));
      }
      if (order.tag) {
        form.set('tag', order.tag.slice(0, 20));
      }

      const res = await fetchImpl('https://api.kite.trade/orders/regular', {
        method: 'POST',
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${creds.apiKey}:${creds.sessionToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });

      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.status !== 'success' || !json?.data?.order_id) {
        return {
          success: false,
          tradingSymbol: formatted.tradingSymbol,
          exchange: formatted.exchange,
          status: 'REJECTED',
          error: json?.message || `Zerodha Kite rejected order (HTTP ${res.status}).`,
          raw: json,
        };
      }

      return {
        success: true,
        brokerOrderId: String(json.data.order_id),
        exchangeOrderId: String(json.data.order_id),
        tradingSymbol: formatted.tradingSymbol,
        exchange: formatted.exchange,
        executedPrice: order.limitPrice,
        status: 'OPEN',
        raw: json,
      };
    }

    if (normalizedBroker === 'FLATTRADE') {
      const jData = {
        uid: creds.clientId,
        actid: creds.clientId,
        exch: formatted.exchange,
        tsym: formatted.tradingSymbol,
        qty: String(Math.round(order.quantity)),
        prc:
          order.orderType === 'LIMIT' || order.orderType === 'SL'
            ? String(Number((order.limitPrice || 0).toFixed(2)))
            : '0',
        ...(order.triggerPrice ? { trgprc: String(Number(order.triggerPrice.toFixed(2))) } : {}),
        prd: order.product === 'NRML' ? 'M' : order.product === 'CNC' ? 'C' : 'I',
        trantype: order.side === 'BUY' ? 'B' : 'S',
        prctyp:
          order.orderType === 'MARKET'
            ? 'MKT'
            : order.orderType === 'LIMIT'
            ? 'LMT'
            : order.orderType === 'SL'
            ? 'SL-LMT'
            : 'SL-MKT',
        ret: 'DAY',
        ordersource: 'API',
      };

      const { ok, status, json } = await flattradePost('PlaceOrder', jData, creds.sessionToken, fetchImpl);
      if (!ok || json?.stat !== 'Ok' || !json?.norenordno) {
        return {
          success: false,
          tradingSymbol: formatted.tradingSymbol,
          exchange: formatted.exchange,
          status: 'REJECTED',
          error: json?.emsg || `Flattrade rejected order (HTTP ${status}).`,
          raw: json,
        };
      }

      return {
        success: true,
        brokerOrderId: String(json.norenordno),
        exchangeOrderId: String(json.norenordno),
        tradingSymbol: formatted.tradingSymbol,
        exchange: formatted.exchange,
        executedPrice: order.limitPrice,
        status: 'OPEN',
        raw: json,
      };
    }

    return {
      success: false,
      tradingSymbol: formatted.tradingSymbol,
      exchange: formatted.exchange,
      status: 'REJECTED',
      error: `Live order routing not supported for ${creds.brokerType}`,
    };
  } catch (err: any) {
    return {
      success: false,
      tradingSymbol: formatted.tradingSymbol,
      exchange: formatted.exchange,
      status: 'REJECTED',
      error: `Broker order HTTP error: ${err?.message || 'Network failure'}`,
    };
  }
}

/**
 * Fetches genuine net positions from the connected broker REST API.
 */
export async function fetchLiveBrokerPositions(
  creds: LiveBrokerVaultCredentials,
  fetchImpl: typeof fetch = fetch
): Promise<{ success: boolean; positions: any[]; error?: string }> {
  if (creds.mode !== 'LIVE' || !creds.sessionToken) {
    return { success: false, positions: [], error: 'Live broker session not connected.' };
  }

  const normalizedBroker = String(creds.brokerType).toUpperCase();

  try {
    if (normalizedBroker === 'ZERODHA') {
      const res = await fetchImpl('https://api.kite.trade/portfolio/positions', {
        method: 'GET',
        headers: {
          'X-Kite-Version': '3',
          Authorization: `token ${creds.apiKey}:${creds.sessionToken}`,
        },
      });
      const json: any = await res.json().catch(() => ({}));
      if (!res.ok || json?.status !== 'success') {
        return { success: false, positions: [], error: json?.message || `HTTP ${res.status}` };
      }
      return { success: true, positions: json?.data?.net || [] };
    }

    if (normalizedBroker === 'FLATTRADE') {
      const { ok, status, json } = await flattradePost(
        'PositionBook',
        { uid: creds.clientId, actid: creds.clientId },
        creds.sessionToken,
        fetchImpl
      );
      if (!ok) {
        return { success: false, positions: [], error: `HTTP ${status}` };
      }
      if (Array.isArray(json)) {
        return { success: true, positions: json };
      }
      if (json?.stat === 'Not_Ok' && String(json?.emsg || '').toLowerCase().includes('no data')) {
        return { success: true, positions: [] };
      }
      return { success: false, positions: [], error: json?.emsg || 'Failed to read position book' };
    }

    return { success: false, positions: [], error: `Unsupported broker ${creds.brokerType}` };
  } catch (err: any) {
    return { success: false, positions: [], error: err?.message || 'Network error fetching positions' };
  }
}
