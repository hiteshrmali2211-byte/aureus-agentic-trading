/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Browser WebSocket Market Data Store (/ws/market-data).
 * Batches incoming market ticks every 75 ms (within 50-100 ms target) ONLY when
 * dirty updates arrive, using useSyncExternalStore slices so individual widgets
 * (Navbar tickers, Futures/Spot strip, Option Chain Matrix, Diagnostics panel)
 * update selectively without full-application re-renders.
 */

import { useSyncExternalStore } from 'react';
import type {
  IndianIndexSymbol,
  IndianOptionChainData,
  MarketDataDiagnostics,
  MarketDataWsStatus,
} from '../../types/index.ts';

export interface LiveSpotEntry {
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
  ageMs?: number;
  isStale?: boolean;
  source?: string;
}

export interface LiveFuturesEntry {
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

export interface MarketStreamSnapshot {
  clientWsConnected: boolean;
  feedAuthenticated: boolean;
  wsStatus: MarketDataWsStatus;
  spots: Partial<Record<IndianIndexSymbol, LiveSpotEntry>>;
  futures: Partial<Record<IndianIndexSymbol, LiveFuturesEntry>>;
  indiaVix: number | null;
  chain: IndianOptionChainData | null;
  diagnostics: MarketDataDiagnostics | null;
  lastClientUpdateAt: number;
}

const DEFAULT_SNAPSHOT: MarketStreamSnapshot = {
  clientWsConnected: false,
  feedAuthenticated: false,
  wsStatus: 'DISCONNECTED',
  spots: {},
  futures: {},
  indiaVix: null,
  chain: null,
  diagnostics: null,
  lastClientUpdateAt: 0,
};

const FLUSH_INTERVAL_MS = 75;

class MarketStreamStore {
  private static instance: MarketStreamStore | null = null;

  private state: MarketStreamSnapshot = DEFAULT_SNAPSHOT;
  private spotsSlice = {
    spots: DEFAULT_SNAPSHOT.spots,
    futures: DEFAULT_SNAPSHOT.futures,
    indiaVix: DEFAULT_SNAPSHOT.indiaVix,
    feedAuthenticated: false,
    wsStatus: 'DISCONNECTED' as MarketDataWsStatus,
    clientWsConnected: false,
    lastClientUpdateAt: 0,
  };
  private chainSlice: { chain: IndianOptionChainData | null; feedAuthenticated: boolean; wsStatus: MarketDataWsStatus } = {
    chain: null,
    feedAuthenticated: false,
    wsStatus: 'DISCONNECTED',
  };
  private diagSlice: {
    diagnostics: MarketDataDiagnostics | null;
    feedAuthenticated: boolean;
    clientWsConnected: boolean;
  } = {
    diagnostics: null,
    feedAuthenticated: false,
    clientWsConnected: false,
  };

  private spotListeners = new Set<() => void>();
  private chainListeners = new Set<() => void>();
  private diagListeners = new Set<() => void>();

  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private flushTimer: number | null = null;
  private desiredSymbol: IndianIndexSymbol = 'NIFTY';
  private desiredMode: 'top5' | 'full' = 'top5';

  private dirtySpots = false;
  private dirtyChain = false;
  private dirtyDiag = false;
  private pendingPayload: any = null;
  private started = false;

  private constructor() {}

  public static getInstance(): MarketStreamStore {
    if (!MarketStreamStore.instance) {
      MarketStreamStore.instance = new MarketStreamStore();
    }
    return MarketStreamStore.instance;
  }

  public ensureStarted(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    this.connect();
    this.startFlushLoop();
    void this.fetchInitialBootstrapSnapshot();
  }

  private async fetchInitialBootstrapSnapshot(): Promise<void> {
    try {
      const [qRes, cRes] = await Promise.all([
        fetch('/api/indian/live-quotes').catch(() => null),
        fetch(`/api/indian/option-chain?symbol=${this.desiredSymbol}&mode=${this.desiredMode}`).catch(() => null),
      ]);
      if (qRes?.ok) {
        const qJson = await qRes.json();
        this.applyServerFrame({
          feedAuthenticated: Boolean(qJson.isLiveFeed || qJson.brokerStatus?.feedAuthenticated),
          spotsData: {
            spots: qJson.spots || {},
            futures: qJson.futures || {},
            indiaVix: qJson.indiaVix ?? null,
            wsStatus: qJson.diagnostics?.wsStatus || 'DISCONNECTED',
          },
          diagnostics: qJson.diagnostics || null,
        });
      }
      if (cRes?.ok) {
        const cJson = await cRes.json();
        if (
          cJson.isLiveFeed === true &&
          cJson.data &&
          cJson.data.isLiveFeed !== false &&
          cJson.data.feedStatus !== 'SYNTHETIC'
        ) {
          this.applyServerFrame({
            feedAuthenticated: Boolean(cJson.isLiveFeed),
            chain: cJson.data,
            diagnostics: cJson.diagnostics || undefined,
          });
        }
      }
    } catch {
      // WS stream will populate automatically once ready
    }
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/market-data`;
  }

  private connect(): void {
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const sock = new WebSocket(this.getWsUrl());
      this.ws = sock;

      sock.onopen = () => {
        if (this.ws !== sock) return;
        this.state = { ...this.state, clientWsConnected: true };
        this.spotsSlice = { ...this.spotsSlice, clientWsConnected: true };
        this.diagSlice = { ...this.diagSlice, clientWsConnected: true };
        this.dirtySpots = true;
        this.dirtyDiag = true;

        sock.send(
          JSON.stringify({
            type: 'subscribe_chain',
            symbol: this.desiredSymbol,
            mode: this.desiredMode,
          })
        );
      };

      sock.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg && typeof msg === 'object' && (msg.type === 'market_snapshot' || msg.type === 'market_delta' || msg.type === 'diagnostics')) {
            this.pendingPayload = msg;
          }
        } catch {
          // ignore malformed messages
        }
      };

      sock.onclose = () => {
        if (this.ws === sock) this.ws = null;
        this.state = { ...this.state, clientWsConnected: false };
        this.spotsSlice = { ...this.spotsSlice, clientWsConnected: false };
        this.diagSlice = { ...this.diagSlice, clientWsConnected: false };
        this.dirtySpots = true;
        this.dirtyDiag = true;
        this.scheduleReconnect();
      };

      sock.onerror = () => {
        // close event will handle reconnect
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null || typeof window === 'undefined') return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  private startFlushLoop(): void {
    if (this.flushTimer !== null || typeof window === 'undefined') return;
    this.flushTimer = window.setInterval(() => {
      if (this.pendingPayload) {
        const frame = this.pendingPayload;
        this.pendingPayload = null;
        this.applyServerFrame(frame);
      } else {
        this.notifyDirtySlices();
      }
    }, FLUSH_INTERVAL_MS);
  }

  private applyServerFrame(frame: any): void {
    const now = Date.now();
    const feedAuthenticated =
      frame.feedAuthenticated !== undefined ? Boolean(frame.feedAuthenticated) : this.state.feedAuthenticated;
    const incomingStatus: MarketDataWsStatus =
      frame.diagnostics?.wsStatus ||
      frame.spotsData?.wsStatus ||
      this.state.wsStatus;

    if (frame.spotsData || frame.feedAuthenticated !== undefined) {
      const nextSpots = frame.spotsData?.spots ?? this.state.spots;
      const nextFutures = frame.spotsData?.futures ?? this.state.futures;
      const nextVix = frame.spotsData?.indiaVix !== undefined ? frame.spotsData.indiaVix : this.state.indiaVix;

      this.state = {
        ...this.state,
        feedAuthenticated,
        wsStatus: incomingStatus,
        spots: nextSpots,
        futures: nextFutures,
        indiaVix: nextVix,
        lastClientUpdateAt: now,
      };
      this.spotsSlice = {
        spots: nextSpots,
        futures: nextFutures,
        indiaVix: nextVix,
        feedAuthenticated,
        wsStatus: incomingStatus,
        clientWsConnected: this.state.clientWsConnected,
        lastClientUpdateAt: now,
      };
      this.dirtySpots = true;
    }

    if (frame.chain && (!frame.chain.symbol || frame.chain.symbol === this.desiredSymbol)) {
      this.state = {
        ...this.state,
        feedAuthenticated,
        wsStatus: incomingStatus,
        chain: frame.chain,
        lastClientUpdateAt: now,
      };
      this.chainSlice = {
        chain: frame.chain,
        feedAuthenticated,
        wsStatus: incomingStatus,
      };
      this.dirtyChain = true;
    } else if (frame.feedAuthenticated !== undefined || frame.diagnostics?.wsStatus) {
      if (
        this.chainSlice.feedAuthenticated !== feedAuthenticated ||
        this.chainSlice.wsStatus !== incomingStatus
      ) {
        this.chainSlice = {
          ...this.chainSlice,
          feedAuthenticated,
          wsStatus: incomingStatus,
        };
        this.dirtyChain = true;
      }
    }

    if (frame.diagnostics) {
      this.state = {
        ...this.state,
        feedAuthenticated,
        wsStatus: incomingStatus,
        diagnostics: frame.diagnostics,
      };
      this.diagSlice = {
        diagnostics: frame.diagnostics,
        feedAuthenticated,
        clientWsConnected: this.state.clientWsConnected,
      };
      this.dirtyDiag = true;
    }

    this.notifyDirtySlices();
  }

  private notifyDirtySlices(): void {
    if (this.dirtySpots) {
      this.dirtySpots = false;
      this.spotListeners.forEach((cb) => cb());
    }
    if (this.dirtyChain) {
      this.dirtyChain = false;
      this.chainListeners.forEach((cb) => cb());
    }
    if (this.dirtyDiag) {
      this.dirtyDiag = false;
      this.diagListeners.forEach((cb) => cb());
    }
  }

  public requestChainSubscription(
    symbol: IndianIndexSymbol,
    mode: 'top5' | 'full' = 'top5',
    forceRediscover: boolean = false
  ): void {
    this.ensureStarted();
    const changed = this.desiredSymbol !== symbol || this.desiredMode !== mode;
    this.desiredSymbol = symbol;
    this.desiredMode = mode;

    if (changed && this.chainSlice.chain?.symbol !== symbol) {
      this.chainSlice = {
        ...this.chainSlice,
        chain: null,
      };
      this.dirtyChain = true;
      this.notifyDirtySlices();
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN && !forceRediscover) {
      this.ws.send(JSON.stringify({ type: 'subscribe_chain', symbol, mode }));
    }

    // Trigger controlled backend subscription / initial REST snapshot once
    if (changed || forceRediscover) {
      void fetch('/api/indian/option-chain/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, mode, forceRediscover }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json?.chain) {
            this.applyServerFrame({
              feedAuthenticated: Boolean(json.chain.isLiveFeed),
              chain: json.chain,
              diagnostics: json.diagnostics,
            });
          } else if (json?.diagnostics) {
            this.applyServerFrame({
              diagnostics: json.diagnostics,
            });
          }
        })
        .catch(() => {});
    }
  }

  public async refreshNow(symbol: IndianIndexSymbol, mode: 'top5' | 'full'): Promise<void> {
    this.requestChainSubscription(symbol, mode, true);
  }

  public async refreshBootstrap(): Promise<void> {
    this.ensureStarted();
    await this.fetchInitialBootstrapSnapshot();
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'subscribe_chain',
          symbol: this.desiredSymbol,
          mode: this.desiredMode,
        })
      );
    }
  }

  // Selective store subscriptions
  subscribeSpots = (listener: () => void) => {
    this.ensureStarted();
    this.spotListeners.add(listener);
    return () => this.spotListeners.delete(listener);
  };
  getSpotsSnapshot = () => this.spotsSlice;

  subscribeChain = (listener: () => void) => {
    this.ensureStarted();
    this.chainListeners.add(listener);
    return () => this.chainListeners.delete(listener);
  };
  getChainSnapshot = () => this.chainSlice;

  subscribeDiagnostics = (listener: () => void) => {
    this.ensureStarted();
    this.diagListeners.add(listener);
    return () => this.diagListeners.delete(listener);
  };
  getDiagnosticsSnapshot = () => this.diagSlice;
}

export const marketStreamClient = MarketStreamStore.getInstance();

export function useLiveSpotsData() {
  return useSyncExternalStore(
    marketStreamClient.subscribeSpots,
    marketStreamClient.getSpotsSnapshot,
    marketStreamClient.getSpotsSnapshot
  );
}

export function useLiveOptionChain(symbol: IndianIndexSymbol, mode: 'top5' | 'full') {
  return useSyncExternalStore(
    marketStreamClient.subscribeChain,
    marketStreamClient.getChainSnapshot,
    marketStreamClient.getChainSnapshot
  );
}

export function useMarketStreamDiagnostics() {
  return useSyncExternalStore(
    marketStreamClient.subscribeDiagnostics,
    marketStreamClient.getDiagnosticsSnapshot,
    marketStreamClient.getDiagnosticsSnapshot
  );
}
