// Frozen shared domain contracts for Fortress Battle.
// ZERO DOM, Canvas, React, or WebAudio imports allowed.

import type { TerrainMaterialCode } from './constants';

export type TeamId = 'alpha' | 'bravo';

export type WeaponId =
  | 'mortar'
  | 'longbow'
  | 'war_sling'
  | 'scatter_cannon'
  | 'throwing_knives'
  | 'oil_canister'
  | 'ricochet_disc'
  | 'flintlock_musket'
  | 'bunker_buster'
  | 'freeze_ray'
  | 'boomerang'
  | 'blunderbuss'
  | 'cluster_bomb'
  | 'tesla_coil'
  | 'air_strike'
  | 'gravity_well'
  | 'gravity_mortar';

export type WeaponClass = 'bow' | 'sling' | 'blade' | 'musket' | 'siege' | 'arcane';

export type WeaponAnimFamily =
  | 'bow'
  | 'sling'
  | 'thrown'
  | 'musket'
  | 'siege_engine'
  | 'arcane_staff';

export type ItemId =
  | 'paper_plane'
  | 'shield'
  | 'heal'
  | 'wind_reversal'
  | 'digging_charge'
  | 'power_boost';

export type ComboModifierId = 'damage_50' | 'triple_shot' | 'double_turn';

export type ElementType = 'physical' | 'fire' | 'ice' | 'lightning' | 'oil' | 'gravity';

export type ElementalReactionType = 'OIL_FIRE' | 'WATER_LIGHTNING' | 'ICE_FREEZE';

export type StatusEffectType = 'burning' | 'frozen' | 'shocked' | 'shielded' | 'oiled';

export type MapId =
  | 'floating_islands'
  | 'twin_towers'
  | 'destructible_cavern'
  | 'narrow_bridge'
  | 'multi_tier_fortress'
  | 'emerald_valley'
  | 'frostpeak_glacier'
  | 'sunken_colosseum'
  | 'obsidian_crater'
  | 'bramble_hollow'
  | 'whispering_mire'
  | 'shadow_spire'
  | 'sovereign_citadel'
  | 'north_pole_citadel';

export type StoryMonsterId =
  | 'goblin_sapper'
  | 'orc_mortar'
  | 'swamp_troll'
  | 'skeleton_archer'
  | 'ironwood_golem'
  | 'pyro_imp'
  | 'storm_gargoyle'
  | 'frost_yeti'
  | 'ember_wyrm'
  | 'shadow_knight'
  | 'shadow_lich'
  | 'crimson_sovereign';

export type StorySoundId =
  | 'horn_war_rally'
  | 'sfx_glacial_crack'
  | 'sfx_thunder_cannon'
  | 'sfx_arcane_chime'
  | 'sfx_dragon_roar'
  | 'fanfare_valkyrie_choir'
  | 'fanfare_sovereign_coronation';

export type AIDifficulty = 'easy' | 'medium' | 'hard';
export type AIArchetype = 'sniper' | 'demolitionist' | 'tactician';

export type MatchMode = 'skirmish_1v1' | 'skirmish_2v2' | 'boss_raid' | 'multiplayer_pvp' | 'story';

export type EmoteId =
  | 'gg'
  | 'boom'
  | 'sweat'
  | 'taunt'
  | 'crown'
  | 'freeze'
  | 'bullseye'
  | 'tavern'
  | 'jester';

export interface Vec2 {
  x: number;
  y: number;
}

export interface DirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StatusEffect {
  type: StatusEffectType;
  turnsRemaining: number;
  magnitude: number;
  sourceUnitId?: string;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  description: string;
  rank?: 1 | 2 | 3 | 4;
  weaponClass?: WeaponClass;
  animFamily?: WeaponAnimFamily;
  unlockGold?: number;
  element: ElementType;
  baseDamage: number;
  blastRadius: number;
  carveRadius: number;
  speedMultiplier: number;
  windFactor: number;
  gravityFactor: number;
  projectileCount: number;
  spreadDeg: number;
  minAngleDeg: number;
  maxAngleDeg: number;
  turnDelay: number;
  apCost: number;
  bounces: number;
  burrowTicks: number;
  splitAtApex: boolean;
  clusterCount: number;
  boomerangAccel: number;
  airStrikeMissiles: number;
  gravityPullRadius: number;
  gravityPullStrength: number;
  appliesStatus?: StatusEffectType;
  paintsMaterial?: TerrainMaterialCode;
  piercesStone: boolean;
  color: string;
  trailColor: string;
}

export interface ItemConfig {
  id: ItemId;
  name: string;
  description: string;
  apCost: number;
  turnDelay: number;
  usesPerMatch: number;
  icon: string;
}

export interface ComboModifierConfig {
  id: ComboModifierId;
  name: string;
  apCost: number;
  turnDelay: number;
  damageMultiplier: number;
  extraShots: number;
  grantsExtraTurn: boolean;
}

export interface BossArmorPlate {
  id: string;
  offsetX: number;
  offsetY: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
}

export interface BossTelegraph {
  kind: 'meteor_barrage' | 'wind_storm' | 'minion_summon' | 'laser_sweep';
  targetX: number;
  targetY: number;
  radius: number;
  triggersOnTurn: number;
}

export interface UnitState {
  id: string;
  name: string;
  team: TeamId;
  isAI: boolean;
  isBoss: boolean;
  isMinion: boolean;
  aiDifficulty?: AIDifficulty;
  aiArchetype?: AIArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  slopeAngleRad: number;
  grounded: boolean;
  airborneTime: number;
  fallStartY: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  ap: number;
  maxAp: number;
  rage: number;
  maxRage: number;
  turnDelay: number;
  alive: boolean;
  koReason?: 'damage' | 'pitfall' | 'hazard' | 'burn';
  weaponId: WeaponId;
  aimAngleDeg: number; // local elevation relative to facing & slope
  lastPower: number | null;
  lastAngleDeg: number | null;
  activeModifiers: ComboModifierId[];
  powerBoostActive: boolean;
  diggingChargeActive: boolean;
  ultimateArmed: boolean;
  teleportArmed: boolean;
  itemUses: Record<ItemId, number>;
  statuses: StatusEffect[];
  // Boss-only fields
  bossPhase?: 1 | 2;
  armorPlates?: BossArmorPlate[];
  telegraph?: BossTelegraph | null;
  // Story-mode custom monster visual identity & PvE tuning (NEVER changes PvP balance)
  monsterId?: StoryMonsterId;
  monsterScale?: number;
  storyDamageScale?: number;
  storyCarveScale?: number;
  // Purely cosmetic metadata (NEVER read by src/core/ physics or damage!)
  cosmetics: CosmeticLoadout;
}

export interface ProjectileState {
  id: number;
  ownerId: string;
  team: TeamId;
  weaponId: WeaponId;
  element: ElementType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageTicks: number;
  maxTicks: number;
  damageMultiplier: number;
  carveMultiplier: number;
  bouncesLeft: number;
  burrowTicksLeft: number;
  hasSplit: boolean;
  isSubmunition: boolean;
  isUltimate: boolean;
  isTeleport: boolean;
  isAirStrikeBeacon: boolean;
  boomerangSign: 1 | -1;
  active: boolean;
}

export interface TurnStats {
  damageDealt: Record<string, number>;
  kills: Record<string, number>;
  pitfallKills: Record<string, number>;
  elementalReactions: Record<string, number>;
  highAngleHits: Record<string, number>;
  shotsFired: Record<string, number>;
  shotsHit: Record<string, number>;
  bossDefeated: boolean;
}

export type TurnPhase = 'aiming' | 'resolving' | 'turn_transition' | 'match_over';

export interface EngineState {
  seed: number;
  rngState: number;
  tick: number;
  turnNumber: number;
  mode: MatchMode;
  mapId: MapId;
  phase: TurnPhase;
  activeUnitId: string;
  turnTimerSec: number;
  turnTimerEnabled?: boolean;
  wind: number; // -10 .. +10
  windScale?: number; // Experience/stage wind multiplier (0.14 .. 1.40, default 1)
  suddenDeath: boolean;
  suddenDeathWaterY: number;
  nextProjectileId: number;
  units: UnitState[];
  projectiles: ProjectileState[];
  winnerTeam: TeamId | 'draw' | null;
  stats: TurnStats;
  pendingShots: PendingShot[];
}

export interface PendingShot {
  executeAtTick: number;
  ownerId: string;
  weaponId: WeaponId;
  worldAngleRad: number;
  power: number;
  damageMultiplier: number;
  carveMultiplier: number;
  isUltimate: boolean;
  isTeleport: boolean;
}

// ============================================================================
// DETERMINISTIC GAME COMMANDS (identical for Humans, AI, and WebSocket Server)
// ============================================================================

export type GameCommand =
  | { type: 'MOVE'; unitId: string; direction: -1 | 1; steps: number }
  | { type: 'AIM'; unitId: string; angleDeg: number }
  | { type: 'SELECT_WEAPON'; unitId: string; weaponId: WeaponId }
  | { type: 'TOGGLE_MODIFIER'; unitId: string; modifierId: ComboModifierId }
  | { type: 'USE_ITEM'; unitId: string; itemId: ItemId }
  | { type: 'ARM_ULTIMATE'; unitId: string; armed: boolean }
  | { type: 'FIRE'; unitId: string; angleDeg: number; power: number }
  | { type: 'SKIP_TURN'; unitId: string }
  | { type: 'EMOTE'; unitId: string; emoteId: EmoteId };

export interface CommandResult {
  accepted: boolean;
  reason?: string;
  stateHash: string;
}

// Read-only view passed to AI (Zero cheating: no RNG state, no future wind!)
export interface AIWorldSnapshot {
  tick: number;
  turnNumber: number;
  mode?: MatchMode;
  mapId: MapId;
  wind: number;
  suddenDeath: boolean;
  suddenDeathWaterY: number;
  terrainWidth: number;
  terrainHeight: number;
  terrainData: Uint8Array;
  activeUnit: Readonly<UnitState>;
  units: ReadonlyArray<Readonly<UnitState>>;
}

// ============================================================================
// ASSETS, COSMETICS, ECONOMY & MONETIZATION CONTRACTS (ZERO-P2W)
// ============================================================================

export type CosmeticCategory =
  | 'character_skin'
  | 'weapon_skin'
  | 'trail'
  | 'explosion'
  | 'emote'
  | 'kill_banner'
  | 'courtyard_theme'
  | 'companion_relic';

export type RarityTier = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type CurrencyType = 'gold' | 'gems';

export type HeroSkinTheme =
  | 'recruit'
  | 'cyber_vanguard'
  | 'volcanic_raider'
  | 'frost_knight'
  | 'yeoman_archer'
  | 'shieldmaiden'
  | 'court_magician'
  | 'pyro_sorceress'
  | 'valkyrie_captain'
  | 'highland_maiden'
  | 'shadow_rogue'
  | 'musketeer'
  | 'siege_engineer'
  | 'sovereign_queen'
  | 'santa_sovereign';

export interface CosmeticLoadout {
  characterSkinId: string;
  weaponSkinId: string;
  trailId: string;
  explosionId: string;
  emoteIds: EmoteId[];
  killBannerId: string;
  courtyardThemeId?: string;
  companionId?: string;
}

export interface StoreItem {
  id: string;
  name: string;
  description: string;
  category: CosmeticCategory;
  rarity: RarityTier;
  currency: CurrencyType;
  price: number;
  assetId: string;
  featured?: boolean;
  /** Strictly cosmetic metadata — zero gameplay stat fields permitted! */
  previewColor: string;
  skinTheme?: HeroSkinTheme;
  archetypeTag?: string;
}

export interface GemBundle {
  id: string;
  name: string;
  gems: number;
  bonusGems: number;
  priceUsd: number;
  badge?: string;
  /** Apple App Store Connect SKU identifier (StoreKit 2). */
  appleProductId?: string;
  /** Google Play Console In-App Product SKU identifier (Play Billing Library). */
  googlePlayProductId?: string;
  /** Store classification required by Apple Guideline 3.1.1 & Google Play Billing. */
  productType?: 'consumable' | 'non_consumable';
  /** Highlighted low-friction introductory pack. */
  oneTimeOffer?: boolean;
}

export interface BattlePassReward {
  tier: number;
  xpRequired: number;
  freeReward: { kind: 'gold' | 'gems' | 'cosmetic'; amount?: number; itemId?: string; label: string };
  premiumReward: { kind: 'gold' | 'gems' | 'cosmetic'; amount?: number; itemId?: string; label: string };
}

export interface QuestDefinition {
  id: string;
  cadence: 'daily' | 'weekly';
  title: string;
  description: string;
  metric: 'matches_won' | 'pitfall_kills' | 'elemental_reactions' | 'high_angle_shots' | 'boss_defeats' | 'damage_dealt';
  target: number;
  rewardGold: number;
  rewardXp: number;
}

export interface QuestProgress {
  questId: string;
  current: number;
  completed: boolean;
  claimed: boolean;
}

export interface LedgerTransaction {
  id: string;
  timestamp: number;
  itemId: string;
  currency: CurrencyType;
  delta: number;
  idempotencyKey: string;
  reason: string;
}

export interface AssetManifestEntry {
  id: string;
  path: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  category: 'character' | 'weapon' | 'projectile' | 'map' | 'boss' | 'ui' | 'emote' | 'vfx';
}

export interface AssetManifest {
  version: string;
  generatedAt: string;
  assets: AssetManifestEntry[];
}

export interface MapConfig {
  id: MapId;
  name: string;
  theme: 'sky' | 'citadel' | 'cavern' | 'canyon' | 'fortress';
  description: string;
  ambientKind: 'leaves' | 'snow' | 'embers' | 'dust' | 'sparks';
  hazardType: 'water' | 'lava' | 'void';
  windBias: number;
  spawnPoints: { alpha: Vec2[]; bravo: Vec2[]; boss?: Vec2 };
  palette: {
    skyTop: string;
    skyBottom: string;
    soilTop: string;
    soilDeep: string;
    stoneLight: string;
    stoneDark: string;
    bedrock: string;
  };
}

export const DEFAULT_COSMETIC_LOADOUT: CosmeticLoadout = {
  characterSkinId: 'skin_recruit',
  weaponSkinId: 'wskin_standard',
  trailId: 'trail_standard',
  explosionId: 'exp_standard',
  emoteIds: ['gg', 'boom', 'sweat', 'taunt', 'crown', 'freeze'],
  killBannerId: 'banner_standard',
  courtyardThemeId: 'scene_sunlit_courtyard',
  companionId: 'pet_none',
};
