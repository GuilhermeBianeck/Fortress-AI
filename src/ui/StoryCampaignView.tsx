import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Crown,
  Flame,
  Gift,
  Lock,
  Play,
  Shield,
  ShieldCheck,
  Skull,
  Sparkles,
  Star,
  Swords,
  Target,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { StorySoundId, WeaponId } from '@shared/types';
import { getMapConfig, getWeaponConfig } from '@core/configLoader';
import type { ProfileStore } from '@economy/index';
import { getAudioEngine } from '@audio/index';
import {
  STORY_MONSTER_ART,
  STORY_WORLD_MAP_ART,
  resolveMapRealmArt,
} from '@sprites/aaaArt';
import {
  STORY_ACTS,
  STORY_MONSTERS,
  STORY_PERKS,
  STORY_QUESTS,
  STORY_SOUNDS,
  STORY_SOUND_LIST,
  formatPerkRemaining,
  getStoryAct,
  getStoryStage,
  type StoryActId,
  type StoryPerkDef,
  type StoryStageDef,
  type StoryStore,
} from '../story';

export interface StoryCampaignViewProps {
  storyStore: StoryStore;
  profileStore: ProfileStore;
  armoryWeaponId: WeaponId;
  initialStage?: number;
  onLaunchStage: (stage: StoryStageDef, weaponId: WeaponId) => void;
  onBack: () => void;
}

function playClick(): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.soundBank.playUiSound('click');
  } catch {
    // Headless safe
  }
}

function previewStorySound(soundId: StorySoundId): void {
  try {
    const audio = getAudioEngine();
    void audio.unlock();
    audio.playStorySound(soundId);
  } catch {
    // Headless safe
  }
}

export const StoryCampaignView: React.FC<StoryCampaignViewProps> = ({
  storyStore,
  profileStore,
  armoryWeaponId,
  initialStage,
  onLaunchStage,
  onBack,
}) => {
  const snap = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const [selectedStageNum, setSelectedStageNum] = useState<number>(() => {
    if (initialStage && initialStage >= 1 && initialStage <= STORY_QUESTS.length) {
      return initialStage;
    }
    return snap.highestUnlockedStage;
  });
  const [useLessonWeapon, setUseLessonWeapon] = useState(true);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every second so active Timed Perk countdowns update live
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      storyStore.pruneExpiredPerks(t);
    }, 1000);
    return () => window.clearInterval(id);
  }, [storyStore]);

  const selectedStage = useMemo(
    () => getStoryStage(selectedStageNum) ?? STORY_QUESTS[0]!,
    [selectedStageNum],
  );
  const selectedAct = useMemo(() => getStoryAct(selectedStage.act), [selectedStage.act]);
  const selectedMapCfg = useMemo(() => getMapConfig(selectedStage.mapId), [selectedStage.mapId]);
  const armoryWeaponCfg = useMemo(() => getWeaponConfig(armoryWeaponId), [armoryWeaponId]);
  const stageUnlocked = storyStore.isStageUnlocked(selectedStage.stage);
  const stageRecord = snap.completedStages[selectedStage.stage];
  const leadEnemy = selectedStage.enemies[0]!;
  const leadMonster = STORY_MONSTERS[leadEnemy.monsterId];
  const stagePerk = STORY_PERKS[selectedStage.reward.perkId];
  const stageSound = selectedStage.reward.soundId
    ? STORY_SOUNDS[selectedStage.reward.soundId]
    : null;
  const stageCosmetic = selectedStage.reward.cosmeticItemId
    ? profileStore.store.getItem(selectedStage.reward.cosmeticItemId)
    : undefined;

  const activePerks = useMemo(
    () => snap.activePerks.filter((p) => p.expiresAt > nowMs),
    [snap.activePerks, nowMs],
  );
  const aggEffects = useMemo(
    () => storyStore.getAggregatePvEPerkEffects(nowMs),
    [storyStore, nowMs],
  );

  const handleEquipSound = (soundId: StorySoundId | null) => {
    playClick();
    if (storyStore.equipSound(soundId)) {
      getAudioEngine().setActiveStorySoundPack(soundId);
      if (soundId) {
        previewStorySound(soundId);
      }
    }
  };

  const handleSelectAct = (actId: StoryActId) => {
    playClick();
    const act = getStoryAct(actId);
    const [start, end] = act.stageRange;
    // Pick the frontier stage inside this act if unlocked, otherwise first stage of the act
    const frontierInAct = STORY_QUESTS.find(
      (q) =>
        q.stage >= start &&
        q.stage <= end &&
        storyStore.isStageUnlocked(q.stage) &&
        !snap.completedStages[q.stage],
    );
    setSelectedStageNum(frontierInAct?.stage ?? start);
  };

  const chosenWeaponId: WeaponId = useLessonWeapon
    ? selectedStage.recommendedWeaponId
    : armoryWeaponId;

  const windBadgeLabel =
    selectedStage.windScale <= 0.25
      ? 'Calm Breeze'
      : selectedStage.windScale <= 0.5
        ? 'Gentle Breeze'
        : selectedStage.windScale <= 0.78
          ? 'Moderate Wind'
          : selectedStage.windScale >= 1.2
            ? 'Fierce Gale'
            : 'Dynamic Wind';

  return (
    <div
      data-testid="story-campaign-view"
      className="relative flex h-full min-h-dvh w-full flex-col overflow-hidden bg-[#061124] text-[#f5f7ff]"
    >
      {/* Subtle full-bleed atmospheric backdrop */}
      <img
        src={STORY_WORLD_MAP_ART}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-md saturate-125"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#061329]/90 via-[#07152c]/82 to-[#040c1a]/95"
      />

      {/* Top Royal Campaign Header (iPhone Notch & Safe-Area Aware) */}
      <header
        className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-[#e5b348]/45 bg-gradient-to-b from-[#0e264a]/95 to-[#081730]/95 px-3 py-2 shadow-[0_6px_24px_rgba(0,0,0,0.45)] sm:px-5 sm:py-2.5"
        style={{
          paddingTop: 'max(8px, env(safe-area-inset-top, 0px))',
          paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
        }}
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-testid="story-back-btn"
            onClick={() => {
              playClick();
              onBack();
            }}
            className="royal-btn-brass !min-h-[36px] px-3 text-xs uppercase"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Menu</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Crown className="h-4 w-4 shrink-0 text-[#ffd866]" />
              <h1 className="truncate font-royal text-sm font-black tracking-wide text-[#fff4d2] drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)] sm:text-lg">
                ROAD TO THE SOVEREIGN CITADEL
              </h1>
            </div>
            <p className="hidden text-[11px] font-semibold text-[#9ec2ea] sm:block">
              Single-Player Mastery Campaign • 20 Quests • Custom Monsters, Maps, Timed Perks &amp; Sound Packs
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Quest Progress Pill */}
          <div
            data-testid="story-progress-pill"
            className="flex items-center gap-2 rounded-xl border border-[#e5b348]/50 bg-[#0b1f3d]/90 px-2.5 py-1.5 text-xs font-extrabold"
          >
            <span className="inline-flex items-center gap-1 text-[#7ef7b8]">
              <Swords className="h-3.5 w-3.5" />
              {snap.completedCount}/{STORY_QUESTS.length}
            </span>
            <span className="text-[#e5b348]/40">|</span>
            <span className="inline-flex items-center gap-1 text-[#ffe066]">
              <Star className="h-3.5 w-3.5 fill-[#ffe066] text-[#ffe066]" />
              {snap.totalStars}/{snap.maxStars}
            </span>
          </div>

          {/* Active Timed Perks & Sound Packs Vault Drawer Button */}
          <button
            type="button"
            data-testid="story-vault-btn"
            onClick={() => {
              playClick();
              setVaultOpen(true);
            }}
            className="royal-btn-gold !min-h-[36px] px-2.5 text-[11px] uppercase sm:px-3.5 sm:text-xs"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Perks &amp; Sounds</span>
            {activePerks.length > 0 && (
              <span className="rounded-full bg-[#0a2f20] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#6bf2b0] ring-1 ring-[#4ee89d]/60">
                {activePerks.length}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Responsive Split: Left Castle Path Map + Right Mission Briefing */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* LEFT COLUMN: Act Progress Bar + Panoramic Castle Path Map */}
        <section className="relative flex min-h-[310px] flex-1 flex-col items-center justify-center p-2.5 sm:p-4 lg:overflow-hidden">
          {/* 4-Act Chapter Ribbon */}
          <div
            className="mb-2.5 grid w-full max-w-[1040px] grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2"
            role="tablist"
            aria-label="Campaign Acts"
          >
            {STORY_ACTS.map((act) => {
              const [start, end] = act.stageRange;
              const clearedInAct = STORY_QUESTS.filter(
                (q) => q.stage >= start && q.stage <= end && Boolean(snap.completedStages[q.stage]),
              ).length;
              const isCurrentAct = selectedStage.act === act.id;
              return (
                <button
                  key={act.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrentAct}
                  onClick={() => handleSelectAct(act.id)}
                  className={`flex items-center justify-between gap-1.5 rounded-xl border-2 px-2.5 py-1.5 text-left transition ${
                    isCurrentAct
                      ? 'border-[#ffd866] bg-gradient-to-b from-[#17396b] to-[#0d2244] shadow-[0_0_16px_rgba(255,216,102,0.28)]'
                      : 'border-[#c79a44]/35 bg-[#091a36]/80 hover:border-[#ffd866]/65'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-royal text-[10px] font-black uppercase tracking-wider text-[#ffe899] sm:text-[11px]">
                      Act {act.roman}
                      <span className="hidden xl:inline">: {act.title}</span>
                    </p>
                    <p className="truncate text-[9.5px] font-semibold text-[#9ec2ea] xl:hidden">
                      {act.title}
                    </p>
                    <p className="hidden truncate text-[9.5px] font-semibold text-[#9ec2ea] xl:block">
                      {act.subtitle}
                    </p>
                  </div>
                  <span
                    className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-black"
                    style={{
                      backgroundColor: clearedInAct === 5 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(15, 36, 70, 0.9)',
                      color: clearedInAct === 5 ? '#6ee7b7' : act.accentHex,
                      border: `1px solid ${clearedInAct === 5 ? '#34d399' : act.accentHex}55`,
                    }}
                  >
                    {clearedInAct}/5
                  </span>
                </button>
              );
            })}
          </div>

          {/* Aspect-Locked 16:9 Castle Road Map Container — Pixel-Accurate Node Alignment */}
          <div className="relative w-full max-w-[1040px] aspect-[16/9] overflow-hidden rounded-2xl border-2 border-[#e7b546]/75 bg-[#07152a] shadow-[0_14px_44px_rgba(0,0,0,0.65)]">
            <img
              src={STORY_WORLD_MAP_ART}
              alt="Road to the Sovereign Citadel Campaign Map"
              className="h-full w-full select-none object-fill"
            />
            {/* Soft royal frame inner glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 shadow-[inset_0_0_38px_rgba(4,12,28,0.55)]"
            />

            {/* SVG Golden Cobblestone Path Connecting All 20 Nodes */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {STORY_QUESTS.slice(0, -1).map((from, idx) => {
                const to = STORY_QUESTS[idx + 1]!;
                const segmentDone = Boolean(snap.completedStages[from.stage]);
                const segmentNext =
                  from.stage === snap.highestUnlockedStage - 1 ||
                  to.stage === snap.highestUnlockedStage;
                return (
                  <g key={`${from.id}-${to.id}`}>
                    <line
                      x1={from.mapX}
                      y1={from.mapY}
                      x2={to.mapX}
                      y2={to.mapY}
                      stroke="rgba(8, 18, 36, 0.72)"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                    />
                    <line
                      x1={from.mapX}
                      y1={from.mapY}
                      x2={to.mapX}
                      y2={to.mapY}
                      stroke={segmentDone ? '#4ade80' : segmentNext ? '#fde047' : 'rgba(255, 224, 130, 0.58)'}
                      strokeWidth={segmentDone ? '0.78' : '0.58'}
                      strokeDasharray={segmentDone ? undefined : '1.4 1.1'}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </svg>

            {/* 20 Interactive Quest Nodes Along the Path to the Sovereign Citadel */}
            {STORY_QUESTS.map((q) => {
              const unlocked = storyStore.isStageUnlocked(q.stage);
              const rec = snap.completedStages[q.stage];
              const isFrontier = q.stage === snap.highestUnlockedStage && !rec;
              const isSelected = q.stage === selectedStage.stage;
              const isFinale = q.stage === 20;

              const sizeClass = isFinale
                ? 'h-7 w-7 sm:h-11 sm:w-11'
                : q.isBossStage
                  ? 'h-6 w-6 sm:h-10 sm:w-10'
                  : 'h-5 w-5 sm:h-8 sm:w-8';

              const styleClass = rec
                ? 'border-[#6ef2b0] bg-gradient-to-b from-[#178a56] to-[#0a4a2d] text-[#ecfff4]'
                : isFrontier
                  ? 'border-[#ffe57f] bg-gradient-to-b from-[#2584f5] to-[#104294] text-[#fff8dc] animate-pulse'
                  : unlocked
                    ? 'border-[#ffd466] bg-gradient-to-b from-[#b46910] to-[#633405] text-[#fff4d4]'
                    : 'border-[#7c94b8]/65 bg-[#0c1c36]/88 text-[#8ea5c7]';

              return (
                <button
                  key={q.id}
                  type="button"
                  data-testid={`story-node-${q.stage}`}
                  aria-label={`Stage ${q.stage}: ${q.title}${q.isBossStage ? ' (Boss)' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    playClick();
                    setSelectedStageNum(q.stage);
                  }}
                  style={{ left: `${q.mapX}%`, top: `${q.mapY}%` }}
                  className={`group absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:outline-none ${
                    isSelected ? 'z-30' : isFrontier ? 'z-20' : 'z-10'
                  }`}
                >
                  {/* Boss / Finale floating crown tag */}
                  {isFinale && (
                    <span className="mb-0.5 hidden whitespace-nowrap rounded-full border border-[#fde047] bg-[#451a03]/92 px-1.5 py-0.5 font-royal text-[8px] font-black uppercase tracking-wider text-[#fef08a] shadow sm:inline-flex sm:items-center sm:gap-0.5">
                      <Crown className="h-2.5 w-2.5 text-[#facc15]" />
                      CITADEL
                    </span>
                  )}
                  {isFrontier && !isFinale && (
                    <span className="mb-0.5 whitespace-nowrap rounded-full border border-[#7dd3fc] bg-[#0b2a58]/95 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-[#e0f2fe] shadow">
                      NEXT
                    </span>
                  )}

                  {/* Medallion Disc */}
                  <span
                    className={`relative flex items-center justify-center rounded-full border-2 font-royal text-[10px] font-black shadow-[0_4px_12px_rgba(0,0,0,0.75)] transition-transform group-hover:scale-110 sm:text-xs ${sizeClass} ${styleClass} ${
                      isSelected
                        ? 'scale-115 ring-3 ring-[#fde047] shadow-[0_0_22px_rgba(253,224,71,0.85)]'
                        : ''
                    }`}
                  >
                    {!unlocked ? (
                      <Lock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    ) : q.isBossStage ? (
                      <span className="flex flex-col items-center leading-none">
                        {isFinale ? (
                          <Crown className="h-3.5 w-3.5 text-[#fde047] sm:h-4 sm:w-4" />
                        ) : (
                          <Skull className="h-3 w-3 text-[#fde047] sm:h-3.5 sm:w-3.5" />
                        )}
                        <span className="text-[8px] font-black sm:text-[9px]">{q.stage}</span>
                      </span>
                    ) : (
                      <span>{q.stage}</span>
                    )}
                  </span>

                  {/* Earned Stars Mini-Badge Beneath Completed Nodes */}
                  {rec && (
                    <span className="mt-0.5 flex items-center gap-0.5 rounded-full bg-[#061224]/90 px-1 py-0.5 ring-1 ring-[#e7b546]/55">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-2 w-2 sm:h-2.5 sm:w-2.5 ${
                            s <= rec.stars
                              ? 'fill-[#facc15] text-[#facc15]'
                              : 'text-[#475569]'
                          }`}
                        />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Active PvE Perks Floating Strip Inside Bottom-Left of Map */}
            {activePerks.length > 0 && (
              <div
                data-testid="story-active-perks-bar"
                className="absolute bottom-2 left-2 z-20 flex max-w-[78%] flex-wrap items-center gap-1.5 rounded-xl border border-[#5cf2a4]/55 bg-[#061c22]/88 px-2.5 py-1.5 backdrop-blur-sm"
              >
                <Zap className="h-3.5 w-3.5 shrink-0 text-[#5cf2a4]" />
                {activePerks.slice(0, 3).map((ap) => {
                  const def = STORY_PERKS[ap.perkId];
                  return (
                    <span
                      key={ap.perkId}
                      className="inline-flex items-center gap-1 rounded-md border border-[#5cf2a4]/40 bg-[#0a3629] px-1.5 py-0.5 text-[10px] font-extrabold text-[#d4ffea]"
                    >
                      <span>{def.shortLabel}</span>
                      <span className="font-mono text-[9px] text-[#7ef7b8]">
                        {formatPerkRemaining(ap.expiresAt - nowMs)}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Map Legend Strip */}
          <div className="mt-2 flex w-full max-w-[1040px] flex-wrap items-center justify-between gap-2 px-1 text-[10.5px] font-semibold text-[#9ec2ea]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-1 ring-[#86efac]" />
                Cleared
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#2584f5] ring-1 ring-[#ffe57f]" />
                Next Trial
              </span>
              <span className="inline-flex items-center gap-1">
                <Skull className="h-3 w-3 text-[#fbbf24]" />
                Act Boss (5, 10, 15, 20)
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[#7ef7b8]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Timed Perks apply to Story &amp; Skirmish PvE only • PvP stays 100% Skill-First
            </span>
          </div>
        </section>

        {/* RIGHT SIDEBAR: Selected Stage Mission Briefing, Monster Preview & Unlocks */}
        <aside
          data-testid="story-briefing-panel"
          className="flex w-full shrink-0 flex-col border-t-2 border-[#e5b348]/45 bg-[#08172f]/96 lg:w-[416px] lg:border-l-2 lg:border-t-0 xl:w-[446px]"
        >
          <div
            className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 pb-5 sm:p-3.5 sm:pb-6"
            style={{
              maskImage: 'linear-gradient(180deg, #000 0%, #000 calc(100% - 18px), transparent 100%)',
              WebkitMaskImage: 'linear-gradient(180deg, #000 0%, #000 calc(100% - 18px), transparent 100%)',
            }}
          >
            {/* 1. Painted Realm Header Card */}
            <div className="relative h-24 overflow-hidden rounded-2xl border-2 border-[#e7b546]/70 bg-[#061224] shadow-[0_8px_22px_rgba(0,0,0,0.45)]">
              <img
                src={resolveMapRealmArt(selectedStage.mapId)}
                alt={selectedMapCfg.name}
                className="h-full w-full object-cover object-center"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#051022] via-[#051022]/55 to-transparent" />
              <div className="absolute left-2.5 right-2.5 top-2 flex items-center justify-between gap-2">
                <span
                  className="rounded-md px-2 py-0.5 font-royal text-[10px] font-black uppercase tracking-wider shadow"
                  style={{
                    backgroundColor: 'rgba(7, 20, 42, 0.9)',
                    color: selectedAct.accentHex,
                    border: `1px solid ${selectedAct.accentHex}88`,
                  }}
                >
                  Act {selectedAct.roman} • Quest {selectedStage.stage}/20
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#7dd3fc]/50 bg-[#071a34]/90 px-2 py-0.5 text-[10px] font-bold text-[#bae6fd]">
                  <Wind className="h-3 w-3" />
                  {windBadgeLabel}
                </span>
              </div>
              <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    data-testid="story-selected-title"
                    className="truncate font-royal text-base font-black text-[#fff6d6] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
                  >
                    {selectedStage.title}
                  </h2>
                  <p className="truncate text-[11px] font-bold text-[#d2e4fa]">
                    {selectedMapCfg.name} • {selectedStage.subtitle}
                  </p>
                </div>
                {stageRecord && (
                  <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-[#facc15]/60 bg-[#07162e]/90 px-2 py-1">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= stageRecord.stars
                            ? 'fill-[#facc15] text-[#facc15]'
                            : 'text-[#475569]'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Custom Nano Banana Monster / Enemy Showcase */}
            <div className="relative overflow-hidden rounded-2xl border-2 border-[#c99b44]/55 bg-gradient-to-br from-[#10254a] via-[#0b1b36] to-[#081327] p-3">
              <div className="flex items-center gap-3">
                {/* Transparent Monster Hero Cutout */}
                <div
                  className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-[#e7b546]/50"
                  style={{
                    background: `radial-gradient(circle at 50% 45%, ${leadMonster.accentHex}38 0%, rgba(6,16,34,0.92) 74%)`,
                  }}
                >
                  <img
                    src={STORY_MONSTER_ART[leadEnemy.monsterId]}
                    alt={leadMonster.name}
                    className="h-22 w-22 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]"
                  />
                  {selectedStage.isBossStage && (
                    <span className="absolute -top-1.5 right-1 rounded-full border border-[#fde047] bg-[#7f1d1d] px-1.5 py-0.5 text-[8px] font-black uppercase text-[#fef08a]">
                      BOSS
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-royal text-sm font-black text-[#fff3ce]">
                      {leadEnemy.name ?? leadMonster.name}
                    </span>
                    <span className="rounded bg-[#1a335e] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#fca5a5]">
                      {leadEnemy.hp} HP
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-[#9ec2ea]">{leadMonster.title}</p>
                  <p className="text-[11px] italic leading-snug text-[#ffe8a3]/90">
                    {leadMonster.taunt}
                  </p>

                  {/* Extra enemies / ally roster chips */}
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {selectedStage.enemies.slice(1).map((e, i) => {
                      const m = STORY_MONSTERS[e.monsterId];
                      return (
                        <span
                          key={`${e.monsterId}-${i}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#f87171]/45 bg-[#3b1220]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#fecaca]"
                        >
                          <img
                            src={STORY_MONSTER_ART[e.monsterId]}
                            alt={m.name}
                            className="h-4 w-4 object-contain"
                          />
                          +{m.name} ({e.hp})
                        </span>
                      );
                    })}
                    {selectedStage.includeBossRaidUnit && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#fbbf24]/60 bg-[#522408]/90 px-1.5 py-0.5 text-[10px] font-black text-[#fde68a]">
                        <Flame className="h-3 w-3 text-[#fb923c]" />
                        +Ironclad Dreadnought
                      </span>
                    )}
                    {selectedStage.ally && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#38bdf8]/55 bg-[#0c3158]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#bae6fd]">
                        <Shield className="h-3 w-3 text-[#38bdf8]" />
                        Ally: {selectedStage.ally.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Pro Mastery Lesson & Live Objective Card */}
            <div className="rounded-2xl border border-[#49b4ff]/45 bg-[#0a1c38]/95 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-royal text-[11px] font-black uppercase tracking-wide text-[#7dd3fc]">
                  <Target className="h-3.5 w-3.5 text-[#38bdf8]" />
                  Pro Lesson: {selectedStage.skillBadge}
                </span>
                <span className="rounded-md bg-[#122e59] px-1.5 py-0.5 text-[9.5px] font-black uppercase text-[#bae6fd]">
                  {leadEnemy.aiDifficulty} AI
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#dbeafe]">{selectedStage.briefing}</p>

              {/* Pro Mastery Star Objective */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#facc15]/45 bg-[#122443] px-2.5 py-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-wider text-[#fde047]">
                    ★★★ Pro Mastery Objective
                  </p>
                  <p className="text-xs font-bold text-[#fff7db]">{selectedStage.objective.label}</p>
                </div>
                {stageRecord?.objectiveCompleted && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0a3c29] px-2 py-0.5 text-[10px] font-black text-[#6bf2b0] ring-1 ring-[#4ee89d]">
                    <Check className="h-3 w-3" />
                    DONE
                  </span>
                )}
              </div>

              <ul className="space-y-1 text-[11px] text-[#b4d0f0]">
                {selectedStage.proTips.map((tip, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[#ffd866]" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4. Quest Unlock Rewards (Limited-Time Perk + Item / Cosmetic / Sound Pack) */}
            <div className="rounded-2xl border border-[#e7b546]/55 bg-[#0b1d39]/95 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 font-royal text-[11px] font-black uppercase tracking-wide text-[#ffe082]">
                  <Gift className="h-3.5 w-3.5 text-[#ffd24c]" />
                  Quest Unlocks &amp; Rewards
                </h3>
                <span className="font-mono text-[11px] font-black text-[#fde68a]">
                  +{Math.round(selectedStage.reward.gold * aggEffects.goldMultiplier)} Gold • +
                  {Math.round(selectedStage.reward.xp * aggEffects.xpMultiplier)} XP
                </span>
              </div>

              {/* Limited-Time Perk Row */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#4ee89d]/40 bg-[#082428]/90 px-2.5 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Zap className="h-3.5 w-3.5 shrink-0 text-[#5cf2a4]" />
                    <span className="truncate text-xs font-black text-[#e6fff4]">
                      {stagePerk.name}
                    </span>
                  </div>
                  <p className="text-[10.5px] font-semibold text-[#99f6e4]">
                    {stagePerk.shortLabel} • Timed PvE Perk
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#5cf2a4]/50 bg-[#0a3c29] px-2 py-0.5 font-mono text-[10px] font-black text-[#7ef7b8]">
                  <Clock className="h-3 w-3" />
                  {stagePerk.durationMinutes >= 60
                    ? `${Math.round(stagePerk.durationMinutes / 60)}h`
                    : `${stagePerk.durationMinutes}m`}
                </span>
              </div>

              {/* Sound Pack Unlock Row (with instant live Preview!) */}
              {stageSound && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#c084fc]/50 bg-[#1e123c]/90 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#d8b4fe]" />
                      <span className="truncate text-xs font-black text-[#f5e8ff]">
                        Sound Pack: {stageSound.name}
                      </span>
                    </div>
                    <p className="truncate text-[10.5px] text-[#d8b4fe]/90">
                      {stageSound.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`story-preview-sound-${stageSound.id}`}
                    onClick={() => previewStorySound(stageSound.id)}
                    className="royal-btn-sapphire !min-h-[28px] shrink-0 px-2 text-[10px] uppercase"
                  >
                    <Play className="h-3 w-3" />
                    Preview
                  </button>
                </div>
              )}

              {/* Cosmetic Item Drop Row */}
              {stageCosmetic && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#fbbf24]/45 bg-[#2a1d0c]/85 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#fde047]" />
                      <span className="truncate text-xs font-black text-[#fff3ce]">
                        Item Unlock: {stageCosmetic.name}
                      </span>
                    </div>
                    <p className="text-[10.5px] capitalize text-[#fde68a]/85">
                      Permanent {stageCosmetic.rarity} Cosmetic Regalia (Zero-P2W)
                    </p>
                  </div>
                  {profileStore.ownsCosmetic(stageCosmetic.id) && (
                    <span className="shrink-0 rounded bg-[#0a3c29] px-1.5 py-0.5 text-[9.5px] font-black text-[#6bf2b0]">
                      OWNED
                    </span>
                  )}
                </div>
              )}

              {/* Bonus Tactical Supply Row */}
              {selectedStage.reward.supplyGrant && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#38bdf8]/45 bg-[#0a2342]/90 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 shrink-0 text-[#7dd3fc]" />
                      <span className="truncate text-xs font-black text-[#e0f2fe]">
                        {selectedStage.reward.supplyGrant.label}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#bae6fd]/85">
                      Adds extra match supply charge for Story &amp; Skirmish PvE
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* 5. Weapon Mode Switcher (Lesson Free Trial vs My Armory) */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#c79a44]/40 bg-[#061326] p-1">
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setUseLessonWeapon(true);
                }}
                className={`rounded-lg px-2 py-1.5 text-left transition ${
                  useLessonWeapon
                    ? 'bg-gradient-to-b from-[#1e4d8c] to-[#113160] text-[#fff6d6] ring-1 ring-[#7dd3fc]'
                    : 'text-[#8eaad0] hover:text-[#dbeafe]'
                }`}
              >
                <p className="text-[9px] font-black uppercase tracking-wider text-[#7dd3fc]">
                  Lesson Trial (Free)
                </p>
                <p className="truncate text-[11px] font-extrabold">
                  {selectedStage.recommendedWeaponName}
                </p>
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setUseLessonWeapon(false);
                }}
                className={`rounded-lg px-2 py-1.5 text-left transition ${
                  !useLessonWeapon
                    ? 'bg-gradient-to-b from-[#1e4d8c] to-[#113160] text-[#fff6d6] ring-1 ring-[#ffd866]'
                    : 'text-[#8eaad0] hover:text-[#dbeafe]'
                }`}
              >
                <p className="text-[9px] font-black uppercase tracking-wider text-[#ffe082]">
                  My Armory Loadout
                </p>
                <p className="truncate text-[11px] font-extrabold">{armoryWeaponCfg.name}</p>
              </button>
            </div>
          </div>

          {/* Sticky Launch Quest Footer (Safe-Area Bottom Aware for iPhone Home Bar) */}
          <div
            className="shrink-0 border-t border-[#e5b348]/40 bg-[#061327]/96 p-3 sm:p-3.5"
            style={{
              paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
            }}
          >
            {stageUnlocked ? (
              <button
                type="button"
                data-testid="story-launch-btn"
                onClick={() => {
                  playClick();
                  onLaunchStage(selectedStage, chosenWeaponId);
                }}
                className="royal-btn-emerald w-full !min-h-[48px] text-sm uppercase tracking-wider shadow-[0_6px_22px_rgba(16,185,129,0.42)]"
              >
                <Swords className="h-5 w-5" />
                <span>
                  {stageRecord
                    ? `REPLAY QUEST ${selectedStage.stage}`
                    : selectedStage.isBossStage
                      ? `CHALLENGE BOSS • QUEST ${selectedStage.stage}`
                      : `LAUNCH QUEST ${selectedStage.stage}`}
                </span>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#fca5a5]">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>Clear Quest {selectedStage.stage - 1} first</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setSelectedStageNum(snap.highestUnlockedStage);
                  }}
                  className="royal-btn-gold !min-h-[38px] px-3 text-xs uppercase"
                >
                  Go to Quest {snap.highestUnlockedStage}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Active Perks & Unlocked Sound Packs Vault Modal */}
      {vaultOpen && (
        <div
          data-testid="story-vault-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040d1c]/82 p-3 backdrop-blur-md sm:p-6"
        >
          <div className="royal-plaque-shell w-full max-w-2xl">
            <span className="royal-plaque-corner is-tl" aria-hidden="true" />
            <span className="royal-plaque-corner is-tr" aria-hidden="true" />
            <span className="royal-plaque-corner is-bl" aria-hidden="true" />
            <span className="royal-plaque-corner is-br" aria-hidden="true" />
            <div className="royal-plaque-body max-h-[86dvh] w-full p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between border-b border-[#e5b348]/45 pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#ffd866]" />
                  <div>
                    <h2 className="royal-title text-base sm:text-lg">
                      CAMPAIGN PERKS &amp; SOUND PACKS VAULT
                    </h2>
                    <p className="text-[11px] font-semibold text-[#9ec2ea]">
                      Limited-time PvE perks &amp; custom battle audio unlocked along the Castle Path
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="story-vault-close-btn"
                  onClick={() => {
                    playClick();
                    setVaultOpen(false);
                  }}
                  className="royal-btn-brass !min-h-[34px] !w-[34px] !p-0"
                  aria-label="Close vault"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                {/* Section 1: Limited-Time PvE Perks */}
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#6bf2b0]">
                      <Zap className="h-4 w-4" />
                      Limited-Time Perks ({activePerks.length} Active)
                    </h3>
                    <span className="rounded-full border border-[#4ee89d]/45 bg-[#0a3c29] px-2 py-0.5 text-[10px] font-extrabold text-[#9efcd0]">
                      Story &amp; Skirmish PvE Only • Zero-P2W
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(Object.values(STORY_PERKS) as StoryPerkDef[]).map((perk) => {
                      const active = activePerks.find((a) => a.perkId === perk.id);
                      const remainingMs = active ? Math.max(0, active.expiresAt - nowMs) : 0;
                      const unlockStages = STORY_QUESTS.filter(
                        (q) => q.reward.perkId === perk.id,
                      ).map((q) => q.stage);
                      return (
                        <div
                          key={perk.id}
                          className={`rounded-xl border-2 p-2.5 ${
                            active
                              ? 'border-[#5cf2a4] bg-[#0a2f29]/95 shadow-[0_0_16px_rgba(92,242,164,0.2)]'
                              : 'border-[#334f7d]/60 bg-[#091832]/85'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black text-[#fff5d6]">{perk.name}</span>
                            {active ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#0a4a2f] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#6bf2b0]">
                                <Clock className="h-3 w-3" />
                                {formatPerkRemaining(remainingMs)}
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] font-bold text-[#8eaad0]">
                                {perk.durationMinutes >= 60
                                  ? `${Math.round(perk.durationMinutes / 60)}h`
                                  : `${perk.durationMinutes}m`}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-[#bdd5f2]">
                            {perk.description}
                          </p>
                          <p className="mt-1.5 text-[10px] font-bold text-[#ffd866]">
                            Earned at Quest{unlockStages.length > 1 ? 's' : ''}:{' '}
                            {unlockStages.join(', ')}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Section 2: Unlockable Custom Sound Packs */}
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 font-royal text-xs font-black uppercase text-[#e4abff]">
                      <Volume2 className="h-4 w-4" />
                      Unlockable Sound Packs ({snap.unlockedSounds.length}/{STORY_SOUND_LIST.length})
                    </h3>
                    {snap.equippedSoundId && (
                      <button
                        type="button"
                        onClick={() => handleEquipSound(null)}
                        className="text-[10.5px] font-bold text-[#9ec2ea] underline hover:text-[#fff]"
                      >
                        Use Default Audio
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {STORY_SOUND_LIST.map((snd) => {
                      const unlocked = snap.unlockedSounds.includes(snd.id);
                      const equipped = snap.equippedSoundId === snd.id;
                      return (
                        <div
                          key={snd.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 ${
                            equipped
                              ? 'border-[#fde047] bg-[#1e1c42]/95'
                              : unlocked
                                ? 'border-[#a855f7]/55 bg-[#121a39]/90'
                                : 'border-[#334f7d]/50 bg-[#08152b]/85'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-black text-[#fff5d6]">
                                {snd.name}
                              </span>
                              {!unlocked && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-[#18294a] px-1.5 py-0.5 text-[9.5px] font-bold text-[#94b2d8]">
                                  <Lock className="h-2.5 w-2.5" />
                                  Quest {snd.unlockedAtStage}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#b4cef0]">{snd.description}</p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => previewStorySound(snd.id)}
                              className="royal-btn-brass !min-h-[30px] px-2.5 text-[10.5px] uppercase"
                            >
                              <Play className="h-3 w-3" />
                              Test
                            </button>
                            {unlocked && (
                              <button
                                type="button"
                                data-testid={`story-equip-sound-${snd.id}`}
                                disabled={equipped}
                                onClick={() => handleEquipSound(snd.id)}
                                className={
                                  equipped
                                    ? 'royal-btn-gold !min-h-[30px] px-2.5 text-[10.5px] uppercase'
                                    : 'royal-btn-emerald !min-h-[30px] px-2.5 text-[10.5px] uppercase'
                                }
                              >
                                {equipped ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Equipped
                                  </>
                                ) : (
                                  'Equip'
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
