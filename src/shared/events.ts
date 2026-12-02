// Strongly-typed Event Bus contract for decoupled cross-module reactions.
// Pure TypeScript, zero DOM dependencies.

import type {
  CurrencyType,
  DirtyRect,
  ElementType,
  ElementalReactionType,
  EmoteId,
  TeamId,
  WeaponId,
} from './types';

export interface GameEventMap {
  PROJECTILE_FIRED: {
    projectileId: number;
    ownerId: string;
    weaponId: WeaponId;
    x: number;
    y: number;
    vx: number;
    vy: number;
    angleDeg: number;
    power: number;
    isUltimate: boolean;
  };
  PROJECTILE_IMPACT: {
    projectileId: number;
    ownerId: string;
    weaponId: WeaponId;
    element: ElementType;
    x: number;
    y: number;
    radius: number;
    hitMaterial: number;
    isUltimate: boolean;
    directHitUnitId?: string;
  };
  TERRAIN_CARVED: {
    x: number;
    y: number;
    radius: number;
    pixelsCarved: number;
    dirtyRect: DirtyRect;
    scorchRim: boolean;
  };
  ELEMENT_TRIGGERED: {
    reaction: ElementalReactionType;
    x: number;
    y: number;
    radius: number;
    sourceUnitId: string;
    affectedUnitIds: string[];
  };
  UNIT_DAMAGED: {
    unitId: string;
    attackerId?: string;
    amount: number;
    remainingHp: number;
    shieldAbsorbed: number;
    element: ElementType;
    isCrit: boolean;
    isHighAngle: boolean;
    x: number;
    y: number;
  };
  UNIT_MOVED: {
    unitId: string;
    x: number;
    y: number;
    facing: 1 | -1;
    slopeAngleRad: number;
  };
  UNIT_FELL: {
    unitId: string;
    attackerId?: string;
    x: number;
    y: number;
    reason: 'pitfall' | 'water' | 'lava' | 'fall_damage';
    damage: number;
    ko: boolean;
  };
  ULTIMATE_TRIGGERED: {
    unitId: string;
    unitName: string;
    team: TeamId;
    weaponId: WeaponId;
  };
  TURN_DELAYED: {
    unitId: string;
    addedDelay: number;
    totalDelay: number;
    reason: string;
  };
  TURN_STARTED: {
    turnNumber: number;
    activeUnitId: string;
    wind: number;
    suddenDeath: boolean;
  };
  WIND_CHANGED: {
    previousWind: number;
    wind: number;
  };
  BOSS_PHASE_CHANGED: {
    bossId: string;
    phase: 2;
    hp: number;
  };
  SUDDEN_DEATH_STARTED: {
    turnNumber: number;
    waterY: number;
  };
  EMOTE_SENT: {
    unitId: string;
    emoteId: EmoteId;
  };
  MATCH_ENDED: {
    winnerTeam: TeamId | 'draw';
    turns: number;
    bossDefeated: boolean;
    pitfallKills: number;
  };
  COSMETIC_PURCHASED: {
    itemId: string;
    currency: CurrencyType;
    price: number;
  };
  QUEST_COMPLETED: {
    questId: string;
    title: string;
    rewardGold: number;
    rewardXp: number;
  };
}

export type GameEventType = keyof GameEventMap;
export type GameEventListener<K extends GameEventType> = (payload: GameEventMap[K]) => void;

export class TypedEventBus {
  private listeners = new Map<GameEventType, Set<(payload: unknown) => void>>();

  on<K extends GameEventType>(type: K, listener: GameEventListener<K>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    const fn = listener as (payload: unknown) => void;
    set.add(fn);
    return () => {
      set?.delete(fn);
    };
  }

  emit<K extends GameEventType>(type: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) {
      listener(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
