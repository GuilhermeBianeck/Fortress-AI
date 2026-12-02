// Server-authoritative WebSocket Room Manager sharing src/core/ directly.
// Supports 1v1 & 2v2 rooms, turn timer authority, canonical stateHash broadcast,
// reconnect & hash-mismatch RLE snapshot resync, chat & quick-emotes.

import type WebSocket from 'ws';
import { DEFAULT_TURN_TIMER_SEC } from '@shared/constants';
import type { ClientMessage, RoomInfo, RoomPlayerInfo, ServerMessage } from '@shared/protocol';
import {
  DEFAULT_COSMETIC_LOADOUT,
  type CosmeticLoadout,
  type MapId,
  type TeamId,
  type WeaponId,
} from '@shared/types';
import { GameEngine } from '@core/engine';

interface ConnectedClient {
  socket: WebSocket;
  playerId: string;
  name: string;
  cosmetics: CosmeticLoadout;
  roomCode: string | null;
}

interface ManagedRoom {
  info: RoomInfo;
  engine: GameEngine | null;
  seed: number;
  turnTimerSec: number;
  clients: Map<string, WebSocket>; // playerId -> active socket
}

export class RoomManager {
  private clientsBySocket = new Map<WebSocket, ConnectedClient>();
  private rooms = new Map<string, ManagedRoom>();
  private nextPlayerNum = 1;
  private nextRoomSeq = 1000;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private turnTimerLimitSec: number;

  constructor(turnTimerLimitSec = DEFAULT_TURN_TIMER_SEC) {
    this.turnTimerLimitSec = turnTimerLimitSec;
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

  handleConnection(socket: WebSocket): void {
    const playerId = `p_${this.nextPlayerNum++}`;
    const client: ConnectedClient = {
      socket,
      playerId,
      name: `Commander ${this.nextPlayerNum - 1}`,
      cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
      roomCode: null,
    };
    this.clientsBySocket.set(socket, client);

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientMessage;
        this.handleMessage(client, msg);
      } catch {
        this.send(socket, { type: 'ERROR', message: 'Invalid JSON payload' });
      }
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
        if (msg.playerId && msg.playerId.trim().length > 0) {
          client.playerId = msg.playerId.trim();
        }
        client.name = msg.name.trim().slice(0, 24) || client.name;
        if (msg.cosmetics) {
          client.cosmetics = { ...DEFAULT_COSMETIC_LOADOUT, ...msg.cosmetics };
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
          clients: new Map([[client.playerId, client.socket]]),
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

        // Reconnect to existing slot if playerId matches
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
        const res = room.engine.executeCommand(msg.command);
        if (!res.accepted) {
          this.send(client.socket, {
            type: 'COMMAND_REJECTED',
            reason: res.reason ?? 'Command rejected',
          });
          return;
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
        const room = this.requireRoom(client);
        if (!room || !room.engine) return;
        this.send(client.socket, {
          type: 'STATE_SNAPSHOT',
          snapshot: room.engine.serializeSnapshot(),
        });
        return;
      }

      case 'CHAT': {
        const room = this.requireRoom(client);
        if (!room) return;
        const text = msg.text.trim().slice(0, 160);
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

    room.engine = new GameEngine({
      seed: room.seed,
      mapId: room.info.mapId as MapId,
      mode: 'multiplayer_pvp',
      enableTurnTimer: false, // Server owns authoritative turn timer
      units: room.info.players.map((p) => ({
        id: p.playerId,
        name: p.name,
        team: p.team,
        isAI: false,
        weaponId: p.weaponId as WeaponId,
        cosmetics: p.cosmetics,
      })),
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
      // Preserve player slot for seamless reconnect snapshot resync!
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
