// Centralized registry of Fortress Battle's Nano Banana AAA hand-painted WebP artwork.
// Covers all 10 game screens, all 9 destructible realm vistas + Random Realm compass,
// 4 tiered Gem Vault bundles, 4 Main Menu battle modes, Season 2 key art, and Post-Match headers.

import type { MapId } from '@shared/types';

import bgArmoryUrl from '../assets/art/bg-armory.webp';
import bgLobbyUrl from '../assets/art/bg-lobby.webp';
import bgStoreUrl from '../assets/art/bg-store.webp';
import bgWardrobeUrl from '../assets/art/bg-wardrobe.webp';
import bgBattlePassUrl from '../assets/art/bg-battlepass.webp';
import bgQuestsUrl from '../assets/art/bg-quests.webp';
import bgAccountUrl from '../assets/art/bg-account.webp';
import bgAdminUrl from '../assets/art/bg-admin.webp';

import mapFloatingIslandsUrl from '../assets/art/map-floating_islands.webp';
import mapTwinTowersUrl from '../assets/art/map-twin_towers.webp';
import mapDestructibleCavernUrl from '../assets/art/map-destructible_cavern.webp';
import mapNarrowBridgeUrl from '../assets/art/map-narrow_bridge.webp';
import mapMultiTierFortressUrl from '../assets/art/map-multi_tier_fortress.webp';
import mapEmeraldValleyUrl from '../assets/art/map-emerald_valley.webp';
import mapFrostpeakGlacierUrl from '../assets/art/map-frostpeak_glacier.webp';
import mapSunkenColosseumUrl from '../assets/art/map-sunken_colosseum.webp';
import mapObsidianCraterUrl from '../assets/art/map-obsidian_crater.webp';
import mapRandomUrl from '../assets/art/map-random.webp';

import gemPouchUrl from '../assets/art/gem-pouch.webp';
import gemSatchelUrl from '../assets/art/gem-satchel.webp';
import gemVaultUrl from '../assets/art/gem-vault.webp';
import gemSovereignUrl from '../assets/art/gem-sovereign.webp';

import mode1v1Url from '../assets/art/mode-1v1.webp';
import mode2v2Url from '../assets/art/mode-2v2.webp';
import modeBossUrl from '../assets/art/mode-boss.webp';
import modePvpUrl from '../assets/art/mode-pvp.webp';

import bannerSeason2Url from '../assets/art/banner-season2.webp';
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
  random: mapRandomUrl,
};

export const GEM_BUNDLE_ART: Record<string, string> = {
  gems_pouch: gemPouchUrl,
  gems_satchel: gemSatchelUrl,
  gems_chest: gemVaultUrl,
  gems_sovereign: gemSovereignUrl,
};

export const BATTLE_MODE_ART = {
  skirmish_1v1: mode1v1Url,
  skirmish_2v2: mode2v2Url,
  boss_raid: modeBossUrl,
  lobby: modePvpUrl,
} as const;

export const HERO_BANNER_ART = {
  season2: bannerSeason2Url,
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
