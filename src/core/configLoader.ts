// Pure data-driven config loader using static JSON imports.
// Works identically in Node.js (server/tests/sims) and Vite browser bundle with zero DOM/fs deps.

import physicsJson from '../../config/physics.json';
import mapsJson from '../../config/maps.json';
import weaponsJson from '../../config/weapons.json';
import itemsJson from '../../config/items.json';
import bossesJson from '../../config/bosses.json';
import aiJson from '../../config/ai.json';

import type {
  AIArchetype,
  AIDifficulty,
  ComboModifierConfig,
  ComboModifierId,
  ItemConfig,
  ItemId,
  MapConfig,
  MapId,
  WeaponConfig,
  WeaponId,
} from '@shared/types';

export interface PhysicsConfig {
  fixedDt: number;
  gravity: number;
  windAccelScale: number;
  airDrag: number;
  powerToSpeedScale: number;
  unitGravity: number;
  unitMaxClimbPx: number;
  unitRadius: number;
  unitHeight: number;
  fallDamageThresholdPx: number;
  fallDamagePerPx: number;
  highAngleThresholdDeg: number;
  highAngleDamageBonus: number;
  oilFireBonusDamage: number;
  oilFireRadius: number;
  waterLightningBonusDamage: number;
  waterLightningRadius: number;
  iceFreezeTurns: number;
  iceBonusDamage: number;
  burningDamagePerTurn: number;
  shockedDelayPenalty: number;
  ultimateDamageMultiplier: number;
  ultimateCarveMultiplier: number;
  suddenDeathTurn: number;
  suddenDeathWaterRisePerTurn: number;
  suddenDeathDamageMultiplier: number;
  maxProjectileTicks: number;
}

export interface BossTemplateConfig {
  id: string;
  name: string;
  title: string;
  maxHp: number;
  phase2HpRatio: number;
  armorPlates: Array<{ id: string; offsetX: number; offsetY: number; maxHp: number }>;
  coreWeakspotBonus: number;
  minionTemplate: { name: string; maxHp: number; weaponId: WeaponId };
  phase1Cycle: Array<'meteor_barrage' | 'wind_storm' | 'minion_summon' | 'laser_sweep'>;
  phase2Cycle: Array<'meteor_barrage' | 'wind_storm' | 'minion_summon' | 'laser_sweep'>;
}

export interface AIDifficultyProfile {
  angleJitterDeg: number;
  powerJitter: number;
  solverSamples: number;
  usesItems: boolean;
  usesCombos: boolean;
  huntsPitfalls: boolean;
  usesReactions: boolean;
}

export interface AIArchetypeProfile {
  name: string;
  preferHighAngle: boolean;
  pitfallWeight: number;
  reactionWeight: number;
  comboAggression: number;
  healThreshold: number;
  escapeThinGroundPx: number;
}

export interface AIConfig {
  difficulties: Record<AIDifficulty, AIDifficultyProfile>;
  archetypes: Record<AIArchetype, AIArchetypeProfile>;
}

const PHYSICS: PhysicsConfig = physicsJson as PhysicsConfig;
const MAPS: MapConfig[] = mapsJson.maps as MapConfig[];
const MAPS_BY_ID = new Map<MapId, MapConfig>(MAPS.map((m) => [m.id, m]));

const WEAPONS: WeaponConfig[] = weaponsJson.weapons as WeaponConfig[];
const WEAPONS_BY_ID = new Map<WeaponId, WeaponConfig>(WEAPONS.map((w) => [w.id, w]));

const ITEMS: ItemConfig[] = itemsJson.items as ItemConfig[];
const ITEMS_BY_ID = new Map<ItemId, ItemConfig>(ITEMS.map((i) => [i.id, i]));

const COMBO_MODIFIERS: ComboModifierConfig[] = itemsJson.comboModifiers as ComboModifierConfig[];
const COMBO_BY_ID = new Map<ComboModifierId, ComboModifierConfig>(
  COMBO_MODIFIERS.map((c) => [c.id, c]),
);

const BOSSES: BossTemplateConfig[] = bossesJson.bosses as BossTemplateConfig[];
const AI_CFG: AIConfig = aiJson as AIConfig;

export function getPhysicsConfig(): PhysicsConfig {
  return PHYSICS;
}

export function getAllMaps(): readonly MapConfig[] {
  return MAPS;
}

export function getMapConfig(id: MapId): MapConfig {
  const m = MAPS_BY_ID.get(id);
  if (!m) throw new Error(`Unknown mapId: ${id}`);
  return m;
}

export function getAllWeapons(): readonly WeaponConfig[] {
  return WEAPONS;
}

export function getWeaponConfig(id: WeaponId): WeaponConfig {
  const w = WEAPONS_BY_ID.get(id);
  if (!w) throw new Error(`Unknown weaponId: ${id}`);
  return w;
}

export function getAllItems(): readonly ItemConfig[] {
  return ITEMS;
}

export function getItemConfig(id: ItemId): ItemConfig {
  const item = ITEMS_BY_ID.get(id);
  if (!item) throw new Error(`Unknown itemId: ${id}`);
  return item;
}

export function getAllComboModifiers(): readonly ComboModifierConfig[] {
  return COMBO_MODIFIERS;
}

export function getComboModifierConfig(id: ComboModifierId): ComboModifierConfig {
  const mod = COMBO_BY_ID.get(id);
  if (!mod) throw new Error(`Unknown comboModifierId: ${id}`);
  return mod;
}

export function getDefaultBossConfig(): BossTemplateConfig {
  return BOSSES[0]!;
}

export function getAIConfig(): AIConfig {
  return AI_CFG;
}
