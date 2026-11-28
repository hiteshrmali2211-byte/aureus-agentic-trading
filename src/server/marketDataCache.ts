/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { IndianIndexSymbol, IndianOptionType } from '../types/index.ts';

export interface InstrumentContractMeta {
  key: string; // `${exch}|${token}`
  exchange: string;
  token: string;
  tradingSymbol: string;
  underlying?: IndianIndexSymbol | string;
  instrumentClass?: 'SPOT' | 'FUTIDX' | 'OPTIDX' | 'OTHER';
  optionType?: IndianOptionType | null;
  strikePrice?: number | null;
  expiryIso?: string | null;
  expiryDisplay?: string | null;
  lotSize?: number | null;
}

export interface CachedInstrumentQuote {
  key: string;
  exchange: string;
  token: string;
  tradingSymbol: string;
  ltp: number | null;
  prevClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  changePct: number | null;
  bid: number | null;
  ask: number | null;
  bidQty: number | null;
  askQty: number | null;
  volume: number | null;
  oi: number | null;
  prevOi: number | null;
  oiChange: number | null;
  exchangeFeedTimeSec: number | null;
  lastTickAt: number;
  lastUpdatedAt: number;
  feedLatencyMs: number | null;
  seq: number;
  source: 'WS_TK' | 'WS_TF' | 'REST_SNAPSHOT';
}

export interface CacheLatencyPercentiles {
  sampleCount: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  avgMs: number;
}

export interface StaleInstrumentInfo {
  key: string;
  exchange: string;
  token: string;
  tradingSymbol: string;
  ageMs: number | null;
  reason: 'NEVER_TICKED' | 'STALE_AGE' | 'INVALID_LTP';
}

function toFinitePositive(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function toFiniteNonNegative(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function toFiniteAny(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export function makeInstrumentKey(exchange: string, token: string): string {
  return `${String(exchange || '').trim().toUpperCase()}|${String(token || '').trim()}`;
}

/**
 * Ultra-low-latency in-memory market data cache indexed by `${exchange}|${token}`.
 * Performs partial delta merges without clobbering existing fields when incoming WebSocket
 * frames omit unchanged properties, and records exact nanosecond-resolution cache processing
 * percentiles (p50, p95, p99).
 */
export class MarketDataCache {
  private quotesByKey = new Map<string, CachedInstrumentQuote>();
  private keyByTsym = new Map<string, string>();
  private metaByKey = new Map<string, InstrumentContractMeta>();
  private subscribedKeys = new Map<string, number>(); // key -> subscribedAt ms
  private dirtyKeys = new Set<string>();
  private globalSeq = 0;

  // Fixed ring buffer for internal tick processing duration (ns)
  private readonly latencyRingSize = 2048;
  private readonly latencyNsRing = new Float64Array(this.latencyRingSize);
  private latencyWriteIdx = 0;
  private latencySampleCount = 0;

  // Sliding timestamps (epoch ms) over last 5 seconds for exact tick rate
  private tickTimestamps: number[] = [];
  private lastTickAt: number | null = null;
  private lastFeedLatencyMs: number | null = null;
  private totalTicksProcessed = 0;

  registerMeta(meta: InstrumentContractMeta): void {
    const key = makeInstrumentKey(meta.exchange, meta.token);
    const normalized: InstrumentContractMeta = {
      ...meta,
      key,
      exchange: meta.exchange.toUpperCase(),
      token: String(meta.token).trim(),
      tradingSymbol: String(meta.tradingSymbol || '').trim().toUpperCase(),
    };
    this.metaByKey.set(key, normalized);
    if (normalized.tradingSymbol) {
      this.keyByTsym.set(`${normalized.exchange}|${normalized.tradingSymbol}`, key);
      this.keyByTsym.set(normalized.tradingSymbol, key);
    }
  }

  getMeta(key: string): InstrumentContractMeta | undefined {
    return this.metaByKey.get(key);
  }

  markSubscribed(keys: string[], nowMs: number = Date.now()): void {
    for (const rawKey of keys) {
      const k = rawKey.trim().toUpperCase();
      if (!k.includes('|')) continue;
      if (!this.subscribedKeys.has(k)) {
        this.subscribedKeys.set(k, nowMs);
      }
    }
  }

  markUnsubscribed(keys: string[]): void {
    for (const rawKey of keys) {
      const k = rawKey.trim().toUpperCase();
      this.subscribedKeys.delete(k);
    }
  }

  clearSubscriptions(): void {
    this.subscribedKeys.clear();
  }

  getSubscribedKeys(): string[] {
    return Array.from(this.subscribedKeys.keys());
  }

  getSubscriptionCount(): number {
    return this.subscribedKeys.size;
  }

  /**
   * Process an incoming WS (`tk`/`tf`) or REST snapshot message and merge fields
   * atomically into the O(1) exchange|token cache.
   */
  ingestTick(
    raw: Record<string, any>,
    source: CachedInstrumentQuote['source'] = 'WS_TF',
    nowMs: number = Date.now()
  ): { key: string | null; quote: CachedInstrumentQuote | null; processingNs: number } {
    const startNs = process.hrtime.bigint();

    const exch = String(raw.e || raw.exch || '').trim().toUpperCase();
    const token = String(raw.tk || raw.token || '').trim();
    if (!exch || !token) {
      return { key: null, quote: null, processingNs: 0 };
    }

    const key = `${exch}|${token}`;
    const existing = this.quotesByKey.get(key);
    const meta = this.metaByKey.get(key);

    const incomingTsym = String(raw.ts || raw.tsym || '').trim().toUpperCase();
    const tradingSymbol = incomingTsym || existing?.tradingSymbol || meta?.tradingSymbol || '';

    const ltp = toFinitePositive(raw.lp ?? raw.ltp);
    const prevClose = toFinitePositive(raw.c ?? raw.prevClose);
    const open = toFinitePositive(raw.o ?? raw.open);
    const high = toFinitePositive(raw.h ?? raw.high);
    const low = toFinitePositive(raw.l ?? raw.low);

    // Bid/Ask: accept positive prices only; never invent +/- 0.05 spreads
    const bid = toFinitePositive(raw.bp1 ?? raw.bid);
    const ask = toFinitePositive(raw.sp1 ?? raw.ask);
    const bidQty = toFiniteNonNegative(raw.bq1 ?? raw.bidQty);
    const askQty = toFiniteNonNegative(raw.sq1 ?? raw.askQty);

    const volume = toFiniteNonNegative(raw.v ?? raw.vol ?? raw.volume);
    const oi = toFiniteNonNegative(raw.oi);
    const prevOi = toFiniteNonNegative(raw.poi ?? raw.prevOi);
    const explicitOiChng = toFiniteAny(raw.oichng ?? raw.oiChange);
    const explicitPc = toFiniteAny(raw.pc ?? raw.changePct);
    const ftSec = toFinitePositive(raw.ft ?? raw.feedTime);

    this.globalSeq += 1;

    const mergedLtp = ltp ?? existing?.ltp ?? null;
    const mergedPrevClose = prevClose ?? existing?.prevClose ?? null;
    const mergedOi = oi ?? existing?.oi ?? null;
    const mergedPrevOi = prevOi ?? existing?.prevOi ?? null;

    let mergedChangePct = existing?.changePct ?? null;
    if (explicitPc !== null) {
      mergedChangePct = explicitPc;
    } else if (mergedLtp !== null && mergedPrevClose !== null && mergedPrevClose > 0) {
      mergedChangePct = Number((((mergedLtp - mergedPrevClose) / mergedPrevClose) * 100).toFixed(2));
    }

    let mergedOiChange = existing?.oiChange ?? null;
    if (explicitOiChng !== null) {
      mergedOiChange = explicitOiChng;
    } else if (mergedOi !== null && mergedPrevOi !== null) {
      mergedOiChange = mergedOi - mergedPrevOi;
    }

    let feedLatencyMs: number | null = existing?.feedLatencyMs ?? null;
    if (ftSec !== null) {
      const feedMs = ftSec * 1000;
      const diff = nowMs - feedMs;
      // Only treat as meaningful network/feed latency when clock skew is plausible (< 5 mins)
      if (diff >= 0 && diff < 300_000) {
        feedLatencyMs = Math.round(diff);
        this.lastFeedLatencyMs = feedLatencyMs;
      }
    }

    const updated: CachedInstrumentQuote = {
      key,
      exchange: exch,
      token,
      tradingSymbol,
      ltp: mergedLtp,
      prevClose: mergedPrevClose,
      open: open ?? existing?.open ?? null,
      high: high ?? existing?.high ?? null,
      low: low ?? existing?.low ?? null,
      changePct: mergedChangePct,
      bid: bid ?? existing?.bid ?? null,
      ask: ask ?? existing?.ask ?? null,
      bidQty: bidQty ?? existing?.bidQty ?? null,
      askQty: askQty ?? existing?.askQty ?? null,
      volume: volume ?? existing?.volume ?? null,
      oi: mergedOi,
      prevOi: mergedPrevOi,
      oiChange: mergedOiChange,
      exchangeFeedTimeSec: ftSec ?? existing?.exchangeFeedTimeSec ?? null,
      lastTickAt: source === 'REST_SNAPSHOT' ? (existing?.lastTickAt ?? nowMs) : nowMs,
      lastUpdatedAt: nowMs,
      feedLatencyMs,
      seq: this.globalSeq,
      source,
    };

    this.quotesByKey.set(key, updated);
    if (tradingSymbol) {
      this.keyByTsym.set(`${exch}|${tradingSymbol}`, key);
      this.keyByTsym.set(tradingSymbol, key);
    }
    this.dirtyKeys.add(key);

    if (source !== 'REST_SNAPSHOT') {
      this.lastTickAt = nowMs;
      this.tickTimestamps.push(nowMs);
      this.totalTicksProcessed += 1;
    }

    const elapsedNs = Number(process.hrtime.bigint() - startNs);
    this.recordLatencyNs(elapsedNs);

    return { key, quote: updated, processingNs: elapsedNs };
  }

  private recordLatencyNs(ns: number): void {
    this.latencyNsRing[this.latencyWriteIdx] = ns;
    this.latencyWriteIdx = (this.latencyWriteIdx + 1) % this.latencyRingSize;
    if (this.latencySampleCount < this.latencyRingSize) {
      this.latencySampleCount += 1;
    }
  }

  getByKey(exchange: string, token: string): CachedInstrumentQuote | undefined {
    return this.quotesByKey.get(makeInstrumentKey(exchange, token));
  }

  getByCompositeKey(key: string): CachedInstrumentQuote | undefined {
    return this.quotesByKey.get(key.trim().toUpperCase());
  }

  getByTradingSymbol(tradingSymbol: string, exchange?: string): CachedInstrumentQuote | undefined {
    const cleanTs = String(tradingSymbol || '').trim().toUpperCase();
    if (!cleanTs) return undefined;
    if (exchange) {
      const k = this.keyByTsym.get(`${exchange.toUpperCase()}|${cleanTs}`);
      if (k) return this.quotesByKey.get(k);
    }
    const k = this.keyByTsym.get(cleanTs);
    return k ? this.quotesByKey.get(k) : undefined;
  }

  consumeDirtyKeys(): string[] {
    if (this.dirtyKeys.size === 0) return [];
    const out = Array.from(this.dirtyKeys);
    this.dirtyKeys.clear();
    return out;
  }

  getGlobalSeq(): number {
    return this.globalSeq;
  }

  getLastTickAt(): number | null {
    return this.lastTickAt;
  }

  getLastFeedLatencyMs(): number | null {
    return this.lastFeedLatencyMs;
  }

  getTotalTicksProcessed(): number {
    return this.totalTicksProcessed;
  }

  getTickRatePerSec(nowMs: number = Date.now()): number {
    const windowMs = 5000;
    const cutoff = nowMs - windowMs;
    while (this.tickTimestamps.length > 0 && this.tickTimestamps[0] < cutoff) {
      this.tickTimestamps.shift();
    }
    return Number((this.tickTimestamps.length / 5).toFixed(1));
  }

  getLatencyPercentiles(): CacheLatencyPercentiles {
    const n = this.latencySampleCount;
    if (n === 0) {
      return { sampleCount: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, avgMs: 0 };
    }
    const slice = Array.from(this.latencyNsRing.subarray(0, n)).sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += slice[i];
    const pct = (p: number) => slice[Math.min(n - 1, Math.floor((n - 1) * p))] / 1_000_000;
    return {
      sampleCount: n,
      p50Ms: Number(pct(0.5).toFixed(4)),
      p95Ms: Number(pct(0.95).toFixed(4)),
      p99Ms: Number(pct(0.99).toFixed(4)),
      maxMs: Number((slice[n - 1] / 1_000_000).toFixed(4)),
      avgMs: Number((sum / n / 1_000_000).toFixed(4)),
    };
  }

  getStaleInstruments(
    maxAgeMs: number = 15_000,
    nowMs: number = Date.now(),
    graceAfterSubscribeMs: number = 10_000
  ): StaleInstrumentInfo[] {
    const stale: StaleInstrumentInfo[] = [];

    for (const [key, subAt] of this.subscribedKeys.entries()) {
      const [exchange, token] = key.split('|');
      const q = this.quotesByKey.get(key);
      const meta = this.metaByKey.get(key);
      const tsym = q?.tradingSymbol || meta?.tradingSymbol || key;

      if (!q) {
        if (nowMs - subAt > graceAfterSubscribeMs) {
          stale.push({ key, exchange, token, tradingSymbol: tsym, ageMs: null, reason: 'NEVER_TICKED' });
        }
        continue;
      }

      if (q.ltp === null || q.ltp <= 0) {
        stale.push({
          key,
          exchange,
          token,
          tradingSymbol: tsym,
          ageMs: nowMs - q.lastUpdatedAt,
          reason: 'INVALID_LTP',
        });
        continue;
      }

      const ageMs = nowMs - q.lastUpdatedAt;
      if (ageMs > maxAgeMs) {
        stale.push({ key, exchange, token, tradingSymbol: tsym, ageMs, reason: 'STALE_AGE' });
      }
    }

    return stale;
  }

  isInstrumentFresh(
    key: string,
    maxAgeMs: number = 15_000,
    nowMs: number = Date.now()
  ): { fresh: boolean; quote: CachedInstrumentQuote | null; ageMs: number | null; reason?: string } {
    const normalized = key.trim().toUpperCase();
    const q = this.quotesByKey.get(normalized);
    if (!q) {
      return { fresh: false, quote: null, ageMs: null, reason: 'No cached market quote for instrument.' };
    }
    if (q.ltp === null || !Number.isFinite(q.ltp) || q.ltp <= 0) {
      return { fresh: false, quote: q, ageMs: nowMs - q.lastUpdatedAt, reason: 'Quote LTP is unavailable or zero.' };
    }
    const ageMs = nowMs - q.lastUpdatedAt;
    if (ageMs > maxAgeMs) {
      return {
        fresh: false,
        quote: q,
        ageMs,
        reason: `Quote is stale (${(ageMs / 1000).toFixed(1)}s old > ${(maxAgeMs / 1000).toFixed(1)}s threshold).`,
      };
    }
    return { fresh: true, quote: q, ageMs };
  }

  reset(): void {
    this.quotesByKey.clear();
    this.keyByTsym.clear();
    this.metaByKey.clear();
    this.subscribedKeys.clear();
    this.dirtyKeys.clear();
    this.tickTimestamps = [];
    this.lastTickAt = null;
    this.lastFeedLatencyMs = null;
    this.totalTicksProcessed = 0;
    this.latencyWriteIdx = 0;
    this.latencySampleCount = 0;
    this.globalSeq = 0;
  }
}
