// Fortress Battle Server-Authoritative HTTP + WebSocket Entrypoint.
// Production-compatible with api.fortressbattle.com (PORT=3001, ALLOWED_ORIGINS, /health, /api/*, WSS).

import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { DEFAULT_WS_PORT } from '@shared/constants';
import { createPlatformApiRouter } from './api';
import { PlatformDatabase } from './db';
import { EmailService, type EmailServiceOptions } from './email';
import { RoomManager } from './roomManager';
import { isTurnstileEnabled } from './turnstile';

export interface FortressServerOptions {
  port?: number;
  turnTimerSec?: number;
  dbPath?: string;
  requireWsAuth?: boolean;
  emailOptions?: EmailServiceOptions;
}

export interface RunningFortressServer {
  port: number;
  httpServer: http.Server;
  wss: WebSocketServer;
  rooms: RoomManager;
  db: PlatformDatabase;
  email: EmailService;
  close: () => Promise<void>;
}

export function startFortressServer(
  portOrOptions: number | FortressServerOptions = Number(process.env.PORT ?? DEFAULT_WS_PORT),
  turnTimerSec?: number,
): Promise<RunningFortressServer> {
  const opts: FortressServerOptions =
    typeof portOrOptions === 'number'
      ? { port: portOrOptions, turnTimerSec }
      : portOrOptions;

  const port = opts.port ?? Number(process.env.PORT ?? DEFAULT_WS_PORT);

  return new Promise((resolve, reject) => {
    const db = new PlatformDatabase(opts.dbPath);
    db.startRetentionScheduler();
    const email = new EmailService(opts.emailOptions);

    const app = express();
    const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Always permit Capacitor iOS & Android native WebView origins when an allowlist is set
    const NATIVE_CAPACITOR_ORIGINS = [
      'capacitor://localhost',
      'ionic://localhost',
      'https://localhost',
      'http://localhost',
    ];
    const allowedOrigins =
      configuredOrigins.length > 0
        ? Array.from(new Set([...configuredOrigins, ...NATIVE_CAPACITOR_ORIGINS]))
        : [];

    app.use(
      cors({
        origin: allowedOrigins.length > 0 ? allowedOrigins : true,
        credentials: true,
      }),
    );

    const rooms = new RoomManager({
      turnTimerLimitSec: opts.turnTimerSec,
      db,
      requireAuthTicket: opts.requireWsAuth ?? process.env.REQUIRE_WS_AUTH === 'true',
    });

    app.get('/health', (_req, res) => {
      res.status(200).json({
        status: 'ok',
        service: 'fortress-battle',
        version: '2.4.0',
        emailMode: email.getMode(),
        turnstileEnabled: isTurnstileEnabled(),
        features: ['auth', 'email', 'admin-portal', 'analytics', 'stats', 'anticheat', 'gdpr', 'us-compliance'],
      });
    });

    app.use('/api', createPlatformApiRouter(db, email, rooms));

    const httpServer = http.createServer(app);
    const wss = new WebSocketServer({
      server: httpServer,
      maxPayload: 16 * 1024, // 16 KB DoS protection cap
      verifyClient: (info, done) => {
        if (allowedOrigins.length === 0) {
          done(true);
          return;
        }
        const origin = info.origin || String(info.req.headers.origin ?? '');
        if (!origin || allowedOrigins.includes(origin)) {
          done(true);
        } else {
          done(false, 403, 'Origin not allowed');
        }
      },
    });

    wss.on('connection', (socket) => {
      rooms.handleConnection(socket);
    });

    httpServer.on('error', (err) => {
      db.close();
      reject(err);
    });

    httpServer.listen(port, '0.0.0.0', () => {
      rooms.startLoop();
      const addr = httpServer.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        port: boundPort,
        httpServer,
        wss,
        rooms,
        db,
        email,
        close: () =>
          new Promise<void>((resClose) => {
            rooms.stopLoop();
            for (const client of wss.clients) {
              client.terminate();
            }
            wss.close(() => {
              httpServer.close(() => {
                db.close();
                resClose();
              });
            });
          }),
      });
    });
  });
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  (process.argv[1].endsWith('server/index.ts') || process.argv[1].endsWith('server/index.js'));

if (isDirectRun) {
  startFortressServer()
    .then((srv) => {
      console.log(
        `[Fortress Battle Server] Authoritative HTTP + API + WebSocket listening on http://0.0.0.0:${srv.port}`,
      );
    })
    .catch((err) => {
      console.error('[Fortress Battle Server] Failed to start:', err);
      process.exit(1);
    });
}
