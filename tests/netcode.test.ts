import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import type { ClientMessage, ServerMessage } from '@shared/protocol';
import { GameEngine } from '@core/index';
import { startFortressServer, type RunningFortressServer } from '../server/index';

class TestWsClient {
  ws: WebSocket;
  private queue: ServerMessage[] = [];
  private waiters: Array<{
    pred: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as ServerMessage;
      for (let i = 0; i < this.waiters.length; i++) {
        const w = this.waiters[i]!;
        if (w.pred(msg)) {
          clearTimeout(w.timer);
          this.waiters.splice(i, 1);
          w.resolve(msg);
          return;
        }
      }
      this.queue.push(msg);
    });
  }

  static connect(port: number): Promise<TestWsClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      ws.once('open', () => resolve(new TestWsClient(ws)));
      ws.once('error', reject);
    });
  }

  send(msg: ClientMessage): void {
    this.ws.send(JSON.stringify(msg));
  }

  waitFor<T extends ServerMessage['type']>(
    type: T,
    timeoutMs = 3000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const idx = this.queue.findIndex((m) => m.type === type);
    if (idx >= 0) {
      const msg = this.queue.splice(idx, 1)[0]!;
      return Promise.resolve(msg as Extract<ServerMessage, { type: T }>);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for ServerMessage "${type}"`));
      }, timeoutMs);
      this.waiters.push({
        pred: (m) => m.type === type,
        resolve: (m) => resolve(m as Extract<ServerMessage, { type: T }>),
        reject,
        timer,
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.ws.readyState === WebSocket.CLOSED) {
        resolve();
        return;
      }
      this.ws.once('close', () => resolve());
      this.ws.close();
    });
  }
}

describe('Phase 1 — Server-Authoritative WebSocket Netcode & Reconnect Sync', () => {
  let server: RunningFortressServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('syncs 2 live WebSocket clients across room creation, commands, stateHash verification, and reconnect recovery', async () => {
    server = await startFortressServer(0, 20);

    const c1 = await TestWsClient.connect(server.port);
    const c2 = await TestWsClient.connect(server.port);

    c1.send({ type: 'HELLO', playerId: 'alice', name: 'Alice' });
    const w1 = await c1.waitFor('WELCOME');
    expect(w1.playerId).toBe('alice');

    c2.send({ type: 'HELLO', playerId: 'bob', name: 'Bob' });
    const w2 = await c2.waitFor('WELCOME');
    expect(w2.playerId).toBe('bob');

    // Alice creates a 1v1 room; Bob joins by roomCode
    c1.send({ type: 'CREATE_ROOM', mode: '1v1', mapId: 'floating_islands', weaponId: 'mortar' });
    const room1 = await c1.waitFor('ROOM_STATE');
    const roomCode = room1.room.roomCode;
    expect(roomCode).toHaveLength(6);

    c2.send({ type: 'JOIN_ROOM', roomCode, weaponId: 'tesla_coil' });
    const roomAfterJoin = await c2.waitFor('ROOM_STATE');
    expect(roomAfterJoin.room.players).toHaveLength(2);

    // Chat & Emote delivery
    c1.send({ type: 'CHAT', text: 'GLHF!' });
    const chat = await c2.waitFor('CHAT_BROADCAST');
    expect(chat.text).toBe('GLHF!');

    c2.send({ type: 'EMOTE', emoteId: 'gg' });
    const emote = await c1.waitFor('EMOTE_BROADCAST');
    expect(emote.emoteId).toBe('gg');

    // Start match -> both clients receive identical MATCH_STARTED snapshot
    c1.send({ type: 'START_MATCH' });
    const start1 = await c1.waitFor('MATCH_STARTED');
    const start2 = await c2.waitFor('MATCH_STARTED');
    expect(start1.snapshot.stateHash).toBe(start2.snapshot.stateHash);

    const clientEngine1 = new GameEngine({
      seed: start1.seed,
      mapId: start1.mapId,
      mode: 'multiplayer_pvp',
      enableTurnTimer: false,
      units: [],
    });
    const clientEngine2 = new GameEngine({
      seed: start2.seed,
      mapId: start2.mapId,
      mode: 'multiplayer_pvp',
      enableTurnTimer: false,
      units: [],
    });
    clientEngine1.loadSnapshot(start1.snapshot);
    clientEngine2.loadSnapshot(start2.snapshot);
    expect(clientEngine1.getStateHash()).toBe(start1.snapshot.stateHash);
    expect(clientEngine2.getStateHash()).toBe(start1.snapshot.stateHash);

    // Ownership enforcement: Bob cannot fire Alice's unit!
    c2.send({
      type: 'GAME_COMMAND',
      turnId: 1,
      command: { type: 'FIRE', unitId: 'alice', angleDeg: 45, power: 60 },
    });
    const rejected = await c2.waitFor('COMMAND_REJECTED');
    expect(rejected.reason).toContain('another player');

    // Alice sends valid MOVE + FIRE -> both clients verify exact expectedStateHash!
    c1.send({
      type: 'GAME_COMMAND',
      turnId: 1,
      command: { type: 'MOVE', unitId: 'alice', direction: 1, steps: 5 },
    });
    const accMove1 = await c1.waitFor('COMMAND_ACCEPTED');
    const accMove2 = await c2.waitFor('COMMAND_ACCEPTED');
    const res1Move = clientEngine1.executeCommand(accMove1.command);
    const res2Move = clientEngine2.executeCommand(accMove2.command);
    expect(res1Move.stateHash).toBe(accMove1.expectedStateHash);
    expect(res2Move.stateHash).toBe(accMove2.expectedStateHash);

    c1.send({
      type: 'GAME_COMMAND',
      turnId: 1,
      command: { type: 'FIRE', unitId: 'alice', angleDeg: 55, power: 75 },
    });
    const accFire1 = await c1.waitFor('COMMAND_ACCEPTED');
    const accFire2 = await c2.waitFor('COMMAND_ACCEPTED');
    const res1Fire = clientEngine1.executeCommand(accFire1.command);
    const res2Fire = clientEngine2.executeCommand(accFire2.command);
    expect(res1Fire.stateHash).toBe(accFire1.expectedStateHash);
    expect(res2Fire.stateHash).toBe(accFire2.expectedStateHash);

    // Mid-match disconnect & reconnect recovery for Bob
    await c2.close();
    const c2Reconnect = await TestWsClient.connect(server.port);
    c2Reconnect.send({ type: 'HELLO', playerId: 'bob', name: 'Bob' });
    await c2Reconnect.waitFor('WELCOME');
    const resyncSnap = await c2Reconnect.waitFor('STATE_SNAPSHOT');

    const restoredEngine = new GameEngine({
      seed: start1.seed,
      mapId: start1.mapId,
      mode: 'multiplayer_pvp',
      enableTurnTimer: false,
      units: [],
    });
    restoredEngine.loadSnapshot(resyncSnap.snapshot);
    expect(restoredEngine.getStateHash()).toBe(resyncSnap.snapshot.stateHash);

    await c1.close();
    await c2Reconnect.close();
  });
});
