// Centralized registry of Fortress Battle's Nano Banana AAA hand-painted WebP artwork.
// Covers all 10 game screens, all 9 destructible realm vistas + Random Realm compass,
// 4 tiered Gem Vault bundles, 4 Main Menu battle modes, Season 2 key art, and Post-Match headers.

import type { MapId, StoryMonsterId } from '@shared/types';

import bgArmoryUrl from '../assets/art/bg-armory.webp';
import bgLobbyUrl from '../assets/art/bg-lobby.webp';
import bgStoreUrl from '../assets/art/bg-store.webp';
import bgWardrobeUrl from '../assets/art/bg-wardrobe.webp';
import bgBattlePassUrl from '../assets/art/bg-battlepass.webp';
import bgQuestsUrl from '../assets/art/bg-quests.webp';
import bgAccountUrl from '../assets/art/bg-account.webp';
import bgAdminUrl from '../assets/art/bg-admin.webp';
import bgChristmasTreasuryUrl from '../assets/art/bg-christmas-treasury.webp';

import mapFloatingIslandsUrl from '../assets/art/map-floating_islands.webp';
import mapTwinTowersUrl from '../assets/art/map-twin_towers.webp';
import mapDestructibleCavernUrl from '../assets/art/map-destructible_cavern.webp';
import mapNarrowBridgeUrl from '../assets/art/map-narrow_bridge.webp';
import mapMultiTierFortressUrl from '../assets/art/map-multi_tier_fortress.webp';
import mapEmeraldValleyUrl from '../assets/art/map-emerald_valley.webp';
import mapFrostpeakGlacierUrl from '../assets/art/map-frostpeak_glacier.webp';
import mapSunkenColosseumUrl from '../assets/art/map-sunken_colosseum.webp';
import mapObsidianCraterUrl from '../assets/art/map-obsidian_crater.webp';
import mapBrambleHollowUrl from '../assets/art/map-bramble_hollow.webp';
import mapWhisperingMireUrl from '../assets/art/map-whispering_mire.webp';
import mapShadowSpireUrl from '../assets/art/map-shadow_spire.webp';
import mapSovereignCitadelUrl from '../assets/art/map-sovereign_citadel.webp';
import mapNorthPoleCitadelUrl from '../assets/art/map-north_pole_citadel.webp';
import mapRandomUrl from '../assets/art/map-random.webp';
import storyWorldMapUrl from '../assets/art/story-world-map.webp';

import monsterGoblinSapperUrl from '../assets/art/monster-goblin_sapper.webp';
import monsterOrcMortarUrl from '../assets/art/monster-orc_mortar.webp';
import monsterSwampTrollUrl from '../assets/art/monster-swamp_troll.webp';
import monsterSkeletonArcherUrl from '../assets/art/monster-skeleton_archer.webp';
import monsterIronwoodGolemUrl from '../assets/art/monster-ironwood_golem.webp';
import monsterPyroImpUrl from '../assets/art/monster-pyro_imp.webp';
import monsterStormGargoyleUrl from '../assets/art/monster-storm_gargoyle.webp';
import monsterFrostYetiUrl from '../assets/art/monster-frost_yeti.webp';
import monsterEmberWyrmUrl from '../assets/art/monster-ember_wyrm.webp';
import monsterShadowKnightUrl from '../assets/art/monster-shadow_knight.webp';
import monsterShadowLichUrl from '../assets/art/monster-shadow_lich.webp';
import monsterCrimsonSovereignUrl from '../assets/art/monster-crimson_sovereign.webp';

import vfxFireNovaUrl from '../assets/art/vfx-fire-nova.webp';
import vfxFrostShatterUrl from '../assets/art/vfx-frost-shatter.webp';
import vfxLightningArcUrl from '../assets/art/vfx-lightning-arc.webp';
import vfxAlchemySplashUrl from '../assets/art/vfx-alchemy-splash.webp';
import vfxArcaneVoidUrl from '../assets/art/vfx-arcane-void.webp';
import vfxRoyalCrownBurstUrl from '../assets/art/vfx-royal-crown-burst.webp';
import vfxChristmasStarburstUrl from '../assets/art/vfx-christmas-starburst.webp';

import kingChristmasEmberUrl from '../assets/art/king-christmas-ember.webp';
import kingChristmasIvoryUrl from '../assets/art/king-christmas-ivory.webp';
import courtyardChristmasThumbUrl from '../assets/art/courtyard-christmas.webp';

import gemPouchUrl from '../assets/art/gem-pouch.webp';
import gemSatchelUrl from '../assets/art/gem-satchel.webp';
import gemVaultUrl from '../assets/art/gem-vault.webp';
import gemSovereignUrl from '../assets/art/gem-sovereign.webp';

import mode1v1Url from '../assets/art/mode-1v1.webp';
import mode2v2Url from '../assets/art/mode-2v2.webp';
import modeBossUrl from '../assets/art/mode-boss.webp';
import modePvpUrl from '../assets/art/mode-pvp.webp';

import bannerSeason2Url from '../assets/art/banner-season2.webp';
import bannerSeasonChristmasUrl from '../assets/art/banner-season-christmas.webp';
import postmatchVictoryUrl from '../assets/art/postmatch-victory.webp';
import postmatchDefeatUrl from '../assets/art/postmatch-defeat.webp';
import postmatchBossUrl from '../assets/art/postmatch-boss.webp';

export const PAGE_BACKDROPS = {
  armory: bgArmoryUrl,
  lobby: bgLobbyUrl,
  store: bgStoreUrl,
  wardrobe: bgWardrobeUrl,
  battlepass: bgBattlePassUrl,
  quests: bgQuestsUrl,
  account: bgAccountUrl,
  admin: bgAdminUrl,
  christmasTreasury: bgChristmasTreasuryUrl,
} as const;

export const MAP_REALM_ART: Record<MapId | 'random', string> = {
  floating_islands: mapFloatingIslandsUrl,
  twin_towers: mapTwinTowersUrl,
  destructible_cavern: mapDestructibleCavernUrl,
  narrow_bridge: mapNarrowBridgeUrl,
  multi_tier_fortress: mapMultiTierFortressUrl,
  emerald_valley: mapEmeraldValleyUrl,
  frostpeak_glacier: mapFrostpeakGlacierUrl,
  sunken_colosseum: mapSunkenColosseumUrl,
  obsidian_crater: mapObsidianCraterUrl,
  bramble_hollow: mapBrambleHollowUrl,
  whispering_mire: mapWhisperingMireUrl,
  shadow_spire: mapShadowSpireUrl,
  sovereign_citadel: mapSovereignCitadelUrl,
  north_pole_citadel: mapNorthPoleCitadelUrl,
  random: mapRandomUrl,
};

export const STORY_WORLD_MAP_ART = storyWorldMapUrl;

export const STORY_MONSTER_ART: Record<StoryMonsterId, string> = {
  goblin_sapper: monsterGoblinSapperUrl,
  orc_mortar: monsterOrcMortarUrl,
  swamp_troll: monsterSwampTrollUrl,
  skeleton_archer: monsterSkeletonArcherUrl,
  ironwood_golem: monsterIronwoodGolemUrl,
  pyro_imp: monsterPyroImpUrl,
  storm_gargoyle: monsterStormGargoyleUrl,
  frost_yeti: monsterFrostYetiUrl,
  ember_wyrm: monsterEmberWyrmUrl,
  shadow_knight: monsterShadowKnightUrl,
  shadow_lich: monsterShadowLichUrl,
  crimson_sovereign: monsterCrimsonSovereignUrl,
};

export type VfxBurstArtId =
  | 'fire_nova'
  | 'frost_shatter'
  | 'lightning_arc'
  | 'alchemy_splash'
  | 'arcane_void'
  | 'royal_crown_burst'
  | 'christmas_starburst';

export const VFX_BURST_ART: Record<VfxBurstArtId, string> = {
  fire_nova: vfxFireNovaUrl,
  frost_shatter: vfxFrostShatterUrl,
  lightning_arc: vfxLightningArcUrl,
  alchemy_splash: vfxAlchemySplashUrl,
  arcane_void: vfxArcaneVoidUrl,
  royal_crown_burst: vfxRoyalCrownBurstUrl,
  christmas_starburst: vfxChristmasStarburstUrl,
};

export const CHRISTMAS_KINGS_ART = {
  left: kingChristmasEmberUrl,
  right: kingChristmasIvoryUrl,
} as const;

export const COSMETIC_SHOWCASE_ART: Record<string, string> = {
  hero_santa_sovereign: kingChristmasEmberUrl,
  scene_christmas_wonderland: courtyardChristmasThumbUrl,
  exp_christmas_starburst: vfxChristmasStarburstUrl,
  banner_yuletide_king: bannerSeasonChristmasUrl,
};

export const GEM_BUNDLE_ART: Record<string, string> = {
  gems_starter: gemPouchUrl,
  gems_pouch: gemPouchUrl,
  gems_satchel: gemSatchelUrl,
  gems_chest: gemVaultUrl,
  gems_sovereign: gemSovereignUrl,
  gems_emperor: gemSovereignUrl,
};

export const BATTLE_MODE_ART = {
  skirmish_1v1: mode1v1Url,
  skirmish_2v2: mode2v2Url,
  boss_raid: modeBossUrl,
  lobby: modePvpUrl,
} as const;

export const HERO_BANNER_ART = {
  season2: bannerSeason2Url,
  seasonChristmas: bannerSeasonChristmasUrl,
  postmatchVictory: postmatchVictoryUrl,
  postmatchDefeat: postmatchDefeatUrl,
  postmatchBoss: postmatchBossUrl,
} as const;

export function resolveGemBundleArt(bundleId: string): string {
  return GEM_BUNDLE_ART[bundleId] ?? gemVaultUrl;
}

export function resolveMapRealmArt(mapId: MapId | 'random'): string {
  return MAP_REALM_ART[mapId] ?? mapFloatingIslandsUrl;
}

// Lightweight browser-only HTMLImageElement cache for live BattleRenderer parallax vistas.
const realmImageCache = new Map<MapId, HTMLImageElement>();
const realmImageLoading = new Set<MapId>();

export function preloadRealmVista(mapId: MapId): void {
  if (typeof Image === 'undefined') return;
  if (realmImageCache.has(mapId) || realmImageLoading.has(mapId)) return;
  const src = MAP_REALM_ART[mapId];
  if (!src) return;
  realmImageLoading.add(mapId);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    realmImageCache.set(mapId, img);
    realmImageLoading.delete(mapId);
  };
  img.onerror = () => {
    realmImageLoading.delete(mapId);
  };
  img.src = src;
}

export function getRealmVistaImage(mapId: MapId): HTMLImageElement | null {
  const cached = realmImageCache.get(mapId);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  preloadRealmVista(mapId);
  return null;
}

const monsterImageCache = new Map<StoryMonsterId, HTMLImageElement>();
const monsterImageLoading = new Set<StoryMonsterId>();

export function preloadMonsterSprite(monsterId: StoryMonsterId): void {
  if (typeof Image === 'undefined') return;
  if (monsterImageCache.has(monsterId) || monsterImageLoading.has(monsterId)) return;
  const src = STORY_MONSTER_ART[monsterId];
  if (!src) return;
  monsterImageLoading.add(monsterId);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    monsterImageCache.set(monsterId, img);
    monsterImageLoading.delete(monsterId);
  };
  img.onerror = () => {
    monsterImageLoading.delete(monsterId);
  };
  img.src = src;
}

export function getMonsterSpriteImage(monsterId: StoryMonsterId): HTMLImageElement | null {
  const cached = monsterImageCache.get(monsterId);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  preloadMonsterSprite(monsterId);
  return null;
}

const vfxImageCache = new Map<VfxBurstArtId, HTMLImageElement>();
const vfxImageLoading = new Set<VfxBurstArtId>();

export function preloadAllVfxBursts(): void {
  if (typeof Image === 'undefined') return;
  (Object.keys(VFX_BURST_ART) as VfxBurstArtId[]).forEach((id) => {
    if (vfxImageCache.has(id) || vfxImageLoading.has(id)) return;
    vfxImageLoading.add(id);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      vfxImageCache.set(id, img);
      vfxImageLoading.delete(id);
    };
    img.onerror = () => {
      vfxImageLoading.delete(id);
    };
    img.src = VFX_BURST_ART[id];
  });
}

export function getVfxBurstImage(id: VfxBurstArtId): HTMLImageElement | null {
  const cached = vfxImageCache.get(id);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  preloadAllVfxBursts();
  return null;
}

const christmasKingCache = new Map<'left' | 'right', HTMLImageElement>();
const christmasKingLoading = new Set<'left' | 'right'>();

export function preloadChristmasKingImage(side: 'left' | 'right'): void {
  if (typeof Image === 'undefined') return;
  if (christmasKingCache.has(side) || christmasKingLoading.has(side)) return;
  christmasKingLoading.add(side);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    christmasKingCache.set(side, img);
    christmasKingLoading.delete(side);
  };
  img.onerror = () => {
    christmasKingLoading.delete(side);
  };
  img.src = CHRISTMAS_KINGS_ART[side];
}

export function getChristmasKingImage(side: 'left' | 'right'): HTMLImageElement | null {
  const cached = christmasKingCache.get(side);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  preloadChristmasKingImage(side);
  return null;
}
