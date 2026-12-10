import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Crosshair,
  Crown,
  Flame,
  Gauge,
  Gift,
  Home,
  Map as MapIcon,
  Play,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  Volume2,
  Zap,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { StoryCompletionSummary } from '../story';
import { formatDurationSec } from '../platform/matchPerformanceTracker';
import type { BattleReviewDetail } from '@shared/platformTypes';
import type {
  BattlePassTrack,
  MatchRewardBreakdown,
  ProfileStore,
  RewardComponentBreakdown,
} from '@economy/index';
import { getAssetUrl } from '@render/assetLoader';
import { HERO_BANNER_ART } from '@sprites/aaaArt';
import type { QuestDefinition, RarityTier, StoreItem, TeamId } from '@shared/types';
import treasureChestArt from '../assets/art/royal-treasure-chest.webp';
import { BattleReviewModal } from './BattleReviewModal';
import {
  RoyalBannerCrest,
  RoyalBottomRelics,
  RoyalCoinStackIcon,
  RoyalGoldCoinIcon,
  RoyalLaurelWreath,
  RoyalTreasureChestGraphic,
  RoyalXpShieldCrest,
} from './RoyalOrnament';

export interface PostMatchModalProps {
  winnerTeam: TeamId | 'draw';
  playerTeam: TeamId;
  bossDefeated: boolean;
  turns: number;
  damageDealt: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  rewards: MatchRewardBreakdown | null;
  storyResult?: StoryCompletionSummary | null;
  battleReview?: BattleReviewDetail | null;
  profileStore: ProfileStore;
  onPlayAgain: () => void;
  onReturnMenu: () => void;
  onReturnStoryMap?: () => void;
  onNextStoryStage?: () => void;
  onOpenBattlePass: () => void;
  onOpenQuests: () => void;
}

const RARITY_STYLES: Record<RarityTier, { border: string; badge: string }> = {
  common: {
    border: 'border-[#c99e4d]',
    badge: 'bg-[#1c2d4a] text-[#e5d2a4] border-[#c49b4a]',
  },
  rare: {
    border: 'border-[#49b4ff]',
    badge: 'bg-[#0e396b] text-[#9be4ff] border-[#49b4ff]',
  },
  epic: {
    border: 'border-[#c06eff]',
    badge: 'bg-[#3c1963] text-[#ecc4ff] border-[#c06eff]',
  },
  legendary: {
    border: 'border-[#ffcf56]',
    badge: 'bg-[#5c3906] text-[#ffe899] border-[#ffcf56]',
  },
  mythic: {
    border: 'border-[#ff6b8b]',
    badge: 'bg-gradient-to-r from-[#7f1d1d] via-[#9333ea] to-[#b45309] text-[#fef08a] border-[#ffe082]',
  },
};

function playUiSoundSafe(kind: 'click' | 'quest_claim' | 'victory' | 'defeat'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound(kind);
  } catch {
    // Safe fallback
  }
}

function collectBreakdownChips(
  breakdown: RewardComponentBreakdown,
): Array<{ label: string; value: number; icon: 'match' | 'damage' | 'reactions' | 'crown' }> {
  const entries: Array<{
    label: string;
    value: number;
    icon: 'match' | 'damage' | 'reactions' | 'crown';
  }> = [
    { label: 'Match', value: breakdown.baseMatch, icon: 'match' },
    { label: 'Victory', value: breakdown.victoryBonus, icon: 'crown' },
    { label: 'Damage', value: breakdown.damageBonus, icon: 'damage' },
    { label: 'Pitfalls', value: breakdown.pitfallBonus, icon: 'reactions' },
    { label: 'Reactions', value: breakdown.elementalBonus, icon: 'reactions' },
    { label: 'High-Angle', value: breakdown.highAngleBonus, icon: 'damage' },
    { label: 'Boss Raid', value: breakdown.bossBonus, icon: 'crown' },
  ];
  return entries.filter((e) => e.value > 0);
}

function renderChipIcon(kind: 'match' | 'damage' | 'reactions' | 'crown'): React.ReactNode {
  switch (kind) {
    case 'match':
      return <Swords className="h-3 w-3 shrink-0 text-[#ffd866]" />;
    case 'damage':
      return <Sparkles className="h-3 w-3 shrink-0 text-[#ffb347]" />;
    case 'reactions':
      return <Flame className="h-3 w-3 shrink-0 text-[#ff9f43]" />;
    case 'crown':
      return <Crown className="h-3 w-3 shrink-0 text-[#ffe37d]" />;
  }
}

export const PostMatchModal: React.FC<PostMatchModalProps> = ({
  winnerTeam,
  playerTeam,
  bossDefeated,
  turns,
  damageDealt,
  pitfallKills,
  elementalReactions,
  highAngleHits,
  rewards,
  storyResult = null,
  battleReview = null,
  profileStore,
  onPlayAgain,
  onReturnMenu,
  onReturnStoryMap,
  onNextStoryStage,
  onOpenBattlePass,
  onOpenQuests,
}) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);

  const isVictory = winnerTeam === playerTeam;
  const isDraw = winnerTeam === 'draw';
  const isBossSlain = bossDefeated && isVictory;

  useEffect(() => {
    playUiSoundSafe(isVictory || bossDefeated ? 'victory' : 'defeat');
  }, [isVictory, bossDefeated]);

  const displayQuests = useMemo(() => {
    const map = new Map<string, QuestDefinition>();
    if (rewards) {
      for (const q of rewards.newlyCompletedQuests) {
        map.set(q.id, q);
      }
    }
    for (const q of snapshot.quests) {
      if (q.completed && !q.claimed && !map.has(q.id)) {
        map.set(q.id, q);
      }
    }
    return Array.from(map.values());
  }, [rewards, snapshot.quests]);

  const questProgressMap = useMemo(() => {
    const m = new Map<string, { completed: boolean; claimed: boolean }>();
    for (const q of snapshot.quests) {
      m.set(q.id, { completed: q.completed, claimed: q.claimed });
    }
    return m;
  }, [snapshot.quests]);

  const unlockedItems = rewards?.newlyUnlockedItems ?? [];

  const handleClaimQuestInline = (quest: QuestDefinition): void => {
    const res = profileStore.claimQuest(quest.id);
    if (res.success) {
      playUiSoundSafe('quest_claim');
      const tierNote =
        res.battlePassProgress && res.battlePassProgress.tiersGained > 0
          ? ` • Battle Pass Tier ${res.battlePassProgress.newTier}!`
          : '';
      setActionNotice(
        `Claimed "${quest.title}": +${quest.rewardGold} Gold & +${quest.rewardXp} BP XP${tierNote}`,
      );
    }
  };

  const handleOneClickEquip = (item: StoreItem): void => {
    if (!profileStore.ownsCosmetic(item.id) && rewards) {
      for (const tierDef of rewards.newlyUnlockedTiers) {
        let track: BattlePassTrack | null = null;
        if (tierDef.freeReward.kind === 'cosmetic' && tierDef.freeReward.itemId === item.id) {
          track = 'free';
        } else if (
          tierDef.premiumReward.kind === 'cosmetic' &&
          tierDef.premiumReward.itemId === item.id
        ) {
          track = 'premium';
        }
        if (track && profileStore.battlePass.canClaimReward(tierDef.tier, track)) {
          profileStore.claimBattlePassReward(tierDef.tier, track);
          break;
        }
      }
    }

    const equipRes = profileStore.equipCosmetic(item.id);
    if (equipRes.success) {
      playUiSoundSafe('quest_claim');
      setActionNotice(`Equipped "${item.name}" to your active Royal Loadout!`);
    } else {
      playUiSoundSafe('click');
      setActionNotice(equipRes.message ?? `Visit Battle Pass to claim "${item.name}".`);
    }
  };

  const bannerVariant: 'defeat' | 'victory' | 'boss' | 'draw' = isBossSlain
    ? 'boss'
    : isVictory
      ? 'victory'
      : isDraw
        ? 'draw'
        : 'defeat';

  const headline = storyResult
    ? storyResult.won
      ? `QUEST ${storyResult.stage} CLEARED!`
      : `QUEST ${storyResult.stage} FAILED`
    : isBossSlain
      ? 'BOSS SLAIN!'
      : isVictory
        ? 'ROYAL VICTORY!'
        : isDraw
          ? 'STALEMATE'
          : 'DEFEAT';

  const subtitle = storyResult
    ? storyResult.won
      ? `${storyResult.stageTitle} conquered — your legend climbs closer to the Sovereign Citadel!`
      : `${storyResult.stageTitle} proved fierce — check the Pro Tips, adjust your angle, and strike back!`
    : isBossSlain
      ? 'The Ironclad Dreadnought has fallen — the Royal Valley stands triumphant!'
      : isVictory
        ? 'Precision artillery and battlefield mastery carried the crown.'
        : isDraw
          ? 'Both royal divisions battled to an honorable stalemate.'
          : 'Regroup at the bastion, read the wind, and fire back stronger.';

  const bp = snapshot.battlePass;
  const bpPct = Math.round(bp.progressToNextTier * 100);
  const goldChips = rewards ? collectBreakdownChips(rewards.goldBreakdown) : [];
  const xpChips = rewards ? collectBreakdownChips(rewards.xpBreakdown) : [];
  const outcomeArtUrl = isBossSlain
    ? HERO_BANNER_ART.postmatchBoss
    : isVictory
      ? HERO_BANNER_ART.postmatchVictory
      : HERO_BANNER_ART.postmatchDefeat;

  return (
    <div
      data-testid="postmatch-modal"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#061124]/82 px-3 pb-4 pt-11 backdrop-blur-md sm:px-6 sm:pt-12"
    >
      {/* Atmospheric Painted Victory / Defeat / Boss-Slain Backdrop Behind Plaque */}
      <img
        src={outcomeArtUrl}
        alt=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 h-full w-full object-cover opacity-42 blur-[2px] saturate-110"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#07152c]/52 via-[#071328]/70 to-[#040a18]/92"
      />

      {/* Tall Sculpted Forged-Gold & Midnight Navy Royal Plaque */}
      <div className="relative z-10 my-auto w-full max-w-[540px]">
        <div className="royal-plaque-shell">
          <span className="royal-plaque-corner is-tl" aria-hidden="true" />
          <span className="royal-plaque-corner is-tr" aria-hidden="true" />
          <span className="royal-plaque-corner is-bl" aria-hidden="true" />
          <span className="royal-plaque-corner is-br" aria-hidden="true" />

          <div className="royal-plaque-body max-h-[89dvh]">
            {/* 3D Battlement + Gold Crown Shield + Unfurled Velvet Ribbon Header */}
            <RoyalBannerCrest variant={bannerVariant} title={headline} />

            {/* Scrollable Interior Plaque Stack */}
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3.5 pb-2.5 pt-0.5 sm:space-y-2.5 sm:px-5">
              {/* AAA Painted Cinematic Outcome Vignette */}
              <div className="relative h-24 w-full overflow-hidden rounded-xl border-2 border-[#e7b546]/70 bg-[#061226] shadow-[0_6px_18px_rgba(0,0,0,0.5)]">
                <img
                  src={outcomeArtUrl}
                  alt={headline}
                  className="h-full w-full object-cover object-center"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061226]/92 via-[#061226]/25 to-transparent" />
                <div className="absolute inset-x-3 bottom-1.5 text-center">
                  <p className="text-[11.5px] font-bold leading-snug text-[#f2f7ff] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] sm:text-xs">
                    {subtitle}
                  </p>
                </div>
              </div>

              {storyResult && (
                <section
                  data-testid="postmatch-story-summary"
                  className="rounded-2xl border-2 border-[#facc15]/65 bg-gradient-to-b from-[#13294d]/95 to-[#091731]/95 p-3 space-y-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
                >
                  {/* 1-3 Star Showcase */}
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-royal text-[11px] font-black uppercase tracking-wider text-[#ffe082]">
                        Story Quest {storyResult.stage}/20 • {storyResult.stageTitle}
                      </p>
                      <p className="text-[11px] font-bold text-[#c3dbf7]">
                        Pro Objective: {storyResult.objectiveLabel}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 rounded-xl border border-[#facc15]/55 bg-[#07142b] px-2.5 py-1.5">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-5 w-5 ${
                            s <= storyResult.starsEarned
                              ? 'fill-[#facc15] text-[#facc15] drop-shadow-[0_0_8px_rgba(250,204,21,0.75)]'
                              : 'text-[#334155]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {storyResult.won && (
                    <div className="space-y-1.5">
                      {/* Story Bonus Gold & XP */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                        <span className="rounded-lg border border-[#facc15]/55 bg-[#2d1e07] px-2 py-0.5 text-[#fef08a]">
                          +{storyResult.goldAwarded} Story Gold
                          {storyResult.goldMultiplierApplied > 1
                            ? ` (${storyResult.goldMultiplierApplied}× Perk!)`
                            : ''}
                        </span>
                        <span className="rounded-lg border border-[#38bdf8]/55 bg-[#0c2748] px-2 py-0.5 text-[#bae6fd]">
                          +{storyResult.xpAwarded} Story BP XP
                          {storyResult.xpMultiplierApplied > 1
                            ? ` (+${Math.round((storyResult.xpMultiplierApplied - 1) * 100)}%!)`
                            : ''}
                        </span>
                        <span
                          className={`rounded-lg px-2 py-0.5 ${
                            storyResult.objectiveCompleted
                              ? 'border border-[#4ee89d]/60 bg-[#0a3c29] text-[#6bf2b0]'
                              : 'border border-[#64748b]/50 bg-[#17253d] text-[#94a3b8]'
                          }`}
                        >
                          {storyResult.objectiveCompleted ? '✓ Pro Objective' : 'Pro Objective Missed'}
                        </span>
                      </div>

                      {/* Activated Limited-Time Perk */}
                      {storyResult.activatedPerk && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#5cf2a4]/55 bg-[#092b28]/95 px-2.5 py-1.5 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <Zap className="h-4 w-4 shrink-0 text-[#5cf2a4]" />
                            <div className="min-w-0">
                              <p className="truncate font-black text-[#e6fff4]">
                                Perk Active: {storyResult.activatedPerk.name}
                              </p>
                              <p className="truncate text-[10.5px] font-semibold text-[#99f6e4]">
                                {storyResult.activatedPerk.shortLabel} (
                                {storyResult.activatedPerk.durationMinutes >= 60
                                  ? `${Math.round(storyResult.activatedPerk.durationMinutes / 60)}h`
                                  : `${storyResult.activatedPerk.durationMinutes}m`}{' '}
                                PvE Boost)
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Unlocked Sound Pack */}
                      {storyResult.unlockedSound && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#c084fc]/60 bg-[#1e123c]/95 px-2.5 py-1.5 text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <Volume2 className="h-4 w-4 shrink-0 text-[#e9d5ff]" />
                            <div className="min-w-0">
                              <p className="truncate font-black text-[#f5e8ff]">
                                {storyResult.soundNewlyUnlocked ? 'NEW Sound Unlocked: ' : 'Sound Pack: '}
                                {storyResult.unlockedSound.name}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const audio = getAudioEngine();
                              void audio.unlock();
                              audio.playStorySound(storyResult.unlockedSound!.id);
                            }}
                            className="royal-btn-sapphire !min-h-[26px] shrink-0 px-2 text-[10px] uppercase"
                          >
                            <Play className="h-3 w-3" />
                            Play
                          </button>
                        </div>
                      )}

                      {/* Tactical Supply Grant */}
                      {storyResult.grantedSupplyLabel && (
                        <div className="flex items-center gap-2 rounded-xl border border-[#38bdf8]/50 bg-[#0b2546]/90 px-2.5 py-1.5 text-xs font-extrabold text-[#e0f2fe]">
                          <Shield className="h-4 w-4 shrink-0 text-[#7dd3fc]" />
                          <span>Supply Unlocked: {storyResult.grantedSupplyLabel}</span>
                        </div>
                      )}

                      {/* Granted Cosmetic Item */}
                      {storyResult.grantedCosmeticId && (
                        <div className="flex items-center gap-2 rounded-xl border border-[#fbbf24]/55 bg-[#2d1e07]/90 px-2.5 py-1.5 text-xs font-extrabold text-[#fef08a]">
                          <Sparkles className="h-4 w-4 shrink-0 text-[#fde047]" />
                          <span>
                            {storyResult.cosmeticNewlyUnlocked
                              ? `Cosmetic Unlocked: ${profileStore.store.getItem(storyResult.grantedCosmeticId)?.name ?? storyResult.grantedCosmeticId}`
                              : 'Duplicate Cosmetic Converted: +250 Bonus Gold!'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {bossDefeated && (
                <div className="flex justify-center">
                  <span
                    data-testid="postmatch-boss-badge"
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#ffe284] bg-gradient-to-b from-[#7a420c] to-[#472305] px-3.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-[#fff2c4] shadow-[0_0_16px_rgba(255,198,64,0.4)]"
                  >
                    <Skull className="h-3.5 w-3.5 text-[#ffd666]" />
                    Dreadnought Defeated
                  </span>
                </div>
              )}

              {actionNotice && (
                <div
                  data-testid="postmatch-action-notice"
                  className="flex items-center gap-2 rounded-xl border-2 border-[#4ee89d] bg-[#0a3c29]/95 px-3 py-1.5 text-xs font-extrabold text-[#d4ffea]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5cf2a4]" />
                  <span>{actionNotice}</span>
                </div>
              )}

              {battleReview && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e4b144]/40 bg-[#091834]/95 px-3 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2.5 font-mono font-bold">
                    <span className="inline-flex items-center gap-1 text-[#ffe799]">
                      <Clock className="h-3.5 w-3.5 text-[#ffd262]" />
                      {formatDurationSec(battleReview.durationSec)}
                    </span>
                    {battleReview.performance && (
                      <span
                        data-testid="postmatch-perf-badge"
                        className="inline-flex items-center gap-1 rounded border border-[#5cf2a4]/45 bg-[#0a3c29] px-1.5 py-0.5 text-[10px] font-black text-[#8effca]"
                      >
                        <Gauge className="h-3 w-3" />
                        {Math.round(battleReview.performance.avgFps)} FPS • Grade{' '}
                        {battleReview.performance.grade}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid="postmatch-recap-btn"
                    onClick={() => {
                      playUiSoundSafe('click');
                      setRecapOpen(true);
                    }}
                    className="royal-btn-sapphire !min-h-[28px] px-2.5 text-[10px] uppercase"
                  >
                    Battle Recap
                  </button>
                </div>
              )}

              {/* Laurel-Framed Combat Telemetry Plaques (matching Defeat reference!) */}
              <section className="space-y-2" aria-label="After-Action War Ledger">
                {/* Row 1: Pitfall KOs & Reactions (with decorative laurel wreaths) */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="royal-stat-plaque !py-2">
                    <RoyalLaurelWreath
                      side="left"
                      className="absolute left-2 top-1/2 h-10 w-6 -translate-y-1/2 text-[#4e6a99]/40"
                    />
                    <RoyalLaurelWreath
                      side="right"
                      className="absolute right-2 top-1/2 h-10 w-6 -translate-y-1/2 text-[#4e6a99]/40"
                    />
                    <p className="relative z-10 flex items-center gap-1.5 font-royal text-[10px] font-black uppercase tracking-wider text-[#e2eefb]">
                      <Zap className="h-3.5 w-3.5 text-[#d98aff] drop-shadow-[0_0_8px_rgba(217,138,255,0.85)]" />
                      Pitfall KOs
                    </p>
                    <p className="relative z-10 mt-0.5 font-mono text-2xl font-black leading-none text-[#e5a8ff] drop-shadow-[0_2px_8px_rgba(208,120,255,0.55)]">
                      {pitfallKills}
                    </p>
                  </div>

                  <div className="royal-stat-plaque !py-2">
                    <RoyalLaurelWreath
                      side="left"
                      className="absolute left-2 top-1/2 h-10 w-6 -translate-y-1/2 text-[#4e6a99]/40"
                    />
                    <RoyalLaurelWreath
                      side="right"
                      className="absolute right-2 top-1/2 h-10 w-6 -translate-y-1/2 text-[#4e6a99]/40"
                    />
                    <p className="relative z-10 flex items-center gap-1.5 font-royal text-[10px] font-black uppercase tracking-wider text-[#e2eefb]">
                      <Flame className="h-3.5 w-3.5 text-[#ffaa44] drop-shadow-[0_0_8px_rgba(255,168,64,0.85)]" />
                      Reactions
                    </p>
                    <p className="relative z-10 mt-0.5 font-mono text-2xl font-black leading-none text-[#ffd369] drop-shadow-[0_2px_8px_rgba(255,196,72,0.5)]">
                      {elementalReactions}
                    </p>
                  </div>
                </div>

                {/* Row 2: Electric Sapphire Spotlight Bar — 65+ Hits + Compact Turns & Damage */}
                <div className="royal-stat-plaque is-sapphire !py-2">
                  <RoyalLaurelWreath
                    side="left"
                    className="absolute left-3 top-1/2 h-10 w-7 -translate-y-1/2 text-[#3ca6f5]/42"
                  />
                  <RoyalLaurelWreath
                    side="right"
                    className="absolute right-3 top-1/2 h-10 w-7 -translate-y-1/2 text-[#3ca6f5]/42"
                  />
                  <div className="relative z-10 flex w-full items-center justify-around gap-2 px-6">
                    <div className="text-center">
                      <p className="text-[9px] font-extrabold uppercase tracking-wider text-[#a7d4f5]">
                        Turns
                      </p>
                      <p className="font-mono text-base font-black leading-tight text-[#f4f9ff]">
                        {turns}
                      </p>
                    </div>

                    <div className="text-center">
                      <p className="flex items-center justify-center gap-1.5 font-royal text-[10px] font-black uppercase tracking-wider text-[#e8f6ff]">
                        <Crosshair className="h-3.5 w-3.5 text-[#5ce2ff] drop-shadow-[0_0_8px_rgba(82,226,255,0.9)]" />
                        65°+ Hits
                      </p>
                      <p className="mt-0.5 font-mono text-2xl font-black leading-none text-[#64e8ff] drop-shadow-[0_2px_10px_rgba(72,220,255,0.72)]">
                        {highAngleHits}
                      </p>
                    </div>

                    <div className="text-center">
                      <p className="flex items-center justify-center gap-1 text-[9px] font-extrabold uppercase tracking-wider text-[#ffb4ab]">
                        <Swords className="h-3 w-3 text-[#ff7d6b]" />
                        Damage
                      </p>
                      <p className="font-mono text-base font-black leading-tight text-[#ff998c]">
                        {Math.round(damageDealt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Radiant Gold Plundered Treasure Chest Card */}
              {rewards && (
                <section className="royal-card-gold p-2.5 sm:p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <RoyalTreasureChestGraphic
                        imageUrl={treasureChestArt}
                        className="h-12 w-14 shrink-0 sm:h-14 sm:w-16"
                      />
                      <div className="min-w-0">
                        <p className="font-royal text-[10px] font-black uppercase tracking-wider text-[#ffe7a3]">
                          Gold Plundered
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <RoyalGoldCoinIcon className="h-5 w-5" />
                          <span
                            data-testid="postmatch-gold-earned"
                            className="font-mono text-xl font-black leading-none text-[#ffe378] drop-shadow-[0_2px_8px_rgba(255,196,62,0.55)] sm:text-2xl"
                          >
                            +{rewards.goldEarned.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="h-10 w-px shrink-0 bg-gradient-to-b from-transparent via-[#f3c14d]/70 to-transparent" />

                    <div className="shrink-0 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#d8c494]">
                          Treasury
                        </span>
                        <RoyalCoinStackIcon className="h-4 w-5" />
                      </div>
                      <p className="mt-0.5 font-mono text-sm font-black text-[#fff7dc] sm:text-base">
                        {snapshot.balances.gold.toLocaleString()}{' '}
                        <span className="text-[11px] font-extrabold text-[#ffe28a]">Gold</span>
                      </p>
                    </div>
                  </div>

                  {goldChips.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-1 border-t border-[#f0bc46]/30 pt-2">
                      {goldChips.map((chip) => (
                        <span key={chip.label} className="royal-chip-pill">
                          {renderChipIcon(chip.icon)}
                          <span>
                            {chip.label}: <strong className="text-[#ffe48a]">+{chip.value}</strong>
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Radiant Electric Sapphire Battle Pass XP Card */}
              {rewards && (
                <section className="royal-card-sapphire p-2.5 sm:p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <RoyalXpShieldCrest className="h-10 w-10 sm:h-11 sm:w-11" />
                      <div>
                        <p className="font-royal text-[10px] font-black uppercase tracking-wider text-[#b4e8ff]">
                          Battle Pass XP
                        </p>
                        <p
                          data-testid="postmatch-xp-earned"
                          className="mt-0.5 font-mono text-xl font-black leading-none text-[#78e8ff] drop-shadow-[0_2px_10px_rgba(72,220,255,0.65)] sm:text-2xl"
                        >
                          +{rewards.xpEarned.toLocaleString()} XP
                        </p>
                      </div>
                    </div>

                    {rewards.battlePass.tiersGained > 0 ? (
                      <span
                        data-testid="postmatch-tier-up-badge"
                        className="inline-flex items-center gap-1 rounded-xl border-2 border-[#fff4bc] bg-gradient-to-b from-[#ffe57a] to-[#d98d14] px-2.5 py-1 text-[10px] font-black uppercase text-[#261403] shadow-[0_0_16px_rgba(255,212,86,0.6)]"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        Tier Up! {rewards.battlePass.previousTier} → {rewards.battlePass.newTier}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-xl border-2 border-[#f2be46] bg-gradient-to-b from-[#2b2416] to-[#121622] px-2.5 py-1 font-mono text-xs font-black text-[#ffe692] shadow-md">
                        <Crown className="h-3.5 w-3.5 text-[#ffd258]" />
                        Tier {bp.currentTier}/{bp.maxTier}
                      </span>
                    )}
                  </div>

                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#dff2ff]">
                      <span>{bp.seasonName}</span>
                      <span className="font-mono font-extrabold text-[#9be8ff]">
                        {bp.xp.toLocaleString()} / {bp.nextTierXp.toLocaleString()} XP
                      </span>
                    </div>
                    <div className="royal-xp-bar-track !h-2.5">
                      <div
                        className="royal-xp-bar-fill"
                        style={{ width: `${Math.max(4, Math.min(100, bpPct))}%` }}
                      />
                    </div>
                  </div>

                  {xpChips.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-1 border-t border-[#5ac8ff]/25 pt-2">
                      {xpChips.map((chip) => (
                        <span key={chip.label} className="royal-chip-pill is-sapphire">
                          {renderChipIcon(chip.icon)}
                          <span>
                            {chip.label}: <strong className="text-[#8ceaff]">+{chip.value}</strong>
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Completed Quests Ready to Claim */}
              {displayQuests.length > 0 && (
                <section className="rounded-2xl border-2 border-[#4ee89d]/80 bg-gradient-to-b from-[#0b3d2b]/95 to-[#06221a]/95 p-3 shadow-[0_0_18px_rgba(40,218,136,0.22)]">
                  <div className="mb-2 flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 font-royal text-[11px] font-black uppercase text-[#82f9be]">
                      <ClipboardList className="h-3.5 w-3.5" />
                      Quests Ready to Claim ({displayQuests.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        playUiSoundSafe('click');
                        onOpenQuests();
                      }}
                      className="text-[10px] font-extrabold uppercase text-[#7ee3ff] hover:underline"
                    >
                      View All →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {displayQuests.map((quest) => {
                      const prog = questProgressMap.get(quest.id);
                      const isClaimed = Boolean(prog?.claimed);
                      return (
                        <div
                          key={quest.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#4ee89d]/40 bg-[#07182c]/90 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-black text-[#f6faff]">
                              {quest.title}
                            </p>
                            <p className="font-mono text-[10px] font-bold text-[#ffe078]">
                              +{quest.rewardGold} Gold • +{quest.rewardXp} BP XP
                            </p>
                          </div>
                          <button
                            type="button"
                            data-testid={`postmatch-claim-quest-${quest.id}`}
                            disabled={isClaimed}
                            onClick={() => handleClaimQuestInline(quest)}
                            className={
                              isClaimed
                                ? 'royal-btn-parchment !min-h-[32px] px-2.5 text-[11px]'
                                : 'royal-btn-emerald !min-h-[32px] px-3 text-[11px]'
                            }
                          >
                            {isClaimed ? (
                              <>
                                <Check className="h-3 w-3" />
                                <span>Claimed</span>
                              </>
                            ) : (
                              <>
                                <Gift className="h-3 w-3" />
                                <span>Claim</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Newly Unlocked Regalia */}
              {unlockedItems.length > 0 && (
                <section className="royal-parchment-inset p-3">
                  <h2 className="mb-2 flex items-center gap-1.5 font-royal text-[11px] font-black uppercase text-[#e4abff]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Newly Unlocked Regalia ({unlockedItems.length})
                  </h2>
                  <div className="space-y-2">
                    {unlockedItems.map((item) => {
                      const rarity = RARITY_STYLES[item.rarity];
                      const isEquipped = profileStore.isEquipped(item.id);
                      const imgUrl = getAssetUrl(item.assetId);
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-2.5 rounded-xl border-2 bg-[#0c1f3d] p-2 ${rarity.border}`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#e0ae46]/55 bg-[#08152b]">
                              {imgUrl ? (
                                <img
                                  src={imgUrl}
                                  alt={item.name}
                                  className="h-8 w-8 object-contain"
                                />
                              ) : (
                                <div
                                  className="h-6 w-6 rounded-full border border-white/30"
                                  style={{ backgroundColor: item.previewColor }}
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${rarity.badge}`}
                              >
                                {item.rarity}
                              </span>
                              <p className="truncate text-xs font-black text-[#fff4d4]">
                                {item.name}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`postmatch-equip-${item.id}`}
                            disabled={isEquipped}
                            onClick={() => handleOneClickEquip(item)}
                            className={
                              isEquipped
                                ? 'royal-btn-parchment !min-h-[32px] px-2.5 text-[11px]'
                                : 'royal-btn-sapphire !min-h-[32px] px-2.5 text-[11px]'
                            }
                          >
                            {isEquipped ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>Equipped</span>
                              </>
                            ) : (
                              <span>1-Click Equip</span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>

            {/* Chunky 2x2 Glossy Jeweled Action Grid (Story-aware when in Campaign!) */}
            <footer className="grid shrink-0 grid-cols-2 gap-2 border-t border-[#e7b546]/35 bg-[#071226]/92 px-3.5 pb-4 pt-2.5 sm:px-5">
              {storyResult && onReturnStoryMap ? (
                <button
                  type="button"
                  data-testid="postmatch-story-map-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onReturnStoryMap();
                  }}
                  className="royal-btn-brass !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <MapIcon className="h-4 w-4 shrink-0" />
                  <span>Castle Map</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="postmatch-menu-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onReturnMenu();
                  }}
                  className="royal-btn-brass !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <Home className="h-4 w-4 shrink-0" />
                  <span>Main Menu</span>
                </button>
              )}

              <button
                type="button"
                data-testid="postmatch-bp-btn"
                onClick={() => {
                  playUiSoundSafe('click');
                  onOpenBattlePass();
                }}
                className="royal-btn-gold !min-h-[42px] !overflow-visible text-xs uppercase sm:text-sm"
              >
                <Crown className="h-4 w-4 shrink-0" />
                <span>Battle Pass</span>
                {snapshot.claimableBattlePassCount > 0 && (
                  <>
                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#10203a] px-1.5 font-mono text-[10px] font-black text-[#ffe694]">
                      {snapshot.claimableBattlePassCount}
                    </span>
                    <span
                      aria-hidden="true"
                      className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-gradient-to-b from-[#ff6a5b] to-[#c91414] ring-2 ring-[#071226]"
                    />
                  </>
                )}
              </button>

              {storyResult ? (
                <button
                  type="button"
                  data-testid="postmatch-play-again-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onPlayAgain();
                  }}
                  className="royal-btn-sapphire !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>Replay Quest</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="postmatch-quests-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onOpenQuests();
                  }}
                  className="royal-btn-sapphire !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <ClipboardList className="h-4 w-4 shrink-0" />
                  <span>Quests</span>
                  {snapshot.claimableQuestsCount > 0 && (
                    <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ffe584] px-1.5 font-mono text-[10px] font-black text-[#261403]">
                      {snapshot.claimableQuestsCount}
                    </span>
                  )}
                </button>
              )}

              {storyResult && storyResult.won && storyResult.stage < 20 && onNextStoryStage ? (
                <button
                  type="button"
                  data-testid="postmatch-story-next-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onNextStoryStage();
                  }}
                  className="royal-btn-emerald !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <span>Quest {storyResult.stage + 1}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="postmatch-play-again-btn"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onPlayAgain();
                  }}
                  className="royal-btn-emerald !min-h-[42px] text-xs uppercase sm:text-sm"
                >
                  <RotateCcw className="h-4 w-4 shrink-0" />
                  <span>{storyResult ? 'Retry Quest' : 'Play Again'}</span>
                </button>
              )}
            </footer>
          </div>
        </div>

        {/* Decorative Royal Shield & Sword Resting at the Plaque Foot */}
        <RoyalBottomRelics variant={bannerVariant} />
      </div>

      {recapOpen && battleReview && (
        <BattleReviewModal battle={battleReview} onClose={() => setRecapOpen(false)} />
      )}
    </div>
  );
};
