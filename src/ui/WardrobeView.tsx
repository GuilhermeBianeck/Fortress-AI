import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Award,
  Bird,
  Castle,
  Check,
  Crosshair,
  Flame,
  Gem,
  Lock,
  Palette,
  ShieldCheck,
  ShoppingBag,
  Smile,
  Sparkles,
  User,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { ProfileStore } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { COURTYARD_THEMES, resolveCourtyardTheme } from '@sprites/courtyardThemes';
import { COSMETIC_SHOWCASE_ART, PAGE_BACKDROPS } from '@sprites/aaaArt';
import type { CosmeticCategory, RarityTier, StoreItem, WeaponId } from '@shared/types';
import { RigPreviewCanvas } from './RigPreviewCanvas';

export interface WardrobeViewProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  onBack: () => void;
  onOpenStore: () => void;
}

const SLOT_TABS: ReadonlyArray<{
  id: CosmeticCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'character_skin', label: 'Medieval Heroes', shortLabel: 'Heroes' },
  { id: 'weapon_skin', label: 'Weapon Relics', shortLabel: 'Weapons' },
  { id: 'trail', label: 'Projectile Trails', shortLabel: 'Trails' },
  { id: 'explosion', label: 'Explosion VFX', shortLabel: 'Explosions' },
  { id: 'emote', label: 'Battle Emotes', shortLabel: 'Emotes' },
  { id: 'kill_banner', label: 'Heraldic Banners', shortLabel: 'Banners' },
  { id: 'courtyard_theme', label: 'Castle Scenery', shortLabel: 'Scenery' },
  { id: 'companion_relic', label: 'Companion Mascots', shortLabel: 'Pets' },
];

const PREVIEW_WEAPONS: ReadonlyArray<{ id: WeaponId; label: string }> = [
  { id: 'mortar', label: 'Catapulta' },
  { id: 'longbow', label: 'Longbow' },
  { id: 'war_sling', label: 'Funda' },
  { id: 'throwing_knives', label: 'Knives' },
  { id: 'flintlock_musket', label: 'Musket' },
  { id: 'freeze_ray', label: 'Staff' },
];

const RARITY_STYLES: Record<RarityTier, { border: string; badge: string; label: string }> = {
  common: {
    border: 'border-[#c99e4d]',
    badge: 'bg-[#1c2d4a] text-[#e5d2a4] border-[#c49b4a]',
    label: 'Common',
  },
  rare: {
    border: 'border-[#49b4ff]',
    badge: 'bg-[#0e396b] text-[#9be4ff] border-[#49b4ff]',
    label: 'Rare',
  },
  epic: {
    border: 'border-[#c06eff]',
    badge: 'bg-[#3c1963] text-[#ecc4ff] border-[#c06eff]',
    label: 'Epic',
  },
  legendary: {
    border: 'border-[#ffcf56]',
    badge: 'bg-[#5c3906] text-[#ffe899] border-[#ffcf56]',
    label: 'Legendary',
  },
  mythic: {
    border: 'border-[#ff6b8b]',
    badge: 'bg-gradient-to-r from-[#7f1d1d] via-[#9333ea] to-[#b45309] text-[#fef08a] border-[#ffe082]',
    label: 'Mythic',
  },
};

function resolveAssetUrl(assetId: string, assets: LoadedAssets | null): string | null {
  const fromGlobal = getAssetUrl(assetId);
  if (fromGlobal) return fromGlobal;
  const entry = assets?.entriesById.get(assetId);
  return entry ? `/${entry.path}` : null;
}

function playUiSoundSafe(kind: 'click'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound(kind);
  } catch {
    // Safe fallback
  }
}

function renderSlotIcon(category: CosmeticCategory): React.ReactNode {
  switch (category) {
    case 'character_skin':
      return <User className="h-3.5 w-3.5" />;
    case 'weapon_skin':
      return <Crosshair className="h-3.5 w-3.5" />;
    case 'trail':
      return <Sparkles className="h-3.5 w-3.5" />;
    case 'explosion':
      return <Flame className="h-3.5 w-3.5" />;
    case 'emote':
      return <Smile className="h-3.5 w-3.5" />;
    case 'kill_banner':
      return <Award className="h-3.5 w-3.5" />;
    case 'courtyard_theme':
      return <Castle className="h-3.5 w-3.5" />;
    case 'companion_relic':
      return <Bird className="h-3.5 w-3.5" />;
  }
}

export const WardrobeView: React.FC<WardrobeViewProps> = ({
  profileStore,
  assets,
  onBack,
  onOpenStore,
}) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const [activeSlot, setActiveSlot] = useState<CosmeticCategory>('character_skin');
  const [previewWeapon, setPreviewWeapon] = useState<WeaponId>('mortar');
  const [equipNotice, setEquipNotice] = useState<string | null>(null);

  const goldIconUrl = resolveAssetUrl('ui_gold', assets);
  const gemsIconUrl = resolveAssetUrl('ui_gems', assets);
  const ownedSet = useMemo(() => new Set(snapshot.ownedCosmeticIds), [snapshot.ownedCosmeticIds]);

  const slotItems = useMemo(() => {
    const allInSlot = profileStore.store.getItemsByCategory(activeSlot);
    const owned: StoreItem[] = [];
    const locked: StoreItem[] = [];
    for (const item of allInSlot) {
      if (ownedSet.has(item.id)) owned.push(item);
      else locked.push(item);
    }
    return { owned, locked };
  }, [activeSlot, ownedSet, profileStore]);

  const slotCounts = useMemo(() => {
    const map: Record<CosmeticCategory, { owned: number; total: number }> = {
      character_skin: { owned: 0, total: 0 },
      weapon_skin: { owned: 0, total: 0 },
      trail: { owned: 0, total: 0 },
      explosion: { owned: 0, total: 0 },
      emote: { owned: 0, total: 0 },
      kill_banner: { owned: 0, total: 0 },
      courtyard_theme: { owned: 0, total: 0 },
      companion_relic: { owned: 0, total: 0 },
    };
    for (const item of profileStore.store.getAllItems()) {
      const bucket = map[item.category];
      bucket.total += 1;
      if (ownedSet.has(item.id)) bucket.owned += 1;
    }
    return map;
  }, [ownedSet, profileStore]);

  const handleEquip = (item: StoreItem): void => {
    const res = profileStore.equipCosmetic(item.id);
    if (res.success) {
      playUiSoundSafe('click');
      setEquipNotice(`Equipped "${item.name}"!`);
    }
  };

  const activeSkinName =
    profileStore.store.getItem(snapshot.loadout.characterSkinId)?.name ??
    snapshot.loadout.characterSkinId;
  const activeWeaponSkinName =
    profileStore.store.getItem(snapshot.loadout.weaponSkinId)?.name ??
    snapshot.loadout.weaponSkinId;
  const activeTrailName =
    profileStore.store.getItem(snapshot.loadout.trailId)?.name ?? snapshot.loadout.trailId;
  const activeExplosionName =
    profileStore.store.getItem(snapshot.loadout.explosionId)?.name ?? snapshot.loadout.explosionId;
  const activeBannerName =
    profileStore.store.getItem(snapshot.loadout.killBannerId)?.name ??
    snapshot.loadout.killBannerId;
  const activeCourtyard = resolveCourtyardTheme(snapshot.loadout.courtyardThemeId);
  const activeCompanionName =
    profileStore.store.getItem(snapshot.loadout.companionId ?? 'pet_none')?.name ?? 'No Companion';

  const wardrobeBackdropUrl =
    activeSlot === 'courtyard_theme' ? activeCourtyard.imageUrl : PAGE_BACKDROPS.wardrobe;

  return (
    <div data-testid="wardrobe-view" className="royal-screen">
      <img src={wardrobeBackdropUrl} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="wardrobe-back-btn"
            onClick={() => {
              playUiSoundSafe('click');
              onBack();
            }}
            className="royal-btn-brass text-xs uppercase"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-[#ffe187]" />
              <h1 className="royal-title text-base sm:text-xl">ROYAL WARDROBE</h1>
            </div>
            <p className="hidden text-[11px] text-[#e7d6a8] sm:block">
              Equip your King regalia, weapon finishes &amp; effects — zero combat stat changes.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="royal-seal-green hidden md:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Cosmetic Only</span>
          </div>

          <div className="royal-wallet-pill text-xs">
            {goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />}
            <span>{snapshot.balances.gold.toLocaleString()}</span>
          </div>

          <div className="royal-wallet-pill text-xs">
            {gemsIconUrl ? (
              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4" />
            ) : (
              <Gem className="h-3.5 w-3.5 text-[#9ae6ff]" />
            )}
            <span className="text-[#9ae6ff]">{snapshot.balances.gems.toLocaleString()}</span>
          </div>

          <button
            type="button"
            data-testid="wardrobe-open-store-btn"
            onClick={() => {
              playUiSoundSafe('click');
              onOpenStore();
            }}
            className="royal-btn-gold !min-h-[36px] text-xs uppercase"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Open Store</span>
          </button>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3 pb-[max(18px,env(safe-area-inset-bottom,0px))] lg:flex-row lg:overflow-hidden lg:px-6">
        {/* Left: Live Royal King Stage */}
        <aside className="royal-parchment flex w-full shrink-0 flex-col gap-3 p-3.5 lg:w-[370px] lg:overflow-y-auto xl:w-[420px]">
          <div className="flex items-center justify-between">
            <h2 className="font-royal text-xs font-black uppercase text-[#ffe694]">
              Active Royal King Stage
            </h2>
            {equipNotice && (
              <span
                data-testid="wardrobe-equip-notice"
                className="rounded border border-[#4ee89d] bg-[#0a3c29] px-2 py-0.5 text-[10px] font-extrabold text-[#c4ffe0]"
              >
                {equipNotice}
              </span>
            )}
          </div>

          <RigPreviewCanvas
            cosmetics={snapshot.loadout}
            weaponId={previewWeapon}
            assets={assets}
            width={380}
            height={220}
            showTestFireButton
          />

          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] font-extrabold uppercase text-[#b6cfe9]">
              Test Weapon:
            </span>
            {PREVIEW_WEAPONS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  playUiSoundSafe('click');
                  setPreviewWeapon(w.id);
                }}
                className={
                  previewWeapon === w.id
                    ? 'royal-btn-sapphire !min-h-[28px] px-2 py-0.5 text-[10px] uppercase'
                    : 'royal-btn-parchment !min-h-[28px] px-2 py-0.5 text-[10px] font-bold uppercase'
                }
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="royal-parchment-inset p-3">
            <p className="font-royal text-[10px] font-black uppercase tracking-wider text-[#ffe48c]">
              Equipped Royal Loadout
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">King Skin</dt>
                <dd className="truncate font-black text-[#f6faff]">{activeSkinName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Weapon Finish</dt>
                <dd className="truncate font-black text-[#f6faff]">{activeWeaponSkinName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Trail</dt>
                <dd className="truncate font-black text-[#74e2ff]">{activeTrailName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Explosion</dt>
                <dd className="truncate font-black text-[#ffb166]">{activeExplosionName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Kill Banner</dt>
                <dd className="truncate font-black text-[#df9cff]">{activeBannerName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Castle Scenery</dt>
                <dd className="truncate font-black text-[#ffe492]">{activeCourtyard.name}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#93afc9]">Companion</dt>
                <dd className="truncate font-black text-[#5cf2a4]">{activeCompanionName}</dd>
              </div>
            </dl>
          </div>
        </aside>

        {/* Right: 6 Slot Tabs + Owned & Locked Items */}
        <section className="royal-parchment flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
          <div className="royal-subbar flex shrink-0 flex-wrap items-center gap-1.5 p-2.5">
            {SLOT_TABS.map((slot) => {
              const isActive = activeSlot === slot.id;
              const counts = slotCounts[slot.id];
              return (
                <button
                  key={slot.id}
                  type="button"
                  data-testid={`wardrobe-tab-${slot.id}`}
                  onClick={() => {
                    playUiSoundSafe('click');
                    setActiveSlot(slot.id);
                  }}
                  className={
                    isActive
                      ? 'royal-btn-sapphire !min-h-[36px] px-3 text-xs uppercase'
                      : 'royal-btn-parchment !min-h-[36px] px-3 text-xs font-extrabold uppercase'
                  }
                >
                  {renderSlotIcon(slot.id)}
                  <span>{slot.shortLabel}</span>
                  <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    {counts.owned}/{counts.total}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            <h3 className="mb-2.5 font-royal text-xs font-black uppercase text-[#ffe694]">
              Owned {SLOT_TABS.find((s) => s.id === activeSlot)?.label} ({slotItems.owned.length})
            </h3>

            {slotItems.owned.length === 0 ? (
              <div className="royal-parchment-inset flex flex-col items-center justify-center py-10 text-center">
                <p className="text-sm font-extrabold text-[#d4e5f7]">
                  No regalia owned in this slot yet.
                </p>
                <button
                  type="button"
                  onClick={onOpenStore}
                  className="royal-btn-gold mt-3 text-xs uppercase"
                >
                  Browse Royal Store
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {slotItems.owned.map((item) => {
                  const rarity = RARITY_STYLES[item.rarity];
                  const isEquipped = profileStore.isEquipped(item.id);
                  const imgUrl = COSMETIC_SHOWCASE_ART[item.id] ?? resolveAssetUrl(item.assetId, assets);

                  return (
                    <div
                      key={item.id}
                      data-testid={`wardrobe-item-${item.id}`}
                      className={`flex flex-col justify-between rounded-xl border-2 bg-[#0b1c38]/95 p-3 transition ${
                        isEquipped
                          ? 'border-[#4ee89d] shadow-[0_0_16px_rgba(64,235,148,0.32)]'
                          : rarity.border
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${rarity.badge}`}
                        >
                          {rarity.label}
                        </span>
                        {isEquipped && (
                          <span
                            data-testid={`wardrobe-equipped-badge-${item.id}`}
                            className="inline-flex items-center gap-0.5 rounded-full border border-[#4ee89d] bg-[#0a3e2b] px-2 py-0.5 text-[10px] font-black uppercase text-[#b8ffda]"
                          >
                            <Check className="h-3 w-3" />
                            Equipped
                          </span>
                        )}
                      </div>

                      <div className="royal-parchment-inset my-2.5 flex h-20 items-center justify-center overflow-hidden">
                        {item.category === 'courtyard_theme' && COURTYARD_THEMES[item.id] ? (
                          <img
                            src={COURTYARD_THEMES[item.id]!.imageUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : imgUrl ? (
                          <img src={imgUrl} alt={item.name} className="h-16 w-16 object-contain" />
                        ) : (
                          <div
                            className="h-12 w-12 rounded-full border-2 border-[#e3b046]"
                            style={{ backgroundColor: item.previewColor }}
                          />
                        )}
                      </div>

                      <div>
                        <h4 className="truncate font-royal text-sm font-black text-[#fff4d4]">
                          {item.name}
                        </h4>
                        <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-[11px] text-[#bfd4ee]">
                          {item.description}
                        </p>
                      </div>

                      <button
                        type="button"
                        data-testid={`wardrobe-equip-${item.id}`}
                        onClick={() => handleEquip(item)}
                        className={
                          isEquipped
                            ? 'royal-btn-emerald mt-3 w-full !min-h-[34px] text-xs uppercase'
                            : 'royal-btn-sapphire mt-3 w-full !min-h-[34px] text-xs uppercase'
                        }
                      >
                        {isEquipped ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Equipped</span>
                          </>
                        ) : (
                          <span>Equip</span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {slotItems.locked.length > 0 && (
              <div className="mt-6 border-t border-[#e3b046]/35 pt-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#ffe494]">
                    <Lock className="h-3.5 w-3.5" />
                    Available in Royal Store &amp; Battle Pass ({slotItems.locked.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      playUiSoundSafe('click');
                      onOpenStore();
                    }}
                    className="text-[11px] font-extrabold uppercase text-[#74e2ff] hover:underline"
                  >
                    Go to Store →
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {slotItems.locked.map((item) => {
                    const rarity = RARITY_STYLES[item.rarity];
                    const imgUrl = COSMETIC_SHOWCASE_ART[item.id] ?? resolveAssetUrl(item.assetId, assets);
                    return (
                      <div
                        key={item.id}
                        className="royal-parchment-inset flex items-center gap-2.5 p-2.5 opacity-90 transition hover:opacity-100"
                      >
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#e0ae46]/55 bg-[#0e2242]">
                          {imgUrl ? (
                            <img src={imgUrl} alt={item.name} className="h-9 w-9 object-contain opacity-80" />
                          ) : (
                            <div
                              className="h-7 w-7 rounded-full opacity-80"
                              style={{ backgroundColor: item.previewColor }}
                            />
                          )}
                          <Lock className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[#09152b] p-0.5 text-[#ffe187]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-block rounded border px-1 py-0.2 text-[9px] font-extrabold uppercase ${rarity.badge}`}
                          >
                            {rarity.label}
                          </span>
                          <p className="truncate text-xs font-black text-[#f4f8ff]">{item.name}</p>
                          <button
                            type="button"
                            onClick={() => {
                              playUiSoundSafe('click');
                              onOpenStore();
                            }}
                            className="mt-0.5 text-[10px] font-extrabold uppercase text-[#74e2ff] hover:underline"
                          >
                            Unlock in Store
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
