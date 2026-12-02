import React, { useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Crosshair,
  Flame,
  Gem,
  Gift,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { getAudioEngine } from '@audio/index';
import type { ProfileStore, QuestMetric, QuestWithProgress } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { royalMenu } from '@sprites/royalMenu';

export interface QuestsViewProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  onBack: () => void;
}

interface FeedbackState {
  kind: 'success' | 'error';
  text: string;
}

function resolveAssetUrl(assetId: string, assets: LoadedAssets | null): string | null {
  const fromGlobal = getAssetUrl(assetId);
  if (fromGlobal) return fromGlobal;
  const entry = assets?.entriesById.get(assetId);
  return entry ? `/${entry.path}` : null;
}

function playUiSoundSafe(kind: 'click' | 'quest_claim'): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound(kind);
  } catch {
    // Safe fallback
  }
}

function renderMetricIcon(metric: QuestMetric): React.ReactNode {
  switch (metric) {
    case 'matches_won':
      return <Trophy className="h-4 w-4 text-[#a3630a]" />;
    case 'high_angle_shots':
      return <Crosshair className="h-4 w-4 text-[#0e5e96]" />;
    case 'damage_dealt':
      return <Swords className="h-4 w-4 text-[#a8261a]" />;
    case 'elemental_reactions':
      return <Flame className="h-4 w-4 text-[#b84c0e]" />;
    case 'pitfall_kills':
      return <Zap className="h-4 w-4 text-[#6d2594]" />;
    case 'boss_defeats':
      return <Skull className="h-4 w-4 text-[#0e6e48]" />;
  }
}

export const QuestsView: React.FC<QuestsViewProps> = ({ profileStore, assets, onBack }) => {
  const snapshot = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const quests = useMemo(() => {
    void snapshot.version;
    return profileStore.quests.getQuestsWithProgress();
  }, [profileStore, snapshot.version]);

  const dailyQuests = useMemo(() => quests.filter((q) => q.cadence === 'daily'), [quests]);
  const weeklyQuests = useMemo(() => quests.filter((q) => q.cadence === 'weekly'), [quests]);

  const completedCount = useMemo(() => quests.filter((q) => q.completed).length, [quests]);
  const claimableQuests = useMemo(
    () => quests.filter((q) => q.completed && !q.claimed),
    [quests],
  );

  const goldIconUrl = resolveAssetUrl('ui_gold', assets);
  const gemsIconUrl = resolveAssetUrl('ui_gems', assets);
  const bpBadgeUrl = resolveAssetUrl('ui_bp_badge', assets);

  const handleClaimQuest = (quest: QuestWithProgress): void => {
    const res = profileStore.claimQuest(quest.id);
    if (res.success) {
      playUiSoundSafe('quest_claim');
      const tierMsg =
        res.battlePassProgress && res.battlePassProgress.tiersGained > 0
          ? ` — Battle Pass Tier Up! Now Tier ${res.battlePassProgress.newTier}!`
          : '';
      setFeedback({
        kind: 'success',
        text: `Claimed "${quest.title}": +${quest.rewardGold.toLocaleString()} Gold & +${quest.rewardXp.toLocaleString()} BP XP${tierMsg}`,
      });
    } else {
      playUiSoundSafe('click');
      setFeedback({
        kind: 'error',
        text: res.message ?? `Unable to claim "${quest.title}".`,
      });
    }
  };

  const handleClaimAll = (): void => {
    if (claimableQuests.length === 0) return;
    let totalGold = 0;
    let totalXp = 0;
    let claimed = 0;
    let tiersGained = 0;
    for (const q of claimableQuests) {
      const res = profileStore.claimQuest(q.id);
      if (res.success) {
        claimed += 1;
        totalGold += res.rewardGold ?? 0;
        totalXp += res.rewardXp ?? 0;
        tiersGained += res.battlePassProgress?.tiersGained ?? 0;
      }
    }
    if (claimed > 0) {
      playUiSoundSafe('quest_claim');
      const tierNote =
        tiersGained > 0 ? ` (+${tiersGained} Battle Pass Tier${tiersGained > 1 ? 's' : ''}!)` : '';
      setFeedback({
        kind: 'success',
        text: `Claimed ${claimed} quest${claimed === 1 ? '' : 's'}: +${totalGold.toLocaleString()} Gold & +${totalXp.toLocaleString()} BP XP${tierNote}`,
      });
    }
  };

  const renderQuestCard = (quest: QuestWithProgress): React.ReactNode => {
    const ratio = quest.target > 0 ? Math.min(1, quest.current / quest.target) : 0;
    const pct = Math.round(ratio * 100);
    const isClaimable = quest.completed && !quest.claimed;
    const isDaily = quest.cadence === 'daily';

    return (
      <div
        key={quest.id}
        data-testid={`quest-card-${quest.id}`}
        className={`royal-parchment flex flex-col justify-between gap-3 p-3.5 transition ${
          isClaimable ? 'ring-2 ring-[#158056]' : quest.claimed ? 'opacity-80' : ''
        }`}
      >
        <div className="flex items-start gap-2.5">
          <div className="royal-parchment-inset mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center">
            {renderMetricIcon(quest.metric)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded border px-1.5 py-0.5 text-[9px] font-black uppercase ${
                  isDaily
                    ? 'border-[#1d75b0] bg-[#d9effc] text-[#0d4d7a]'
                    : 'border-[#8a3db3] bg-[#f2e2fa] text-[#5d1e80]'
                }`}
              >
                {quest.cadence}
              </span>
              {quest.claimed ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-black uppercase text-[#0d6944]">
                  <CheckCircle2 className="h-3 w-3" />
                  Claimed
                </span>
              ) : quest.completed ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-black uppercase text-[#a35808]">
                  <Sparkles className="h-3 w-3" />
                  Ready to Claim!
                </span>
              ) : null}
            </div>
            <h3 className="mt-1 font-royal text-sm font-black text-[#122e4c]">{quest.title}</h3>
            <p className="mt-0.5 text-xs leading-snug text-[#534231]">{quest.description}</p>
          </div>
        </div>

        {/* Progress Bar */}
        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-extrabold uppercase text-[#6e522c]">Progress</span>
            <span
              data-testid={`quest-progress-${quest.id}`}
              className={`font-mono font-black ${
                quest.completed ? 'text-[#0c6642]' : 'text-[#283842]'
              }`}
            >
              {quest.current.toLocaleString()} / {quest.target.toLocaleString()} ({pct}%)
            </span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full border border-[#b98c3e] bg-[#102d50]">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                quest.completed
                  ? 'bg-gradient-to-r from-[#1fa86a] to-[#7ef3b5]'
                  : isDaily
                    ? 'bg-gradient-to-r from-[#2388c7] to-[#7ed3fc]'
                    : 'bg-gradient-to-r from-[#b84be0] to-[#ffd259]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Reward Chips + Claim CTA */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#d1b06e] pt-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-[#c88612] bg-[#ffefc0] px-2 py-1 font-mono text-xs font-black text-[#784603]">
              {goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />}
              +{quest.rewardGold.toLocaleString()} Gold
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-[#1d75b0] bg-[#d9effc] px-2 py-1 font-mono text-xs font-black text-[#0d4d7a]">
              {bpBadgeUrl ? (
                <img src={bpBadgeUrl} alt="BP XP" className="h-4 w-4" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              +{quest.rewardXp.toLocaleString()} BP XP
            </span>
          </div>

          <button
            type="button"
            data-testid={`claim-quest-${quest.id}`}
            disabled={!isClaimable}
            onClick={() => handleClaimQuest(quest)}
            className={
              quest.claimed
                ? 'royal-btn-parchment !min-h-[34px] px-3 text-xs font-extrabold uppercase'
                : isClaimable
                  ? 'royal-btn-emerald !min-h-[34px] px-3.5 text-xs uppercase'
                  : 'royal-btn-parchment !min-h-[34px] px-3 text-xs font-bold uppercase'
            }
          >
            {quest.claimed ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#0c6642]" />
                <span>Claimed</span>
              </>
            ) : isClaimable ? (
              <>
                <Gift className="h-3.5 w-3.5" />
                <span>Claim Reward</span>
              </>
            ) : (
              <span>In Progress</span>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div data-testid="quests-view" className="royal-screen">
      <img src={royalMenu.url('courtyard')} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="quests-back-btn"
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
              <ClipboardList className="h-5 w-5 text-[#7ef3b5]" />
              <h1 className="royal-title text-base sm:text-xl">ROYAL DECREES &amp; QUESTS</h1>
            </div>
            <p className="hidden text-[11px] text-[#e7d6a8] sm:block">
              Complete Daily &amp; Weekly battlefield decrees to earn Gold and Battle Pass XP.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="royal-wallet-pill text-xs">
            <Trophy className="h-3.5 w-3.5 text-[#ffd269]" />
            <span>
              {completedCount}/{quests.length} Done
            </span>
          </div>

          <div className="royal-wallet-pill hidden text-xs md:inline-flex">
            {bpBadgeUrl && <img src={bpBadgeUrl} alt="BP" className="h-4 w-4" />}
            <span>
              Tier {snapshot.battlePass.currentTier} ({snapshot.battlePass.xp.toLocaleString()} XP)
            </span>
          </div>

          <div data-testid="quests-wallet-gold" className="royal-wallet-pill text-xs sm:text-sm">
            {goldIconUrl && <img src={goldIconUrl} alt="Gold" className="h-4 w-4" />}
            <span>{snapshot.balances.gold.toLocaleString()}</span>
          </div>

          <div className="royal-wallet-pill hidden text-xs sm:inline-flex">
            {gemsIconUrl ? (
              <img src={gemsIconUrl} alt="Gems" className="h-4 w-4" />
            ) : (
              <Gem className="h-4 w-4 text-[#9ae6ff]" />
            )}
            <span className="text-[#9ae6ff]">{snapshot.balances.gems.toLocaleString()}</span>
          </div>

          {claimableQuests.length > 0 && (
            <button
              type="button"
              data-testid="claim-all-quests-btn"
              onClick={handleClaimAll}
              className="royal-btn-emerald !min-h-[36px] text-xs uppercase"
            >
              <Gift className="h-3.5 w-3.5" />
              <span>Claim All ({claimableQuests.length})</span>
            </button>
          )}
        </div>
      </header>

      {feedback && (
        <div
          data-testid="quests-feedback-banner"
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

      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 py-4 lg:px-6">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Daily Quests */}
          <section className="flex flex-col gap-3">
            <div className="royal-navy-panel flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#9ae2ff]" />
                <h2 className="royal-title text-sm uppercase">Daily Decrees</h2>
              </div>
              <span className="font-mono text-xs font-extrabold text-[#9ae2ff]">
                {dailyQuests.filter((q) => q.completed).length}/{dailyQuests.length} Done
              </span>
            </div>
            <div className="flex flex-col gap-3">{dailyQuests.map(renderQuestCard)}</div>
          </section>

          {/* Weekly Quests */}
          <section className="flex flex-col gap-3">
            <div className="royal-navy-panel flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#ffe187]" />
                <h2 className="royal-title text-sm uppercase">Weekly Campaigns</h2>
              </div>
              <span className="font-mono text-xs font-extrabold text-[#ffe187]">
                {weeklyQuests.filter((q) => q.completed).length}/{weeklyQuests.length} Done
              </span>
            </div>
            <div className="flex flex-col gap-3">{weeklyQuests.map(renderQuestCard)}</div>
          </section>
        </div>
      </main>
    </div>
  );
};
