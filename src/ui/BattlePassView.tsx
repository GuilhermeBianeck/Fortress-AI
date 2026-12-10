import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Crown,
  Gem,
  Gift,
  Lock,
  ShieldCheck,
  Snowflake,
  Sparkles,
  X,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { BattlePassRewardItem, BattlePassTrack, ProfileStore } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { COSMETIC_SHOWCASE_ART, HERO_BANNER_ART, PAGE_BACKDROPS } from '@sprites/aaaArt';
import type { RarityTier } from '@shared/types';
import { RoyalXpShieldCrest } from './RoyalOrnament';

export interface BattlePassViewProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  onBack: () => void;
}

interface FeedbackState {
  kind: 'success' | 'error';
  text: string;
}

const RARITY_BADGE: Record<RarityTier, string> = {
  common: 'bg-[#1c2d4a] text-[#e5d2a4] border-[#c49b4a]',
  rare: 'bg-[#0e396b] text-[#9be4ff] border-[#49b4ff]',
  epic: 'bg-[#3c1963] text-[#ecc4ff] border-[#c06eff]',
  legendary: 'bg-[#5c3906] text-[#ffe899] border-[#ffcf56]',
  mythic: 'bg-gradient-to-r from-[#7f1d1d] via-[#9333ea] to-[#b45309] text-[#fef08a] border-[#ffe082]',
};

function resolveAssetUrl(assetId: string, assets: LoadedAssets | null): string | null {
  const fromGlobal = getAssetUrl(assetId);
  if (fromGlobal) return fromGlobal;
  const entry = assets?.entriesById.get(assetId);
  return entry ? `/${entry.path}` : null;
}

function playUiSoundSafe(kind: 'click' | 'purchase' | 'quest_claim' | 'christmas'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    if (kind === 'christmas') {
      audio.soundBank.playChristmasJingle();
    } else {
      audio.soundBank.playUiSound(kind);
    }
  } catch {
    // Safe fallback
  }
}

export const BattlePassView: React.FC<BattlePassViewProps> = ({
  profileStore,
  assets,
  onBack,
}) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const bp = snapshot.battlePass;
  const tiers = useMemo(() => profileStore.battlePass.getTiers(), [profileStore]);
  const claimedFreeSet = useMemo(() => new Set(bp.claimedFreeTiers), [bp.claimedFreeTiers]);
  const claimedPremiumSet = useMemo(
    () => new Set(bp.claimedPremiumTiers),
    [bp.claimedPremiumTiers],
  );
  const ownedCosmeticsSet = useMemo(
    () => new Set(snapshot.ownedCosmeticIds),
    [snapshot.ownedCosmeticIds],
  );

  const goldIconUrl = resolveAssetUrl('ui_gold', assets);
  const gemsIconUrl = resolveAssetUrl('ui_gems', assets);
  const bpBadgeUrl = resolveAssetUrl('ui_bp_badge', assets);

  const handleUnlockPremium = (): void => {
    const res = profileStore.unlockPremiumBattlePass();
    if (res.success) {
      playUiSoundSafe('purchase');
      setFeedback({
        kind: 'success',
        text: res.message ?? `Unlocked ${bp.seasonName} Premium Battle Pass!`,
      });
    } else {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'error',
        text:
          res.message ??
          `Need ${bp.premiumPriceGems} Gems to unlock Premium Pass (have ${snapshot.balances.gems}).`,
      });
    }
  };

  const handleClaim = (tier: number, track: BattlePassTrack): void => {
    const res = profileStore.claimBattlePassReward(tier, track);
    if (res.success) {
      playUiSoundSafe(bp.seasonId.includes('christmas') ? 'christmas' : 'quest_claim');
      setFeedback({
        kind: 'success',
        text: res.message ?? `Claimed Tier ${tier} (${track}) reward!`,
      });
    } else {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'error',
        text: res.message ?? `Unable to claim Tier ${tier} (${track}) reward.`,
      });
    }
  };

  const handleClaimAll = (): void => {
    const claimable = profileStore.battlePass.getClaimableRewards();
    if (claimable.length === 0) return;
    let claimedCount = 0;
    let totalGold = 0;
    let totalGems = 0;
    let cosmeticsUnlocked = 0;
    let duplicateRefunds = 0;
    for (const entry of claimable) {
      const res = profileStore.claimBattlePassReward(entry.tier, entry.track);
      if (res.success) {
        claimedCount += 1;
        if (res.duplicateCompensation) {
          duplicateRefunds += 1;
          if (res.duplicateCompensation.currency === 'gold') {
            totalGold += res.duplicateCompensation.amount;
          } else {
            totalGems += res.duplicateCompensation.amount;
          }
        } else if (res.reward?.kind === 'gold') {
          totalGold += res.reward.amount ?? 0;
        } else if (res.reward?.kind === 'gems') {
          totalGems += res.reward.amount ?? 0;
        } else if (res.reward?.kind === 'cosmetic') {
          cosmeticsUnlocked += 1;
        }
      }
    }
    if (claimedCount > 0) {
      playUiSoundSafe('quest_claim');
      const parts: string[] = [];
      if (totalGold > 0) parts.push(`+${totalGold.toLocaleString()} Gold`);
      if (totalGems > 0) parts.push(`+${totalGems.toLocaleString()} Gems`);
      if (cosmeticsUnlocked > 0) {
        parts.push(`${cosmeticsUnlocked} Cosmetic${cosmeticsUnlocked === 1 ? '' : 's'}`);
      }
      if (duplicateRefunds > 0) {
        parts.push(`${duplicateRefunds} duplicate${duplicateRefunds === 1 ? '' : 's'} refunded`);
      }
      const detail = parts.length > 0 ? `: ${parts.join(', ')}` : '';
      setFeedback({
        kind: 'success',
        text: `Claimed ${claimedCount} Battle Pass reward${claimedCount === 1 ? '' : 's'}${detail}!`,
      });
    }
  };

  const handleQuickEquip = (itemId: string): void => {
    const res = profileStore.equipCosmetic(itemId);
    if (res.success) {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'success',
        text: res.message ?? 'Equipped Royal Regalia!',
      });
    }
  };

  const renderRewardPreview = (reward: BattlePassRewardItem): React.ReactNode => {
    if (reward.kind === 'gold') {
      return goldIconUrl ? (
        <img src={goldIconUrl} alt={reward.label} className="h-9 w-9 object-contain" />
      ) : (
        <span className="h-7 w-7 rounded-full bg-amber-400 shadow" />
      );
    }
    if (reward.kind === 'gems') {
      return gemsIconUrl ? (
        <img src={gemsIconUrl} alt={reward.label} className="h-9 w-9 object-contain" />
      ) : (
        <Gem className="h-7 w-7 text-[#1572ab]" />
      );
    }
    const storeItem = reward.itemId ? profileStore.store.getItem(reward.itemId) : undefined;
    const showcaseUrl = reward.itemId ? COSMETIC_SHOWCASE_ART[reward.itemId] : undefined;
    if (showcaseUrl) {
      return (
        <img
          src={showcaseUrl}
          alt={reward.label}
          className="h-10 w-10 rounded-md object-cover"
        />
      );
    }
    const itemUrl = storeItem ? resolveAssetUrl(storeItem.assetId, assets) : null;
    if (itemUrl) {
      return <img src={itemUrl} alt={reward.label} className="h-10 w-10 object-contain" />;
    }
    return (
      <div
        className="h-8 w-8 rounded-full border border-[#805a21]"
        style={{ backgroundColor: storeItem?.previewColor ?? '#1d75b0' }}
      />
    );
  };

  const progressPct = Math.round(bp.progressToNextTier * 100);
  const isMaxTier = bp.currentTier >= bp.maxTier;
  const isChristmasSeason = bp.seasonId.includes('christmas');
  const seasonBannerSrc = isChristmasSeason
    ? HERO_BANNER_ART.seasonChristmas
    : HERO_BANNER_ART.season2;
  const seasonBackdropSrc = isChristmasSeason
    ? PAGE_BACKDROPS.christmasTreasury
    : PAGE_BACKDROPS.battlepass;

  return (
    <div data-testid="battlepass-view" className="royal-screen">
      <img src={seasonBackdropSrc} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="bp-back-btn"
            onClick={() => {
              playUiSoundSafe('click');
              onBack();
            }}
            className="royal-btn-brass text-xs uppercase"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2.5">
            {bpBadgeUrl ? (
              <img src={bpBadgeUrl} alt="Battle Pass" className="h-9 w-9 object-contain" />
            ) : (
              <Crown className="h-7 w-7 text-[#ffe187]" />
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="royal-title text-base sm:text-xl">{bp.seasonName.toUpperCase()}</h1>
                <span className="royal-seal-green hidden md:inline-flex">
                  <ShieldCheck className="h-3 w-3" />
                  <span>100% Cosmetic</span>
                </span>
              </div>
              <p className="text-[11px] text-[#e7d6a8]">
                20 Royal Tiers • Free &amp; Premium Tracks • Earn XP from Battles &amp; Quests
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div data-testid="bp-wallet-gold" className="royal-wallet-pill text-xs sm:text-sm">
            {goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />}
            <span>{snapshot.balances.gold.toLocaleString()}</span>
          </div>

          <div data-testid="bp-wallet-gems" className="royal-wallet-pill text-xs sm:text-sm">
            {gemsIconUrl ? (
              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4" />
            ) : (
              <Gem className="h-4 w-4 text-[#9ae6ff]" />
            )}
            <span className="text-[#9ae6ff]">{snapshot.balances.gems.toLocaleString()}</span>
          </div>
        </div>
      </header>

      {/* AAA Painted Christmas Season 3 Key-Art Hero Showcase & Progress Strip */}
      <section className="relative z-10 shrink-0 px-4 pt-3 lg:px-6">
        <div
          className={`royal-hero-banner flex min-h-[156px] flex-col justify-between gap-3 px-4 py-3.5 sm:min-h-[184px] sm:px-5 sm:py-4 ${
            isChristmasSeason ? '!border-[#fde047] shadow-[0_0_28px_rgba(220,38,38,0.34)]' : ''
          }`}
        >
          <img
            src={seasonBannerSrc}
            alt={bp.seasonName}
            aria-hidden="true"
            className="royal-hero-banner-img object-[center_26%] opacity-95"
          />
          <div className="royal-hero-banner-scrim" aria-hidden="true" />

          {/* Top Floating Season Emblem */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 backdrop-blur-xs ${
                isChristmasSeason
                  ? 'border-[#fde047]/85 bg-gradient-to-r from-[#88131d]/90 to-[#14532d]/88'
                  : 'border-[#ffe28a]/75 bg-[#081730]/80'
              }`}
            >
              {isChristmasSeason ? (
                <Snowflake className="h-3.5 w-3.5 text-[#fef08a]" />
              ) : (
                <Crown className="h-3.5 w-3.5 text-[#ffd966]" />
              )}
              <span className="font-royal text-[11px] font-black uppercase tracking-wider text-[#fff2c2]">
                {bp.seasonName}
              </span>
            </div>
            <span className="hidden rounded-full border border-[#fde047]/70 bg-[#072042]/84 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#fef08a] backdrop-blur-xs sm:inline-flex">
              {isChristmasSeason
                ? 'Star of Winter (Tier 10) • Golden Reindeer (Tier 15) • Saint Nicholas Sovereign (Tier 20)'
                : 'Merlin Starweaver (Tier 10) • Freya Suncrest (Tier 20)'}
            </span>
          </div>

          {/* Bottom Progress & Actions Bar */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-[240px] flex-1 items-center gap-3">
              <RoyalXpShieldCrest className="h-11 w-11 shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)]" />
              <div
                data-testid="bp-current-tier"
                className="flex h-11 min-w-[82px] flex-col items-center justify-center rounded-xl border-2 border-[#f2be46] bg-gradient-to-b from-[#2b2416]/95 to-[#121622]/95 px-3 shadow-lg backdrop-blur-xs"
              >
                <span className="text-[9px] font-bold uppercase tracking-widest text-[#f3d48c]">
                  Tier
                </span>
                <span className="font-mono text-base font-black leading-none text-[#ffe694]">
                  {bp.currentTier}
                  <span className="text-xs font-bold text-[#9fc3eb]">/{bp.maxTier}</span>
                </span>
              </div>

              <div className="flex-1 rounded-xl border border-[#e7b546]/45 bg-[#061226]/82 px-3.5 py-2 backdrop-blur-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-royal font-black uppercase text-[#ffe694] drop-shadow">
                    {isMaxTier ? 'Maximum Season Tier Reached!' : `Progress to Tier ${bp.currentTier + 1}`}
                  </span>
                  <span data-testid="bp-xp-label" className="font-mono font-black text-[#78e8ff]">
                    {bp.xp.toLocaleString()} / {bp.nextTierXp.toLocaleString()} XP
                  </span>
                </div>
                <div className="royal-xp-bar-track mt-1.5">
                  <div
                    className="royal-xp-bar-fill"
                    style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {snapshot.claimableBattlePassCount > 0 && (
                <button
                  type="button"
                  data-testid="claim-all-bp-btn"
                  onClick={handleClaimAll}
                  className="royal-btn-emerald text-xs uppercase"
                >
                  <Gift className="h-4 w-4" />
                  <span>Claim All ({snapshot.claimableBattlePassCount})</span>
                </button>
              )}

              {bp.premiumUnlocked ? (
                <div
                  data-testid="premium-bp-active-badge"
                  className="royal-card-gold inline-flex items-center gap-2 px-4 py-2 text-xs font-black uppercase text-[#ffe492]"
                >
                  <Crown className="h-4 w-4 text-[#ffd269]" />
                  <span>Premium Pass Active</span>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="unlock-premium-bp-btn"
                  onClick={handleUnlockPremium}
                  className="royal-btn-gold text-xs uppercase"
                >
                  <Crown className="h-4 w-4" />
                  <span>Unlock Premium ({bp.premiumPriceGems} Gems)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          data-testid="bp-feedback-banner"
          className={`relative z-10 mx-4 mt-2.5 flex shrink-0 items-center justify-between gap-3 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold lg:mx-6 ${
            feedback.kind === 'success'
              ? 'border-[#4ee89d] bg-[#0a3c29]/95 text-[#d6ffea]'
              : 'border-[#ff7366] bg-[#4b1214]/95 text-[#ffe1de]'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2">
            {feedback.kind === 'success' && snapshot.claimableBattlePassCount > 0 && (
              <button
                type="button"
                onClick={handleClaimAll}
                className="royal-btn-emerald !min-h-[28px] px-2.5 text-[11px] uppercase"
              >
                <Gift className="h-3.5 w-3.5" />
                <span>Claim All ({snapshot.claimableBattlePassCount})</span>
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

      {/* 20-Tier Dual Track Grid */}
      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 py-3.5 lg:px-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-5">
          {tiers.map((tierDef) => {
            const tierReached = bp.currentTier >= tierDef.tier;
            const isCurrentTier = bp.currentTier === tierDef.tier;
            const freeClaimed = claimedFreeSet.has(tierDef.tier);
            const freeClaimable = tierReached && !freeClaimed;
            const premiumClaimed = claimedPremiumSet.has(tierDef.tier);
            const premiumClaimable = tierReached && bp.premiumUnlocked && !premiumClaimed;

            const freeCosmeticItem =
              tierDef.freeReward.kind === 'cosmetic' && tierDef.freeReward.itemId
                ? profileStore.store.getItem(tierDef.freeReward.itemId)
                : undefined;
            const premiumCosmeticItem =
              tierDef.premiumReward.kind === 'cosmetic' && tierDef.premiumReward.itemId
                ? profileStore.store.getItem(tierDef.premiumReward.itemId)
                : undefined;

            const freeDuplicateComp =
              !freeClaimed &&
              freeCosmeticItem &&
              ownedCosmeticsSet.has(freeCosmeticItem.id)
                ? profileStore.battlePass.getDuplicateCosmeticCompensation(freeCosmeticItem.id)
                : null;
            const premiumDuplicateComp =
              !premiumClaimed &&
              premiumCosmeticItem &&
              ownedCosmeticsSet.has(premiumCosmeticItem.id)
                ? profileStore.battlePass.getDuplicateCosmeticCompensation(premiumCosmeticItem.id)
                : null;

            return (
              <div
                key={tierDef.tier}
                data-testid={`bp-tier-card-${tierDef.tier}`}
                className={`royal-parchment flex flex-col overflow-hidden ${
                  isCurrentTier
                    ? '!border-[#7ce3ff] ring-2 ring-[#49b4ff]/80 shadow-[0_0_20px_rgba(40,152,255,0.45)]'
                    : ''
                }`}
              >
                {/* Tier Header */}
                <div
                  className={`flex items-center justify-between border-b border-[#e4b144]/55 px-3 py-1.5 ${
                    tierReached
                      ? 'bg-gradient-to-r from-[#193b70] to-[#10264c] text-[#ffe594]'
                      : 'bg-[#09152b] text-[#8fa9c9]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-royal text-xs font-black uppercase">
                      Tier {tierDef.tier}
                    </span>
                    {tierReached ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#5cf2a4]" />
                    ) : (
                      <Lock className="h-3 w-3 opacity-70" />
                    )}
                  </div>
                  <span className="font-mono text-[10px] font-bold opacity-85">
                    {tierDef.xpRequired.toLocaleString()} XP
                  </span>
                </div>

                {/* FREE TRACK */}
                <div
                  className={`flex flex-1 flex-col justify-between border-b border-[#e4b144]/35 bg-[#0c1d3b] p-2.5 ${
                    freeClaimable
                      ? 'ring-1 ring-inset ring-[#4ee89d]/85 shadow-[inset_0_0_16px_rgba(78,232,157,0.16)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="rounded border border-[#56a8e8]/60 bg-[#0e3260] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#9fe2ff]">
                      Free Track
                    </span>
                    <div className="flex items-center gap-1">
                      {freeClaimable && (
                        <span className="rounded border border-[#5cf2a4] bg-[#0a4a31] px-1.5 py-0.2 text-[9px] font-black uppercase text-[#b8ffe0]">
                          Ready
                        </span>
                      )}
                      {freeCosmeticItem && (
                        <span
                          className={`rounded border px-1 py-0.2 text-[9px] font-extrabold uppercase ${
                            RARITY_BADGE[freeCosmeticItem.rarity]
                          }`}
                        >
                          {freeCosmeticItem.rarity}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="my-2 flex items-center gap-2.5">
                    <div className="royal-parchment-inset flex h-12 w-12 shrink-0 items-center justify-center">
                      {renderRewardPreview(tierDef.freeReward)}
                    </div>
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-xs font-extrabold leading-tight text-[#f4f8ff]">
                        {tierDef.freeReward.label}
                      </p>
                      {freeDuplicateComp && (
                        <p className="mt-0.5 text-[10px] font-bold text-[#78e8ff]">
                          Owned → +{freeDuplicateComp.amount.toLocaleString()}{' '}
                          {freeDuplicateComp.currency === 'gems' ? 'Gems' : 'Gold'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`claim-bp-free-${tierDef.tier}`}
                      disabled={!freeClaimable}
                      onClick={() => handleClaim(tierDef.tier, 'free')}
                      className={
                        freeClaimed
                          ? 'royal-btn-parchment !min-h-[32px] flex-1 px-2 text-[11px] font-extrabold uppercase'
                          : freeClaimable
                            ? 'royal-btn-emerald !min-h-[32px] flex-1 px-2 text-[11px] uppercase'
                            : 'royal-btn-parchment !min-h-[32px] flex-1 px-2 text-[11px] font-bold uppercase'
                      }
                    >
                      {freeClaimed ? (
                        <>
                          <Check className="h-3 w-3 text-[#5cf2a4]" />
                          <span>Claimed</span>
                        </>
                      ) : freeClaimable ? (
                        <>
                          <Sparkles className="h-3 w-3" />
                          <span>Claim</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          <span>Locked</span>
                        </>
                      )}
                    </button>

                    {freeClaimed &&
                      freeCosmeticItem &&
                      !profileStore.isEquipped(freeCosmeticItem.id) && (
                        <button
                          type="button"
                          onClick={() => handleQuickEquip(freeCosmeticItem.id)}
                          className="royal-btn-sapphire !min-h-[32px] px-2 text-[10px] uppercase"
                        >
                          Equip
                        </button>
                      )}
                  </div>
                </div>

                {/* PREMIUM TRACK */}
                <div
                  className={`flex flex-1 flex-col justify-between p-2.5 ${
                    bp.premiumUnlocked
                      ? 'bg-gradient-to-b from-[#2f230e] to-[#1a1409]'
                      : 'bg-gradient-to-b from-[#201a11] to-[#121118]'
                  } ${
                    premiumClaimable
                      ? 'ring-2 ring-inset ring-[#ffd45c]/90 shadow-[inset_0_0_20px_rgba(255,208,74,0.22)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded border border-[#f5c249] bg-[#593807] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#ffe899]">
                      <Crown className="h-2.5 w-2.5" />
                      Royal Premium
                    </span>
                    <div className="flex items-center gap-1">
                      {premiumClaimable && (
                        <span className="rounded border border-[#fff0a8] bg-[#804d06] px-1.5 py-0.2 text-[9px] font-black uppercase text-[#fff3b8]">
                          Ready
                        </span>
                      )}
                      {premiumCosmeticItem && (
                        <span
                          className={`rounded border px-1 py-0.2 text-[9px] font-extrabold uppercase ${
                            RARITY_BADGE[premiumCosmeticItem.rarity]
                          }`}
                        >
                          {premiumCosmeticItem.rarity}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="my-2 flex items-center gap-2.5">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 border-[#e8b444] bg-[#0c192e]">
                      {renderRewardPreview(tierDef.premiumReward)}
                      {!bp.premiumUnlocked && (
                        <Lock className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[#09152b] p-0.5 text-[#ffe187]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-xs font-extrabold leading-tight text-[#ffe9ad]">
                        {tierDef.premiumReward.label}
                      </p>
                      {premiumDuplicateComp && (
                        <p className="mt-0.5 text-[10px] font-bold text-[#78e8ff]">
                          Owned → +{premiumDuplicateComp.amount.toLocaleString()}{' '}
                          {premiumDuplicateComp.currency === 'gems' ? 'Gems' : 'Gold'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid={`claim-bp-premium-${tierDef.tier}`}
                      disabled={!premiumClaimable}
                      onClick={() => handleClaim(tierDef.tier, 'premium')}
                      className={
                        premiumClaimed
                          ? 'royal-btn-parchment !min-h-[32px] flex-1 px-2 text-[11px] font-extrabold uppercase'
                          : premiumClaimable
                            ? 'royal-btn-gold !min-h-[32px] flex-1 px-2 text-[11px] uppercase'
                            : 'royal-btn-parchment !min-h-[32px] flex-1 px-2 text-[11px] font-bold uppercase'
                      }
                    >
                      {premiumClaimed ? (
                        <>
                          <Check className="h-3 w-3 text-[#ffe078]" />
                          <span>Claimed</span>
                        </>
                      ) : premiumClaimable ? (
                        <>
                          <Crown className="h-3 w-3" />
                          <span>Claim</span>
                        </>
                      ) : !bp.premiumUnlocked ? (
                        <>
                          <Lock className="h-3 w-3" />
                          <span>Premium</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          <span>Locked</span>
                        </>
                      )}
                    </button>

                    {premiumClaimed &&
                      premiumCosmeticItem &&
                      !profileStore.isEquipped(premiumCosmeticItem.id) && (
                        <button
                          type="button"
                          onClick={() => handleQuickEquip(premiumCosmeticItem.id)}
                          className="royal-btn-sapphire !min-h-[32px] px-2 text-[10px] uppercase"
                        >
                          Equip
                        </button>
                      )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
