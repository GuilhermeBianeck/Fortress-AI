// Browser WebSocket client for server-authoritative 1v1 / 2v2 multiplayer matches.
// Supports room creation/joining, deterministic command sync, hash mismatch recovery, and reconnect resync.

import type { ClientMessage, RoomInfo, SerializedSnapshot, ServerMessage } from '@shared/protocol';
import type { CosmeticLoadout, EmoteId, GameCommand, MapId, TeamId, WeaponId } from '@shared/types';

export interface MultiplayerCallbacks {
  onStatusChange?: (status: 'disconnected' | 'connecting' | 'connected') => void;
  onWelcome?: (playerId: string) => void;
  onRoomState?: (room: RoomInfo) => void;
  onMatchStarted?: (payload: {
    seed: number;
    mapId: MapId;
    room: RoomInfo;
    snapshot: SerializedSnapshot;
  }) => void;
  onCommandAccepted?: (payload: {
    turnId: number;
    command: GameCommand;
    expectedStateHash: string;
    serverTick: number;
  }) => void;
  onCommandRejected?: (reason: string) => void;
  onStateSnapshot?: (snapshot: SerializedSnapshot) => void;
  onTurnTimeout?: (payload: { turnNumber: number; unitId: string; expectedStateHash: string }) => void;
  onChat?: (payload: { playerId: string; name: string; text: string; timestamp: number }) => void;
  onEmote?: (payload: { playerId: string; name: string; emoteId: EmoteId; timestamp: number }) => void;
  onError?: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks = {};
  playerId: string | null = null;
  room: RoomInfo | null = null;
  status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
  private lastUrl = 'ws://localhost:3001';
  private lastName = 'Commander';
  private lastCosmetics?: CosmeticLoadout;
  private lastTicket?: string;

  setCallbacks(cb: MultiplayerCallbacks): void {
    this.callbacks = cb;
  }

  connect(
    url: string,
    name: string,
    cosmetics?: CosmeticLoadout,
    existingPlayerId?: string,
    ticket?: string,
  ): void {
    this.disconnect();
    this.lastUrl = url;
    this.lastName = name;
    this.lastCosmetics = cosmetics;
    this.lastTicket = ticket;
    this.setStatus('connecting');

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.setStatus('connected');
        this.send({
          type: 'HELLO',
          ticket,
          playerId: ticket ? undefined : existingPlayerId ?? this.playerId ?? undefined,
          name,
          cosmetics,
        });
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerMessage;
          this.handleMessage(msg);
        } catch {
          this.callbacks.onError?.('Malformed server message');
        }
      };

      ws.onerror = () => {
        this.callbacks.onError?.(`Unable to reach multiplayer server at ${url}`);
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.setStatus('disconnected');
        }
      };
    } catch (err) {
      this.setStatus('disconnected');
      this.callbacks.onError?.(err instanceof Error ? err.message : 'WebSocket connection failed');
    }
  }

  reconnect(ticket?: string): void {
    this.connect(
      this.lastUrl,
      this.lastName,
      this.lastCosmetics,
      this.playerId ?? undefined,
      ticket ?? this.lastTicket,
    );
  }

  disconnect(): void {
    if (this.ws) {
      const s = this.ws;
      this.ws = null;
      s.onclose = null;
      s.onerror = null;
      s.onmessage = null;
      try {
        s.close();
      } catch {
        // ignore
      }
    }
    this.setStatus('disconnected');
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  createRoom(mode: '1v1' | '2v2', mapId: MapId, weaponId: WeaponId): void {
    this.send({ type: 'CREATE_ROOM', mode, mapId, weaponId });
  }

  joinRoom(roomCode: string, weaponId: WeaponId): void {
    this.send({ type: 'JOIN_ROOM', roomCode, weaponId });
  }

  setTeam(team: TeamId): void {
    this.send({ type: 'SET_TEAM', team });
  }

  setWeapon(weaponId: WeaponId): void {
    this.send({ type: 'SET_WEAPON', weaponId });
  }

  setMap(mapId: MapId): void {
    this.send({ type: 'SET_MAP', mapId });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'SET_READY', ready });
  }

  startMatch(): void {
    this.send({ type: 'START_MATCH' });
  }

  sendGameCommand(turnId: number, command: GameCommand): void {
    this.send({ type: 'GAME_COMMAND', turnId, command });
  }

  requestSnapshot(reason: 'reconnect' | 'hash_mismatch'): void {
    this.send({ type: 'REQUEST_SNAPSHOT', reason });
  }

  sendChat(text: string): void {
    this.send({ type: 'CHAT', text });
  }

  sendEmote(emoteId: EmoteId): void {
    this.send({ type: 'EMOTE', emoteId });
  }

  private setStatus(s: 'disconnected' | 'connecting' | 'connected'): void {
    this.status = s;
    this.callbacks.onStatusChange?.(s);
  }

  private handleMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'WELCOME':
        this.playerId = msg.playerId;
        this.callbacks.onWelcome?.(msg.playerId);
        break;
      case 'ROOM_STATE':
        this.room = msg.room;
        this.callbacks.onRoomState?.(msg.room);
        break;
      case 'MATCH_STARTED':
        this.room = msg.room;
        this.callbacks.onMatchStarted?.(msg);
        break;
      case 'COMMAND_ACCEPTED':
        this.callbacks.onCommandAccepted?.(msg);
        break;
      case 'COMMAND_REJECTED':
        this.callbacks.onCommandRejected?.(msg.reason);
        break;
      case 'STATE_SNAPSHOT':
        this.callbacks.onStateSnapshot?.(msg.snapshot);
        break;
      case 'TURN_TIMEOUT':
        this.callbacks.onTurnTimeout?.(msg);
        break;
      case 'CHAT_BROADCAST':
        this.callbacks.onChat?.(msg);
        break;
      case 'EMOTE_BROADCAST':
        this.callbacks.onEmote?.(msg);
        break;
      case 'ERROR':
        this.callbacks.onError?.(msg.message);
        break;
    }
  }
}
