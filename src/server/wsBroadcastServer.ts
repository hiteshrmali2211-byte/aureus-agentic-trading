/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Internal WebSocket Fanout Server (/ws/market-data).
 * Streams dirty-checked snapshots & deltas to connected browser clients every ~75 ms
 * ONLY when new market data or diagnostic state changes arrive — eliminating client REST polling.
 */

import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { IndianIndexSymbol } from '../types/index.ts';
import { flattradeWsEngine } from './flattradeWsEngine.ts';
import { brokerVault } from './brokerCredentialVault.ts';

interface ClientSession {
  ws: WebSocket;
  symbol: IndianIndexSymbol;
  mode: 'top5' | 'full';
}

const PUSH_INTERVAL_MS = 75;
const DIAGNOSTICS_KEEPALIVE_MS = 1000;

export function attachMarketDataBroadcastServer(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws/market-data',
  });

  const clients = new Set<ClientSession>();
  let lastBroadcastSeq = -1;
  let lastStatusBroadcast = '';
  let lastDiagBroadcastAt = 0;
  let timer: NodeJS.Timeout | null = null;

  const sendSnapshotToClient = (client: ClientSession, forceChain = true) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    const spotsData = flattradeWsEngine.getLiveSpotsSnapshot();
    const chain = forceChain
      ? flattradeWsEngine.getOptionChainSnapshot(client.symbol, client.mode)
      : null;
    const diagnostics = flattradeWsEngine.getDiagnostics();
    const feedAuthenticated = brokerVault.hasLiveMarketDataSession().ready;

    try {
      client.ws.send(
        JSON.stringify({
          type: 'market_snapshot',
          feedAuthenticated,
          spotsData,
          chain,
          diagnostics,
          ts: Date.now(),
        })
      );
    } catch {
      // ignore send errors on closing socket
    }
  };

  const broadcastDirtyTickUpdate = () => {
    if (clients.size === 0) return;

    const currentSeq = flattradeWsEngine.cache.getGlobalSeq();
    const currentStatus = flattradeWsEngine.getStatus();
    const now = Date.now();

    const seqChanged = currentSeq !== lastBroadcastSeq;
    const statusChanged = currentStatus !== lastStatusBroadcast;
    const diagDue = now - lastDiagBroadcastAt >= DIAGNOSTICS_KEEPALIVE_MS;

    if (!seqChanged && !statusChanged && !diagDue) {
      return;
    }

    lastBroadcastSeq = currentSeq;
    lastStatusBroadcast = currentStatus;
    lastDiagBroadcastAt = now;
    flattradeWsEngine.cache.consumeDirtyKeys();

    const spotsData = flattradeWsEngine.getLiveSpotsSnapshot(now);
    const diagnostics = flattradeWsEngine.getDiagnostics(now);
    const feedAuthenticated = brokerVault.hasLiveMarketDataSession().ready;

    // Cache chain snapshots per (symbol|mode) inside this push cycle so 10 clients don't recompute Greeks 10x
    const chainCache = new Map<string, ReturnType<typeof flattradeWsEngine.getOptionChainSnapshot>>();

    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      const chainKey = `${client.symbol}|${client.mode}`;
      if (!chainCache.has(chainKey)) {
        chainCache.set(chainKey, flattradeWsEngine.getOptionChainSnapshot(client.symbol, client.mode, now));
      }
      const chain = chainCache.get(chainKey) || null;
      try {
        client.ws.send(
          JSON.stringify({
            type: seqChanged ? 'market_delta' : 'diagnostics',
            feedAuthenticated,
            spotsData,
            chain,
            diagnostics,
            ts: now,
          })
        );
      } catch {
        // ignore send errors
      }
    }
  };

  const ensurePumpRunning = () => {
    if (timer) return;
    timer = setInterval(broadcastDirtyTickUpdate, PUSH_INTERVAL_MS);
  };

  const maybeStopPump = () => {
    if (clients.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      ws,
      symbol: flattradeWsEngine.getActiveChainSymbol() || 'NIFTY',
      mode: 'top5',
    };
    clients.add(session);
    ensurePumpRunning();
    sendSnapshotToClient(session, true);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'subscribe_chain') {
          const sym = String(msg.symbol || 'NIFTY').toUpperCase();
          if (sym === 'NIFTY' || sym === 'BANKNIFTY' || sym === 'SENSEX' || sym === 'FINNIFTY') {
            session.symbol = sym;
            session.mode = msg.mode === 'full' ? 'full' : 'top5';
            if (brokerVault.hasLiveMarketDataSession().ready) {
              await flattradeWsEngine.ensureOptionChainSubscribed(session.symbol, session.mode, false);
            }
            sendSnapshotToClient(session, true);
          }
        } else if (msg.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        }
      } catch {
        // ignore invalid client frames
      }
    });

    ws.on('close', () => {
      clients.delete(session);
      maybeStopPump();
    });

    ws.on('error', () => {
      clients.delete(session);
      maybeStopPump();
    });
  });

  // Push immediate state notification on WS connect/disconnect transitions
  flattradeWsEngine.on('status', () => {
    lastDiagBroadcastAt = 0;
    broadcastDirtyTickUpdate();
  });

  return wss;
}
