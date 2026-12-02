// Fortress AI Server-Authoritative HTTP + WebSocket Entrypoint.
// Production-compatible with api.fortressbattle.com (PORT=3001, ALLOWED_ORIGINS, /health, WSS upgrade).

import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { DEFAULT_WS_PORT } from '@shared/constants';
import { RoomManager } from './roomManager';

export interface RunningFortressServer {
  port: number;
  httpServer: http.Server;
  wss: WebSocketServer;
  rooms: RoomManager;
  close: () => Promise<void>;
}

export function startFortressServer(
  port = Number(process.env.PORT ?? DEFAULT_WS_PORT),
  turnTimerSec?: number,
): Promise<RunningFortressServer> {
  return new Promise((resolve, reject) => {
    const app = express();
    const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    app.use(
      cors({
        origin: allowedOrigins.length > 0 ? allowedOrigins : true,
        credentials: true,
      }),
    );

    app.get('/health', (_req, res) => {
      res.status(200).json({ status: 'ok', service: 'fortress-ai', version: '2.0.0' });
    });

    const httpServer = http.createServer(app);
    const wss = new WebSocketServer({ server: httpServer });
    const rooms = new RoomManager(turnTimerSec);

    wss.on('connection', (socket) => {
      rooms.handleConnection(socket);
    });

    httpServer.on('error', (err) => {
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
        close: () =>
          new Promise<void>((resClose) => {
            rooms.stopLoop();
            for (const client of wss.clients) {
              client.terminate();
            }
            wss.close(() => {
              httpServer.close(() => resClose());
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
        `[Fortress AI Server] Authoritative HTTP + WebSocket listening on http://0.0.0.0:${srv.port}`,
      );
    })
    .catch((err) => {
      console.error('[Fortress AI Server] Failed to start:', err);
      process.exit(1);
    });
}
