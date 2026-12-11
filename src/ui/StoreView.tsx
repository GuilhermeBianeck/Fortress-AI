import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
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
import {
  detectBillingPlatform,
  fetchLocalizedStoreProducts,
  getCachedLocalizedStorePrices,
  type CheckoutResult,
  type CheckoutSession,
  type LocalizedStorePrice,
  type ProfileStore,
} from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { COURTYARD_THEMES, resolveCourtyardTheme } from '@sprites/courtyardThemes';
import { COSMETIC_SHOWCASE_ART, PAGE_BACKDROPS, resolveGemBundleArt } from '@sprites/aaaArt';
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
import { RoyalTreasureChestGraphic } from './RoyalOrnament';

export interface StoreViewProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  christmasThemeEnabled?: boolean;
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
  { id: 'character_skin', label: 'Heroes' },
  { id: 'weapon_skin', label: 'Weapons' },
  { id: 'trail', label: 'Trails' },
  { id: 'explosion', label: 'Explosions' },
  { id: 'emote', label: 'Emotes' },
  { id: 'kill_banner', label: 'Banners' },
  { id: 'courtyard_theme', label: 'Scenery' },
  { id: 'companion_relic', label: 'Companions' },
  { id: 'gems', label: 'Gem Vault' },
];

const CATEGORY_LABELS: Record<CosmeticCategory, string> = {
  character_skin: 'Medieval Hero',
  weapon_skin: 'Weapon Relic Finish',
  trail: 'Projectile Trail',
  explosion: 'Explosion VFX',
  emote: 'Battle Emote',
  kill_banner: 'Heraldic Banner',
  courtyard_theme: 'Castle Scenery',
  companion_relic: 'Companion Mascot',
};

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

const VALID_EMOTES = new Set<EmoteId>([
  'gg',
  'boom',
  'sweat',
  'taunt',
  'crown',
  'freeze',
  'bullseye',
  'tavern',
  'jester',
]);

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
    courtyardThemeId: baseLoadout.courtyardThemeId,
    companionId: baseLoadout.companionId,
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
    case 'courtyard_theme':
      merged.courtyardThemeId = previewItem.id;
      break;
    case 'companion_relic':
      merged.companionId = previewItem.id;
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

export const StoreView: React.FC<StoreViewProps> = ({
  profileStore,
  assets,
  christmasThemeEnabled = true,
  onBack,
}) => {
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
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [checkoutModalResult, setCheckoutModalResult] = useState<CheckoutResult | null>(null);
  const billingPlatform = useMemo(() => detectBillingPlatform(), []);
  const isNativeStore =
    billingPlatform === 'ios_app_store' || billingPlatform === 'google_play';
  const [localizedPrices, setLocalizedPrices] = useState<Record<string, LocalizedStorePrice>>(() =>
    getCachedLocalizedStorePrices(),
  );

  useEffect(() => {
    if (!isNativeStore) return;
    let active = true;
    void fetchLocalizedStoreProducts(profileStore.store.getGemBundles()).then((map) => {
      if (active && Object.keys(map).length > 0) {
        setLocalizedPrices(map);
      }
    });
    return () => {
      active = false;
    };
  }, [isNativeStore, profileStore]);

  useEffect(() => {
    platform.trackEvent('store_viewed', 'store', { tab: 'all' });
  }, [platform]);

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
    platform.trackEvent('store_item_clicked', 'store', {
      itemId: item.id,
      category: item.category,
      currency: item.currency,
      price: item.price,
      action: 'buy',
    });
    const result = profileStore.purchaseItem(item.id);
    if (result.success) {
      playUiSoundSafe('purchase');
      platform.trackEvent('cosmetic_purchased', 'store', {
        itemId: item.id,
        category: item.category,
        currency: item.currency,
        price: item.price,
      });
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

  const handleRestorePurchases = async (): Promise<void> => {
    if (restoreBusy) return;
    playUiSoundSafe('click');
    setRestoreBusy(true);
    try {
      const res = await profileStore.restorePurchases();
      setFeedback({
        kind: res.success ? 'success' : 'error',
        text: res.message,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to restore purchases right now.',
      });
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleOpenBundleCheckout = async (bundle: GemBundle): Promise<void> => {
    playUiSoundSafe('click');
    if (pSnap.isChildSafeMode) {
      setFeedback({
        kind: 'error',
        text: 'Kid-Safe Mode (<13): In-App Purchases require verified parental consent.',
      });
      return;
    }
    platform.trackEvent('store_item_clicked', 'store', {
      bundleId: bundle.id,
      priceUsd: bundle.priceUsd,
      gems: bundle.gems + bundle.bonusGems,
    });
    setCheckoutBusy(true);
    setCheckoutModalResult(null);
    try {
      const session = await profileStore.startGemBundleCheckout(bundle);
      platform.trackEvent('checkout_started', 'store', {
        bundleId: bundle.id,
        priceUsd: bundle.priceUsd,
        gems: bundle.gems + bundle.bonusGems,
      });

      // Inside iOS App Store / Google Play native builds, immediately trigger StoreKit 2 / Play Billing sheet!
      if (isNativeStore) {
        const result = await profileStore.completeGemCheckout(session.sessionId, 'confirm');
        if (result.status === 'confirmed') {
          playUiSoundSafe('purchase');
          platform.trackEvent('checkout_completed', 'store', {
            bundleId: bundle.id,
            priceUsd: bundle.priceUsd,
            grantedGems: result.grantedGems,
          });
          setFeedback({
            kind: 'success',
            text:
              result.message ??
              `Purchase confirmed! +${result.grantedGems.toLocaleString()} Gems added to your vault.`,
          });
        } else if (result.status === 'cancelled') {
          setFeedback({ kind: 'info', text: 'Purchase cancelled. No charge was made.' });
        } else {
          platform.trackEvent('checkout_failed', 'store', {
            bundleId: bundle.id,
            priceUsd: bundle.priceUsd,
          });
          setFeedback({
            kind: 'error',
            text: result.error ?? 'In-App Purchase could not be completed.',
          });
        }
        return;
      }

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
        platform.trackEvent('checkout_completed', 'store', {
          bundleId: checkoutSession.bundle.id,
          priceUsd: checkoutSession.bundle.priceUsd,
          grantedGems: result.grantedGems,
        });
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
        platform.trackEvent('checkout_failed', 'store', {
          bundleId: checkoutSession.bundle.id,
          priceUsd: checkoutSession.bundle.priceUsd,
        });
        setCheckoutModalResult(result);
        setFeedback({
          kind: 'error',
          text: result.error ?? 'Simulated payment authorization failed. No charge was made.',
        });
      } else {
        playUiSoundSafe('click');
        platform.trackEvent('checkout_cancelled', 'store', {
          bundleId: checkoutSession.bundle.id,
          priceUsd: checkoutSession.bundle.priceUsd,
        });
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
  const activeCourtyard = resolveCourtyardTheme(previewLoadout.courtyardThemeId);
  const storeBackdropUrl =
    activeTab === 'courtyard_theme' || selectedItem?.category === 'courtyard_theme'
      ? activeCourtyard.imageUrl
      : christmasThemeEnabled
        ? PAGE_BACKDROPS.christmasTreasury
        : PAGE_BACKDROPS.store;

  return (
    <div data-testid="store-view" className="royal-screen">
      <img src={storeBackdropUrl} alt="" aria-hidden="true" className="royal-screen-backdrop" />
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

      {/* Royal Navy Category Bar */}
      <nav className="royal-subbar flex shrink-0 items-center gap-1.5 overflow-x-auto px-4 py-2 lg:px-6">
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
          className={`relative z-10 mx-4 mt-2.5 flex shrink-0 items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold lg:mx-6 ${
            feedback.kind === 'success'
              ? 'border-[#4ee89d] bg-[#0a3c29]/95 text-[#d6ffea]'
              : feedback.kind === 'error'
                ? 'border-[#ff7366] bg-[#4b1214]/95 text-[#ffe1de]'
                : 'border-[#5ec8ff] bg-[#0b2e57]/95 text-[#dcf3ff]'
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
            <div className="royal-card-sapphire flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3.5">
                <RoyalTreasureChestGraphic
                  imageUrl={resolveGemBundleArt('gems_sovereign')}
                  className="h-16 w-16 shrink-0"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <Gem className="h-5 w-5 text-[#78e8ff]" />
                    <h2 className="royal-title text-base uppercase">Royal Gem Vault &amp; Bundles</h2>
                  </div>
                  <p className="mt-1 text-xs text-[#d6e8f8]">
                    {billingPlatform === 'ios_app_store'
                      ? 'Gems unlock strictly cosmetic King regalia, trails, detonations, and the Premium Battle Pass via Apple App Store In-App Purchases.'
                      : billingPlatform === 'google_play'
                        ? 'Gems unlock strictly cosmetic King regalia, trails, detonations, and the Premium Battle Pass via Google Play Billing.'
                        : 'Gems unlock strictly cosmetic King regalia, trails, detonations, and the Premium Battle Pass. Strictly Zero Pay-to-Win (+0 combat stats).'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="restore-purchases-btn"
                  disabled={restoreBusy}
                  onClick={() => void handleRestorePurchases()}
                  className="royal-btn-brass !min-h-[34px] px-3 text-[11px] font-extrabold uppercase"
                >
                  <RotateCcw className={`h-3.5 w-3.5 ${restoreBusy ? 'animate-spin' : ''}`} />
                  <span>{restoreBusy ? 'Restoring...' : 'Restore Purchases'}</span>
                </button>
                <span className="royal-seal-green">
                  {billingPlatform === 'ios_app_store'
                    ? 'App Store IAP'
                    : billingPlatform === 'google_play'
                      ? 'Google Play Billing'
                      : 'Zero-P2W Verified'}
                </span>
              </div>
            </div>

            {pSnap.isChildSafeMode && (
              <div
                data-testid="gem-vault-coppa-lock"
                className="flex items-center gap-2 rounded-xl border-2 border-[#fbbf24]/75 bg-[#451a03]/90 px-4 py-2.5 text-xs font-bold text-[#fde68a]"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#facc15]" />
                <span>
                  Kid-Safe Mode (&lt;13) is active: Real-money In-App Purchases are locked without
                  Verifiable Parental Consent.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {gemBundles.map((bundle) => {
                const totalGems = bundle.gems + bundle.bonusGems;
                const isBest = bundle.badge === 'BEST VALUE';
                const isStarter = Boolean(bundle.oneTimeOffer);
                const gemsPerUsd = Math.round(totalGems / Math.max(0.01, bundle.priceUsd));
                const localized = localizedPrices[bundle.id];
                const displayPrice = localized?.priceString ?? `$${bundle.priceUsd.toFixed(2)} USD`;
                const bundleArtUrl = resolveGemBundleArt(bundle.id);
                return (
                  <div
                    key={bundle.id}
                    data-testid={`gem-bundle-${bundle.id}`}
                    className={`${isBest ? 'royal-card-gold' : 'royal-card-sapphire'} group relative flex flex-col justify-between p-4 transition hover:-translate-y-1`}
                  >
                    {bundle.badge && (
                      <span
                        className={`absolute right-2.5 top-2.5 z-10 rounded-full border-2 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-md ${
                          isBest
                            ? 'border-[#fff2b5] bg-gradient-to-b from-[#ffe276] to-[#d98d12] text-[#261403]'
                            : isStarter
                              ? 'border-[#86efac] bg-gradient-to-b from-[#16a34a] to-[#065f46] text-[#f0fdf4]'
                              : 'border-[#82e2ff] bg-gradient-to-b from-[#2590fa] to-[#0f4ca8] text-[#ffffff]'
                        }`}
                      >
                        {bundle.badge}
                      </span>
                    )}

                    <div className="flex flex-col items-center text-center">
                      <div className="relative mt-4 h-28 w-28 overflow-hidden rounded-2xl border-2 border-[#f0c050]/75 bg-[#071429] shadow-[0_8px_24px_rgba(40,172,255,0.34)] transition-transform duration-300 group-hover:scale-105">
                        <img
                          src={bundleArtUrl}
                          alt={bundle.name}
                          className="h-full w-full object-cover"
                        />
                        <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/20" />
                      </div>

                      <h3 className="mt-3 font-royal text-sm font-black uppercase text-[#ffe694]">
                        {bundle.name}
                      </h3>

                      <div className="mt-1.5 flex items-baseline gap-1">
                        <span className="font-mono text-2xl font-black text-[#72e6ff]">
                          {totalGems.toLocaleString()}
                        </span>
                        <span className="text-xs font-extrabold uppercase text-[#a8daf2]">Gems</span>
                      </div>

                      <div className="mt-1 h-5 text-[11px] font-bold">
                        {bundle.bonusGems > 0 ? (
                          <span className="rounded border border-[#4ee89d]/70 bg-[#0b4730] px-2 py-0.5 text-[#a8ffd4]">
                            {bundle.gems.toLocaleString()} + {bundle.bonusGems.toLocaleString()} Bonus
                          </span>
                        ) : (
                          <span className="text-[#9cb6d4]">Standard Pouch</span>
                        )}
                      </div>

                      <p className="mt-1 text-[10px] font-bold text-[#9fc3e6]">
                        {gemsPerUsd} Gems / $1.00 USD
                      </p>
                    </div>

                    <button
                      type="button"
                      data-testid={`buy-bundle-${bundle.id}`}
                      disabled={checkoutBusy || pSnap.isChildSafeMode}
                      onClick={() => void handleOpenBundleCheckout(bundle)}
                      className={
                        isBest
                          ? 'royal-btn-gold mt-5 w-full text-sm uppercase'
                          : 'royal-btn-sapphire mt-5 w-full text-sm uppercase'
                      }
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>{pSnap.isChildSafeMode ? 'Locked (<13)' : displayPrice}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </main>
      ) : (
        <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3 pb-[max(18px,env(safe-area-inset-bottom,0px))] lg:flex-row lg:overflow-hidden lg:px-6">
          {/* Cosmetic Catalog Grid */}
          <section className="shrink-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {displayedItems.map((item) => {
                const rarity = RARITY_STYLES[item.rarity];
                const isOwned = ownedSet.has(item.id);
                const isEquipped = profileStore.isEquipped(item.id);
                const isSelected = selectedItem?.id === item.id;
                const canAfford = profileStore.store.canAfford(item.id);
                const imgUrl = COSMETIC_SHOWCASE_ART[item.id] ?? resolveAssetUrl(item.assetId, assets);

                return (
                  <div
                    key={item.id}
                    data-testid={`store-item-card-${item.id}`}
                    onClick={() => {
                      setSelectedItemId(item.id);
                      platform.trackEvent('store_item_clicked', 'store', {
                        itemId: item.id,
                        category: item.category,
                        currency: item.currency,
                        price: item.price,
                        action: 'preview',
                      });
                    }}
                    className={`royal-parchment group relative flex cursor-pointer flex-col justify-between p-3 transition ${
                      isSelected
                        ? '!border-[#7ce3ff] ring-2 ring-[#49b4ff]/80 shadow-[0_0_20px_rgba(40,152,255,0.45)]'
                        : `${rarity.border} hover:-translate-y-0.5`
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
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#ffcf56] bg-[#5c3906] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#ffe899]">
                            <Star className="h-2.5 w-2.5" />
                            Hot
                          </span>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-[#72e0ff] bg-[#104682] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#d8f6ff]">
                            <Eye className="h-2.5 w-2.5" />
                            Live
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="royal-parchment-inset my-2.5 flex h-20 items-center justify-center overflow-hidden">
                      {item.category === 'courtyard_theme' && COURTYARD_THEMES[item.id] ? (
                        <img
                          src={COURTYARD_THEMES[item.id]!.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                      ) : imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={item.name}
                          className="h-16 w-16 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)] transition-transform group-hover:scale-105"
                        />
                      ) : (
                        <div
                          className="h-12 w-12 rounded-full border-2 border-[#e3b046]"
                          style={{ backgroundColor: item.previewColor }}
                        />
                      )}
                    </div>

                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#9db8d6]">
                        {item.archetypeTag ? `${item.archetypeTag} • ${CATEGORY_LABELS[item.category]}` : CATEGORY_LABELS[item.category]}
                      </p>
                      <h3 className="truncate font-royal text-sm font-black text-[#fff4d4]">
                        {item.name}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-[11px] leading-snug text-[#bfd4ee]">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#e3b046]/30 pt-2.5">
                      <div className="flex items-center gap-1">
                        {item.price === 0 ? (
                          <span className="text-xs font-black uppercase text-[#5cf2a4]">Starter</span>
                        ) : (
                          <>
                            {item.currency === 'gold' ? (
                              goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />
                            ) : gemsIconUrl ? (
                              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4" />
                            ) : (
                              <Gem className="h-3.5 w-3.5 text-[#72e6ff]" />
                            )}
                            <span
                              className={`font-mono text-xs font-black ${
                                item.currency === 'gold' ? 'text-[#ffe078]' : 'text-[#7ce6ff]'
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
              <span className="font-royal text-xs font-black uppercase text-[#ffe694]">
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
                      <span className="rounded border border-[#e0ae46]/55 bg-[#122647] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#ffe494]">
                        {CATEGORY_LABELS[selectedItem.category]}
                      </span>
                    </div>
                    <h2 className="mt-1.5 truncate font-royal text-base font-black text-[#fff4d4]">
                      {selectedItem.name}
                    </h2>
                  </div>

                  {(COSMETIC_SHOWCASE_ART[selectedItem.id] ?? resolveAssetUrl(selectedItem.assetId, assets)) && (
                    <img
                      src={(COSMETIC_SHOWCASE_ART[selectedItem.id] ?? resolveAssetUrl(selectedItem.assetId, assets))!}
                      alt={selectedItem.name}
                      className="h-12 w-12 shrink-0 rounded-lg border border-[#e0ae46]/65 bg-[#0a1b36] p-1 object-contain"
                    />
                  )}
                </div>

                <p className="text-xs leading-relaxed text-[#c3d8f0]">{selectedItem.description}</p>

                <div className="flex items-center justify-between rounded-lg border border-[#4ee89d]/65 bg-[#0a3c29] px-2.5 py-1.5 text-[11px] font-bold text-[#c7ffe2]">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#061124]/82 p-4 backdrop-blur-sm"
        >
          <div className="royal-plaque-shell max-w-md">
            <span className="royal-plaque-corner is-tl" aria-hidden="true" />
            <span className="royal-plaque-corner is-tr" aria-hidden="true" />
            <span className="royal-plaque-corner is-bl" aria-hidden="true" />
            <span className="royal-plaque-corner is-br" aria-hidden="true" />
            <div className="royal-plaque-body overflow-hidden">
            <div className="flex items-center justify-between border-b-2 border-[#e7b546]/70 bg-gradient-to-b from-[#1a3463] to-[#0d1f3f] px-5 py-4 text-[#fff4d2]">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#ffe187]" />
                <div>
                  <h3 className="royal-title text-sm uppercase">
                    {billingPlatform === 'ios_app_store'
                      ? 'App Store Checkout'
                      : billingPlatform === 'google_play'
                        ? 'Google Play Checkout'
                        : 'Royal Gem Checkout'}
                  </h3>
                  <p className="text-[10px] font-bold uppercase text-[#88f2bd]">
                    {billingPlatform === 'ios_app_store'
                      ? 'Apple StoreKit 2 • Zero-P2W Regalia'
                      : billingPlatform === 'google_play'
                        ? 'Google Play Billing • Zero-P2W Regalia'
                        : 'Sandbox Test Mode • Zero Real Charge'}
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
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border-2 border-[#e0ae46]/75 bg-[#0c1f3d]">
                  {gemsIconUrl ? (
                    <img src={gemsIconUrl} alt="Gems" className="h-9 w-9 object-contain" />
                  ) : (
                    <Gem className="h-8 w-8 text-[#72e6ff]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-royal text-sm font-black text-[#fff4d4]">
                    {checkoutSession.bundle.name}
                  </p>
                  <p className="text-xs font-extrabold text-[#7ce6ff]">
                    {checkoutSession.totalGems.toLocaleString()} Total Gems
                    {checkoutSession.bundle.bonusGems > 0 && (
                      <span className="ml-1 text-[#63f2a8]">
                        ({checkoutSession.bundle.gems} + {checkoutSession.bundle.bonusGems} bonus)
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#9ab4d2]">
                    Session: {checkoutSession.sessionId}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-black text-[#ffe07a]">
                    ${checkoutSession.amountUsd.toFixed(2)}
                  </p>
                  <p className="text-[10px] font-bold uppercase text-[#9ab4d2]">Mock USD</p>
                </div>
              </div>

              {checkoutModalResult?.status === 'failed' && (
                <div
                  data-testid="checkout-error-banner"
                  className="flex items-start gap-2.5 rounded-lg border-2 border-[#ff7366] bg-[#4b1214] p-3 text-xs text-[#ffe1de]"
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
                    className="rounded-lg border-2 border-[#f2be48] bg-[#4a2e08] p-3 text-xs font-bold text-[#ffefc2]"
                  >
                    COPPA Parental Consent Required: Real-money Gem purchases are locked in Kid-Safe
                    Mode (&lt;13) until a parent completes verification.
                  </div>
                )}

                {!pSnap.isChildSafeMode && pSnap.privacyContext.jurisdiction === 'EU_EEA_UK' && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#e0ae46]/65 bg-[#0a1b37] p-2.5 text-[11px] text-[#dbe9f8]">
                    <input
                      type="checkbox"
                      checked={euWaiverAccepted}
                      onChange={(e) => setEuWaiverAccepted(e.target.checked)}
                      data-testid="eu-withdrawal-waiver-checkbox"
                      className="mt-0.5 accent-[#2897ff]"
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
        </div>
      )}
    </div>
  );
};
