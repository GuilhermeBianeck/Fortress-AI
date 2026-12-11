// Single-Player Story Campaign: "Road to the Sovereign Citadel"
// 20 handcrafted quests across 4 Acts teaching players from fundamentals to Pro Grandmaster.
// Zero DOM imports — pure TypeScript domain data usable in Browser, Node, and Vitest.

import type {
  AIArchetype,
  AIDifficulty,
  ElementType,
  ItemId,
  MapId,
  StoryMonsterId,
  StorySoundId,
  WeaponId,
} from '@shared/types';

export type StoryActId = 1 | 2 | 3 | 4;

export interface StoryActDef {
  id: StoryActId;
  roman: 'I' | 'II' | 'III' | 'IV';
  title: string;
  subtitle: string;
  accentHex: string;
  stageRange: [number, number];
}

export interface StoryMonsterProfile {
  id: StoryMonsterId;
  name: string;
  title: string;
  lore: string;
  element: ElementType;
  defaultScale: number;
  isBoss: boolean;
  taunt: string;
  accentHex: string;
}

export type StoryPerkId =
  | 'wind_sight'
  | 'double_gold'
  | 'xp_scroll'
  | 'royal_aegis'
  | 'swift_reload'
  | 'alchemist_supply'
  | 'siege_precision'
  | 'sovereign_aura';

export interface StoryPerkDef {
  id: StoryPerkId;
  name: string;
  shortLabel: string;
  description: string;
  durationMinutes: number;
  accentHex: string;
  effects: {
    extendedAimSight?: boolean;
    goldMultiplier?: number;
    xpMultiplier?: number;
    openingShieldHp?: number;
    bonusMaxAp?: number;
    extraItemUses?: Partial<Record<ItemId, number>>;
  };
}

export interface StorySoundDef {
  id: StorySoundId;
  name: string;
  category: 'cannon_sfx' | 'war_horn' | 'impact_sfx' | 'victory_fanfare' | 'ultimate_roar';
  description: string;
  unlockedAtStage: number;
  accentHex: string;
}

export type StoryObjectiveType =
  | 'damage_dealt'
  | 'accuracy_pct'
  | 'use_item'
  | 'use_modifier'
  | 'use_item_or_pitfall'
  | 'use_item_or_modifier'
  | 'elemental_reaction'
  | 'high_angle_hit'
  | 'high_angle_or_reaction'
  | 'pitfall_or_high_angle'
  | 'win_within_turns'
  | 'hp_remaining_pct'
  | 'boss_slayer';

export interface StoryProObjective {
  type: StoryObjectiveType;
  target: number;
  label: string;
}

export interface StoryEnemySpec {
  monsterId: StoryMonsterId;
  name?: string;
  hp: number;
  weaponId: WeaponId;
  aiDifficulty: AIDifficulty;
  aiArchetype: AIArchetype;
  scale?: number;
}

export interface StoryAllySpec {
  name: string;
  hp: number;
  weaponId: WeaponId;
  aiDifficulty: AIDifficulty;
  aiArchetype: AIArchetype;
  characterSkinId: string;
  weaponSkinId: string;
  trailId: string;
  explosionId: string;
  companionId?: string;
}

export interface StoryRewardSpec {
  gold: number;
  xp: number;
  perkId: StoryPerkId;
  cosmeticItemId?: string;
  supplyGrant?: { itemId: ItemId; count: number; label: string };
  soundId?: StorySoundId;
}

export interface StoryStageDef {
  stage: number; // 1..20
  id: string; // 'story_01'..'story_20'
  act: StoryActId;
  title: string;
  subtitle: string;
  mapId: MapId;
  isBossStage: boolean;
  includeBossRaidUnit?: boolean;
  /** Percentage position (0..100) directly along the cobblestone road on story-world-map.webp */
  mapX: number;
  mapY: number;
  /** Optional stage wind scale (e.g. 0.25 gentle training breeze, 1.35 gale challenge) */
  windScale: number;
  playerHp: number;
  recommendedWeaponId: WeaponId;
  recommendedWeaponName: string;
  enemies: StoryEnemySpec[];
  ally?: StoryAllySpec;
  skillBadge: string;
  briefing: string;
  proTips: [string, string];
  objective: StoryProObjective;
  twoStarTurnLimit: number;
  reward: StoryRewardSpec;
}

export const STORY_ACTS: readonly StoryActDef[] = [
  {
    id: 1,
    roman: 'I',
    title: "Recruit's Trial",
    subtitle: 'Aiming, Wind, Carving & Supplies',
    accentHex: '#4ade80',
    stageRange: [1, 5],
  },
  {
    id: 2,
    roman: 'II',
    title: 'Elemental Alchemy',
    subtitle: 'Oil+Fire, Frost, High-Angle 65°+',
    accentHex: '#38bdf8',
    stageRange: [6, 10],
  },
  {
    id: 3,
    roman: 'III',
    title: 'Siegecraft & Shadows',
    subtitle: 'Ricochets, Bunkers & Arcane Combos',
    accentHex: '#c084fc',
    stageRange: [11, 15],
  },
  {
    id: 4,
    roman: 'IV',
    title: 'Sovereign Citadel',
    subtitle: 'Grandmaster Gauntlet & Final Boss',
    accentHex: '#fbbf24',
    stageRange: [16, 20],
  },
] as const;

export const STORY_MONSTERS: Record<StoryMonsterId, StoryMonsterProfile> = {
  goblin_sapper: {
    id: 'goblin_sapper',
    name: 'Snaggletooth Sapper',
    title: 'Powder-Keg Scout',
    lore: 'Mischievous goblin demolitionist hauling oversized gunpowder barrels along the Bramble border.',
    element: 'fire',
    defaultScale: 0.96,
    isBoss: false,
    taunt: '"Hehehe! Watch your boots, shiny knight!"',
    accentHex: '#4ade80',
  },
  orc_mortar: {
    id: 'orc_mortar',
    name: 'Grimjaw Bombardier',
    title: 'Ironjaw Siege Grunt',
    lore: 'Brutish iron-plated orc artillerist who blasts bridge foundations with reckless heavy ordnance.',
    element: 'physical',
    defaultScale: 1.08,
    isBoss: false,
    taunt: '"GRIMJAW SMASH YOUR TINY CASTLE!"',
    accentHex: '#fb923c',
  },
  swamp_troll: {
    id: 'swamp_troll',
    name: 'Bogcrusher Troll',
    title: 'Mire Boulder Hurler',
    lore: 'Moss-covered river giant lurking beneath crumbling swamp viaducts, heaving rune-carved stones.',
    element: 'oil',
    defaultScale: 1.15,
    isBoss: false,
    taunt: '"Stay outta my bog... or eat moss-rock!"',
    accentHex: '#2dd4bf',
  },
  skeleton_archer: {
    id: 'skeleton_archer',
    name: 'Hollowbone Marksman',
    title: 'Cursed Longbow Sentinel',
    lore: 'Undead rampart sharpshooter whose spectral arrows slice cleanly across crosswinds.',
    element: 'physical',
    defaultScale: 1.02,
    isBoss: false,
    taunt: '"Bone and yew never miss in a stiff gale."',
    accentHex: '#94a3b8',
  },
  ironwood_golem: {
    id: 'ironwood_golem',
    name: 'Bramble Siege Golem',
    title: 'Act I Bastion Guardian',
    lore: 'Ancient treant-iron colossus awakened to guard the stone bridge into the outer kingdoms.',
    element: 'physical',
    defaultScale: 1.32,
    isBoss: true,
    taunt: '"ROOTS OF IRON. SHELLS OF OAK. NONE PASS!"',
    accentHex: '#f59e0b',
  },
  pyro_imp: {
    id: 'pyro_imp',
    name: 'Cinder Alchemist Imp',
    title: 'Pitch & Brimstone Trickster',
    lore: 'Cackling volcanic fiend juggling crude oil flasks and ember sparks to trigger chain explosions.',
    element: 'fire',
    defaultScale: 0.96,
    isBoss: false,
    taunt: '"Oil first, BOOM second! Ready to sizzle?"',
    accentHex: '#f97316',
  },
  storm_gargoyle: {
    id: 'storm_gargoyle',
    name: 'Stormwing Gargoyle',
    title: 'Lightning Spire Watcher',
    lore: 'Animate basalt sentinel perched high atop thunder-lit cliffs, channeling tempest coils.',
    element: 'lightning',
    defaultScale: 1.12,
    isBoss: false,
    taunt: '"The storm obeys stone wings. Kneel to thunder!"',
    accentHex: '#60a5fa',
  },
  frost_yeti: {
    id: 'frost_yeti',
    name: 'Frostpeak Glacial Yeti',
    title: 'Avalanche Stone-Thrower',
    lore: 'Colossal alpine beast that encases enemy bastions in slick permafrost to stall counterfire.',
    element: 'ice',
    defaultScale: 1.18,
    isBoss: false,
    taunt: '"RROOOAAR! Freeze in the mountain snow!"',
    accentHex: '#38bdf8',
  },
  ember_wyrm: {
    id: 'ember_wyrm',
    name: 'Ignis Magma Wyrm',
    title: 'Act II Caldera Sovereign',
    lore: 'Winged magma drake coiled around obsidian vents, raining molten shells across the crater.',
    element: 'fire',
    defaultScale: 1.36,
    isBoss: true,
    taunt: '"Your banners will burn to cinders in my caldera!"',
    accentHex: '#ef4444',
  },
  shadow_knight: {
    id: 'shadow_knight',
    name: 'Obsidian Dread Knight',
    title: 'Act III Spire Champion',
    lore: 'Oathbound dark paladin wielding siege-piercing runic ordnance behind impenetrable amethyst walls.',
    element: 'gravity',
    defaultScale: 1.24,
    isBoss: true,
    taunt: '"No wall shields you from obsidian steel."',
    accentHex: '#a855f7',
  },
  shadow_lich: {
    id: 'shadow_lich',
    name: 'Malakor Shadow Lich',
    title: 'Arcane Void Conjurer',
    lore: 'Master of violet gravity wells and astral bombardments atop the Shadow Spire canyon.',
    element: 'gravity',
    defaultScale: 1.12,
    isBoss: false,
    taunt: '"Gravity bends to my grimoire—witness the void!"',
    accentHex: '#c084fc',
  },
  crimson_sovereign: {
    id: 'crimson_sovereign',
    name: 'The Crimson Sovereign',
    title: 'Emperor of the Citadel',
    lore: 'Supreme ruler of the Sovereign Citadel above the clouds, master of every artillery discipline.',
    element: 'fire',
    defaultScale: 1.42,
    isBoss: true,
    taunt: '"You climbed twenty trials to reach my throne. Show me mastery!"',
    accentHex: '#facc15',
  },
};

export const STORY_PERKS: Record<StoryPerkId, StoryPerkDef> = {
  wind_sight: {
    id: 'wind_sight',
    name: "Ranger's Wind Sight",
    shortLabel: 'Extended Aim Arc',
    description: 'Extends your live ballistic sightline in Story & Skirmish PvE to read wind curvature easily.',
    durationMinutes: 120,
    accentHex: '#4ade80',
    effects: { extendedAimSight: true },
  },
  double_gold: {
    id: 'double_gold',
    name: 'Royal Treasury Charter',
    shortLabel: '2× PvE Gold',
    description: 'Doubles Gold earned from Story Campaign & local Skirmish victories for 3 hours.',
    durationMinutes: 180,
    accentHex: '#facc15',
    effects: { goldMultiplier: 2 },
  },
  xp_scroll: {
    id: 'xp_scroll',
    name: "Scholar's Battle Scroll",
    shortLabel: '+50% PvE BP XP',
    description: 'Boosts Battle Pass XP earned in Story & local Skirmish matches by +50% for 4 hours.',
    durationMinutes: 240,
    accentHex: '#38bdf8',
    effects: { xpMultiplier: 1.5 },
  },
  royal_aegis: {
    id: 'royal_aegis',
    name: 'Templar Aegis Ward',
    shortLabel: '+200 Shield HP',
    description: 'Begin every Story & Skirmish battle protected by a +200 gilded Shield barrier.',
    durationMinutes: 180,
    accentHex: '#60a5fa',
    effects: { openingShieldHp: 200 },
  },
  swift_reload: {
    id: 'swift_reload',
    name: "Artificer's Swift Reload",
    shortLabel: '+25 Max AP',
    description: 'Increases your Max AP to 125 in Story & Skirmish so you can chain items + Combo Modifiers.',
    durationMinutes: 240,
    accentHex: '#fb923c',
    effects: { bonusMaxAp: 25 },
  },
  alchemist_supply: {
    id: 'alchemist_supply',
    name: "Alchemist's Satchel",
    shortLabel: '+1 Tactical Supplies',
    description: 'Adds +1 extra match charge to Elixir Heal, Kite Shield, and Powder Keg in Story & Skirmish.',
    durationMinutes: 360,
    accentHex: '#2dd4bf',
    effects: { extraItemUses: { heal: 1, shield: 1, digging_charge: 1 } },
  },
  siege_precision: {
    id: 'siege_precision',
    name: 'Grandmaster Rangefinder',
    shortLabel: 'Aim Sight + 150 Shield',
    description: 'Combines Extended Wind Sightline with +150 opening Shield HP across Story & Skirmish.',
    durationMinutes: 240,
    accentHex: '#c084fc',
    effects: { extendedAimSight: true, openingShieldHp: 150 },
  },
  sovereign_aura: {
    id: 'sovereign_aura',
    name: "Sovereign's Golden Aura",
    shortLabel: '24h Citadel Mastery',
    description: '24-hour Grandmaster blessing: Extended Aim Sight, +250 Shield, +25 AP, +1 Supplies, 2× Gold & +50% XP in PvE!',
    durationMinutes: 1440,
    accentHex: '#fde047',
    effects: {
      extendedAimSight: true,
      openingShieldHp: 250,
      bonusMaxAp: 25,
      goldMultiplier: 2,
      xpMultiplier: 1.5,
      extraItemUses: { heal: 1, shield: 1, power_boost: 1, wind_reversal: 1 },
    },
  },
};

export const STORY_SOUNDS: Record<StorySoundId, StorySoundDef> = {
  horn_war_rally: {
    id: 'horn_war_rally',
    name: 'War Horn of Bramble',
    category: 'war_horn',
    description: 'Deep medieval brass horn resonance layered onto every turn start.',
    unlockedAtStage: 3,
    accentHex: '#4ade80',
  },
  sfx_glacial_crack: {
    id: 'sfx_glacial_crack',
    name: 'Glacial Shatter Resonance',
    category: 'impact_sfx',
    description: 'Crystalline alpine frost-shatter overtone echoing on direct shell impacts.',
    unlockedAtStage: 8,
    accentHex: '#38bdf8',
  },
  sfx_thunder_cannon: {
    id: 'sfx_thunder_cannon',
    name: 'Stormspire Thunder Volley',
    category: 'cannon_sfx',
    description: 'Crackling storm-coil thunderclap layered over every artillery launch.',
    unlockedAtStage: 11,
    accentHex: '#60a5fa',
  },
  sfx_arcane_chime: {
    id: 'sfx_arcane_chime',
    name: 'Starweaver Arcane Chime',
    category: 'cannon_sfx',
    description: 'Shimmering twilight crystal chord resonating whenever you fire.',
    unlockedAtStage: 14,
    accentHex: '#c084fc',
  },
  sfx_dragon_roar: {
    id: 'sfx_dragon_roar',
    name: 'Magma Wyrm Ultimate Roar',
    category: 'ultimate_roar',
    description: 'Earth-shaking draconic war-roar unleashing whenever you trigger an Ultimate.',
    unlockedAtStage: 15,
    accentHex: '#f97316',
  },
  fanfare_valkyrie_choir: {
    id: 'fanfare_valkyrie_choir',
    name: 'Valkyrie Triumph Choir',
    category: 'victory_fanfare',
    description: 'Radiant golden cathedral chord & trumpet flourish celebrating match victories.',
    unlockedAtStage: 18,
    accentHex: '#fbbf24',
  },
  fanfare_sovereign_coronation: {
    id: 'fanfare_sovereign_coronation',
    name: 'Sovereign Citadel Coronation',
    category: 'victory_fanfare',
    description: 'Imperial brass & royal chime symphony awarded to conquerors of the Citadel.',
    unlockedAtStage: 20,
    accentHex: '#fde047',
  },
};

export const STORY_SOUND_LIST: readonly StorySoundDef[] = Object.values(STORY_SOUNDS);

export const STORY_QUESTS: readonly StoryStageDef[] = [
  // ===========================================================================
  // ACT I — RECRUIT'S TRIAL (Stages 1..5)
  // ===========================================================================
  {
    stage: 1,
    id: 'story_01',
    act: 1,
    title: 'First Volley',
    subtitle: 'Bramble Training Fort',
    mapId: 'bramble_hollow',
    isBossStage: false,
    mapX: 13,
    mapY: 82,
    windScale: 0.15,
    playerHp: 1350,
    recommendedWeaponId: 'mortar',
    recommendedWeaponName: 'Siege Catapult',
    enemies: [
      {
        monsterId: 'goblin_sapper',
        hp: 400,
        weaponId: 'war_sling',
        aiDifficulty: 'easy',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Aim & Power Basics',
    briefing:
      'Welcome to Bramble Hollow, Commander! Drag directly from your King (or hold SPACE / FIRE) to launch a clean arc into the Goblin Sapper perched across the timber palisade.',
    proTips: [
      'Watch the golden previous-shot tick on the power bar to micro-adjust your follow-up volley.',
      'Drag anywhere near your Hero for instant touch/mouse trajectory aiming — release to fire!',
    ],
    objective: {
      type: 'damage_dealt',
      target: 250,
      label: 'Deal 250+ artillery damage to Snaggletooth',
    },
    twoStarTurnLimit: 8,
    reward: {
      gold: 130,
      xp: 90,
      perkId: 'wind_sight',
      supplyGrant: { itemId: 'shield', count: 1, label: '+1 Kite Shield Supply' },
    },
  },
  {
    stage: 2,
    id: 'story_02',
    act: 1,
    title: 'Reading the Gale',
    subtitle: 'Emerald Valley Overlook',
    mapId: 'emerald_valley',
    isBossStage: false,
    mapX: 22,
    mapY: 85,
    windScale: 0.35,
    playerHp: 1350,
    recommendedWeaponId: 'longbow',
    recommendedWeaponName: 'English War Longbow',
    enemies: [
      {
        monsterId: 'orc_mortar',
        hp: 480,
        weaponId: 'mortar',
        aiDifficulty: 'easy',
        aiArchetype: 'demolitionist',
      },
    ],
    skillBadge: 'Wind Compensation',
    briefing:
      'Crosswinds sweep down Emerald Valley. Check the top Wind Compass before firing — tailwinds carry your arrow farther, while headwinds demand extra power or a flatter angle.',
    proTips: [
      'A lower angle (25°–38°) spends less air time in heavy wind, keeping shots laser-true.',
      'Use Longbow for crisp velocity and low turn delay so you act faster in the turn order.',
    ],
    objective: {
      type: 'accuracy_pct',
      target: 50,
      label: 'Finish with 50%+ shot accuracy',
    },
    twoStarTurnLimit: 8,
    reward: {
      gold: 150,
      xp: 100,
      perkId: 'double_gold',
      supplyGrant: { itemId: 'wind_reversal', count: 1, label: '+1 Horn of the Gale Supply' },
    },
  },
  {
    stage: 3,
    id: 'story_03',
    act: 1,
    title: 'Crater & Pitfall Tactics',
    subtitle: 'Timber Bridge Crossing',
    mapId: 'narrow_bridge',
    isBossStage: false,
    mapX: 31,
    mapY: 78,
    windScale: 0.48,
    playerHp: 1400,
    recommendedWeaponId: 'mortar',
    recommendedWeaponName: 'Siege Catapult',
    enemies: [
      {
        monsterId: 'goblin_sapper',
        hp: 340,
        weaponId: 'war_sling',
        aiDifficulty: 'easy',
        aiArchetype: 'tactician',
      },
      {
        monsterId: 'orc_mortar',
        hp: 380,
        weaponId: 'mortar',
        aiDifficulty: 'easy',
        aiArchetype: 'demolitionist',
      },
    ],
    skillBadge: 'Terrain Carving',
    briefing:
      'You do not always need to drain every point of HP! Carve straight through the narrow bridge beneath enemy feet — activating Sapper’s Powder Keg doubles your crater radius for instant Pitfall KOs.',
    proTips: [
      'Tap Sapper’s Powder Keg in your Tactical Dock before firing to blast colossal bridge holes.',
      'Even a partial crater tilts the enemy slope, ruining their firing envelope on the next turn.',
    ],
    objective: {
      type: 'use_item_or_pitfall',
      target: 1,
      label: 'Use Powder Keg OR score a Pitfall KO',
    },
    twoStarTurnLimit: 10,
    reward: {
      gold: 170,
      xp: 115,
      perkId: 'royal_aegis',
      soundId: 'horn_war_rally',
    },
  },
  {
    stage: 4,
    id: 'story_04',
    act: 1,
    title: 'Field Supplies & AP',
    subtitle: 'Bramble Watchtower',
    mapId: 'bramble_hollow',
    isBossStage: false,
    mapX: 37,
    mapY: 70,
    windScale: 0.58,
    playerHp: 1220,
    recommendedWeaponId: 'war_sling',
    recommendedWeaponName: "Shepherd's War Sling",
    enemies: [
      {
        monsterId: 'skeleton_archer',
        hp: 680,
        weaponId: 'longbow',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
    ],
    skillBadge: 'Tactical Items & AP',
    briefing:
      'Every turn grants 100 Action Points (AP). Spend AP wisely on Templar Kite Shield, Alchemist Elixir, or Dragonfire Pitch Oil before loosing your shot — items add slight turn delay but flip close duels.',
    proTips: [
      'Dragonfire Pitch Oil boosts your next shot’s damage by +50% for 40 AP — deadly with Sling!',
      'Keep an eye on the AP bar: reserve enough AP to fire after activating a supply item.',
    ],
    objective: {
      type: 'use_item',
      target: 1,
      label: 'Activate at least 1 Tactical Supply item',
    },
    twoStarTurnLimit: 8,
    reward: {
      gold: 190,
      xp: 130,
      perkId: 'alchemist_supply',
      cosmeticItemId: 'trail_torch_embers',
    },
  },
  {
    stage: 5,
    id: 'story_05',
    act: 1,
    title: 'Gatekeeper of Bramble',
    subtitle: 'Act I Boss — Bridge Bastion',
    mapId: 'multi_tier_fortress',
    isBossStage: true,
    mapX: 28,
    mapY: 63,
    windScale: 0.68,
    playerHp: 1480,
    recommendedWeaponId: 'flintlock_musket',
    recommendedWeaponName: 'Royal Flintlock Musket',
    enemies: [
      {
        monsterId: 'ironwood_golem',
        hp: 680,
        weaponId: 'mortar',
        aiDifficulty: 'easy',
        aiArchetype: 'demolitionist',
        scale: 1.34,
      },
      {
        monsterId: 'goblin_sapper',
        hp: 260,
        weaponId: 'scatter_cannon',
        aiDifficulty: 'easy',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Combo Modifiers (+50% / ×3)',
    briefing:
      'The ancient Bramble Siege Golem bars the outer bridge! Toggle a Combo Modifier (+50% DMG or Triple Shot) before firing to shatter its massive health pool in a single explosive turn.',
    proTips: [
      'Clear the Goblin Sapper first or nuke the Golem with +50% DMG + Dragonfire Pitch Oil.',
      'Combo Modifiers increase your Turn Delay slightly — pop a Shield if the Golem acts next.',
    ],
    objective: {
      type: 'use_modifier',
      target: 1,
      label: 'Toggle a Combo Modifier & topple the Golem',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 300,
      xp: 210,
      perkId: 'swift_reload',
      cosmeticItemId: 'emote_boom',
    },
  },

  // ===========================================================================
  // ACT II — ELEMENTAL ALCHEMY (Stages 6..10)
  // ===========================================================================
  {
    stage: 6,
    id: 'story_06',
    act: 2,
    title: 'Brimstone Alchemy',
    subtitle: 'Whispering Mire Outskirts',
    mapId: 'whispering_mire',
    isBossStage: false,
    mapX: 20,
    mapY: 56,
    windScale: 0.76,
    playerHp: 1320,
    recommendedWeaponId: 'oil_canister',
    recommendedWeaponName: 'Alchemist Pitch Jar',
    enemies: [
      {
        monsterId: 'pyro_imp',
        hp: 820,
        weaponId: 'mortar',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'OIL + FIRE Chain Blast',
    briefing:
      'Welcome to the Whispering Mire! Coat the Cinder Imp in volatile crude oil with the Alchemist Pitch Jar, then ignite it on your next volley (or switch to Siege Catapult) for a massive OIL + FIRE reaction!',
    proTips: [
      'You can switch weapons right inside battle! Coat with Pitch Jar, then ignite with Mortar/Fire.',
      'OIL + FIRE ignites the entire slick simultaneously, dealing huge bonus AoE damage.',
    ],
    objective: {
      type: 'elemental_reaction',
      target: 1,
      label: 'Trigger an OIL + FIRE Elemental Reaction',
    },
    twoStarTurnLimit: 9,
    reward: {
      gold: 200,
      xp: 140,
      perkId: 'xp_scroll',
      supplyGrant: { itemId: 'power_boost', count: 1, label: '+1 Dragonfire Pitch Supply' },
    },
  },
  {
    stage: 7,
    id: 'story_07',
    act: 2,
    title: 'Bog Pillar Ambush',
    subtitle: 'Sunken Mire Ruins',
    mapId: 'whispering_mire',
    isBossStage: false,
    mapX: 25,
    mapY: 49,
    windScale: 0.84,
    playerHp: 1380,
    recommendedWeaponId: 'scatter_cannon',
    recommendedWeaponName: 'Flaming Arrow Volley',
    enemies: [
      {
        monsterId: 'swamp_troll',
        hp: 740,
        weaponId: 'oil_canister',
        aiDifficulty: 'medium',
        aiArchetype: 'demolitionist',
      },
    ],
    skillBadge: 'Arcing Over Cover',
    briefing:
      'Bogcrusher Troll hides behind ancient stone swamp columns and lobs pitch jars back at you. Fire high flaming volleys over the ruins to ignite his own oil pools!',
    proTips: [
      'When Bogcrusher splashes oil near himself, a single Flaming Arrow Volley triggers instant OIL + FIRE!',
      'Walk a few steps along your ledge (A / D) to find a clean firing lane around stone spires.',
    ],
    objective: {
      type: 'win_within_turns',
      target: 13,
      label: 'Defeat Bogcrusher within 13 turns',
    },
    twoStarTurnLimit: 13,
    reward: {
      gold: 220,
      xp: 150,
      perkId: 'royal_aegis',
      cosmeticItemId: 'exp_emerald_alchemy',
    },
  },
  {
    stage: 8,
    id: 'story_08',
    act: 2,
    title: 'Frozen Ramparts',
    subtitle: 'Frostpeak Glacial Ridge',
    mapId: 'frostpeak_glacier',
    isBossStage: false,
    mapX: 36,
    mapY: 54,
    windScale: 0.92,
    playerHp: 1400,
    recommendedWeaponId: 'freeze_ray',
    recommendedWeaponName: 'Glacial Grimoire Staff',
    enemies: [
      {
        monsterId: 'frost_yeti',
        hp: 760,
        weaponId: 'freeze_ray',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Frost Freeze Control',
    briefing:
      'Ascend Frostpeak Glacier against the Glacial Yeti. Direct hits with the Glacial Grimoire Staff coat terrain in frost and inflict Frozen — skipping or delaying your rival’s counter-volley!',
    proTips: [
      'Frozen enemies suffer steep turn delay, letting you stack two consecutive attacks safely.',
      'Combine Kite Shield early so you finish the duel above 45% HP for the Pro Star.',
    ],
    objective: {
      type: 'hp_remaining_pct',
      target: 45,
      label: 'Win with at least 45% HP remaining',
    },
    twoStarTurnLimit: 9,
    reward: {
      gold: 230,
      xp: 160,
      perkId: 'wind_sight',
      soundId: 'sfx_glacial_crack',
    },
  },
  {
    stage: 9,
    id: 'story_09',
    act: 2,
    title: 'Skyward 65° Mastery',
    subtitle: 'Sunken Colosseum Arena',
    mapId: 'sunken_colosseum',
    isBossStage: false,
    mapX: 45,
    mapY: 63,
    windScale: 0.96,
    playerHp: 1400,
    recommendedWeaponId: 'longbow',
    recommendedWeaponName: 'English War Longbow',
    enemies: [
      {
        monsterId: 'storm_gargoyle',
        hp: 760,
        weaponId: 'tesla_coil',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
    ],
    skillBadge: 'High-Angle 65°+ (+15% DMG)',
    briefing:
      'Pro artillery commanders master the High-Angle Lob! Any shot launched at 65° or higher that spends >1.6s aloft scores a glowing HIGH ANGLE +15% bonus damage hit AND bypasses tall colosseum walls.',
    proTips: [
      'Dial your elevation to 68°–76° and watch the wind carefully — high arcs curve harder in gusts.',
      'High-Angle hits also charge your Rage meter faster toward a devastating Ultimate!',
    ],
    objective: {
      type: 'high_angle_hit',
      target: 1,
      label: 'Land a High-Angle (65°+) artillery hit',
    },
    twoStarTurnLimit: 9,
    reward: {
      gold: 250,
      xp: 175,
      perkId: 'siege_precision',
      cosmeticItemId: 'emote_bullseye',
    },
  },
  {
    stage: 10,
    id: 'story_10',
    act: 2,
    title: 'Caldera of the Wyrm',
    subtitle: 'Act II Boss — Obsidian Crater',
    mapId: 'obsidian_crater',
    isBossStage: true,
    mapX: 50,
    mapY: 57,
    windScale: 1.0,
    playerHp: 1520,
    recommendedWeaponId: 'tesla_coil',
    recommendedWeaponName: 'Arcane Storm Rod',
    enemies: [
      {
        monsterId: 'ember_wyrm',
        hp: 780,
        weaponId: 'scatter_cannon',
        aiDifficulty: 'medium',
        aiArchetype: 'demolitionist',
        scale: 1.38,
      },
      {
        monsterId: 'pyro_imp',
        hp: 320,
        weaponId: 'oil_canister',
        aiDifficulty: 'easy',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Elemental Boss Duel',
    briefing:
      'Ignis the Magma Wyrm rules the glowing volcanic ridge! Beware the bubbling lava below — unleash High-Angle blasts, Elemental combos, and your Rage Ultimate when the gauge hits 100%!',
    proTips: [
      'Watch your footing above the lava pit; teleport with Parchment Glider if your perch crumbles!',
      'When your Rage bar glows golden, click ULT before firing for +65% damage and massive blast radius.',
    ],
    objective: {
      type: 'high_angle_or_reaction',
      target: 1,
      label: 'Land a High-Angle Hit OR Elemental Reaction',
    },
    twoStarTurnLimit: 12,
    reward: {
      gold: 380,
      xp: 260,
      perkId: 'double_gold',
      cosmeticItemId: 'emote_freeze',
    },
  },

  // ===========================================================================
  // ACT III — SIEGECRAFT & SHADOWS (Stages 11..15)
  // ===========================================================================
  {
    stage: 11,
    id: 'story_11',
    act: 3,
    title: 'Thunder Spire Bankshot',
    subtitle: 'Shadow Spire Gorge',
    mapId: 'shadow_spire',
    isBossStage: false,
    mapX: 56,
    mapY: 61,
    windScale: 1.1,
    playerHp: 1420,
    recommendedWeaponId: 'ricochet_disc',
    recommendedWeaponName: 'Francisca Battle Axe',
    enemies: [
      {
        monsterId: 'storm_gargoyle',
        hp: 600,
        weaponId: 'tesla_coil',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
      {
        monsterId: 'skeleton_archer',
        hp: 540,
        weaponId: 'flintlock_musket',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
    ],
    skillBadge: 'Ricochet & Flanking',
    briefing:
      'Lightning cracks across the violet cliffs of Shadow Spire! The Francisca Battle Axe bounces off solid cliff faces to cleave tucked-away defenders with minimal wind drift.',
    proTips: [
      'Use low wind-factor weapons (Ricochet Axe or Flintlock Musket) when Spire gusts surge.',
      'Focus-fire one defender down quickly to cut enemy fire volume in half!',
    ],
    objective: {
      type: 'damage_dealt',
      target: 550,
      label: 'Deal 550+ total damage across the Spire',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 260,
      xp: 180,
      perkId: 'swift_reload',
      soundId: 'sfx_thunder_cannon',
    },
  },
  {
    stage: 12,
    id: 'story_12',
    act: 3,
    title: 'Cavern Breacher',
    subtitle: 'Destructible Cavern Depths',
    mapId: 'destructible_cavern',
    isBossStage: false,
    mapX: 61,
    mapY: 66,
    windScale: 0.7,
    playerHp: 1460,
    recommendedWeaponId: 'bunker_buster',
    recommendedWeaponName: 'Siege Windlass Arbalest',
    enemies: [
      {
        monsterId: 'orc_mortar',
        hp: 500,
        weaponId: 'war_sling',
        aiDifficulty: 'medium',
        aiArchetype: 'demolitionist',
      },
      {
        monsterId: 'swamp_troll',
        hp: 520,
        weaponId: 'mortar',
        aiDifficulty: 'easy',
        aiArchetype: 'demolitionist',
      },
    ],
    skillBadge: 'Masonry Burrowing',
    briefing:
      'Thick cavern roofs block high lobs! The Siege Windlass Arbalest (Bunker Buster) drills straight through stone ceilings and fortified cover before detonating deep inside enemy bunkers.',
    proTips: [
      'Fire shallow arcs straight into overhanging stone walls — the bolt burrows 8 ticks before exploding!',
      'Pair Bunker Buster with Triple Shot or +50% DMG to cave in entrenched foes.',
    ],
    objective: {
      type: 'use_item_or_modifier',
      target: 1,
      label: 'Use any Tactical Supply OR Combo Modifier',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 280,
      xp: 190,
      perkId: 'alchemist_supply',
      cosmeticItemId: 'banner_archer',
    },
  },
  {
    stage: 13,
    id: 'story_13',
    act: 3,
    title: 'Twin Bastion Flank',
    subtitle: 'Twin Towers Ramparts',
    mapId: 'twin_towers',
    isBossStage: false,
    mapX: 67,
    mapY: 74,
    windScale: 1.15,
    playerHp: 1420,
    recommendedWeaponId: 'boomerang',
    recommendedWeaponName: 'Runic War Claymore',
    enemies: [
      {
        monsterId: 'skeleton_archer',
        hp: 580,
        weaponId: 'longbow',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
      {
        monsterId: 'shadow_lich',
        hp: 660,
        weaponId: 'gravity_well',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Glider & Curve Shots',
    briefing:
      'High crenellated towers turn direct shots into a guessing game. Curve the Runic War Claymore around battlements — or deploy a Parchment Glider to seize the highest vantage point!',
    proTips: [
      'Parchment Glider teleports you to the exact impact point of your shot without taking fall damage.',
      'High-Angle shots (65°+) clear the Twin Towers parapets cleanly for +15% bonus damage.',
    ],
    objective: {
      type: 'high_angle_hit',
      target: 1,
      label: 'Score a High-Angle (65°+) tower strike',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 300,
      xp: 200,
      perkId: 'siege_precision',
      supplyGrant: { itemId: 'paper_plane', count: 1, label: '+1 Parchment Glider Supply' },
    },
  },
  {
    stage: 14,
    id: 'story_14',
    act: 3,
    title: 'Arcane Void Rift',
    subtitle: 'Upper Shadow Spire',
    mapId: 'shadow_spire',
    isBossStage: false,
    mapX: 75,
    mapY: 78,
    windScale: 1.15,
    playerHp: 1450,
    recommendedWeaponId: 'gravity_well',
    recommendedWeaponName: 'Astral Gravity Orb',
    enemies: [
      {
        monsterId: 'shadow_lich',
        hp: 860,
        weaponId: 'gravity_mortar',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Gravity & Tempo Control',
    briefing:
      'Malakor the Shadow Lich bends physics atop the rune obelisks! Counter with Astral Gravity Orbs to yank him off cover or Double Turn combos to close the duel swiftly.',
    proTips: [
      'Double Turn grants an immediate back-to-back follow-up turn — perfect for lethal finishers!',
      'Hard AI calculates exact wind trajectories; reposition slightly after taking a hit so he must re-range.',
    ],
    objective: {
      type: 'win_within_turns',
      target: 12,
      label: 'Defeat Malakor within 12 turns',
    },
    twoStarTurnLimit: 12,
    reward: {
      gold: 320,
      xp: 215,
      perkId: 'xp_scroll',
      soundId: 'sfx_arcane_chime',
    },
  },
  {
    stage: 15,
    id: 'story_15',
    act: 3,
    title: 'Vanguard of Obsidian',
    subtitle: 'Act III Boss — Spire Gate',
    mapId: 'shadow_spire',
    isBossStage: true,
    mapX: 84,
    mapY: 72,
    windScale: 1.15,
    playerHp: 1520,
    recommendedWeaponId: 'air_strike',
    recommendedWeaponName: 'Royal Bombardment Flare',
    enemies: [
      {
        monsterId: 'shadow_knight',
        hp: 1020,
        weaponId: 'bunker_buster',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
        scale: 1.28,
      },
      {
        monsterId: 'shadow_lich',
        hp: 540,
        weaponId: 'tesla_coil',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
    ],
    skillBadge: 'Air Strike & Burst Combos',
    briefing:
      'The Obsidian Dread Knight and his Shadow Lich lieutenant defend the ascent toward the Sovereign Citadel! Paint their ridge with a Royal Bombardment Flare and rain precision missiles from the clouds.',
    proTips: [
      'Air Strike drops a salvo vertically from above — completely ignoring frontal stone walls!',
      'Trigger +50% DMG or Triple Shot on your opening volley to break the Lich before he casts.',
    ],
    objective: {
      type: 'use_modifier',
      target: 1,
      label: 'Activate a Combo Modifier & slay the Dread Knight',
    },
    twoStarTurnLimit: 12,
    reward: {
      gold: 440,
      xp: 290,
      perkId: 'swift_reload',
      cosmeticItemId: 'trail_plasma_arc',
      soundId: 'sfx_dragon_roar',
    },
  },

  // ===========================================================================
  // ACT IV — SOVEREIGN CITADEL (Stages 16..20)
  // ===========================================================================
  {
    stage: 16,
    id: 'story_16',
    act: 4,
    title: 'Gale of the Summit',
    subtitle: 'Skyward Floating Islands',
    mapId: 'floating_islands',
    isBossStage: false,
    mapX: 80,
    mapY: 61,
    windScale: 1.35,
    playerHp: 1480,
    recommendedWeaponId: 'flintlock_musket',
    recommendedWeaponName: 'Royal Flintlock Musket',
    enemies: [
      {
        monsterId: 'storm_gargoyle',
        hp: 700,
        weaponId: 'tesla_coil',
        aiDifficulty: 'medium',
        aiArchetype: 'sniper',
      },
      {
        monsterId: 'frost_yeti',
        hp: 700,
        weaponId: 'freeze_ray',
        aiDifficulty: 'hard',
        aiArchetype: 'demolitionist',
      },
    ],
    skillBadge: 'Pro Crosswind Sniping',
    briefing:
      'High-altitude gales howl between the Floating Islands! Flip punishing headwinds into tailwinds with the Horn of the Gale, or blast islands clean out from under the summit guards.',
    proTips: [
      'Horn of the Gale reverses wind direction immediately for only 25 AP — turning impossible shots effortless!',
      'Floating Islands have open void below: a single Powder Keg crater can drop a full-HP monster instantly.',
    ],
    objective: {
      type: 'pitfall_or_high_angle',
      target: 1,
      label: 'Score a Pitfall KO OR a High-Angle (65°+) hit',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 340,
      xp: 225,
      perkId: 'wind_sight',
      supplyGrant: { itemId: 'wind_reversal', count: 1, label: '+1 Horn of the Gale Supply' },
    },
  },
  {
    stage: 17,
    id: 'story_17',
    act: 4,
    title: 'Alchemist Gauntlet',
    subtitle: 'Obsidian Spire Approach',
    mapId: 'obsidian_crater',
    isBossStage: false,
    mapX: 74,
    mapY: 53,
    windScale: 1.2,
    playerHp: 1560,
    recommendedWeaponId: 'cluster_bomb',
    recommendedWeaponName: 'Alchemist Cluster Mortar',
    enemies: [
      {
        monsterId: 'pyro_imp',
        hp: 540,
        weaponId: 'oil_canister',
        aiDifficulty: 'medium',
        aiArchetype: 'tactician',
      },
      {
        monsterId: 'ember_wyrm',
        hp: 700,
        weaponId: 'scatter_cannon',
        aiDifficulty: 'hard',
        aiArchetype: 'demolitionist',
        scale: 1.24,
      },
    ],
    skillBadge: 'Cluster & Survival Mastery',
    briefing:
      'Fire-drake sentries choke the mountain switchback with burning napalm. Split Cluster Bombs right above their heads and manage Shield + Elixir heals to stay above 40% HP.',
    proTips: [
      'Alchemist Elixir cleanses Burning & Oiled statuses while restoring +260 HP!',
      'Cluster Bomb splits at apex into multiple submunitions — ideal for punishing two nearby targets.',
    ],
    objective: {
      type: 'hp_remaining_pct',
      target: 40,
      label: 'Survive & win with 40%+ HP remaining',
    },
    twoStarTurnLimit: 11,
    reward: {
      gold: 360,
      xp: 240,
      perkId: 'alchemist_supply',
      cosmeticItemId: 'emote_tavern',
    },
  },
  {
    stage: 18,
    id: 'story_18',
    act: 4,
    title: 'Allied Citadel Siege',
    subtitle: '2v2 — Citadel Outer Ramparts',
    mapId: 'sovereign_citadel',
    isBossStage: false,
    mapX: 84,
    mapY: 48,
    windScale: 1.15,
    playerHp: 1460,
    recommendedWeaponId: 'gravity_mortar',
    recommendedWeaponName: 'Sovereign Gravity Trebuchet',
    enemies: [
      {
        monsterId: 'shadow_knight',
        hp: 940,
        weaponId: 'flintlock_musket',
        aiDifficulty: 'hard',
        aiArchetype: 'sniper',
        scale: 1.22,
      },
      {
        monsterId: 'swamp_troll',
        hp: 940,
        weaponId: 'mortar',
        aiDifficulty: 'medium',
        aiArchetype: 'demolitionist',
      },
    ],
    ally: {
      name: 'Astrid Ironvow',
      hp: 960,
      weaponId: 'longbow',
      aiDifficulty: 'medium',
      aiArchetype: 'sniper',
      characterSkinId: 'hero_shieldmaiden',
      weaponSkinId: 'wskin_glacial_prism',
      trailId: 'trail_frost_petals',
      explosionId: 'exp_frost_shatter',
      companionId: 'pet_war_falcon',
    },
    skillBadge: '2v2 Focus-Fire Synergy',
    briefing:
      'You have reached the golden marble ramparts of the Sovereign Citadel! Fight alongside Shieldmaiden Astrid Ironvow in a 2v2 siege — coordinate focus-fire to dismantle the royal garrison rapidly.',
    proTips: [
      'Finish wounded enemies Astrid tags so the enemy squad loses an entire turn from the CTB queue!',
      'Gravity Trebuchet pulls enemies out from behind golden rampart cover.',
    ],
    objective: {
      type: 'win_within_turns',
      target: 24,
      label: 'Breach the outer ramparts within 24 turns',
    },
    twoStarTurnLimit: 24,
    reward: {
      gold: 380,
      xp: 255,
      perkId: 'royal_aegis',
      soundId: 'fanfare_valkyrie_choir',
    },
  },
  {
    stage: 19,
    id: 'story_19',
    act: 4,
    title: 'Citadel Inner Gate',
    subtitle: 'Elite Royal Guard Trial',
    mapId: 'sovereign_citadel',
    isBossStage: false,
    mapX: 82,
    mapY: 41,
    windScale: 1.2,
    playerHp: 1620,
    recommendedWeaponId: 'blunderbuss',
    recommendedWeaponName: 'Imperial Siege Blunderbuss',
    enemies: [
      {
        monsterId: 'ironwood_golem',
        hp: 760,
        weaponId: 'mortar',
        aiDifficulty: 'medium',
        aiArchetype: 'demolitionist',
        scale: 1.28,
      },
      {
        monsterId: 'shadow_knight',
        hp: 760,
        weaponId: 'flintlock_musket',
        aiDifficulty: 'hard',
        aiArchetype: 'sniper',
        scale: 1.24,
      },
    ],
    skillBadge: 'Grandmaster AP & Rage',
    briefing:
      'The final gate before the Sovereign Throne! Two hardened Elite Champions test everything you have learned — manage Rage Ultimates, defensive shields, and Combo Modifiers to break through solo.',
    proTips: [
      'Stack +50% DMG with your full Rage Ultimate for colossal 500+ single-turn burst damage!',
      'Check active Timed Perks in your Vault — Swift Reload (+25 AP) & Royal Aegis shine here.',
    ],
    objective: {
      type: 'damage_dealt',
      target: 900,
      label: 'Deal 900+ artillery damage to the Inner Guard',
    },
    twoStarTurnLimit: 13,
    reward: {
      gold: 400,
      xp: 275,
      perkId: 'siege_precision',
      cosmeticItemId: 'banner_inferno',
    },
  },
  {
    stage: 20,
    id: 'story_20',
    act: 4,
    title: 'Throne of the Crimson Sovereign',
    subtitle: 'Grand Finale — Sovereign Citadel Summit',
    mapId: 'sovereign_citadel',
    isBossStage: true,
    includeBossRaidUnit: true,
    mapX: 80,
    mapY: 34,
    windScale: 1.2,
    playerHp: 1700,
    recommendedWeaponId: 'gravity_mortar',
    recommendedWeaponName: 'Sovereign Gravity Trebuchet',
    enemies: [
      {
        monsterId: 'crimson_sovereign',
        hp: 1160,
        weaponId: 'air_strike',
        aiDifficulty: 'hard',
        aiArchetype: 'tactician',
        scale: 1.44,
      },
    ],
    ally: {
      name: 'Freya Suncrest',
      hp: 1420,
      weaponId: 'flintlock_musket',
      aiDifficulty: 'medium',
      aiArchetype: 'sniper',
      characterSkinId: 'hero_valkyrie_captain',
      weaponSkinId: 'wskin_imperial_crown',
      trailId: 'trail_valkyrie_feathers',
      explosionId: 'exp_valkyrie_smite',
      companionId: 'pet_war_falcon',
    },
    skillBadge: 'PRO GRANDMASTER FINALE',
    briefing:
      'THE SUMMIT OF THE SOVEREIGN CITADEL! Alongside Valkyrie Captain Freya Suncrest, confront The Crimson Sovereign AND his Ironclad Dreadnought Siege Engine. Conquer this finale to claim the 24-hour Sovereign Aura, Coronation Symphony, and Armored Siege Hound!',
    proTips: [
      'Crack the Dreadnought’s glowing armor plates and dodge red meteor telegraphs with Parchment Glider!',
      'Unleash High-Angle + Combo Modifier Ultimates to topple both the Sovereign and his Dreadnought!',
    ],
    objective: {
      type: 'boss_slayer',
      target: 1,
      label: 'Vanquish The Crimson Sovereign & Dreadnought',
    },
    twoStarTurnLimit: 26,
    reward: {
      gold: 700,
      xp: 460,
      perkId: 'sovereign_aura',
      cosmeticItemId: 'pet_siege_hound',
      soundId: 'fanfare_sovereign_coronation',
    },
  },
] as const;

export function getStoryStage(stageNumber: number): StoryStageDef | undefined {
  return STORY_QUESTS.find((q) => q.stage === stageNumber);
}

export function getStoryAct(actId: StoryActId): StoryActDef {
  return STORY_ACTS.find((a) => a.id === actId) ?? STORY_ACTS[0]!;
}

export function formatPerkRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
