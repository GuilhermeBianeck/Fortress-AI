// Hardened Server-Authoritative WebSocket Room Manager sharing src/core/ directly.
// Features: Single-use WS ticket auth, anti-hijack live-slot guard, strict message validation,
// per-socket token-bucket rate limiting, COPPA chat lock + profanity filter, turn timer authority,
// canonical stateHash broadcast, reconnect RLE snapshots, post-match career stats/MMR persistence,
// and server-side statistical ballistic anti-cheat anomaly scoring.

import type WebSocket from 'ws';
import { DEFAULT_TURN_TIMER_SEC } from '@shared/constants';
import type { ClientMessage, RoomInfo, RoomPlayerInfo, ServerMessage } from '@shared/protocol';
import {
  DEFAULT_COSMETIC_LOADOUT,
  type CosmeticLoadout,
  type GameCommand,
  type MapId,
  type TeamId,
  type WeaponId,
} from '@shared/types';
import { GameEngine } from '@core/engine';
import { computeWindExperienceProfile } from '@gameplay/windProgression';
import {
  analyzePlayerShotsForAimbot,
  TokenBucketLimiter,
  validateClientMessage,
  type RecordedShotTelemetry,
} from './antiCheat';
import { PlatformDatabase, sanitizeChatText, sanitizeDisplayName } from './db';

interface ConnectedClient {
  socket: WebSocket;
  socketId: string;
  playerId: string;
  authenticatedAccountId: string | null;
  isChildSafeMode: boolean;
  chatMode: 'everyone' | 'emotes_only';
  name: string;
  cosmetics: CosmeticLoadout;
  roomCode: string | null;
}

interface ManagedRoom {
  info: RoomInfo;
  engine: GameEngine | null;
  seed: number;
  turnTimerSec: number;
  startedAtMs: number;
  turnStartedAtMs: number;
  clients: Map<string, WebSocket>; // playerId -> active socket
  commandLog: GameCommand[];
  shotTelemetry: Map<string, RecordedShotTelemetry[]>;
  pendingShotByUnit: Map<string, RecordedShotTelemetry>;
  settled: boolean;
}

export interface RoomManagerOptions {
  turnTimerLimitSec?: number;
  db?: PlatformDatabase | null;
  requireAuthTicket?: boolean;
}

export class RoomManager {
  private clientsBySocket = new Map<WebSocket, ConnectedClient>();
  private rooms = new Map<string, ManagedRoom>();
  private limiter = new TokenBucketLimiter();
  private nextPlayerNum = 1;
  private nextRoomSeq = 1000;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private turnTimerLimitSec: number;
  private db: PlatformDatabase | null;
  private requireAuthTicket: boolean;

  constructor(turnTimerOrOptions: number | RoomManagerOptions = DEFAULT_TURN_TIMER_SEC) {
    if (typeof turnTimerOrOptions === 'number') {
      this.turnTimerLimitSec = turnTimerOrOptions;
      this.db = null;
      this.requireAuthTicket = false;
    } else {
      this.turnTimerLimitSec = turnTimerOrOptions.turnTimerLimitSec ?? DEFAULT_TURN_TIMER_SEC;
      this.db = turnTimerOrOptions.db ?? null;
      this.requireAuthTicket = Boolean(turnTimerOrOptions.requireAuthTicket);
    }
  }

  startLoop(): void {
    if (this.tickInterval) return;
    this.tickInterval = setInterval(() => this.serverTick(), 16);
  }

  stopLoop(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  getRoom(roomCode: string): ManagedRoom | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  getLiveOverview(): {
    liveWsConnections: number;
    activeRooms: Array<{
      roomCode: string;
      mode: string;
      mapId: string;
      started: boolean;
      playerCount: number;
      maxPlayers: number;
      players: Array<{ name: string; connected: boolean; ready: boolean; team: string }>;
    }>;
  } {
    const activeRooms = Array.from(this.rooms.values()).map((r) => ({
      roomCode: r.info.roomCode,
      mode: r.info.mode,
      mapId: r.info.mapId,
      started: r.info.started,
      playerCount: r.info.players.length,
      maxPlayers: r.info.mode === '2v2' ? 4 : 2,
      players: r.info.players.map((p) => ({
        name: p.name,
        connected: p.connected,
        ready: p.ready,
        team: p.team,
      })),
    }));
    return {
      liveWsConnections: this.clientsBySocket.size,
      activeRooms,
    };
  }

  handleConnection(socket: WebSocket): void {
    const seq = this.nextPlayerNum++;
    const playerId = `p_${seq}`;
    const client: ConnectedClient = {
      socket,
      socketId: `sock_${seq}`,
      playerId,
      authenticatedAccountId: null,
      isChildSafeMode: false,
      chatMode: 'everyone',
      name: `Commander ${seq}`,
      cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
      roomCode: null,
    };
    this.clientsBySocket.set(socket, client);

    socket.on('message', (raw) => {
      if (!this.limiter.consume(`ws_any:${client.socketId}`, 45, 25)) {
        this.send(socket, { type: 'ERROR', message: 'Rate limit exceeded. Slow down requests.' });
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        this.send(socket, { type: 'ERROR', message: 'Invalid JSON payload' });
        return;
      }
      const validated = validateClientMessage(parsed);
      if (!validated) {
        this.send(socket, {
          type: 'ERROR',
          message: 'Rejected malformed or out-of-bounds protocol payload',
        });
        return;
      }
      this.handleMessage(client, validated);
    });

    socket.on('close', () => {
      this.handleDisconnect(client);
    });
  }

  private send(socket: WebSocket, msg: ServerMessage): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcastRoom(room: ManagedRoom, msg: ServerMessage): void {
    const encoded = JSON.stringify(msg);
    for (const sock of room.clients.values()) {
      if (sock.readyState === 1) {
        sock.send(encoded);
      }
    }
  }

  private handleMessage(client: ConnectedClient, msg: ClientMessage): void {
    switch (msg.type) {
      case 'HELLO': {
        // 1. Authenticated single-use WS ticket verification (eliminates playerId spoofing!)
        if (msg.ticket) {
          if (!this.db) {
            this.send(client.socket, { type: 'ERROR', message: 'Auth store unavailable' });
            return;
          }
          const accountId = this.db.consumeWsTicket(msg.ticket);
          if (!accountId) {
            this.send(client.socket, {
              type: 'ERROR',
              message: 'Invalid or expired WebSocket authentication ticket.',
            });
            return;
          }
          const acc = this.db.getAccountProfile(accountId);
          if (!acc || acc.status === 'banned') {
            this.send(client.socket, {
              type: 'ERROR',
              message: 'Account is suspended or unavailable.',
            });
            return;
          }
          client.authenticatedAccountId = acc.accountId;
          client.playerId = acc.accountId;
          client.name = acc.displayName;
          client.isChildSafeMode = acc.isChildSafeMode;
          client.chatMode = acc.chatMode;
          client.cosmetics = { ...DEFAULT_COSMETIC_LOADOUT, ...acc.loadout };
        } else {
          if (this.requireAuthTicket) {
            this.send(client.socket, {
              type: 'ERROR',
              message: 'Authenticated WebSocket ticket required.',
            });
            return;
          }
          // Even in unauthenticated/dev test mode: NEVER allow hijacking an already-connected live playerId!
          if (msg.playerId && msg.playerId.trim().length > 0) {
            const requestedId = msg.playerId.trim();
            const liveOwnerExists = Array.from(this.rooms.values()).some((room) =>
              room.info.players.some(
                (p) => p.playerId === requestedId && p.connected && room.clients.get(requestedId) !== client.socket,
              ),
            );
            if (liveOwnerExists) {
              this.send(client.socket, {
                type: 'ERROR',
                message: 'Cannot claim an actively connected player slot.',
              });
              return;
            }
            client.playerId = requestedId;
          }
          client.name = sanitizeDisplayName(msg.name) || client.name;
          if (msg.cosmetics) {
            client.cosmetics = { ...DEFAULT_COSMETIC_LOADOUT, ...msg.cosmetics };
          }
        }

        this.send(client.socket, { type: 'WELCOME', playerId: client.playerId });

        // Reconnect check: if this playerId belongs to an active room, re-attach & send snapshot!
        for (const room of this.rooms.values()) {
          const existing = room.info.players.find((p) => p.playerId === client.playerId);
          if (existing) {
            existing.connected = true;
            existing.name = client.name;
            existing.cosmetics = client.cosmetics;
            room.clients.set(client.playerId, client.socket);
            client.roomCode = room.info.roomCode;
            this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
            if (room.engine) {
              this.send(client.socket, {
                type: 'STATE_SNAPSHOT',
                snapshot: room.engine.serializeSnapshot(),
              });
            }
            break;
          }
        }
        return;
      }

      case 'CREATE_ROOM': {
        if (!this.limiter.consume(`room:${client.socketId}`, 4, 0.25)) {
          this.send(client.socket, { type: 'ERROR', message: 'Room creation rate limited.' });
          return;
        }
        this.leaveCurrentRoom(client);
        const roomCode = this.generateRoomCode();
        const player: RoomPlayerInfo = {
          playerId: client.playerId,
          name: client.name,
          team: 'alpha',
          ready: false,
          connected: true,
          weaponId: msg.weaponId,
          cosmetics: client.cosmetics,
        };
        const room: ManagedRoom = {
          info: {
            roomCode,
            hostId: client.playerId,
            mode: msg.mode,
            mapId: msg.mapId,
            started: false,
            players: [player],
          },
          engine: null,
          seed: 0,
          turnTimerSec: this.turnTimerLimitSec,
          startedAtMs: 0,
          turnStartedAtMs: 0,
          clients: new Map([[client.playerId, client.socket]]),
          commandLog: [],
          shotTelemetry: new Map(),
          pendingShotByUnit: new Map(),
          settled: false,
        };
        this.rooms.set(roomCode, room);
        client.roomCode = roomCode;
        this.send(client.socket, { type: 'ROOM_STATE', room: room.info });
        return;
      }

      case 'JOIN_ROOM': {
        const code = msg.roomCode.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(client.socket, { type: 'ERROR', message: `Room ${code} not found` });
          return;
        }

        const existing = room.info.players.find((p) => p.playerId === client.playerId);
        if (existing) {
          existing.connected = true;
          room.clients.set(client.playerId, client.socket);
          client.roomCode = code;
          this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
          if (room.engine) {
            this.send(client.socket, {
              type: 'STATE_SNAPSHOT',
              snapshot: room.engine.serializeSnapshot(),
            });
          }
          return;
        }

        const maxPlayers = room.info.mode === '2v2' ? 4 : 2;
        if (room.info.started) {
          this.send(client.socket, { type: 'ERROR', message: 'Match already in progress' });
          return;
        }
        if (room.info.players.length >= maxPlayers) {
          this.send(client.socket, { type: 'ERROR', message: 'Room is full' });
          return;
        }

        this.leaveCurrentRoom(client);
        const alphaCount = room.info.players.filter((p) => p.team === 'alpha').length;
        const bravoCount = room.info.players.filter((p) => p.team === 'bravo').length;
        const team: TeamId = alphaCount <= bravoCount ? 'alpha' : 'bravo';

        room.info.players.push({
          playerId: client.playerId,
          name: client.name,
          team,
          ready: false,
          connected: true,
          weaponId: msg.weaponId ?? 'mortar',
          cosmetics: client.cosmetics,
        });
        room.clients.set(client.playerId, client.socket);
        client.roomCode = code;
        this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
        return;
      }

      case 'LEAVE_ROOM': {
        this.leaveCurrentRoom(client);
        return;
      }

      case 'SET_TEAM': {
        const room = this.requireRoom(client);
        if (!room || room.info.started) return;
        const p = room.info.players.find((pl) => pl.playerId === client.playerId);
        if (p) {
          p.team = msg.team;
          this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
        }
        return;
      }

      case 'SET_WEAPON': {
        const room = this.requireRoom(client);
        if (!room || room.info.started) return;
        const p = room.info.players.find((pl) => pl.playerId === client.playerId);
        if (p) {
          p.weaponId = msg.weaponId;
          this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
        }
        return;
      }

      case 'SET_MAP': {
        const room = this.requireRoom(client);
        if (!room || room.info.started) return;
        if (room.info.hostId !== client.playerId) {
          this.send(client.socket, { type: 'ERROR', message: 'Only the host can change map' });
          return;
        }
        room.info.mapId = msg.mapId;
        this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
        return;
      }

      case 'SET_READY': {
        const room = this.requireRoom(client);
        if (!room || room.info.started) return;
        const p = room.info.players.find((pl) => pl.playerId === client.playerId);
        if (p) {
          p.ready = msg.ready;
          this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
        }
        return;
      }

      case 'START_MATCH': {
        const room = this.requireRoom(client);
        if (!room || room.info.started) return;
        if (room.info.hostId !== client.playerId) {
          this.send(client.socket, { type: 'ERROR', message: 'Only the host can start the match' });
          return;
        }
        const alphaCount = room.info.players.filter((p) => p.team === 'alpha').length;
        const bravoCount = room.info.players.filter((p) => p.team === 'bravo').length;
        if (alphaCount < 1 || bravoCount < 1) {
          this.send(client.socket, {
            type: 'ERROR',
            message: 'Need at least 1 player on Alpha and 1 on Bravo to start',
          });
          return;
        }
        this.startRoomMatch(room);
        return;
      }

      case 'GAME_COMMAND': {
        if (!this.limiter.consume(`cmd:${client.socketId}`, 20, 14)) {
          this.send(client.socket, { type: 'COMMAND_REJECTED', reason: 'Command rate limited' });
          return;
        }
        const room = this.requireRoom(client);
        if (!room || !room.engine) {
          this.send(client.socket, { type: 'COMMAND_REJECTED', reason: 'No active match' });
          return;
        }
        // Strict server-side ownership validation
        if (msg.command.unitId !== client.playerId) {
          this.send(client.socket, {
            type: 'COMMAND_REJECTED',
            reason: 'Cannot command another player unit',
          });
          return;
        }

        // Capture anti-cheat shot telemetry before execution
        if (msg.command.type === 'FIRE') {
          const shooter = room.engine.getUnit(client.playerId);
          if (shooter) {
            const enemies = room.engine.state.units.filter((u) => u.alive && u.team !== shooter.team);
            const nearestDist =
              enemies.length > 0
                ? Math.min(...enemies.map((e) => Math.hypot(e.x - shooter.x, e.y - shooter.y)))
                : 0;
            const prevShots = room.shotTelemetry.get(client.playerId) ?? [];
            room.pendingShotByUnit.set(client.playerId, {
              turnNumber: room.engine.state.turnNumber,
              distancePx: Math.round(nearestDist),
              windAbs: Math.abs(room.engine.state.wind),
              angleDeg: msg.command.angleDeg,
              power: msg.command.power,
              directHit: false,
              aimToFireMs: Math.max(0, Date.now() - room.turnStartedAtMs),
              firstShotOnTarget: prevShots.length === 0,
            });
          }
        }

        const res = room.engine.executeCommand(msg.command);
        if (!res.accepted) {
          room.pendingShotByUnit.delete(client.playerId);
          this.send(client.socket, {
            type: 'COMMAND_REJECTED',
            reason: res.reason ?? 'Command rejected',
          });
          return;
        }

        if (room.commandLog.length < 400) {
          room.commandLog.push(msg.command);
        }

        if (msg.command.type === 'FIRE' || msg.command.type === 'SKIP_TURN') {
          room.turnTimerSec = this.turnTimerLimitSec;
        }
        this.broadcastRoom(room, {
          type: 'COMMAND_ACCEPTED',
          turnId: msg.turnId,
          command: msg.command,
          expectedStateHash: res.stateHash,
          serverTick: room.engine.state.tick,
        });
        return;
      }

      case 'REQUEST_SNAPSHOT': {
        if (!this.limiter.consume(`snap:${client.socketId}`, 2, 0.25)) {
          return;
        }
        const room = this.requireRoom(client);
        if (!room || !room.engine) return;
        this.send(client.socket, {
          type: 'STATE_SNAPSHOT',
          snapshot: room.engine.serializeSnapshot(),
        });
        return;
      }

      case 'CHAT': {
        if (client.isChildSafeMode || client.chatMode === 'emotes_only') {
          this.send(client.socket, {
            type: 'ERROR',
            message: 'Free-text chat is disabled in Kid-Safe / Emotes-Only mode.',
          });
          return;
        }
        if (!this.limiter.consume(`chat:${client.socketId}`, 4, 0.5)) {
          this.send(client.socket, { type: 'ERROR', message: 'Chat rate limit reached.' });
          return;
        }
        const room = this.requireRoom(client);
        if (!room) return;
        const text = sanitizeChatText(msg.text);
        if (!text) return;
        this.broadcastRoom(room, {
          type: 'CHAT_BROADCAST',
          playerId: client.playerId,
          name: client.name,
          text,
          timestamp: Date.now(),
        });
        return;
      }

      case 'EMOTE': {
        if (!this.limiter.consume(`emote:${client.socketId}`, 5, 1)) return;
        const room = this.requireRoom(client);
        if (!room) return;
        this.broadcastRoom(room, {
          type: 'EMOTE_BROADCAST',
          playerId: client.playerId,
          name: client.name,
          emoteId: msg.emoteId,
          timestamp: Date.now(),
        });
        return;
      }
    }
  }

  private startRoomMatch(room: ManagedRoom): void {
    room.seed = (Date.now() ^ (this.nextRoomSeq * 2654435761)) >>> 0;
    room.info.started = true;
    room.turnTimerSec = this.turnTimerLimitSec;
    room.startedAtMs = Date.now();
    room.turnStartedAtMs = Date.now();
    room.commandLog = [];
    room.shotTelemetry.clear();
    room.pendingShotByUnit.clear();
    room.settled = false;

    let roomWindScale = 1;
    if (this.db) {
      const dbMatchCounts: number[] = [];
      for (const p of room.info.players) {
        const profile = this.db.getAccountProfile(p.playerId);
        if (profile) {
          dbMatchCounts.push(this.db.getCareerStats(p.playerId).matchesPlayed);
        }
      }
      if (dbMatchCounts.length > 0) {
        const minMatches = Math.min(...dbMatchCounts);
        roomWindScale = computeWindExperienceProfile({
          onlineMatchesPlayed: minMatches,
        }).windScale;
      }
    }

    room.engine = new GameEngine({
      seed: room.seed,
      mapId: room.info.mapId as MapId,
      mode: 'multiplayer_pvp',
      enableTurnTimer: false, // Server owns authoritative turn timer
      windScale: roomWindScale,
      units: room.info.players.map((p) => ({
        id: p.playerId,
        name: p.name,
        team: p.team,
        isAI: false,
        weaponId: p.weaponId as WeaponId,
        cosmetics: p.cosmetics,
      })),
    });

    // Track direct hits for post-match anti-cheat anomaly scoring
    room.engine.events.on('UNIT_DAMAGED', (ev) => {
      if (!ev.attackerId) return;
      const pending = room.pendingShotByUnit.get(ev.attackerId);
      if (pending && ev.unitId !== ev.attackerId && ev.amount > 0) {
        pending.directHit = true;
      }
    });

    room.engine.events.on('TURN_STARTED', () => {
      // Flush completed shots into telemetry log
      for (const [uid, shot] of room.pendingShotByUnit) {
        const arr = room.shotTelemetry.get(uid) ?? [];
        arr.push(shot);
        room.shotTelemetry.set(uid, arr);
      }
      room.pendingShotByUnit.clear();
      room.turnStartedAtMs = Date.now();
    });

    room.engine.events.on('MATCH_ENDED', () => {
      this.settleFinishedPvpRoom(room);
    });

    const snapshot = room.engine.serializeSnapshot();
    this.broadcastRoom(room, {
      type: 'MATCH_STARTED',
      seed: room.seed,
      mapId: room.info.mapId,
      room: room.info,
      snapshot,
    });
  }

  private settleFinishedPvpRoom(room: ManagedRoom): void {
    if (room.settled || !room.engine || !this.db) return;
    room.settled = true;

    for (const [uid, shot] of room.pendingShotByUnit) {
      const arr = room.shotTelemetry.get(uid) ?? [];
      arr.push(shot);
      room.shotTelemetry.set(uid, arr);
    }
    room.pendingShotByUnit.clear();

    const state = room.engine.state;
    const durationSec = Math.max(1, Math.round((Date.now() - room.startedAtMs) / 1000));
    const finalStateHash = room.engine.getStateHash();
    const commandsJson = JSON.stringify(room.commandLog.slice(0, 300));
    const matchIdBase = `pvp_${room.info.roomCode}_${room.seed}`;

    for (const p of room.info.players) {
      // Persist only for registered/guest DB accounts
      const profile = this.db.getAccountProfile(p.playerId);
      if (!profile) continue;

      const won = state.winnerTeam === p.team;
      const draw = state.winnerTeam === 'draw';
      const mmrDelta = draw ? 0 : won ? 24 : -18;

      this.db.recordMatchOutcome({
        matchId: `${matchIdBase}:${p.playerId}`,
        accountId: p.playerId,
        mode: 'multiplayer_pvp',
        mapId: room.info.mapId,
        seed: room.seed,
        winnerTeam: state.winnerTeam ?? 'draw',
        playerTeam: p.team,
        won,
        draw,
        turns: state.turnNumber,
        damageDealt: state.stats.damageDealt[p.playerId] ?? 0,
        shotsFired: state.stats.shotsFired[p.playerId] ?? 0,
        shotsHit: state.stats.shotsHit[p.playerId] ?? 0,
        pitfallKills: state.stats.pitfallKills[p.playerId] ?? 0,
        elementalReactions: state.stats.elementalReactions[p.playerId] ?? 0,
        highAngleHits: state.stats.highAngleHits[p.playerId] ?? 0,
        bossDefeated: false,
        weaponId: p.weaponId,
        finalStateHash,
        durationSec,
        commandsJson,
        mmrDelta,
      });

      const goldEarned = won ? 180 : 85;
      this.db.creditOrDebitCurrency({
        accountId: p.playerId,
        currency: 'gold',
        amount: goldEarned,
        idempotencyKey: `pvp_reward:${matchIdBase}:${p.playerId}`,
        reason: `Authoritative PvP match (${won ? 'Victory' : 'Completed'})`,
      });

      // Run post-match statistical aimbot/solver detector (GDPR Art. 22 human-review queue!)
      const shots = room.shotTelemetry.get(p.playerId) ?? [];
      const analysis = analyzePlayerShotsForAimbot(shots);
      if (analysis.shouldReport) {
        this.db.recordAntiCheatReport({
          accountId: p.playerId,
          matchId: matchIdBase,
          riskScore: analysis.riskScore,
          flags: analysis.flags,
        });
      }
    }
  }

  private serverTick(): void {
    for (const room of this.rooms.values()) {
      const engine = room.engine;
      if (!engine || engine.state.phase === 'match_over') continue;

      if (engine.getPhase() === 'resolving') {
        engine.stepTick();
        if (engine.getPhase() === 'aiming') {
          room.turnTimerSec = this.turnTimerLimitSec;
        }
      } else if (engine.getPhase() === 'aiming') {
        room.turnTimerSec -= 0.016;
        if (room.turnTimerSec <= 0) {
          room.turnTimerSec = this.turnTimerLimitSec;
          const activeId = engine.state.activeUnitId;
          const turnNumber = engine.state.turnNumber;
          const cmd = { type: 'SKIP_TURN' as const, unitId: activeId };
          const res = engine.executeCommand(cmd);
          if (res.accepted) {
            this.broadcastRoom(room, {
              type: 'TURN_TIMEOUT',
              turnNumber,
              unitId: activeId,
              expectedStateHash: res.stateHash,
            });
          }
        }
      }
    }
  }

  private requireRoom(client: ConnectedClient): ManagedRoom | null {
    if (!client.roomCode) {
      this.send(client.socket, { type: 'ERROR', message: 'Not in a room' });
      return null;
    }
    return this.rooms.get(client.roomCode) ?? null;
  }

  private leaveCurrentRoom(client: ConnectedClient): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;
    room.clients.delete(client.playerId);
    if (!room.info.started) {
      room.info.players = room.info.players.filter((p) => p.playerId !== client.playerId);
      if (room.info.players.length === 0) {
        this.rooms.delete(room.info.roomCode);
        return;
      }
      if (room.info.hostId === client.playerId) {
        room.info.hostId = room.info.players[0]!.playerId;
      }
    } else {
      const p = room.info.players.find((pl) => pl.playerId === client.playerId);
      if (p) p.connected = false;
    }
    this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
  }

  private handleDisconnect(client: ConnectedClient): void {
    this.clientsBySocket.delete(client.socket);
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room) return;

    if (room.clients.get(client.playerId) === client.socket) {
      room.clients.delete(client.playerId);
    }

    if (room.info.started) {
      const p = room.info.players.find((pl) => pl.playerId === client.playerId);
      if (p) p.connected = false;
      this.broadcastRoom(room, { type: 'ROOM_STATE', room: room.info });
      if (room.clients.size === 0 && room.engine?.state.phase === 'match_over') {
        this.rooms.delete(room.info.roomCode);
      }
    } else {
      this.leaveCurrentRoom(client);
    }
  }

  private generateRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let n = ++this.nextRoomSeq * 7919 + (Date.now() & 0xffff);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.abs(n) % alphabet.length];
      n = Math.floor(n / alphabet.length) + 17;
    }
    return this.rooms.has(code) ? `${code.slice(0, 5)}9` : code;
  }
}
