// Frozen WebSocket client-server protocol for server-authoritative 1v1 / 2v2 multiplayer.

import type {
  CosmeticLoadout,
  EmoteId,
  EngineState,
  GameCommand,
  MapId,
  TeamId,
  WeaponId,
} from './types';

export interface RoomPlayerInfo {
  playerId: string;
  name: string;
  team: TeamId;
  ready: boolean;
  connected: boolean;
  weaponId: WeaponId;
  cosmetics: CosmeticLoadout;
}

export interface RoomInfo {
  roomCode: string;
  hostId: string;
  mode: '1v1' | '2v2';
  mapId: MapId;
  started: boolean;
  players: RoomPlayerInfo[];
}

export interface SerializedSnapshot {
  state: EngineState;
  terrainRle: number[]; // compact run-length encoding [material, count, ...]
  terrainWidth: number;
  terrainHeight: number;
  stateHash: string;
}

export type ClientMessage =
  | { type: 'HELLO'; playerId?: string; ticket?: string; name: string; cosmetics?: CosmeticLoadout }
  | { type: 'CREATE_ROOM'; mode: '1v1' | '2v2'; mapId: MapId; weaponId: WeaponId }
  | { type: 'JOIN_ROOM'; roomCode: string; weaponId?: WeaponId }
  | { type: 'LEAVE_ROOM' }
  | { type: 'SET_TEAM'; team: TeamId }
  | { type: 'SET_WEAPON'; weaponId: WeaponId }
  | { type: 'SET_MAP'; mapId: MapId }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'START_MATCH' }
  | { type: 'GAME_COMMAND'; turnId: number; command: GameCommand }
  | { type: 'REQUEST_SNAPSHOT'; reason: 'reconnect' | 'hash_mismatch' }
  | { type: 'CHAT'; text: string }
  | { type: 'EMOTE'; emoteId: EmoteId };

export type ServerMessage =
  | { type: 'WELCOME'; playerId: string }
  | { type: 'ROOM_STATE'; room: RoomInfo }
  | { type: 'MATCH_STARTED'; seed: number; mapId: MapId; room: RoomInfo; snapshot: SerializedSnapshot }
  | { type: 'COMMAND_ACCEPTED'; turnId: number; command: GameCommand; expectedStateHash: string; serverTick: number }
  | { type: 'COMMAND_REJECTED'; reason: string }
  | { type: 'STATE_SNAPSHOT'; snapshot: SerializedSnapshot }
  | { type: 'TURN_TIMEOUT'; turnNumber: number; unitId: string; expectedStateHash: string }
  | { type: 'CHAT_BROADCAST'; playerId: string; name: string; text: string; timestamp: number }
  | { type: 'EMOTE_BROADCAST'; playerId: string; name: string; emoteId: EmoteId; timestamp: number }
  | { type: 'ERROR'; message: string };
