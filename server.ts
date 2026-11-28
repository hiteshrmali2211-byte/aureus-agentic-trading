import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { apiRouter } from './src/server/apiRouter.ts';
import { brokerVault } from './src/server/brokerCredentialVault.ts';
import { flattradeWsEngine } from './src/server/flattradeWsEngine.ts';
import { attachMarketDataBroadcastServer } from './src/server/wsBroadcastServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveServerPort(useViteDev: boolean): number {
  const eqFlag = process.argv.find((arg) => arg.startsWith('--port='));
  if (eqFlag) {
    const parsed = Number(eqFlag.split('=')[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const idx = process.argv.indexOf('--port');
  if (idx !== -1 && process.argv[idx + 1]) {
    const parsed = Number(process.argv[idx + 1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (useViteDev) {
    // In dev mode, nginx owns PORT=8080 while the app runs on DEFAULT_APP_PORT (3000)
    const devPort = Number(process.env.DEFAULT_APP_PORT);
    if (Number.isFinite(devPort) && devPort > 0) return devPort;
    const envPort = Number(process.env.PORT);
    if (Number.isFinite(envPort) && envPort > 0 && envPort !== Number(process.env.NGINX_PORT || 8080)) {
      return envPort;
    }
    return 3000;
  }
  return Number(process.env.PORT) || 3000;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const useViteDev = process.env.AUREUS_DEV_VITE === '1';
  const port = resolveServerPort(useViteDev);
  const disableHmr = process.env.DISABLE_HMR === 'true';

  process.on('unhandledRejection', (reason) => {
    console.error('[Aureus Server] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[Aureus Server] Uncaught exception:', err);
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', apiRouter);

  // Explicit /api JSON error safety net (in case body-parser throws e.g. invalid JSON)
  app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Top-level API error:', err);
    if (!res.headersSent) {
      const status = typeof err?.status === 'number' && err.status >= 400 ? err.status : 500;
      res.status(status).json({
        success: false,
        error: 'API_ERROR',
        message: err?.message || 'API request failed.',
      });
    }
  });

  let viteInstance: any = null;

  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    viteInstance = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ...(disableHmr ? { ws: false } : {}),
      },
      appType: 'spa',
    });

    // Guard /@vite/client so disabled HMR or proxied environments never emit unhandled WebSocket rejections
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const transformed = await viteInstance.transformRequest('/@vite/client');
        if (!transformed?.code) {
          return next();
        }
        let code = transformed.code;
        if (disableHmr) {
          code = code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket connection skipped when DISABLE_HMR=true */'
          );
        } else {
          code = code
            .replace(
              'console.error(`[vite] failed to connect to websocket (${e}). `);',
              'console.debug(`[vite] websocket unavailable (${e}).`);'
            )
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
            );
        }
        res.status(200).setHeader('Content-Type', 'application/javascript; charset=utf-8').send(code);
      } catch (err) {
        next(err);
      }
    });

    app.use(viteInstance.middlewares);
  } else {
    // Serve static frontend files from dist in production
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Attach ultra-low-latency /ws/market-data fanout server
  const marketWss = attachMarketDataBroadcastServer(httpServer);

  // Resume PiConnectWSAPI feed automatically if encrypted broker OAuth session was persisted across restarts
  if (brokerVault.hasLiveMarketDataSession().ready) {
    void flattradeWsEngine.start(brokerVault.getRawCredentials());
  }

  httpServer.on('error', (err: any) => {
    console.error(`[Aureus Server] HTTP server error on port ${port}:`, err);
    if (err?.code === 'EADDRINUSE') {
      process.exit(1);
    }
  });

  const shutdown = async () => {
    flattradeWsEngine.stop('Server shutting down');
    try {
      marketWss.close();
    } catch {}
    try {
      if (viteInstance) await viteInstance.close();
    } catch {}
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Aureus server running on port ${port} (${useViteDev ? 'dev-vite' : 'production'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Aureus server:', err);
  process.exit(1);
});
