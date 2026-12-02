import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  Crown,
  Flame,
  Gift,
  Home,
  RotateCcw,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type {
  BattlePassTrack,
  MatchRewardBreakdown,
  ProfileStore,
  RewardComponentBreakdown,
} from '@economy/index';
import { getAssetUrl } from '@render/assetLoader';
import type { QuestDefinition, RarityTier, StoreItem, TeamId } from '@shared/types';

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
  profileStore: ProfileStore;
  onPlayAgain: () => void;
  onReturnMenu: () => void;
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
): Array<{ label: string; value: number }> {
  const entries: Array<{ label: string; value: number }> = [
    { label: 'Match', value: breakdown.baseMatch },
    { label: 'Victory', value: breakdown.victoryBonus },
    { label: 'Damage', value: breakdown.damageBonus },
    { label: 'Pitfalls', value: breakdown.pitfallBonus },
    { label: 'Reactions', value: breakdown.elementalBonus },
    { label: 'High-Angle', value: breakdown.highAngleBonus },
    { label: 'Boss Raid', value: breakdown.bossBonus },
  ];
  return entries.filter((e) => e.value > 0);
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
  profileStore,
  onPlayAgain,
  onReturnMenu,
  onOpenBattlePass,
  onOpenQuests,
}) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const isVictory = winnerTeam === playerTeam;
  const isDraw = winnerTeam === 'draw';
  const isBossSlain = bossDefeated && isVictory;

  useEffect(() => {
    playUiSoundSafe(isVictory || bossDefeated ? 'victory' : 'defeat');
  }, [isVictory, bossDefeated]);

  const goldIconUrl = getAssetUrl('ui_gold');
  const bpBadgeUrl = getAssetUrl('ui_bp_badge');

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

  const headline = isBossSlain
    ? 'BOSS SLAIN!'
    : isVictory
      ? 'ROYAL VICTORY!'
      : isDraw
        ? 'STALEMATE'
        : 'DEFEAT';

  const subtitle = isBossSlain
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

  return (
    <div
      data-testid="postmatch-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091c34]/75 p-3 backdrop-blur-sm lg:p-6"
    >
      <div className="royal-parchment flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden">
        {/* Royal Navy & Gold Celebratory Header */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b-3 border-[#e5ba60] bg-gradient-to-r from-[#102d50] via-[#194570] to-[#102d50] px-5 py-4 text-[#fff4d2]">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-13 w-13 items-center justify-center rounded-xl border-2 p-2.5 shadow-lg ${
                isBossSlain || isVictory
                  ? 'border-[#ffe184] bg-[#c5871e]/35 text-[#ffe699]'
                  : isDraw
                    ? 'border-[#c5b38a] bg-[#2a3f57] text-[#e7dec4]'
                    : 'border-[#f58a76] bg-[#8f2318]/45 text-[#ffcabd]'
              }`}
            >
              {isBossSlain ? (
                <Crown className="h-8 w-8" />
              ) : isVictory ? (
                <Trophy className="h-8 w-8" />
              ) : isDraw ? (
                <Swords className="h-8 w-8" />
              ) : (
                <ShieldAlert className="h-8 w-8" />
              )}
            </div>
            <div>
              <h1
                data-testid="postmatch-headline"
                className={`royal-title text-2xl lg:text-3xl ${
                  isVictory || isBossSlain
                    ? '!text-[#ffe696]'
                    : isDraw
                      ? '!text-[#f4ead1]'
                      : '!text-[#ffad99]'
                }`}
              >
                {headline}
              </h1>
              <p className="mt-0.5 text-xs text-[#e9dbb5]">{subtitle}</p>
            </div>
          </div>

          {bossDefeated && (
            <span
              data-testid="postmatch-boss-badge"
              className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#ffe184] bg-[#82450f] px-3 py-1 text-xs font-black uppercase tracking-wider text-[#fff2c4]"
            >
              <Skull className="h-4 w-4 text-[#ffd269]" />
              Dreadnought Defeated
            </span>
          )}
        </header>

        {/* Scrollable Royal Navy Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {actionNotice && (
            <div
              data-testid="postmatch-action-notice"
              className="flex items-center gap-2 rounded-xl border-2 border-[#4ee89d] bg-[#0a3c29] px-3 py-2 text-xs font-extrabold text-[#d4ffea]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5cf2a4]" />
              <span>{actionNotice}</span>
            </div>
          )}

          {/* After-Action Battle Ledger */}
          <section>
            <h2 className="mb-2 font-royal text-xs font-black uppercase tracking-wider text-[#ffe694]">
              After-Action War Ledger
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="royal-parchment-inset p-3 text-center">
                <p className="text-[10px] font-extrabold uppercase text-[#9cb6d4]">Turns</p>
                <p className="mt-1 font-mono text-xl font-black text-[#f8fbff]">{turns}</p>
              </div>
              <div className="royal-parchment-inset p-3 text-center">
                <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase text-[#9cb6d4]">
                  <Swords className="h-3 w-3 text-[#ff7d6b]" />
                  Damage
                </p>
                <p className="mt-1 font-mono text-xl font-black text-[#ff9385]">
                  {Math.round(damageDealt).toLocaleString()}
                </p>
              </div>
              <div className="royal-parchment-inset p-3 text-center">
                <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase text-[#9cb6d4]">
                  <Zap className="h-3 w-3 text-[#da8fff]" />
                  Pitfall KOs
                </p>
                <p className="mt-1 font-mono text-xl font-black text-[#e4abff]">{pitfallKills}</p>
              </div>
              <div className="royal-parchment-inset p-3 text-center">
                <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase text-[#9cb6d4]">
                  <Flame className="h-3 w-3 text-[#ffad52]" />
                  Reactions
                </p>
                <p className="mt-1 font-mono text-xl font-black text-[#ffc075]">
                  {elementalReactions}
                </p>
              </div>
              <div className="royal-parchment-inset col-span-2 p-3 text-center sm:col-span-1">
                <p className="flex items-center justify-center gap-1 text-[10px] font-extrabold uppercase text-[#9cb6d4]">
                  <Crosshair className="h-3 w-3 text-[#6de0ff]" />
                  65°+ Hits
                </p>
                <p className="mt-1 font-mono text-xl font-black text-[#7ee3ff]">{highAngleHits}</p>
              </div>
            </div>
          </section>

          {/* Gold & Season Battle Pass Rewards */}
          {rewards && (
            <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="royal-navy-panel p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {goldIconUrl ? (
                      <img src={goldIconUrl} alt="Gold" className="h-7 w-7 object-contain" />
                    ) : (
                      <span className="h-5 w-5 rounded-full bg-amber-400" />
                    )}
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#f3d48c]">
                        Gold Plundered
                      </p>
                      <p
                        data-testid="postmatch-gold-earned"
                        className="font-mono text-2xl font-black leading-none text-[#ffe27a]"
                      >
                        +{rewards.goldEarned.toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase text-[#c7d7e6]">Treasury</p>
                    <p className="font-mono text-sm font-black text-[#fff3cf]">
                      {snapshot.balances.gold.toLocaleString()} Gold
                    </p>
                  </div>
                </div>
                {goldChips.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {goldChips.map((chip) => (
                      <span
                        key={chip.label}
                        className="rounded border border-[#d4a548]/60 bg-[#0b213d] px-2 py-0.5 text-[10px] font-bold text-[#ffeaad]"
                      >
                        {chip.label}: +{chip.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="royal-navy-panel p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {bpBadgeUrl ? (
                      <img src={bpBadgeUrl} alt="BP XP" className="h-7 w-7 object-contain" />
                    ) : (
                      <Sparkles className="h-6 w-6 text-[#9ae2ff]" />
                    )}
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#aedefa]">
                        Battle Pass XP
                      </p>
                      <p
                        data-testid="postmatch-xp-earned"
                        className="font-mono text-2xl font-black leading-none text-[#9fe5ff]"
                      >
                        +{rewards.xpEarned.toLocaleString()} XP
                      </p>
                    </div>
                  </div>

                  {rewards.battlePass.tiersGained > 0 ? (
                    <span
                      data-testid="postmatch-tier-up-badge"
                      className="inline-flex items-center gap-1 rounded-full border border-[#fff2b8] bg-[#f4c44e] px-2.5 py-1 text-[11px] font-black uppercase text-[#2a1704]"
                    >
                      <Crown className="h-3.5 w-3.5" />
                      Tier Up! {rewards.battlePass.previousTier} → {rewards.battlePass.newTier}
                    </span>
                  ) : (
                    <span className="rounded border border-[#c69a4b] bg-[#0b213d] px-2.5 py-1 font-mono text-xs font-black text-[#fff1c7]">
                      Tier {bp.currentTier}/{bp.maxTier}
                    </span>
                  )}
                </div>

                <div className="mt-2.5">
                  <div className="flex justify-between text-[10px] font-bold text-[#dbe9f5]">
                    <span>{bp.seasonName}</span>
                    <span className="font-mono text-[#a3e5ff]">
                      {bp.xp.toLocaleString()} / {bp.nextTierXp.toLocaleString()} XP
                    </span>
                  </div>
                  <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full border border-[#c69a4b]/70 bg-[#07182e]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#3cb4f5] to-[#ffd259] transition-all"
                      style={{ width: `${Math.max(0, Math.min(100, bpPct))}%` }}
                    />
                  </div>
                </div>

                {xpChips.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {xpChips.map((chip) => (
                      <span
                        key={chip.label}
                        className="rounded border border-[#5bb0e0]/50 bg-[#0b213d] px-2 py-0.5 text-[10px] font-bold text-[#c7ecff]"
                      >
                        {chip.label}: +{chip.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Completed Quests Ready to Claim */}
          {displayQuests.length > 0 && (
            <section className="rounded-xl border-2 border-[#4ee89d]/75 bg-[#093224]/90 p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#7ef7bc]">
                  <ClipboardList className="h-4 w-4" />
                  Completed Quests Ready to Claim ({displayQuests.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    playUiSoundSafe('click');
                    onOpenQuests();
                  }}
                  className="text-[11px] font-extrabold uppercase text-[#7ee3ff] hover:underline"
                >
                  Open All Quests →
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {displayQuests.map((quest) => {
                  const prog = questProgressMap.get(quest.id);
                  const isClaimed = Boolean(prog?.claimed);
                  return (
                    <div
                      key={quest.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#4ee89d]/40 bg-[#07182c] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-black text-[#f6faff]">{quest.title}</p>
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
                            : 'royal-btn-emerald !min-h-[32px] px-2.5 text-[11px]'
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

          {/* Newly Unlocked Cosmetics */}
          {unlockedItems.length > 0 && (
            <section className="royal-parchment-inset p-3.5">
              <h2 className="mb-2 flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#e4abff]">
                <Sparkles className="h-4 w-4" />
                Newly Unlocked Royal Regalia ({unlockedItems.length})
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {unlockedItems.map((item) => {
                  const rarity = RARITY_STYLES[item.rarity];
                  const isEquipped = profileStore.isEquipped(item.id);
                  const imgUrl = getAssetUrl(item.assetId);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border-2 bg-[#0c1f3d] p-2.5 ${rarity.border}`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#e0ae46]/55 bg-[#08152b]">
                          {imgUrl ? (
                            <img src={imgUrl} alt={item.name} className="h-9 w-9 object-contain" />
                          ) : (
                            <div
                              className="h-7 w-7 rounded-full border border-white/30"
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
                          <p className="truncate text-xs font-black text-[#fff4d4]">{item.name}</p>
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

        {/* Pinned Royal Navy Action Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t-3 border-[#e5ba60] bg-[#102d50] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="postmatch-menu-btn"
              onClick={() => {
                playUiSoundSafe('click');
                onReturnMenu();
              }}
              className="royal-btn-brass text-xs uppercase"
            >
              <Home className="h-4 w-4" />
              <span>Main Menu</span>
            </button>

            <button
              type="button"
              data-testid="postmatch-bp-btn"
              onClick={() => {
                playUiSoundSafe('click');
                onOpenBattlePass();
              }}
              className="royal-btn-gold text-xs uppercase"
            >
              <Crown className="h-4 w-4" />
              <span>Battle Pass</span>
              {snapshot.claimableBattlePassCount > 0 && (
                <span className="rounded-full bg-[#102d50] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#ffe492]">
                  {snapshot.claimableBattlePassCount}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="postmatch-quests-btn"
              onClick={() => {
                playUiSoundSafe('click');
                onOpenQuests();
              }}
              className="royal-btn-sapphire text-xs uppercase"
            >
              <ClipboardList className="h-4 w-4" />
              <span>Quests</span>
              {snapshot.claimableQuestsCount > 0 && (
                <span className="rounded-full bg-[#ffe492] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#2a1704]">
                  {snapshot.claimableQuestsCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            data-testid="postmatch-play-again-btn"
            onClick={() => {
              playUiSoundSafe('click');
              onPlayAgain();
            }}
            className="royal-btn-emerald px-6 text-sm uppercase"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Play Again</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
