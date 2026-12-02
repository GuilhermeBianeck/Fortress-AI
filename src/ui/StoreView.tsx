import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  Gem,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { CheckoutResult, CheckoutSession, ProfileStore } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { royalMenu } from '@sprites/royalMenu';
import type {
  CosmeticCategory,
  CosmeticLoadout,
  EmoteId,
  GemBundle,
  RarityTier,
  StoreItem,
} from '@shared/types';
import { RigPreviewCanvas } from './RigPreviewCanvas';
import { getPlatformClient } from '../platform/platformClient';

export interface StoreViewProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  onBack: () => void;
}

type StoreTab = 'featured' | 'all' | CosmeticCategory | 'gems';

interface FeedbackBanner {
  kind: 'success' | 'error' | 'info';
  text: string;
}

const STORE_TABS: ReadonlyArray<{ id: StoreTab; label: string }> = [
  { id: 'featured', label: 'Featured' },
  { id: 'all', label: 'All Regalia' },
  { id: 'character_skin', label: 'Kings' },
  { id: 'weapon_skin', label: 'Weapons' },
  { id: 'trail', label: 'Trails' },
  { id: 'explosion', label: 'Explosions' },
  { id: 'emote', label: 'Emotes' },
  { id: 'kill_banner', label: 'Banners' },
  { id: 'gems', label: 'Gem Vault' },
];

const CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  character_skin: 'Royal King Skin',
  weapon_skin: 'Weapon Finish',
  trail: 'Projectile Trail',
  explosion: 'Explosion VFX',
  emote: 'Battle Emote',
  kill_banner: 'Kill Banner',
};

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

const VALID_EMOTES = new Set<EmoteId>(['gg', 'boom', 'sweat', 'taunt', 'crown', 'freeze']);

function resolveAssetUrl(assetId: string, assets: LoadedAssets | null): string | null {
  const fromGlobal = getAssetUrl(assetId);
  if (fromGlobal) return fromGlobal;
  const entry = assets?.entriesById.get(assetId);
  return entry ? `/${entry.path}` : null;
}

function playUiSoundSafe(kind: 'click' | 'purchase'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound(kind);
  } catch {
    // Safe fallback
  }
}

function mergePreviewCosmetic(
  baseLoadout: Readonly<CosmeticLoadout>,
  previewItem: StoreItem | null,
): CosmeticLoadout {
  const merged: CosmeticLoadout = {
    characterSkinId: baseLoadout.characterSkinId,
    weaponSkinId: baseLoadout.weaponSkinId,
    trailId: baseLoadout.trailId,
    explosionId: baseLoadout.explosionId,
    emoteIds: [...baseLoadout.emoteIds],
    killBannerId: baseLoadout.killBannerId,
  };
  if (!previewItem) return merged;

  switch (previewItem.category) {
    case 'character_skin':
      merged.characterSkinId = previewItem.id;
      break;
    case 'weapon_skin':
      merged.weaponSkinId = previewItem.id;
      break;
    case 'trail':
      merged.trailId = previewItem.id;
      break;
    case 'explosion':
      merged.explosionId = previewItem.id;
      break;
    case 'kill_banner':
      merged.killBannerId = previewItem.id;
      break;
    case 'emote': {
      const candidate = previewItem.id.replace(/^emote_/, '') as EmoteId;
      if (VALID_EMOTES.has(candidate) && !merged.emoteIds.includes(candidate)) {
        merged.emoteIds = [candidate, ...merged.emoteIds];
      }
      break;
    }
  }
  return merged;
}

export const StoreView: React.FC<StoreViewProps> = ({ profileStore, assets, onBack }) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const platform = getPlatformClient();
  const pSnap = useSyncExternalStore(platform.subscribe, platform.getSnapshot);
  const [euWaiverAccepted, setEuWaiverAccepted] = useState(false);

  const [activeTab, setActiveTab] = useState<StoreTab>('all');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(() => {
    const featured = profileStore.store.getFeaturedItems();
    return featured[0]?.id ?? profileStore.store.getAllItems()[0]?.id ?? null;
  });
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const [checkoutSession, setCheckoutSession] = useState<CheckoutSession | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutModalResult, setCheckoutModalResult] = useState<CheckoutResult | null>(null);

  const goldIconUrl = resolveAssetUrl('ui_gold', assets);
  const gemsIconUrl = resolveAssetUrl('ui_gems', assets);

  const ownedSet = useMemo(() => new Set(snapshot.ownedCosmeticIds), [snapshot.ownedCosmeticIds]);
  const gemBundles = useMemo(() => profileStore.store.getGemBundles(), [profileStore]);

  const displayedItems = useMemo((): readonly StoreItem[] => {
    if (activeTab === 'gems') return [];
    if (activeTab === 'featured') return profileStore.store.getFeaturedItems();
    if (activeTab === 'all') {
      const all = [...profileStore.store.getAllItems()];
      return all.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    }
    return profileStore.store.getItemsByCategory(activeTab);
  }, [activeTab, profileStore]);

  const selectedItem = useMemo((): StoreItem | null => {
    if (selectedItemId) {
      const found = profileStore.store.getItem(selectedItemId);
      if (found) return found;
    }
    return displayedItems[0] ?? profileStore.store.getAllItems()[0] ?? null;
  }, [selectedItemId, displayedItems, profileStore]);

  const previewLoadout = useMemo(
    () => mergePreviewCosmetic(snapshot.loadout, selectedItem),
    [snapshot.loadout, selectedItem],
  );

  const handleSelectTab = (tab: StoreTab): void => {
    playUiSoundSafe('click');
    setActiveTab(tab);
    if (tab !== 'gems') {
      const nextItems =
        tab === 'featured'
          ? profileStore.store.getFeaturedItems()
          : tab === 'all'
            ? profileStore.store.getAllItems()
            : profileStore.store.getItemsByCategory(tab);
      if (
        nextItems.length > 0 &&
        (!selectedItem || (tab !== 'all' && tab !== 'featured' && selectedItem.category !== tab))
      ) {
        setSelectedItemId(nextItems[0]!.id);
      }
    }
  };

  const handleBuyItem = (item: StoreItem): void => {
    setSelectedItemId(item.id);
    const result = profileStore.purchaseItem(item.id);
    if (result.success) {
      playUiSoundSafe('purchase');
      setFeedback({
        kind: 'success',
        text: `Unlocked "${item.name}"! Click Equip to wear it in battle.`,
      });
    } else if (result.error === 'INSUFFICIENT_FUNDS') {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'error',
        text: result.message ?? `Insufficient ${item.currency} for "${item.name}".`,
      });
    } else {
      setFeedback({
        kind: 'info',
        text: result.message ?? `Unable to purchase "${item.name}".`,
      });
    }
  };

  const handleEquipItem = (item: StoreItem): void => {
    setSelectedItemId(item.id);
    const result = profileStore.equipCosmetic(item.id);
    if (result.success) {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'success',
        text: `Equipped "${item.name}" to your Royal Loadout!`,
      });
    } else {
      setFeedback({
        kind: 'error',
        text: result.message ?? `Could not equip "${item.name}".`,
      });
    }
  };

  const handleOpenBundleCheckout = async (bundle: GemBundle): Promise<void> => {
    playUiSoundSafe('click');
    setCheckoutBusy(true);
    setCheckoutModalResult(null);
    try {
      const session = await profileStore.startGemBundleCheckout(bundle);
      setCheckoutSession(session);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to start checkout session.',
      });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleCheckoutAction = async (outcome: 'confirm' | 'fail' | 'cancel'): Promise<void> => {
    if (!checkoutSession || checkoutBusy) return;
    if (outcome === 'cancel' && checkoutSession.status !== 'pending') {
      setCheckoutSession(null);
      setCheckoutModalResult(null);
      return;
    }

    setCheckoutBusy(true);
    try {
      const result = await profileStore.completeGemCheckout(checkoutSession.sessionId, outcome);
      const updatedSession = profileStore.paymentProvider.getSession(checkoutSession.sessionId);
      if (updatedSession) setCheckoutSession(updatedSession);

      if (outcome === 'confirm' && result.status === 'confirmed') {
        playUiSoundSafe('purchase');
        setFeedback({
          kind: 'success',
          text:
            result.message ??
            `Purchase confirmed! +${result.grantedGems.toLocaleString()} Gems added to your vault.`,
        });
        setCheckoutSession(null);
        setCheckoutModalResult(null);
      } else if (outcome === 'fail') {
        playUiSoundSafe('click');
        setCheckoutModalResult(result);
        setFeedback({
          kind: 'error',
          text: result.error ?? 'Simulated payment authorization failed. No charge was made.',
        });
      } else {
        playUiSoundSafe('click');
        setFeedback({
          kind: 'info',
          text: result.message ?? 'Checkout cancelled. No gems granted and no charge made.',
        });
        setCheckoutSession(null);
        setCheckoutModalResult(null);
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Checkout error occurred.',
      });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleRetryCheckout = async (): Promise<void> => {
    if (!checkoutSession || checkoutBusy) return;
    await handleOpenBundleCheckout(checkoutSession.bundle);
  };

  const selectedOwned = selectedItem ? ownedSet.has(selectedItem.id) : false;
  const selectedEquipped = selectedItem ? profileStore.isEquipped(selectedItem.id) : false;
  const selectedCanAfford = selectedItem ? profileStore.store.canAfford(selectedItem.id) : false;

  return (
    <div data-testid="store-view" className="royal-screen">
      <img src={royalMenu.url('courtyard')} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      {/* Royal Navy & Gold Header */}
      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="store-back-btn"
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
              <ShoppingBag className="h-5 w-5 text-[#ffe187]" />
              <h1 className="royal-title text-base sm:text-xl">ROYAL TREASURY &amp; STORE</h1>
            </div>
            <p className="hidden text-[11px] text-[#e7d6a8] sm:block">
              Royal regalia, weapon finishes, trails &amp; detonations with live 60 FPS preview.
            </p>
          </div>
        </div>

        <div data-testid="zero-p2w-badge" className="royal-seal-green">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>100% Cosmetic — Zero Pay-to-Win</span>
        </div>

        <div className="flex items-center gap-2">
          <div data-testid="wallet-gold" className="royal-wallet-pill text-xs sm:text-sm">
            {goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4 object-contain" />}
            <span>{snapshot.balances.gold.toLocaleString()}</span>
            <span className="text-[10px] uppercase text-[#e6c97a]">Gold</span>
          </div>

          <div data-testid="wallet-gems" className="royal-wallet-pill text-xs sm:text-sm">
            {gemsIconUrl ? (
              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4 object-contain" />
            ) : (
              <Gem className="h-4 w-4 text-[#9ae6ff]" />
            )}
            <span className="text-[#9ae6ff]">{snapshot.balances.gems.toLocaleString()}</span>
            <span className="text-[10px] uppercase text-[#88d4f5]">Gems</span>
          </div>

          <button
            type="button"
            onClick={() => handleSelectTab('gems')}
            className="royal-btn-sapphire !min-h-[36px] px-3 text-xs uppercase"
          >
            + Gems
          </button>
        </div>
      </header>

      {/* Royal Parchment Category Bar */}
      <nav className="relative z-10 flex shrink-0 items-center gap-1.5 overflow-x-auto border-b-2 border-[#c69a4b] bg-[#f4e4bc]/95 px-4 py-2 lg:px-6">
        {STORE_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          const isGems = tab.id === 'gems';
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`store-tab-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={
                isActive
                  ? isGems
                    ? 'royal-btn-sapphire !min-h-[36px] shrink-0 px-3 text-xs uppercase'
                    : 'royal-btn-gold !min-h-[36px] shrink-0 px-3 text-xs uppercase'
                  : 'royal-btn-parchment !min-h-[36px] shrink-0 px-3 text-xs font-extrabold uppercase'
              }
            >
              {tab.id === 'featured' && <Star className="h-3.5 w-3.5" />}
              {isGems && <Gem className="h-3.5 w-3.5" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Live Feedback Banner */}
      {feedback && (
        <div
          data-testid="store-feedback-banner"
          className={`relative z-10 mx-4 mt-2.5 flex shrink-0 items-center justify-between gap-3 rounded-lg border-2 px-3.5 py-2 text-xs font-extrabold lg:mx-6 ${
            feedback.kind === 'success'
              ? 'border-[#158056] bg-[#dcf7e8] text-[#0c5436]'
              : feedback.kind === 'error'
                ? 'border-[#b92b21] bg-[#fde4e1] text-[#801911]'
                : 'border-[#176ea6] bg-[#dff1fc] text-[#0e4b73]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : feedback.kind === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <Sparkles className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {feedback.kind === 'error' && activeTab !== 'gems' && (
              <button
                type="button"
                onClick={() => handleSelectTab('gems')}
                className="royal-btn-sapphire !min-h-[28px] px-2.5 text-[11px] uppercase"
              >
                Get Gems
              </button>
            )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="rounded p-1 hover:bg-black/10"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {activeTab === 'gems' ? (
        <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 py-4 lg:px-6">
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="royal-navy-panel flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <div className="flex items-center gap-2">
                  <Gem className="h-5 w-5 text-[#8ee2ff]" />
                  <h2 className="royal-title text-base uppercase">Royal Gem Vault &amp; Bundles</h2>
                </div>
                <p className="mt-1 text-xs text-[#e3d7b8]">
                  Gems unlock strictly cosmetic King regalia, trails, detonations, and the Premium
                  Battle Pass. Powered by safe sandbox Mock Checkout — zero real charges.
                </p>
              </div>
              <span className="royal-seal-green">Sandbox Demo Mode</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {gemBundles.map((bundle) => {
                const totalGems = bundle.gems + bundle.bonusGems;
                const isBest = bundle.badge === 'BEST VALUE';
                return (
                  <div
                    key={bundle.id}
                    data-testid={`gem-bundle-${bundle.id}`}
                    className={`royal-parchment relative flex flex-col justify-between p-4 transition hover:-translate-y-0.5 ${
                      isBest ? 'ring-2 ring-[#e5b342]' : ''
                    }`}
                  >
                    {bundle.badge && (
                      <span
                        className={`absolute -top-2.5 right-3 rounded-full border-2 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                          isBest
                            ? 'border-[#fff2b5] bg-[#d99518] text-[#261403]'
                            : 'border-[#f5d07a] bg-[#14558a] text-[#fff6d6]'
                        }`}
                      >
                        {bundle.badge}
                      </span>
                    )}

                    <div className="flex flex-col items-center text-center">
                      <div className="royal-parchment-inset mt-2 flex h-20 w-20 items-center justify-center rounded-xl">
                        {gemsIconUrl ? (
                          <img src={gemsIconUrl} alt={bundle.name} className="h-12 w-12 object-contain" />
                        ) : (
                          <Gem className="h-10 w-10 text-[#1572ab]" />
                        )}
                      </div>

                      <h3 className="mt-3 font-royal text-sm font-black uppercase text-[#14304f]">
                        {bundle.name}
                      </h3>

                      <div className="mt-2 flex items-baseline gap-1">
                        <span className="font-mono text-2xl font-black text-[#0f5c91]">
                          {totalGems.toLocaleString()}
                        </span>
                        <span className="text-xs font-extrabold uppercase text-[#3b6a8a]">Gems</span>
                      </div>

                      <div className="mt-1 h-5 text-[11px] font-bold">
                        {bundle.bonusGems > 0 ? (
                          <span className="rounded border border-[#198256] bg-[#dcf7e8] px-2 py-0.5 text-[#0d5939]">
                            {bundle.gems.toLocaleString()} + {bundle.bonusGems.toLocaleString()} Bonus
                          </span>
                        ) : (
                          <span className="text-[#69563c]">Standard Starter Pouch</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`buy-bundle-${bundle.id}`}
                      disabled={checkoutBusy}
                      onClick={() => void handleOpenBundleCheckout(bundle)}
                      className={
                        isBest
                          ? 'royal-btn-gold mt-5 w-full text-sm uppercase'
                          : 'royal-btn-sapphire mt-5 w-full text-sm uppercase'
                      }
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>${bundle.priceUsd.toFixed(2)} USD</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </main>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3 lg:flex-row lg:overflow-hidden lg:px-6">
          {/* Cosmetic Catalog Grid */}
          <section className="min-h-0 flex-1 lg:overflow-y-auto lg:pr-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {displayedItems.map((item) => {
                const rarity = RARITY_STYLES[item.rarity];
                const isOwned = ownedSet.has(item.id);
                const isEquipped = profileStore.isEquipped(item.id);
                const isSelected = selectedItem?.id === item.id;
                const canAfford = profileStore.store.canAfford(item.id);
                const imgUrl = resolveAssetUrl(item.assetId, assets);

                return (
                  <div
                    key={item.id}
                    data-testid={`store-item-card-${item.id}`}
                    onClick={() => setSelectedItemId(item.id)}
                    className={`royal-parchment group relative flex cursor-pointer flex-col justify-between p-3 transition ${
                      isSelected ? 'ring-3 ring-[#125d94]' : `${rarity.border} hover:-translate-y-0.5`
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${rarity.badge}`}
                      >
                        {rarity.label}
                      </span>
                      <div className="flex items-center gap-1">
                        {item.featured && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#c88612] bg-[#fff0c2] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#7a4703]">
                            <Star className="h-2.5 w-2.5" />
                            Hot
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#14659c] bg-[#d6eefc] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#0e4770]">
                            <Eye className="h-2.5 w-2.5" />
                            Live
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="royal-parchment-inset my-2.5 flex h-20 items-center justify-center">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          className="h-16 w-16 object-contain transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="h-12 w-12 rounded-full border-2 border-[#7b5824]"
                          style={{ backgroundColor: item.previewColor }}
                        />
                      )}
                    </div>

                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#6e522c]">
                        {CATEGORY_LABELS[item.category]}
                      </p>
                      <h3 className="truncate font-royal text-sm font-black text-[#172c40]">
                        {item.name}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-[11px] leading-snug text-[#534231]">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#d1b06e] pt-2.5">
                      <div className="flex items-center gap-1">
                        {item.price === 0 ? (
                          <span className="text-xs font-black uppercase text-[#0f6d46]">Starter</span>
                        ) : (
                          <>
                            {item.currency === 'gold' ? (
                              goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />
                            ) : gemsIconUrl ? (
                              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4" />
                            ) : (
                              <Gem className="h-3.5 w-3.5 text-[#146ea6]" />
                            )}
                            <span
                              className={`font-mono text-xs font-black ${
                                item.currency === 'gold' ? 'text-[#8c5206]' : 'text-[#0e578c]'
                              }`}
                            >
                              {item.price.toLocaleString()}
                            </span>
                          </>
                        )}
                      </div>

                      {isOwned ? (
                        <button
                          type="button"
                          data-testid={`equip-item-${item.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleEquipItem(item);
                          }}
                          className={
                            isEquipped
                              ? 'royal-btn-emerald !min-h-[32px] px-2.5 text-[11px] uppercase'
                              : 'royal-btn-sapphire !min-h-[32px] px-2.5 text-[11px] uppercase'
                          }
                        >
                          {isEquipped && <Check className="h-3.5 w-3.5" />}
                          <span>{isEquipped ? 'Equipped' : 'Equip'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`buy-item-${item.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleBuyItem(item);
                          }}
                          className={
                            canAfford
                              ? item.currency === 'gold'
                                ? 'royal-btn-gold !min-h-[32px] px-3 text-[11px] uppercase'
                                : 'royal-btn-sapphire !min-h-[32px] px-3 text-[11px] uppercase'
                              : 'royal-btn-crimson !min-h-[32px] px-3 text-[11px] uppercase'
                          }
                        >
                          <span>Buy</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right Sticky Royal Preview Sidebar */}
          <aside className="royal-parchment flex w-full shrink-0 flex-col gap-3 p-3.5 lg:w-[360px] lg:overflow-y-auto xl:w-[400px]">
            <div className="flex items-center justify-between">
              <span className="font-royal text-xs font-black uppercase text-[#14304f]">
                Live Royal King Preview
              </span>
              {selectedItem && (
                <button
                  type="button"
                  onClick={() => setSelectedItemId(null)}
                  className="royal-btn-parchment !min-h-[28px] px-2 py-0.5 text-[10px] font-bold uppercase"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Equipped Look</span>
                </button>
              )}
            </div>

            <RigPreviewCanvas
              cosmetics={previewLoadout}
              weaponId="mortar"
              assets={assets}
              width={360}
              height={210}
              showTestFireButton
            />

            {selectedItem && (
              <div className="royal-parchment-inset flex flex-col gap-2.5 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                          RARITY_STYLES[selectedItem.rarity].badge
                        }`}
                      >
                        {RARITY_STYLES[selectedItem.rarity].label}
                      </span>
                      <span className="rounded border border-[#c69f55] bg-[#fff9e8] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#5c4322]">
                        {CATEGORY_LABELS[selectedItem.category]}
                      </span>
                    </div>
                    <h2 className="mt-1.5 truncate font-royal text-base font-black text-[#122e4c]">
                      {selectedItem.name}
                    </h2>
                  </div>

                  {resolveAssetUrl(selectedItem.assetId, assets) && (
                    <img
                      src={resolveAssetUrl(selectedItem.assetId, assets)!}
                      alt={selectedItem.name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#c69a4b] bg-[#fffaf0] p-1 object-contain"
                    />
                  )}
                </div>

                <p className="text-xs leading-relaxed text-[#473827]">{selectedItem.description}</p>

                <div className="flex items-center justify-between rounded-lg border border-[#198256] bg-[#dcf7e8] px-2.5 py-1.5 text-[11px] font-bold text-[#0c5436]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Purely Visual Regalia
                  </span>
                  <span className="font-mono text-[10px] font-black">+0 Combat Stats</span>
                </div>

                {selectedOwned ? (
                  <button
                    type="button"
                    data-testid="sidebar-equip-btn"
                    onClick={() => handleEquipItem(selectedItem)}
                    className={
                      selectedEquipped
                        ? 'royal-btn-emerald w-full text-xs uppercase'
                        : 'royal-btn-sapphire w-full text-xs uppercase'
                    }
                  >
                    {selectedEquipped ? (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Currently Equipped</span>
                      </>
                    ) : (
                      <span>Equip {selectedItem.name}</span>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="sidebar-buy-btn"
                    onClick={() => handleBuyItem(selectedItem)}
                    className={
                      selectedCanAfford
                        ? selectedItem.currency === 'gold'
                          ? 'royal-btn-gold w-full text-xs uppercase'
                          : 'royal-btn-sapphire w-full text-xs uppercase'
                        : 'royal-btn-crimson w-full text-xs uppercase'
                    }
                  >
                    <span>
                      Buy for {selectedItem.price.toLocaleString()}{' '}
                      {selectedItem.currency === 'gold' ? 'Gold' : 'Gems'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Interactive Sandbox Mock Checkout Modal */}
      {checkoutSession && (
        <div
          data-testid="mock-checkout-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#091c34]/75 p-4 backdrop-blur-sm"
        >
          <div className="royal-parchment w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between border-b-2 border-[#e2b55a] bg-[#102d50] px-5 py-4 text-[#fff4d2]">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#ffe187]" />
                <div>
                  <h3 className="royal-title text-sm uppercase">Mock Gem Checkout</h3>
                  <p className="text-[10px] font-bold uppercase text-[#88f2bd]">
                    Sandbox Provider • Zero Real Payment
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCheckoutAction('cancel')}
                className="royal-btn-brass !min-h-[34px] !w-[34px] !p-0"
                aria-label="Close checkout"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="royal-parchment-inset flex items-center gap-3.5 p-3.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#c69a4b] bg-[#fffaf0]">
                  {gemsIconUrl ? (
                    <img src={gemsIconUrl} alt="Gems" className="h-9 w-9 object-contain" />
                  ) : (
                    <Gem className="h-8 w-8 text-[#146ea6]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-royal text-sm font-black text-[#122e4c]">
                    {checkoutSession.bundle.name}
                  </p>
                  <p className="text-xs font-extrabold text-[#0f5c91]">
                    {checkoutSession.totalGems.toLocaleString()} Total Gems
                    {checkoutSession.bundle.bonusGems > 0 && (
                      <span className="ml-1 text-[#0f6d46]">
                        ({checkoutSession.bundle.gems} + {checkoutSession.bundle.bonusGems} bonus)
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#6d593a]">
                    Session: {checkoutSession.sessionId}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-black text-[#8f4c09]">
                    ${checkoutSession.amountUsd.toFixed(2)}
                  </p>
                  <p className="text-[10px] font-bold uppercase text-[#6d593a]">Mock USD</p>
                </div>
              </div>

              {checkoutModalResult?.status === 'failed' && (
                <div
                  data-testid="checkout-error-banner"
                  className="flex items-start gap-2.5 rounded-lg border-2 border-[#b92b21] bg-[#fde4e1] p-3 text-xs text-[#7d1710]"
                >
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="flex-1">
                    <p className="font-black uppercase">Payment Failed</p>
                    <p className="mt-0.5">
                      {checkoutModalResult.error ??
                        'Simulated payment authorization failed. No charge was made.'}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {pSnap.isChildSafeMode && (
                  <div
                    data-testid="coppa-checkout-lock"
                    className="rounded-lg border-2 border-[#b9771d] bg-[#fef3c7] p-3 text-xs font-bold text-[#78350f]"
                  >
                    COPPA Parental Consent Required: Real-money Gem purchases are locked in Kid-Safe
                    Mode (&lt;13) until a parent completes verification.
                  </div>
                )}

                {!pSnap.isChildSafeMode && pSnap.privacyContext.jurisdiction === 'EU_EEA_UK' && (
                  <label className="flex cursor-pointer items-start gap-2 rounded border border-[#c69a4b] bg-[#fff7de] p-2.5 text-[11px] text-[#3a2a14]">
                    <input
                      type="checkbox"
                      checked={euWaiverAccepted}
                      onChange={(e) => setEuWaiverAccepted(e.target.checked)}
                      data-testid="eu-withdrawal-waiver-checkbox"
                      className="mt-0.5 accent-[#14598f]"
                    />
                    <span>
                      I request immediate delivery of digital Gems and acknowledge waiving the EU
                      14-day right of withdrawal once Gems are credited.
                    </span>
                  </label>
                )}

                {checkoutSession.status === 'pending' ? (
                  <>
                    <button
                      type="button"
                      data-testid="checkout-confirm-btn"
                      disabled={
                        checkoutBusy ||
                        pSnap.isChildSafeMode ||
                        (pSnap.privacyContext.jurisdiction === 'EU_EEA_UK' && !euWaiverAccepted)
                      }
                      onClick={() => void handleCheckoutAction('confirm')}
                      className="royal-btn-emerald w-full text-xs uppercase sm:text-sm"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Confirm Purchase (+{checkoutSession.totalGems.toLocaleString()} Gems)</span>
                    </button>

                    <button
                      type="button"
                      data-testid="checkout-fail-btn"
                      disabled={checkoutBusy}
                      onClick={() => void handleCheckoutAction('fail')}
                      className="royal-btn-crimson w-full text-xs uppercase"
                    >
                      <AlertTriangle className="h-4 w-4" />
                      <span>Simulate Payment Failure</span>
                    </button>

                    <button
                      type="button"
                      data-testid="checkout-cancel-btn"
                      disabled={checkoutBusy}
                      onClick={() => void handleCheckoutAction('cancel')}
                      className="royal-btn-parchment w-full text-xs font-extrabold uppercase"
                    >
                      <span>Cancel</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      data-testid="checkout-retry-btn"
                      disabled={checkoutBusy}
                      onClick={() => void handleRetryCheckout()}
                      className="royal-btn-sapphire w-full text-xs uppercase"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Try Again (New Session)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="checkout-cancel-btn"
                      onClick={() => {
                        setCheckoutSession(null);
                        setCheckoutModalResult(null);
                      }}
                      className="royal-btn-parchment w-full text-xs font-extrabold uppercase"
                    >
                      <span>Close</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
