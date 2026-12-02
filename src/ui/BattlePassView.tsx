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
  Sparkles,
  X,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { BattlePassRewardItem, BattlePassTrack, ProfileStore } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { royalMenu } from '@sprites/royalMenu';
import type { RarityTier } from '@shared/types';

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
  common: 'bg-[#efe1be] text-[#554122] border-[#b7954f]',
  rare: 'bg-[#d9effc] text-[#0d4d7a] border-[#1d75b0]',
  epic: 'bg-[#f2e2fa] text-[#5d1e80] border-[#8a3db3]',
  legendary: 'bg-[#ffefc0] text-[#784603] border-[#c88612]',
};

function resolveAssetUrl(assetId: string, assets: LoadedAssets | null): string | null {
  const fromGlobal = getAssetUrl(assetId);
  if (fromGlobal) return fromGlobal;
  const entry = assets?.entriesById.get(assetId);
  return entry ? `/${entry.path}` : null;
}

function playUiSoundSafe(kind: 'click' | 'purchase' | 'quest_claim'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound(kind);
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
      playUiSoundSafe('quest_claim');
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
    for (const entry of claimable) {
      const res = profileStore.claimBattlePassReward(entry.tier, entry.track);
      if (res.success) claimedCount += 1;
    }
    if (claimedCount > 0) {
      playUiSoundSafe('quest_claim');
      setFeedback({
        kind: 'success',
        text: `Claimed ${claimedCount} Battle Pass reward${claimedCount === 1 ? '' : 's'}!`,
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

  return (
    <div data-testid="battlepass-view" className="royal-screen">
      <img src={royalMenu.url('courtyard')} alt="" aria-hidden="true" className="royal-screen-backdrop" />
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

      {/* Progress Strip */}
      <section className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-4 border-b-2 border-[#c8a156] bg-[#f4e4bc]/95 px-4 py-3 lg:px-6">
        <div className="flex min-w-[240px] flex-1 items-center gap-4">
          <div
            data-testid="bp-current-tier"
            className="royal-navy-panel flex h-12 min-w-[88px] flex-col items-center justify-center px-3"
          >
            <span className="text-[9px] font-bold uppercase tracking-widest text-[#f3d48c]">
              Tier
            </span>
            <span className="font-mono text-lg font-black leading-none text-[#fff4d2]">
              {bp.currentTier}
              <span className="text-xs font-bold text-[#c7d5e4]">/{bp.maxTier}</span>
            </span>
          </div>

          <div className="flex-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-royal font-black uppercase text-[#14304f]">
                {isMaxTier ? 'Maximum Season Tier Reached!' : `Progress to Tier ${bp.currentTier + 1}`}
              </span>
              <span data-testid="bp-xp-label" className="font-mono font-black text-[#0f5c91]">
                {bp.xp.toLocaleString()} / {bp.nextTierXp.toLocaleString()} XP
              </span>
            </div>
            <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full border-2 border-[#c4963f] bg-[#102d50]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2ba2e8] via-[#ffd259] to-[#f59e0b] transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, progressPct))}%` }}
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
              className="royal-navy-panel inline-flex items-center gap-2 px-4 py-2 text-xs font-black uppercase text-[#ffe492]"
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
      </section>

      {feedback && (
        <div
          data-testid="bp-feedback-banner"
          className={`relative z-10 mx-4 mt-2.5 flex shrink-0 items-center justify-between gap-3 rounded-lg border-2 px-3.5 py-2 text-xs font-extrabold lg:mx-6 ${
            feedback.kind === 'success'
              ? 'border-[#158056] bg-[#dcf7e8] text-[#0c5436]'
              : 'border-[#b92b21] bg-[#fde4e1] text-[#801911]'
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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/10"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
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

            return (
              <div
                key={tierDef.tier}
                data-testid={`bp-tier-card-${tierDef.tier}`}
                className={`royal-parchment flex flex-col overflow-hidden ${
                  isCurrentTier ? 'ring-3 ring-[#125d94]' : ''
                }`}
              >
                {/* Tier Header */}
                <div
                  className={`flex items-center justify-between border-b-2 border-[#c8a156] px-3 py-1.5 ${
                    tierReached
                      ? 'bg-[#102d50] text-[#ffe59e]'
                      : 'bg-[#e6d2a0] text-[#5e4621]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-royal text-xs font-black uppercase">
                      Tier {tierDef.tier}
                    </span>
                    {tierReached ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#7ef3b5]" />
                    ) : (
                      <Lock className="h-3 w-3 opacity-70" />
                    )}
                  </div>
                  <span className="font-mono text-[10px] font-bold opacity-85">
                    {tierDef.xpRequired.toLocaleString()} XP
                  </span>
                </div>

                {/* FREE TRACK */}
                <div className="flex flex-1 flex-col justify-between border-b border-[#d1b06e] bg-[#fffbf0] p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="rounded border border-[#bfa062] bg-[#f4e4bc] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#5c3f18]">
                      Free Track
                    </span>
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

                  <div className="my-2 flex items-center gap-2.5">
                    <div className="royal-parchment-inset flex h-12 w-12 shrink-0 items-center justify-center">
                      {renderRewardPreview(tierDef.freeReward)}
                    </div>
                    <p className="line-clamp-2 text-xs font-extrabold leading-tight text-[#1e2e3a]">
                      {tierDef.freeReward.label}
                    </p>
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
                          <Check className="h-3 w-3 text-[#0c6642]" />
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
                    bp.premiumUnlocked ? 'bg-[#fdf0cc]' : 'bg-[#efe0b6]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded border border-[#c88612] bg-[#ffefc0] px-1.5 py-0.5 text-[9px] font-black uppercase text-[#7a4703]">
                      <Crown className="h-2.5 w-2.5" />
                      Royal Premium
                    </span>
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

                  <div className="my-2 flex items-center gap-2.5">
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 border-[#d49d35] bg-[#fffaf0]">
                      {renderRewardPreview(tierDef.premiumReward)}
                      {!bp.premiumUnlocked && (
                        <Lock className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-[#102d50] p-0.5 text-[#ffe187]" />
                      )}
                    </div>
                    <p className="line-clamp-2 text-xs font-extrabold leading-tight text-[#472b09]">
                      {tierDef.premiumReward.label}
                    </p>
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
                          <Check className="h-3 w-3 text-[#7a4703]" />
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
