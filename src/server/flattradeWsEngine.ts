/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Event-Driven Flattrade PiConnectWSAPI Streaming Market Data Engine.
 * - Replaces continuous REST polling with persistent authenticated WebSocket streaming.
 * - Uses official PiConnectWSAPI protocol: wss://piconnect.flattrade.in/PiConnectWSAPI/
 * - Maintains O(1) exchange|token in-memory MarketDataCache with partial tick merging.
 * - Uses REST strictly for initial snapshots, contract discovery (SearchScrip + GetOptionChain),
 *   and controlled recovery — coalesced via single-flight rate-limited requests.
 */

import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import type {
  IndianIndexSymbol,
  IndianOptionChainData,
  MarketDataDiagnostics,
  MarketDataWsStatus,
  OptionStrikeData,
} from '../types/index.ts';
import {
  calculateAtmStrike,
  calculateMaxPain,
  getIndianIndexConfig,
} from '../utils/indianFnoCalculations.ts';
import { formatIsoExpiryDisplay } from '../utils/flattradeSymbolParser.ts';
import { computeDaysToExpiryIst, computeValidatedOptionGreeks } from '../utils/optionGreeks.ts';
import {
  INDIAN_INDEX_BROKER_TOKENS,
  discoverActiveFuturesContract,
  discoverOptionChainContracts,
  fetchFlattradeQuote,
  fetchLiveIndexSpots,
  type DiscoveredOptionChainContracts,
  type LiveBrokerVaultCredentials,
} from './liveBrokerClient.ts';
import {
  MarketDataCache,
  makeInstrumentKey,
  type CachedInstrumentQuote,
} from './marketDataCache.ts';

export const FLATTRADE_DEFAULT_WS_URL = 'wss://piconnect.flattrade.in/PiConnectWSAPI/';

const ALL_BENCHMARKS: IndianIndexSymbol[] = ['NIFTY', 'BANKNIFTY', 'SENSEX', 'FINNIFTY'];

const HEARTBEAT_INTERVAL_MS = 15_000;
const SOCKET_IDLE_RECYCLE_MS = 45_000;
const DEFAULT_STALE_THRESHOLD_MS = 15_000;
const MAX_RECONNECT_BACKOFF_MS = 30_000;

interface DiscoveredChainState {
  symbol: IndianIndexSymbol;
  expiryIso: string | null;
  expiryDisplay: string;
  lotSize: number;
  centerAtm: number;
  minStrike: number;
  maxStrike: number;
  strikes: DiscoveredOptionChainContracts['strikes'];
  futuresKey: string | null;
  futuresTradingSymbol: string | null;
  discoveredAt: number;
}

export interface OrderMarketDataValidation {
  valid: boolean;
  reason?: string;
  spotQuote: CachedInstrumentQuote | null;
  contractQuote: CachedInstrumentQuote | null;
  wsStatus: MarketDataWsStatus;
}

export class FlattradeWsEngine extends EventEmitter {
  private static instance: FlattradeWsEngine | null = null;

  public readonly cache = new MarketDataCache();
  private wsUrl: string;
  private fetchImpl: typeof fetch;
  private staleThresholdMs: number;

  private ws: WebSocket | null = null;
  private wsStatus: MarketDataWsStatus = 'DISCONNECTED';
  private creds: LiveBrokerVaultCredentials | null = null;
  private manualStop = true;

  private heartbeatTimer: NodeJS.Timeout | null = null;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private lastSocketMessageAt = 0;
  private lastHeartbeatAt: number | null = null;
  private reconnectCount = 0;
  private reconnectAttempt = 0;
  private restCallsCount = 0;
  private lastError: string | null = null;

  private activeChainSymbol: IndianIndexSymbol = 'NIFTY';
  private activeChainMode: 'top5' | 'full' = 'top5';
  private discoveredChains = new Map<IndianIndexSymbol, DiscoveredChainState>();
  private discoveredFutures = new Map<
    IndianIndexSymbol,
    { key: string; exchange: string; token: string; tradingSymbol: string; expiryIso: string | null }
  >();
  private inflightDiscovery = new Map<string, Promise<void>>();
  private lastDiscoveryAttempt = new Map<IndianIndexSymbol, number>();
  private desiredSubscriptionKeys = new Set<string>();
  private wsAuthenticated = false;
  private confirmedSubscriptionKeys = new Set<string>();
  private lastParseLatencyMs: number | null = null;

  constructor(options?: { wsUrl?: string; fetchImpl?: typeof fetch; staleThresholdMs?: number }) {
    super();
    this.wsUrl = options?.wsUrl || process.env.FLATTRADE_WS_URL || FLATTRADE_DEFAULT_WS_URL;
    this.fetchImpl = options?.fetchImpl || fetch;
    this.staleThresholdMs = options?.staleThresholdMs ?? DEFAULT_STALE_THRESHOLD_MS;
    this.registerBenchmarkIndexMeta();
  }

  public static getInstance(): FlattradeWsEngine {
    if (!FlattradeWsEngine.instance) {
      FlattradeWsEngine.instance = new FlattradeWsEngine();
    }
    return FlattradeWsEngine.instance;
  }

  private registerBenchmarkIndexMeta(): void {
    for (const sym of [...ALL_BENCHMARKS, 'INDIAVIX'] as const) {
      const m = INDIAN_INDEX_BROKER_TOKENS[sym];
      const key = makeInstrumentKey(m.exchange, m.token);
      this.cache.registerMeta({
        key,
        exchange: m.exchange,
        token: m.token,
        tradingSymbol: m.flattradeSymbol,
        underlying: sym,
        instrumentClass: 'SPOT',
      });
      this.desiredSubscriptionKeys.add(key);
    }
  }

  public setWsUrl(url: string): void {
    this.wsUrl = url;
  }

  public setFetchImpl(fetchImpl: typeof fetch): void {
    this.fetchImpl = fetchImpl;
  }

  public getStatus(): MarketDataWsStatus {
    return this.wsStatus;
  }

  public getActiveChainSymbol(): IndianIndexSymbol {
    return this.activeChainSymbol;
  }

  public isRunning(): boolean {
    return !this.manualStop && this.creds !== null;
  }

  /**
   * Starts or rotates authenticated PiConnectWSAPI feed (independent of PAPER vs LIVE execution mode).
   */
  public async start(creds: LiveBrokerVaultCredentials): Promise<void> {
    if (String(creds.brokerType).toUpperCase() !== 'FLATTRADE') {
      this.stop('Live WebSocket streaming is currently implemented for Flattrade PiConnectWSAPI.');
      return;
    }

    if (!creds.sessionToken || creds.sessionToken.startsWith('sess_paper_') || !creds.clientId) {
      this.stop('OAuth session token (jKey) is required before starting live WebSocket feed.');
      return;
    }

    const sameSession =
      this.creds &&
      this.creds.sessionToken === creds.sessionToken &&
      this.creds.clientId === creds.clientId &&
      !this.manualStop &&
      (this.wsStatus === 'CONNECTED' || this.wsStatus === 'CONNECTING' || this.wsStatus === 'AUTHENTICATING');

    if (sameSession) {
      return;
    }

    this.teardownSocketOnly();
    this.creds = { ...creds };
    this.manualStop = false;
    this.reconnectAttempt = 0;
    this.lastError = null;
    this.registerBenchmarkIndexMeta();

    this.connectWebSocket();

    // Perform single controlled initial snapshot + contract discovery without blocking WS open
    void this.bootstrapInitialMarketState(creds);
  }

  public stop(reason?: string): void {
    this.manualStop = true;
    this.creds = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownSocketOnly();
    this.wsStatus = 'DISCONNECTED';
    this.wsAuthenticated = false;
    this.confirmedSubscriptionKeys.clear();
    if (reason) this.lastError = reason;
    this.emit('status', this.wsStatus);
  }

  private teardownSocketOnly(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.terminate();
        }
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }

  private connectWebSocket(): void {
    if (this.manualStop || !this.creds?.sessionToken) return;

    this.teardownSocketOnly();
    this.wsStatus = this.reconnectAttempt > 0 ? 'RECONNECTING' : 'CONNECTING';
    this.emit('status', this.wsStatus);

    const sock = new WebSocket(this.wsUrl);
    this.ws = sock;
    this.lastSocketMessageAt = Date.now();

    sock.on('open', () => {
      if (this.ws !== sock || !this.creds?.sessionToken) return;
      this.wsAuthenticated = false;
      this.confirmedSubscriptionKeys.clear();
      this.wsStatus = 'AUTHENTICATING';
      this.emit('status', this.wsStatus);

      // Official Flattrade PiConnectWSAPI auth frame
      this.sendJson({
        t: 'a',
        uid: this.creds.clientId,
        actid: this.creds.clientId,
        source: 'API',
        accesstoken: this.creds.sessionToken,
      });
    });

    sock.on('message', (data) => {
      this.lastSocketMessageAt = Date.now();
      this.handleRawWsPayload(data);
    });

    sock.on('error', (err) => {
      this.lastError = `WebSocket error: ${err?.message || 'Connection error'}`;
      this.emit('status', this.wsStatus);
    });

    sock.on('close', (code, reason) => {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.watchdogTimer) {
        clearInterval(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      if (this.ws === sock) {
        this.ws = null;
      }
      this.wsAuthenticated = false;
      this.confirmedSubscriptionKeys.clear();
      if (this.manualStop || this.wsStatus === 'AUTH_FAILED') {
        return;
      }
      this.lastError = `WebSocket closed (${code}${reason ? `: ${reason.toString()}` : ''})`;
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.manualStop || this.reconnectTimer) return;
    this.reconnectAttempt += 1;
    this.reconnectCount += 1;
    this.wsStatus = 'RECONNECTING';
    this.emit('status', this.wsStatus);

    const baseDelay = Math.min(
      MAX_RECONNECT_BACKOFF_MS,
      1000 * Math.pow(2, Math.min(5, this.reconnectAttempt - 1))
    );
    const jitter = Math.floor(Math.random() * 400);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, baseDelay + jitter);
  }

  private startHeartbeatAndWatchdog(sock: WebSocket): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);

    this.heartbeatTimer = setInterval(() => {
      if (this.ws === sock && sock.readyState === WebSocket.OPEN && this.wsStatus === 'CONNECTED') {
        if (this.sendJson({ t: 'h' })) {
          this.lastHeartbeatAt = Date.now();
        }
      }
    }, HEARTBEAT_INTERVAL_MS);

    this.watchdogTimer = setInterval(() => {
      if (this.ws !== sock || this.manualStop) return;
      const idleMs = Date.now() - this.lastSocketMessageAt;
      if (this.wsStatus === 'CONNECTED' && idleMs > SOCKET_IDLE_RECYCLE_MS) {
        this.lastError = `PiConnectWSAPI silent for ${Math.round(idleMs / 1000)}s — recycling socket.`;
        try {
          sock.terminate();
        } catch {
          // ignore
        }
      }
    }, 10_000);
  }

  private sendJson(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private subscribeKeysOnSocket(keys: string[]): void {
    const clean = Array.from(new Set(keys.map((k) => k.trim().toUpperCase()).filter((k) => k.includes('|'))));
    if (clean.length === 0) return;

    const nowMs = Date.now();
    for (const k of clean) this.desiredSubscriptionKeys.add(k);
    this.cache.markSubscribed(clean, nowMs);

    if (this.wsStatus !== 'CONNECTED' || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    // Batch subscribe up to 100 tokens per PiConnectWSAPI touchline message
    const chunkSize = 100;
    for (let i = 0; i < clean.length; i += chunkSize) {
      const slice = clean.slice(i, i + chunkSize);
      this.sendJson({ t: 't', k: slice.join('#') });
    }
  }

  private unsubscribeKeysOnSocket(keys: string[]): void {
    const clean = Array.from(new Set(keys.map((k) => k.trim().toUpperCase()).filter((k) => k.includes('|'))));
    if (clean.length === 0) return;

    for (const k of clean) this.desiredSubscriptionKeys.delete(k);
    this.cache.markUnsubscribed(clean);

    if (this.wsStatus === 'CONNECTED' && this.ws?.readyState === WebSocket.OPEN) {
      for (const k of clean) this.confirmedSubscriptionKeys.delete(k);
      this.sendJson({ t: 'u', k: clean.join('#') });
    }
  }

  private handleRawWsPayload(data: WebSocket.RawData): void {
    const parseStartNs = process.hrtime.bigint();
    const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
    if (!text) return;

    // Some WS feeds pack multiple JSON objects separated by newlines
    const lines = text.includes('\n') ? text.split('\n') : [text];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let msg: any;
      try {
        msg = JSON.parse(trimmed);
      } catch {
        continue;
      }
      this.processParsedMessage(msg);
    }
    this.lastParseLatencyMs = Number(
      (Number(process.hrtime.bigint() - parseStartNs) / 1_000_000).toFixed(4)
    );
  }

  private processParsedMessage(msg: any): void {
    if (!msg || typeof msg !== 'object') return;
    const msgType = String(msg.t || '').toLowerCase();

    if (msgType === 'ak' || msgType === 'ck') {
      const statusStr = String(msg.s || '').toUpperCase();
      if (statusStr === 'OK') {
        this.wsAuthenticated = true;
        this.wsStatus = 'CONNECTED';
        this.reconnectAttempt = 0;
        this.lastError = null;
        this.emit('status', this.wsStatus);
        if (this.ws) {
          this.startHeartbeatAndWatchdog(this.ws);
        }
        // Subscribe all active desired tokens upon auth ack / reconnect
        this.subscribeKeysOnSocket(Array.from(this.desiredSubscriptionKeys));
      } else {
        this.wsAuthenticated = false;
        this.wsStatus = 'AUTH_FAILED';
        this.lastError = msg.emsg || msg.message || 'Flattrade WS authentication rejected.';
        this.emit('status', this.wsStatus);
        try {
          this.ws?.close();
        } catch {
          // ignore
        }
      }
      return;
    }

    if (msgType === 'h' || msgType === 'hk') {
      this.lastHeartbeatAt = Date.now();
      return;
    }

    if (msgType === 'tk' || msgType === 'tf' || msgType === 'dk' || msgType === 'df') {
      const source = msgType === 'tk' ? 'WS_TK' : 'WS_TF';
      const res = this.cache.ingestTick(msg, source);
      if (res.key && res.quote) {
        if (msgType === 'tk' || this.wsAuthenticated) {
          this.confirmedSubscriptionKeys.add(res.key);
        }
        this.emit('tick', res.key, res.quote);
        this.maybeHandleSpotAtmShift(res.key, res.quote);
      }
    }
  }

  private maybeHandleSpotAtmShift(key: string, quote: CachedInstrumentQuote): void {
    if (!quote.ltp || quote.ltp <= 0) return;
    const activeSpotMeta = INDIAN_INDEX_BROKER_TOKENS[this.activeChainSymbol];
    const activeSpotKey = makeInstrumentKey(activeSpotMeta.exchange, activeSpotMeta.token);
    if (key !== activeSpotKey) return;

    const chainState = this.discoveredChains.get(this.activeChainSymbol);
    if (!chainState) return;

    const cfg = getIndianIndexConfig(this.activeChainSymbol);
    const newAtm = calculateAtmStrike(quote.ltp, cfg.strikeInterval);
    // Keep at least 2 strikes of ITM/OTM headroom inside discovered envelope
    const nearEdge =
      newAtm - cfg.strikeInterval * 3 < chainState.minStrike ||
      newAtm + cfg.strikeInterval * 3 > chainState.maxStrike;

    if (nearEdge) {
      const lastAttempt = this.lastDiscoveryAttempt.get(this.activeChainSymbol) || 0;
      if (Date.now() - lastAttempt > 10_000 && this.creds) {
        void this.ensureOptionChainSubscribed(this.activeChainSymbol, this.activeChainMode, true);
      }
    }
  }

  private async bootstrapInitialMarketState(creds: LiveBrokerVaultCredentials): Promise<void> {
    // 1. Initial spot snapshot via single REST burst
    this.restCallsCount += 1;
    const spotRes = await fetchLiveIndexSpots(creds, this.fetchImpl).catch(() => null);
    if (spotRes?.success) {
      const nowMs = Date.now();
      for (const sym of ALL_BENCHMARKS) {
        const s = spotRes.spots[sym];
        if (!s || s.price <= 0) continue;
        this.cache.ingestTick(
          {
            e: s.exchange,
            tk: s.token,
            ts: INDIAN_INDEX_BROKER_TOKENS[sym].flattradeSymbol,
            lp: s.price,
            c: s.prevClose,
            o: s.open,
            h: s.high,
            l: s.low,
            pc: s.changePercent,
          },
          'REST_SNAPSHOT',
          nowMs
        );
      }
      if (spotRes.indiaVix && spotRes.indiaVix > 0) {
        const vixMeta = INDIAN_INDEX_BROKER_TOKENS.INDIAVIX;
        this.cache.ingestTick(
          {
            e: vixMeta.exchange,
            tk: vixMeta.token,
            ts: vixMeta.flattradeSymbol,
            lp: spotRes.indiaVix,
          },
          'REST_SNAPSHOT',
          nowMs
        );
      }
    }

    // 2. Discover nearest Futures contracts for all 4 benchmarks & subscribe them on WS
    await Promise.allSettled(
      ALL_BENCHMARKS.map((sym) => this.discoverAndSubscribeFutures(sym))
    );

    // 3. Discover active option chain strikes for currently selected symbol
    await this.ensureOptionChainSubscribed(this.activeChainSymbol, this.activeChainMode, false);
  }

  private async discoverAndSubscribeFutures(symbol: IndianIndexSymbol): Promise<void> {
    if (!this.creds?.sessionToken) return;
    const dedupKey = `fut:${symbol}`;
    if (this.inflightDiscovery.has(dedupKey)) {
      return this.inflightDiscovery.get(dedupKey)!;
    }

    const job = (async () => {
      if (!this.creds?.sessionToken) return;
      this.restCallsCount += 1;
      const fut = await discoverActiveFuturesContract(this.creds, symbol, this.fetchImpl).catch(() => null);
      if (!fut || !fut.token) return;

      const key = makeInstrumentKey(fut.exchange, fut.token);
      this.discoveredFutures.set(symbol, {
        key,
        exchange: fut.exchange,
        token: fut.token,
        tradingSymbol: fut.tradingSymbol,
        expiryIso: fut.expiryIso,
      });

      this.cache.registerMeta({
        key,
        exchange: fut.exchange,
        token: fut.token,
        tradingSymbol: fut.tradingSymbol,
        underlying: symbol,
        instrumentClass: 'FUTIDX',
        expiryIso: fut.expiryIso,
        expiryDisplay: fut.expiryDisplay,
        lotSize: fut.lotSize,
      });

      this.restCallsCount += 1;
      const qRes = await fetchFlattradeQuote(
        this.creds,
        { exchange: fut.exchange, token: fut.token },
        this.fetchImpl
      ).catch(() => null);
      if (qRes?.success && qRes.raw) {
        this.cache.ingestTick(qRes.raw, 'REST_SNAPSHOT');
      }

      this.subscribeKeysOnSocket([key]);
    })().finally(() => {
      this.inflightDiscovery.delete(dedupKey);
    });

    this.inflightDiscovery.set(dedupKey, job);
    return job;
  }

  public async ensureOptionChainSubscribed(
    symbol: IndianIndexSymbol,
    mode: 'top5' | 'full' = 'top5',
    forceRediscover: boolean = false
  ): Promise<{ success: boolean; error?: string }> {
    this.activeChainSymbol = symbol;
    this.activeChainMode = mode;

    if (!this.creds?.sessionToken) {
      return { success: false, error: 'Live broker session not authenticated.' };
    }

    const existingChain = this.discoveredChains.get(symbol);
    const cfg = getIndianIndexConfig(symbol);
    const spotMeta = INDIAN_INDEX_BROKER_TOKENS[symbol];
    const spotQuote = this.cache.getByKey(spotMeta.exchange, spotMeta.token);

    if (
      !forceRediscover &&
      existingChain &&
      Date.now() - existingChain.discoveredAt < 5 * 60 * 1000
    ) {
      const currentSpot = spotQuote?.ltp;
      if (
        !currentSpot ||
        (currentSpot >= existingChain.minStrike + cfg.strikeInterval * 2 &&
          currentSpot <= existingChain.maxStrike - cfg.strikeInterval * 2)
      ) {
        // Ensure futures + chain tokens are still subscribed
        const keysToEnsure: string[] = [];
        if (existingChain.futuresKey) keysToEnsure.push(existingChain.futuresKey);
        for (const s of existingChain.strikes) {
          if (s.ce) keysToEnsure.push(makeInstrumentKey(s.ce.exchange, s.ce.token));
          if (s.pe) keysToEnsure.push(makeInstrumentKey(s.pe.exchange, s.pe.token));
        }
        this.subscribeKeysOnSocket(keysToEnsure);
        return { success: true };
      }
    }

    const inflightKey = `chain:${symbol}`;
    if (this.inflightDiscovery.has(inflightKey)) {
      await this.inflightDiscovery.get(inflightKey);
      return { success: true };
    }

    let finalError: string | undefined;
    const job = (async () => {
      if (!this.creds?.sessionToken) return;
      this.lastDiscoveryAttempt.set(symbol, Date.now());

      // Ensure we know spot price cleanly
      let spotPrice = this.cache.getByKey(spotMeta.exchange, spotMeta.token)?.ltp ?? null;
      if (!spotPrice || spotPrice <= 0) {
        this.restCallsCount += 1;
        const spotSnap = await fetchLiveIndexSpots(this.creds, this.fetchImpl).catch(() => null);
        if (spotSnap?.success && spotSnap.spots[symbol]?.price) {
          spotPrice = spotSnap.spots[symbol]!.price;
          for (const bm of ALL_BENCHMARKS) {
            const sp = spotSnap.spots[bm];
            if (!sp) continue;
            this.cache.ingestTick(
              {
                e: sp.exchange,
                tk: sp.token,
                ts: INDIAN_INDEX_BROKER_TOKENS[bm].flattradeSymbol,
                lp: sp.price,
                c: sp.prevClose,
                o: sp.open,
                h: sp.high,
                l: sp.low,
                pc: sp.changePercent,
              },
              'REST_SNAPSHOT'
            );
          }
          if (spotSnap.indiaVix && spotSnap.indiaVix > 0) {
            const vm = INDIAN_INDEX_BROKER_TOKENS.INDIAVIX;
            this.cache.ingestTick(
              { e: vm.exchange, tk: vm.token, ts: vm.flattradeSymbol, lp: spotSnap.indiaVix },
              'REST_SNAPSHOT'
            );
          }
        }
      }

      if (!spotPrice || spotPrice <= 0) {
        finalError = `Unable to fetch live spot price for ${symbol} to anchor ATM strike.`;
        this.lastError = finalError;
        return;
      }

      const atm = calculateAtmStrike(spotPrice, cfg.strikeInterval);
      // Subscribe wider buffer (±10 strikes = up to 21 strikes = 42 option tokens) so ATM shifts stay covered without REST churn
      const halfWindow = 10;

      this.restCallsCount += 1;
      const discRes = await discoverOptionChainContracts(
        this.creds,
        symbol,
        atm,
        halfWindow,
        this.fetchImpl
      );

      if (!discRes.success || !discRes.data) {
        finalError = discRes.error || `Contract discovery failed for ${symbol}`;
        this.lastError = finalError;
        return;
      }

      const d = discRes.data;
      let futuresKey: string | null = this.discoveredFutures.get(symbol)?.key ?? null;
      let futuresTsym: string | null = this.discoveredFutures.get(symbol)?.tradingSymbol ?? null;

      if (d.futuresContract?.token) {
        futuresKey = makeInstrumentKey(d.futuresContract.exchange, d.futuresContract.token);
        futuresTsym = d.futuresContract.tradingSymbol;
        this.discoveredFutures.set(symbol, {
          key: futuresKey,
          exchange: d.futuresContract.exchange,
          token: d.futuresContract.token,
          tradingSymbol: d.futuresContract.tradingSymbol,
          expiryIso: d.futuresContract.expiryIso,
        });
        this.cache.registerMeta({
          key: futuresKey,
          exchange: d.futuresContract.exchange,
          token: d.futuresContract.token,
          tradingSymbol: d.futuresContract.tradingSymbol,
          underlying: symbol,
          instrumentClass: 'FUTIDX',
          expiryIso: d.futuresContract.expiryIso,
          expiryDisplay: d.futuresContract.expiryDisplay,
          lotSize: d.futuresContract.lotSize,
        });
      }

      const newTokensToSub: string[] = [];
      if (futuresKey) newTokensToSub.push(futuresKey);

      const snapshotJobs: Promise<void>[] = [];
      const credsRef = this.creds;

      const enqueueInitialSnapshot = (exchange: string, token: string) => {
        // Only fetch initial REST quote if cache doesn't already have fresh WS/REST data for this token
        const existing = this.cache.getByKey(exchange, token);
        if (existing && existing.ltp !== null && Date.now() - existing.lastUpdatedAt < 10_000) {
          return;
        }
        this.restCallsCount += 1;
        snapshotJobs.push(
          fetchFlattradeQuote(credsRef, { exchange, token }, this.fetchImpl)
            .then((qRes) => {
              if (qRes.success && qRes.raw) {
                this.cache.ingestTick(qRes.raw, 'REST_SNAPSHOT');
              }
            })
            .catch(() => {})
        );
      };

      if (d.futuresContract?.token) {
        enqueueInitialSnapshot(d.futuresContract.exchange, d.futuresContract.token);
      }

      for (const row of d.strikes) {
        if (row.ce) {
          const ceKey = makeInstrumentKey(row.ce.exchange, row.ce.token);
          this.cache.registerMeta({
            key: ceKey,
            exchange: row.ce.exchange,
            token: row.ce.token,
            tradingSymbol: row.ce.tsym,
            underlying: symbol,
            instrumentClass: 'OPTIDX',
            optionType: 'CE',
            strikePrice: row.strikePrice,
            expiryIso: row.ce.expiryIso || d.expiryIso,
            expiryDisplay: d.expiryDisplay,
            lotSize: d.lotSize,
          });
          newTokensToSub.push(ceKey);
          enqueueInitialSnapshot(row.ce.exchange, row.ce.token);
        }
        if (row.pe) {
          const peKey = makeInstrumentKey(row.pe.exchange, row.pe.token);
          this.cache.registerMeta({
            key: peKey,
            exchange: row.pe.exchange,
            token: row.pe.token,
            tradingSymbol: row.pe.tsym,
            underlying: symbol,
            instrumentClass: 'OPTIDX',
            optionType: 'PE',
            strikePrice: row.strikePrice,
            expiryIso: row.pe.expiryIso || d.expiryIso,
            expiryDisplay: d.expiryDisplay,
            lotSize: d.lotSize,
          });
          newTokensToSub.push(peKey);
          enqueueInitialSnapshot(row.pe.exchange, row.pe.token);
        }
      }

      // Unsubscribe stale old chain tokens for this symbol that are no longer in the new strike set
      const prevChain = this.discoveredChains.get(symbol);
      if (prevChain) {
        const newSet = new Set(newTokensToSub);
        const toUnsub: string[] = [];
        for (const s of prevChain.strikes) {
          if (s.ce) {
            const k = makeInstrumentKey(s.ce.exchange, s.ce.token);
            if (!newSet.has(k)) toUnsub.push(k);
          }
          if (s.pe) {
            const k = makeInstrumentKey(s.pe.exchange, s.pe.token);
            if (!newSet.has(k)) toUnsub.push(k);
          }
        }
        if (toUnsub.length > 0) this.unsubscribeKeysOnSocket(toUnsub);
      }

      const sortedPrices = d.strikes.map((s) => s.strikePrice).sort((a, b) => a - b);
      this.discoveredChains.set(symbol, {
        symbol,
        expiryIso: d.expiryIso,
        expiryDisplay: d.expiryDisplay,
        lotSize: d.lotSize,
        centerAtm: atm,
        minStrike: sortedPrices[0] ?? atm,
        maxStrike: sortedPrices[sortedPrices.length - 1] ?? atm,
        strikes: d.strikes,
        futuresKey,
        futuresTradingSymbol: futuresTsym,
        discoveredAt: Date.now(),
      });

      this.subscribeKeysOnSocket(newTokensToSub);
      await Promise.allSettled(snapshotJobs);
      this.emit('chain_ready', symbol);
    })().finally(() => {
      this.inflightDiscovery.delete(inflightKey);
    });

    this.inflightDiscovery.set(inflightKey, job);
    await job;
    return finalError ? { success: false, error: finalError } : { success: true };
  }

  /**
   * Builds live spot + futures snapshot directly from O(1) WebSocket MarketDataCache.
   * Unavailable quotes are returned as null rather than hardcoded fallbacks.
   */
  public getLiveSpotsSnapshot(nowMs: number = Date.now()): {
    spots: Partial<
      Record<
        IndianIndexSymbol,
        {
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
          ageMs: number;
          isStale: boolean;
          source: string;
        }
      >
    >;
    futures: Partial<
      Record<
        IndianIndexSymbol,
        {
          symbol: IndianIndexSymbol;
          tradingSymbol: string;
          exchange: string;
          token: string;
          ltp: number | null;
          changePct: number | null;
          oi: number | null;
          volume: number | null;
          ageMs: number | null;
          isStale: boolean;
        }
      >
    >;
    indiaVix: number | null;
    wsStatus: MarketDataWsStatus;
    lastTickAt: number | null;
  } {
    const spots: any = {};
    const futures: any = {};

    for (const sym of ALL_BENCHMARKS) {
      const m = INDIAN_INDEX_BROKER_TOKENS[sym];
      const q = this.cache.getByKey(m.exchange, m.token);
      if (q && q.ltp !== null && q.ltp > 0) {
        const ageMs = nowMs - q.lastUpdatedAt;
        const prevClose = q.prevClose ?? q.ltp;
        const change = Number((q.ltp - prevClose).toFixed(2));
        spots[sym] = {
          symbol: sym,
          price: Number(q.ltp.toFixed(2)),
          change,
          changePercent: q.changePct ?? (prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0),
          ...(q.open !== null ? { open: q.open } : {}),
          ...(q.high !== null ? { high: q.high } : {}),
          ...(q.low !== null ? { low: q.low } : {}),
          ...(q.prevClose !== null ? { prevClose: q.prevClose } : {}),
          exchange: m.exchange,
          token: m.token,
          timestamp: q.lastUpdatedAt,
          ageMs,
          isStale: ageMs > this.staleThresholdMs,
          source: q.source,
        };
      }

      const futMeta = this.discoveredFutures.get(sym);
      if (futMeta) {
        const fq = this.cache.getByCompositeKey(futMeta.key);
        const fAge = fq ? nowMs - fq.lastUpdatedAt : null;
        futures[sym] = {
          symbol: sym,
          tradingSymbol: futMeta.tradingSymbol,
          exchange: futMeta.exchange,
          token: futMeta.token,
          ltp: fq?.ltp ?? null,
          changePct: fq?.changePct ?? null,
          oi: fq?.oi ?? null,
          volume: fq?.volume ?? null,
          ageMs: fAge,
          isStale: fAge === null || fAge > this.staleThresholdMs,
        };
      }
    }

    const vixMeta = INDIAN_INDEX_BROKER_TOKENS.INDIAVIX;
    const vixQ = this.cache.getByKey(vixMeta.exchange, vixMeta.token);
    const indiaVix = vixQ?.ltp !== null && vixQ?.ltp !== undefined && vixQ.ltp > 0 ? Number(vixQ.ltp.toFixed(2)) : null;

    return {
      spots,
      futures,
      indiaVix,
      wsStatus: this.wsStatus,
      lastTickAt: this.cache.getLastTickAt(),
    };
  }

  /**
   * Builds live Option Chain snapshot directly from in-memory MarketDataCache.
   * Dynamically shifts ATM / ITM / OTM labels on every underlying spot tick and computes
   * validated Black-Scholes IV + Greeks from actual contract expiry.
   */
  public getOptionChainSnapshot(
    symbol: IndianIndexSymbol,
    mode: 'top5' | 'full' = 'top5',
    nowMs: number = Date.now()
  ): IndianOptionChainData | null {
    const chainMeta = this.discoveredChains.get(symbol);
    const spotMeta = INDIAN_INDEX_BROKER_TOKENS[symbol];
    const spotQ = this.cache.getByKey(spotMeta.exchange, spotMeta.token);
    const liveSpot = spotQ?.ltp !== null && spotQ?.ltp !== undefined && spotQ.ltp > 0 ? spotQ.ltp : null;

    const vixMeta = INDIAN_INDEX_BROKER_TOKENS.INDIAVIX;
    const vixQ = this.cache.getByKey(vixMeta.exchange, vixMeta.token);
    const indiaVix = vixQ?.ltp !== null && vixQ?.ltp !== undefined && vixQ.ltp > 0 ? Number(vixQ.ltp.toFixed(2)) : null;

    const futMeta = this.discoveredFutures.get(symbol);
    const futQ = futMeta ? this.cache.getByCompositeKey(futMeta.key) : undefined;
    const futuresPrice = futQ?.ltp !== null && futQ?.ltp !== undefined && futQ.ltp > 0 ? futQ.ltp : null;

    if (!chainMeta || chainMeta.strikes.length === 0) {
      return null;
    }

    const cfg = getIndianIndexConfig(symbol);
    const atm = liveSpot !== null ? calculateAtmStrike(liveSpot, cfg.strikeInterval) : chainMeta.centerAtm;
    const halfWindow = mode === 'full' ? 6 : 2;

    // Select strikes centered around CURRENT dynamic ATM strike
    const sorted = [...chainMeta.strikes].sort((a, b) => a.strikePrice - b.strikePrice);
    let atmIdx = sorted.findIndex((s) => s.strikePrice === atm);
    if (atmIdx < 0) {
      // Closest strike to ATM
      let bestDist = Infinity;
      sorted.forEach((s, idx) => {
        const dist = Math.abs(s.strikePrice - atm);
        if (dist < bestDist) {
          bestDist = dist;
          atmIdx = idx;
        }
      });
    }

    const totalWanted = halfWindow * 2 + 1;
    let startIdx = Math.max(0, atmIdx - halfWindow);
    let endIdx = Math.min(sorted.length, startIdx + totalWanted);
    if (endIdx - startIdx < totalWanted && startIdx > 0) {
      startIdx = Math.max(0, endIdx - totalWanted);
    }
    const visiblePairs = sorted.slice(startIdx, endIdx);

    let totalCeOi = 0;
    let totalPeOi = 0;
    let anyOiSeen = false;
    let newestQuoteTs = spotQ?.lastUpdatedAt ?? 0;
    let hasWsTick = spotQ?.source === 'WS_TK' || spotQ?.source === 'WS_TF';

    const strikes: OptionStrikeData[] = visiblePairs.map((pair) => {
      const ceQ = pair.ce ? this.cache.getByKey(pair.ce.exchange, pair.ce.token) : undefined;
      const peQ = pair.pe ? this.cache.getByKey(pair.pe.exchange, pair.pe.token) : undefined;

      if (ceQ) {
        if (ceQ.lastUpdatedAt > newestQuoteTs) newestQuoteTs = ceQ.lastUpdatedAt;
        if (ceQ.source === 'WS_TK' || ceQ.source === 'WS_TF') hasWsTick = true;
      }
      if (peQ) {
        if (peQ.lastUpdatedAt > newestQuoteTs) newestQuoteTs = peQ.lastUpdatedAt;
        if (peQ.source === 'WS_TK' || peQ.source === 'WS_TF') hasWsTick = true;
      }

      const ceLtp = ceQ?.ltp !== null && ceQ?.ltp !== undefined && ceQ.ltp > 0 ? ceQ.ltp : null;
      const peLtp = peQ?.ltp !== null && peQ?.ltp !== undefined && peQ.ltp > 0 ? peQ.ltp : null;

      const ceOi = ceQ?.oi ?? null;
      const peOi = peQ?.oi ?? null;
      if (ceOi !== null) {
        totalCeOi += ceOi;
        anyOiSeen = true;
      }
      if (peOi !== null) {
        totalPeOi += peOi;
        anyOiSeen = true;
      }

      const expiryStr = pair.ce?.expiryIso || pair.pe?.expiryIso || chainMeta.expiryIso;
      const ceGreeks = computeValidatedOptionGreeks({
        spot: liveSpot,
        strike: pair.strikePrice,
        marketPrice: ceLtp,
        expiryStr,
        optionType: 'CE',
        nowMs,
      });

      const peGreeks = computeValidatedOptionGreeks({
        spot: liveSpot,
        strike: pair.strikePrice,
        marketPrice: peLtp,
        expiryStr,
        optionType: 'PE',
        nowMs,
      });

      return {
        strikePrice: pair.strikePrice,
        ceTradingSymbol: pair.ce?.tsym,
        peTradingSymbol: pair.pe?.tsym,
        ceToken: pair.ce?.token,
        peToken: pair.pe?.token,
        ceLtp,
        ceBid: ceQ?.bid ?? null,
        ceAsk: ceQ?.ask ?? null,
        ceChange: ceQ?.changePct ?? null,
        ceOi,
        ceOiChange: ceQ?.oiChange ?? null,
        ceVolume: ceQ?.volume ?? null,
        ceIv: ceGreeks.ivPercent,
        ceDelta: ceGreeks.delta,
        ceGamma: ceGreeks.gamma,
        ceTheta: ceGreeks.theta,
        ceVega: ceGreeks.vega,
        peLtp,
        peBid: peQ?.bid ?? null,
        peAsk: peQ?.ask ?? null,
        peChange: peQ?.changePct ?? null,
        peOi,
        peOiChange: peQ?.oiChange ?? null,
        peVolume: peQ?.volume ?? null,
        peIv: peGreeks.ivPercent,
        peDelta: peGreeks.delta,
        peGamma: peGreeks.gamma,
        peTheta: peGreeks.theta,
        peVega: peGreeks.vega,
        isAtm: pair.strikePrice === atm,
        isItmCe: liveSpot !== null ? pair.strikePrice < liveSpot : pair.strikePrice < atm,
        isItmPe: liveSpot !== null ? pair.strikePrice > liveSpot : pair.strikePrice > atm,
      };
    });

    const pcr = anyOiSeen && totalCeOi > 0 ? Number((totalPeOi / totalCeOi).toFixed(2)) : null;
    const maxPain = anyOiSeen ? calculateMaxPain(strikes) : null;
    const daysToExpiry = computeDaysToExpiryIst(chainMeta.expiryIso, nowMs);

    const feedAge = newestQuoteTs > 0 ? nowMs - newestQuoteTs : Infinity;
    let feedStatus: IndianOptionChainData['feedStatus'] = 'DISCONNECTED';
    if (this.wsStatus === 'CONNECTED') {
      feedStatus = feedAge > this.staleThresholdMs ? 'STALE' : hasWsTick ? 'LIVE_WS' : 'REST_SNAPSHOT';
    } else if (feedAge <= this.staleThresholdMs) {
      feedStatus = 'REST_SNAPSHOT';
    } else if (newestQuoteTs > 0) {
      feedStatus = 'STALE';
    }

    return {
      symbol,
      spotPrice: liveSpot,
      futuresPrice,
      futuresTradingSymbol: futMeta?.tradingSymbol || chainMeta.futuresTradingSymbol || undefined,
      futuresToken: futMeta?.token,
      futuresChangePct: futQ?.changePct ?? null,
      expiryDate: formatIsoExpiryDisplay(chainMeta.expiryIso) || chainMeta.expiryDisplay,
      expiryIso: chainMeta.expiryIso,
      daysToExpiry: daysToExpiry !== null ? Number(daysToExpiry.toFixed(2)) : null,
      lotSize: chainMeta.lotSize,
      pcr,
      maxPain,
      totalCeOi: anyOiSeen ? totalCeOi : null,
      totalPeOi: anyOiSeen ? totalPeOi : null,
      strikes,
      isLiveFeed: feedStatus === 'LIVE_WS' || feedStatus === 'REST_SNAPSHOT',
      feedProvider: 'Flattrade PiConnectWSAPI',
      feedStatus,
      indiaVix,
      lastUpdated: newestQuoteTs || nowMs,
    };
  }

  /**
   * Look up a cached strike contract for order routing or price validation.
   */
  public resolveOptionContract(
    symbol: IndianIndexSymbol,
    strike: number,
    optionType: 'CE' | 'PE'
  ): { exchange: 'NFO' | 'BFO'; token: string; tsym: string } | null {
    const chain = this.discoveredChains.get(symbol);
    if (!chain) return null;
    const row = chain.strikes.find((s) => Math.round(s.strikePrice) === Math.round(strike));
    const leg = optionType === 'CE' ? row?.ce : row?.pe;
    if (!leg) return null;
    return {
      exchange: (leg.exchange === 'BFO' ? 'BFO' : 'NFO') as 'NFO' | 'BFO',
      token: leg.token,
      tsym: leg.tsym,
    };
  }

  /**
   * Strict LIVE order gate (Requirement 21):
   * Blocks live order placement whenever WS stream is disconnected OR required spot/contract quote
   * is missing, zero/invalid, or exceeds staleness threshold.
   */
  public validateOrderMarketData(params: {
    symbol: IndianIndexSymbol;
    strike?: number;
    optionType?: 'CE' | 'PE';
    tradingSymbol?: string;
    exchange?: string;
    token?: string;
    maxAgeMs?: number;
    nowMs?: number;
  }): OrderMarketDataValidation {
    const nowMs = params.nowMs ?? Date.now();
    const maxAgeMs = params.maxAgeMs ?? this.staleThresholdMs;

    if (this.wsStatus !== 'CONNECTED') {
      return {
        valid: false,
        reason: `Live WS market feed is ${this.wsStatus} (must be CONNECTED before placing LIVE orders).`,
        spotQuote: null,
        contractQuote: null,
        wsStatus: this.wsStatus,
      };
    }

    const spotMeta = INDIAN_INDEX_BROKER_TOKENS[params.symbol];
    const spotKey = makeInstrumentKey(spotMeta.exchange, spotMeta.token);
    const spotCheck = this.cache.isInstrumentFresh(spotKey, maxAgeMs, nowMs);
    if (!spotCheck.fresh) {
      return {
        valid: false,
        reason: `${params.symbol} spot data unavailable or stale: ${spotCheck.reason}`,
        spotQuote: spotCheck.quote,
        contractQuote: null,
        wsStatus: this.wsStatus,
      };
    }

    let contractQuote: CachedInstrumentQuote | null = null;
    if (params.token && params.exchange) {
      const cKey = makeInstrumentKey(params.exchange, params.token);
      const check = this.cache.isInstrumentFresh(cKey, maxAgeMs, nowMs);
      if (!check.fresh) {
        return {
          valid: false,
          reason: `Target contract ${params.tradingSymbol || cKey} data invalid/stale: ${check.reason}`,
          spotQuote: spotCheck.quote,
          contractQuote: check.quote,
          wsStatus: this.wsStatus,
        };
      }
      contractQuote = check.quote;
    } else if (params.tradingSymbol) {
      const q = this.cache.getByTradingSymbol(params.tradingSymbol, params.exchange);
      if (!q || q.ltp === null || q.ltp <= 0 || nowMs - q.lastUpdatedAt > maxAgeMs) {
        return {
          valid: false,
          reason: `Target contract ${params.tradingSymbol} quote is missing, zero, or stale.`,
          spotQuote: spotCheck.quote,
          contractQuote: q || null,
          wsStatus: this.wsStatus,
        };
      }
      contractQuote = q;
    } else if (params.strike && params.optionType) {
      const resolved = this.resolveOptionContract(params.symbol, params.strike, params.optionType);
      if (!resolved) {
        return {
          valid: false,
          reason: `Contract ${params.symbol} ${params.strike} ${params.optionType} has not been discovered via live option chain yet.`,
          spotQuote: spotCheck.quote,
          contractQuote: null,
          wsStatus: this.wsStatus,
        };
      }
      const cKey = makeInstrumentKey(resolved.exchange, resolved.token);
      const check = this.cache.isInstrumentFresh(cKey, maxAgeMs, nowMs);
      if (!check.fresh) {
        return {
          valid: false,
          reason: `Option ${resolved.tsym} quote invalid/stale: ${check.reason}`,
          spotQuote: spotCheck.quote,
          contractQuote: check.quote,
          wsStatus: this.wsStatus,
        };
      }
      contractQuote = check.quote;
    }

    return {
      valid: true,
      spotQuote: spotCheck.quote,
      contractQuote,
      wsStatus: this.wsStatus,
    };
  }

  public getDiagnostics(nowMs: number = Date.now()): MarketDataDiagnostics {
    const staleList = this.cache.getStaleInstruments(this.staleThresholdMs, nowMs);
    const discoveredFuturesSummary: MarketDataDiagnostics['discoveredFutures'] = {};
    for (const [sym, fut] of this.discoveredFutures.entries()) {
      const fq = this.cache.getByCompositeKey(fut.key);
      discoveredFuturesSummary[sym] = {
        tradingSymbol: fut.tradingSymbol,
        token: fut.token,
        exchange: fut.exchange,
        ltp: fq?.ltp ?? null,
      };
    }

    const lastTickAt = this.cache.getLastTickAt();
    const totalTicks = this.cache.getTotalTicksProcessed();
    const oauthAuthenticated = Boolean(
      this.creds?.sessionToken && !this.creds.sessionToken.startsWith('sess_paper_')
    );
    const liveTickReceived = totalTicks > 0 && lastTickAt !== null && nowMs - lastTickAt <= this.staleThresholdMs;
    const feedOperational =
      this.wsStatus === 'CONNECTED' &&
      this.wsAuthenticated &&
      this.confirmedSubscriptionKeys.size > 0 &&
      liveTickReceived;

    return {
      wsStatus: this.wsStatus,
      provider: 'Flattrade PiConnectWSAPI',
      tickRatePerSec: this.cache.getTickRatePerSec(nowMs),
      totalTicksProcessed: totalTicks,
      subscriptionCount: this.cache.getSubscriptionCount(),
      feedLatencyMs: this.cache.getLastFeedLatencyMs(),
      cacheLatencyMs: this.cache.getLatencyPercentiles(),
      lastTickAt,
      lastTickAgeMs: lastTickAt !== null ? Math.max(0, nowMs - lastTickAt) : null,
      lastHeartbeatAt: this.lastHeartbeatAt,
      staleThresholdMs: this.staleThresholdMs,
      staleCount: staleList.length,
      staleInstruments: staleList.slice(0, 15).map((s) => ({
        key: s.key,
        tradingSymbol: s.tradingSymbol,
        ageMs: s.ageMs,
        reason: s.reason,
      })),
      reconnectCount: this.reconnectCount,
      restCallsCount: this.restCallsCount,
      activeChainSymbol: this.activeChainSymbol,
      activeExpiryIso: this.discoveredChains.get(this.activeChainSymbol)?.expiryIso ?? null,
      discoveredFutures: discoveredFuturesSummary,
      lastError: this.lastError,
      serverTimestamp: nowMs,
      oauthAuthenticated,
      wsAuthenticated: this.wsAuthenticated,
      confirmedSubscriptionCount: this.confirmedSubscriptionKeys.size,
      liveTickReceived,
      feedOperational,
      lastParseLatencyMs: this.lastParseLatencyMs,
    };
  }

  public resetForTests(): void {
    this.stop();
    this.cache.reset();
    this.discoveredChains.clear();
    this.discoveredFutures.clear();
    this.inflightDiscovery.clear();
    this.lastDiscoveryAttempt.clear();
    this.desiredSubscriptionKeys.clear();
    this.confirmedSubscriptionKeys.clear();
    this.wsAuthenticated = false;
    this.lastParseLatencyMs = null;
    this.lastHeartbeatAt = null;
    this.reconnectCount = 0;
    this.reconnectAttempt = 0;
    this.restCallsCount = 0;
    this.lastError = null;
    this.registerBenchmarkIndexMeta();
  }
}

export const flattradeWsEngine = FlattradeWsEngine.getInstance();
