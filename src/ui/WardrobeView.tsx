import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Award,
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
import { royalMenu } from '@sprites/royalMenu';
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
  { id: 'character_skin', label: 'Royal King Skins', shortLabel: 'Kings' },
  { id: 'weapon_skin', label: 'Weapon Finishes', shortLabel: 'Weapons' },
  { id: 'trail', label: 'Projectile Trails', shortLabel: 'Trails' },
  { id: 'explosion', label: 'Explosion VFX', shortLabel: 'Explosions' },
  { id: 'emote', label: 'Battle Emotes', shortLabel: 'Emotes' },
  { id: 'kill_banner', label: 'Kill Banners', shortLabel: 'Banners' },
];

const PREVIEW_WEAPONS: ReadonlyArray<{ id: WeaponId; label: string }> = [
  { id: 'mortar', label: 'Mortar' },
  { id: 'freeze_ray', label: 'Cryo' },
  { id: 'tesla_coil', label: 'Tesla' },
  { id: 'gravity_well', label: 'Gravity' },
  { id: 'cluster_bomb', label: 'Cluster' },
];

const RARITY_STYLES: Record<RarityTier, { border: string; badge: string; label: string }> = {
  common: {
    border: 'border-[#c4a25d]',
    badge: 'bg-[#efe1be] text-[#554122] border-[#b7954f]',
    label: 'Common',
  },
  rare: {
    border: 'border-[#1d75b0]',
    badge: 'bg-[#d9effc] text-[#0d4d7a] border-[#1d75b0]',
    label: 'Rare',
  },
  epic: {
    border: 'border-[#8a3db3]',
    badge: 'bg-[#f2e2fa] text-[#5d1e80] border-[#8a3db3]',
    label: 'Epic',
  },
  legendary: {
    border: 'border-[#c88612]',
    badge: 'bg-[#ffefc0] text-[#784603] border-[#c88612]',
    label: 'Legendary',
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

  return (
    <div data-testid="wardrobe-view" className="royal-screen">
      <img src={royalMenu.url('courtyard')} alt="" aria-hidden="true" className="royal-screen-backdrop" />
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

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3 lg:flex-row lg:overflow-hidden lg:px-6">
        {/* Left: Live Royal King Stage */}
        <aside className="royal-parchment flex w-full shrink-0 flex-col gap-3 p-3.5 lg:w-[370px] lg:overflow-y-auto xl:w-[420px]">
          <div className="flex items-center justify-between">
            <h2 className="font-royal text-xs font-black uppercase text-[#14304f]">
              Active Royal King Stage
            </h2>
            {equipNotice && (
              <span
                data-testid="wardrobe-equip-notice"
                className="rounded border border-[#198256] bg-[#dcf7e8] px-2 py-0.5 text-[10px] font-extrabold text-[#0c5436]"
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
            <span className="mr-1 text-[10px] font-extrabold uppercase text-[#684d27]">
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
            <p className="font-royal text-[10px] font-black uppercase tracking-wider text-[#6a4c22]">
              Equipped Royal Loadout
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">King Skin</dt>
                <dd className="truncate font-black text-[#122e4c]">{activeSkinName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">Weapon Finish</dt>
                <dd className="truncate font-black text-[#122e4c]">{activeWeaponSkinName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">Trail</dt>
                <dd className="truncate font-black text-[#0f5d8f]">{activeTrailName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">Explosion</dt>
                <dd className="truncate font-black text-[#9e470c]">{activeExplosionName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">Kill Banner</dt>
                <dd className="truncate font-black text-[#65248a]">{activeBannerName}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-[#755a34]">Emotes</dt>
                <dd className="truncate font-black text-[#0c6642]">
                  {snapshot.loadout.emoteIds.length} Equipped
                </dd>
              </div>
            </dl>
          </div>
        </aside>

        {/* Right: 6 Slot Tabs + Owned & Locked Items */}
        <section className="royal-parchment flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b-2 border-[#c8a156] bg-[#f1dfaf] p-2.5">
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
                  <span className="rounded bg-black/15 px-1.5 py-0.5 font-mono text-[10px]">
                    {counts.owned}/{counts.total}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <h3 className="mb-2.5 font-royal text-xs font-black uppercase text-[#5c3d15]">
              Owned {SLOT_TABS.find((s) => s.id === activeSlot)?.label} ({slotItems.owned.length})
            </h3>

            {slotItems.owned.length === 0 ? (
              <div className="royal-parchment-inset flex flex-col items-center justify-center py-10 text-center">
                <p className="text-sm font-extrabold text-[#473725]">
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
                  const imgUrl = resolveAssetUrl(item.assetId, assets);

                  return (
                    <div
                      key={item.id}
                      data-testid={`wardrobe-item-${item.id}`}
                      className={`flex flex-col justify-between rounded-lg border-2 bg-[#fffbf0] p-3 transition ${
                        isEquipped ? 'border-[#158056] ring-2 ring-[#158056]/40' : rarity.border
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
                            className="inline-flex items-center gap-0.5 rounded-full border border-[#158056] bg-[#dcf7e8] px-2 py-0.5 text-[10px] font-black uppercase text-[#0c5436]"
                          >
                            <Check className="h-3 w-3" />
                            Equipped
                          </span>
                        )}
                      </div>

                      <div className="royal-parchment-inset my-2.5 flex h-20 items-center justify-center">
                        {imgUrl ? (
                          <img src={imgUrl} alt={item.name} className="h-16 w-16 object-contain" />
                        ) : (
                          <div
                            className="h-12 w-12 rounded-full border-2 border-[#7b5824]"
                            style={{ backgroundColor: item.previewColor }}
                          />
                        )}
                      </div>

                      <div>
                        <h4 className="truncate font-royal text-sm font-black text-[#122e4c]">
                          {item.name}
                        </h4>
                        <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-[11px] text-[#534231]">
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
              <div className="mt-6 border-t-2 border-[#d1b06e] pt-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#6d5228]">
                    <Lock className="h-3.5 w-3.5" />
                    Available in Royal Store &amp; Battle Pass ({slotItems.locked.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      playUiSoundSafe('click');
                      onOpenStore();
                    }}
                    className="text-[11px] font-extrabold uppercase text-[#0e578c] hover:underline"
                  >
                    Go to Store →
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                  {slotItems.locked.map((item) => {
                    const rarity = RARITY_STYLES[item.rarity];
                    const imgUrl = resolveAssetUrl(item.assetId, assets);
                    return (
                      <div
                        key={item.id}
                        className="royal-parchment-inset flex items-center gap-2.5 p-2.5 opacity-85 transition hover:opacity-100"
                      >
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#c69f55] bg-[#fffaf0]">
                          {imgUrl ? (
                            <img src={imgUrl} alt={item.name} className="h-9 w-9 object-contain opacity-75" />
                          ) : (
                            <div
                              className="h-7 w-7 rounded-full opacity-75"
                              style={{ backgroundColor: item.previewColor }}
                            />
                          )}
                          <Lock className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[#102d50] p-0.5 text-[#ffe187]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span
                            className={`inline-block rounded border px-1 py-0.2 text-[9px] font-extrabold uppercase ${rarity.badge}`}
                          >
                            {rarity.label}
                          </span>
                          <p className="truncate text-xs font-black text-[#1d2e38]">{item.name}</p>
                          <button
                            type="button"
                            onClick={() => {
                              playUiSoundSafe('click');
                              onOpenStore();
                            }}
                            className="mt-0.5 text-[10px] font-extrabold uppercase text-[#0e578c] hover:underline"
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
