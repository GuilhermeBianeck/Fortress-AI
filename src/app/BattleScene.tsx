// Live 60 Hz Deterministic Battle Scene integrating GameEngine, BattleRenderer,
// smooth hold-to-walk & hold-to-aim input, zero-lag 60 FPS dynamic power bar & scrub,
// Direct Touch-Drag Aiming + Pinch Zoom + Camera Pan, Fair AI controller,
// WebSocket multiplayer command sync, WebAudio, and ProfileStore quests.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles, Target } from 'lucide-react';
import { CHARGE_FULL_MS, FIXED_DT, MAX_POWER, MIN_POWER } from '@shared/constants';
import type { SerializedSnapshot } from '@shared/protocol';
import type {
  ComboModifierId,
  EmoteId,
  EngineState,
  GameCommand,
  ItemId,
  TeamId,
} from '@shared/types';
import {
  computeWorldAngleRad,
  GameEngine,
  getMuzzlePosition,
  getPhysicsConfig,
  getWeaponConfig,
  simulateBallisticShot,
  type MatchInitOptions,
} from '@core/index';
import {
  computeWindExperienceProfile,
  type WindExperienceProfile,
} from '@gameplay/index';
import {
  MatchPerformanceTracker,
  saveLocalBattleRecap,
} from '../platform/matchPerformanceTracker';
import type { BattleReviewDetail } from '@shared/platformTypes';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';
import {
  BattleRenderer,
  FINISHER_CINEMATIC_SEC,
  type AimDragPreview,
  type CapturePostGrade,
  type LoadedAssets,
  type RendererMetrics,
} from '@render/index';
import { getAudioEngine } from '@audio/index';
import type { MatchRewardBreakdown, ProfileStore } from '@economy/index';
import { BattleHUD } from '@ui/BattleHUD';
import { PostMatchModal } from '@ui/PostMatchModal';
import { STORY_MONSTER_ART } from '@sprites/aaaArt';
import {
  evaluateProObjective,
  type StoryCompletionSummary,
  type StoryStageDef,
  type StoryStore,
} from '../story';
import { getPlatformClient } from '../platform/platformClient';
import type { MultiplayerClient } from './multiplayerClient';

export interface BattleSceneProps {
  matchOptions: MatchInitOptions;
  initialSnapshot?: SerializedSnapshot | null;
  multiplayerClient?: MultiplayerClient | null;
  localPlayerId?: string | null;
  assets: LoadedAssets | null;
  profileStore: ProfileStore;
  storyStage?: StoryStageDef | null;
  storyStore?: StoryStore | null;
  questAttemptId?: string | null;
  extendedAimSight?: boolean;
  windExperienceProfile?: WindExperienceProfile;
  onPlayAgain: () => void;
  onReturnMenu: () => void;
  onReturnStoryMap?: () => void;
  onStoryNextStage?: (nextStageNum: number) => void;
  onOpenBattlePass: () => void;
  onOpenQuests: () => void;
  onOpenAudio: () => void;
}

declare global {
  interface Window {
    __FORTRESS_DEBUG__?: {
      getMetrics: () => RendererMetrics;
      getState: () => EngineState;
      getStateHash: () => string;
      getActiveUnitScreenPos: () => { x: number; y: number } | null;
      getAimPreview: () => AimDragPreview | null;
      executeCommand: (cmd: GameCommand) => void;
      setActiveUnitRage?: (rage: number) => void;
      forceBossPhase2: () => void;
      forcePlayerWin: () => void;
      forcePlayerDefeat: () => void;
      setManualStepMode: (enabled: boolean) => void;
      stepFrame: (dtSec?: number) => { frameIndex: number; phase: string; projectiles: number };
      setCamera: (x: number, y: number, zoom?: number, freePan?: boolean) => void;
      setCinematicCamera: (x: number, y: number, fovZoom?: number, trauma?: number) => void;
      setSmoothCinematicTarget: (
        x: number,
        y: number,
        fovZoom?: number,
        omega?: number,
        snap?: boolean,
      ) => void;
      solveTrailerShot: (
        shooterId: string,
        targetId: string,
        preferHighAngle?: boolean,
      ) => {
        facing: 1 | -1;
        angleDeg: number;
        power: number;
        flightTicks: number;
        impactX: number;
        impactY: number;
        apexY: number;
        missDistance: number;
      } | null;
      clearCinematicCamera: () => void;
      releaseCamera: () => void;
      setAimPreview: (preview: AimDragPreview | null) => void;
      setChargeState: (charging: boolean, power: number) => void;
      setUnitState: (
        unitId: string,
        patch: {
          hp?: number;
          maxHp?: number;
          rage?: number;
          aimAngleDeg?: number;
          facing?: 1 | -1;
          x?: number;
          y?: number;
          ultimateArmed?: boolean;
        },
      ) => void;
      setBattleTelemetry: (patch: {
        turnNumber?: number;
        turnTimerSec?: number;
        phase?: 'aiming' | 'resolving' | 'turn_transition' | 'match_over';
        activeUnitId?: string;
        wind?: number;
      }) => void;
      setWind: (wind: number) => void;
      spawnCaptureExplosion: (
        x: number,
        y: number,
        radius: number,
        element?: 'physical' | 'fire' | 'ice' | 'lightning' | 'oil' | 'gravity',
        cosmeticId?: string,
        isUltimate?: boolean,
      ) => void;
      stageImpactClimax: (opts: {
        x: number;
        y: number;
        radius?: number;
        element?: 'physical' | 'fire' | 'ice' | 'lightning' | 'oil' | 'gravity';
        cosmeticId?: string;
        isUltimate?: boolean;
        carveTerrain?: boolean;
        pierceStone?: boolean;
        advanceVfxSec?: number;
        hitUnitId?: string;
        floatingTexts?: Array<{ x: number; y: number; text: string; color?: string; scale?: number }>;
      }) => void;
      setCaptureGrade: (grade: CapturePostGrade | null) => void;
      getEventLog: () => Array<{ frame: number; timeSec: number; type: string; detail: Record<string, unknown> }>;
      clearEventLog: () => void;
      setHideHud: (hidden: boolean) => void;
      setSuppressAimGuide: (suppress: boolean) => void;
    };
  }
}

const AIM_CANCEL_WORLD_DIST = 26;
const AIM_MAX_WORLD_DIST = 236;
const AIM_GRAB_SCREEN_RADIUS = 190;
const AIM_MIN_DRAG_PX = 10;

// Smooth continuous walk & angle repeat cadences
const MOVE_PULSE_SEC = 0.055; // ~18 smooth 1-step pulses/sec (~76 px/sec)
const ANGLE_DEG_PER_SEC = 52;

export const BattleScene: React.FC<BattleSceneProps> = ({
  matchOptions,
  initialSnapshot,
  multiplayerClient,
  localPlayerId,
  assets,
  profileStore,
  storyStage = null,
  storyStore = null,
  questAttemptId = null,
  extendedAimSight = false,
  windExperienceProfile,
  onPlayAgain,
  onReturnMenu,
  onReturnStoryMap,
  onStoryNextStage,
  onOpenBattlePass,
  onOpenQuests,
  onOpenAudio,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<BattleRenderer | null>(null);

  const [hudState, setHudState] = useState<EngineState | null>(null);
  const [isCharging, setIsCharging] = useState(false);
  const [chargingPower, setChargingPower] = useState(0);
  const [postMatchRewards, setPostMatchRewards] = useState<MatchRewardBreakdown | null>(null);
  const [storyResult, setStoryResult] = useState<StoryCompletionSummary | null>(null);
  const [battleReview, setBattleReview] = useState<BattleReviewDetail | null>(null);
  const [scoutingTargetName, setScoutingTargetName] = useState<string | null>(null);
  const [postMatchOpen, setPostMatchOpen] = useState(false);
  const [hideHud, setHideHud] = useState(false);
  const [captureActive, setCaptureActive] = useState(false);
  const manualStepRef = useRef(false);
  const manualFrameIndexRef = useRef(0);
  const captureEventLogRef = useRef<
    Array<{ frame: number; timeSec: number; type: string; detail: Record<string, unknown> }>
  >([]);
  const manualStepFnRef = useRef<((dtSec?: number) => { frameIndex: number; phase: string; projectiles: number }) | null>(null);
  const [finisherSkipVisible, setFinisherSkipVisible] = useState(false);
  const [coachExpanded, setCoachExpanded] = useState(false);
  const [storyUsedItemCount, setStoryUsedItemCount] = useState(0);
  const [storyUsedModCount, setStoryUsedModCount] = useState(0);
  const storyUsedItemCountRef = useRef(0);
  const storyUsedModCountRef = useRef(0);
  const scoutIndexRef = useRef(0);
  const finisherTimersRef = useRef<number[]>([]);

  // Power charging & power-bar scrubbing refs (60 FPS smooth)
  const perfTrackerRef = useRef<MatchPerformanceTracker | null>(null);
  const chargingRef = useRef(false);
  const chargeStartMsRef = useRef(0);
  const chargePowerRef = useRef(0);
  const scrubPowerRef = useRef<number | null>(null);
  const crossedMemoryRef = useRef(false);
  const aiThinkTimerRef = useRef(0);
  const settledRef = useRef(false);
  const firstShotTrackedRef = useRef(false);

  // Smooth continuous movement & angle hold state (Keyboard + HUD press-and-hold!)
  const kbMoveDirRef = useRef<-1 | 0 | 1>(0);
  const hudMoveDirRef = useRef<-1 | 0 | 1>(0);
  const kbAngleDirRef = useRef<-1 | 0 | 1>(0);
  const hudAngleDirRef = useRef<-1 | 0 | 1>(0);
  const moveAccumSecRef = useRef(0);
  const angleAccumDegRef = useRef(0);

  // Pointer gestures: direct aim drag, camera pan, and 2-finger pinch zoom
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragModeRef = useRef<'none' | 'pan' | 'aim'>('none');
  const dragPointerIdRef = useRef<number | null>(null);
  const panLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimStartScreenRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const aimDraggedEnoughRef = useRef(false);
  const aimPreviewRef = useRef<AimDragPreview | null>(null);

  const isMultiplayer = Boolean(multiplayerClient && localPlayerId);

  const getPlayerUnitIds = useCallback(
    (engine: GameEngine): Set<string> => {
      if (isMultiplayer && localPlayerId) {
        return new Set([localPlayerId]);
      }
      return new Set(
        engine.state.units.filter((u) => !u.isAI && u.team === 'alpha').map((u) => u.id),
      );
    },
    [isMultiplayer, localPlayerId],
  );

  const isLocalPlayersTurn = useCallback(
    (engine: GameEngine | null): boolean => {
      if (!engine || engine.getPhase() !== 'aiming') return false;
      const active = engine.getActiveUnit();
      if (!active || !active.alive || active.isAI) return false;
      if (isMultiplayer && active.id !== localPlayerId) return false;
      return true;
    },
    [isMultiplayer, localPlayerId],
  );

  const dispatchCommand = useCallback(
    (cmd: GameCommand) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (cmd.type === 'FIRE' && !firstShotTrackedRef.current) {
        firstShotTrackedRef.current = true;
        getPlatformClient().trackEvent('first_shot_fired', 'gameplay', {
          mode: engine.state.mode,
          mapId: engine.state.mapId,
          turn: engine.state.turnNumber,
        });
      }
      if (isMultiplayer && multiplayerClient) {
        multiplayerClient.sendGameCommand(engine.state.turnNumber, cmd);
      } else {
        const res = engine.executeCommand(cmd);
        if (res.accepted) {
          if (cmd.type === 'USE_ITEM') {
            storyUsedItemCountRef.current += 1;
            setStoryUsedItemCount(storyUsedItemCountRef.current);
          } else if (cmd.type === 'TOGGLE_MODIFIER') {
            storyUsedModCountRef.current += 1;
            setStoryUsedModCount(storyUsedModCountRef.current);
          }
        }
        setHudState(structuredClone(engine.state));
      }
    },
    [isMultiplayer, multiplayerClient],
  );

  const clearDirectAim = useCallback(() => {
    aimPreviewRef.current = null;
    aimDraggedEnoughRef.current = false;
    rendererRef.current?.setAimPreview(null);
    dragModeRef.current = 'none';
    dragPointerIdRef.current = null;
    if (!chargingRef.current && scrubPowerRef.current === null) {
      setChargingPower(0);
    }
  }, []);

  const cancelAllActiveInputs = useCallback(() => {
    if (chargingRef.current) {
      chargingRef.current = false;
      chargePowerRef.current = 0;
      setIsCharging(false);
    }
    if (scrubPowerRef.current !== null) {
      scrubPowerRef.current = null;
      setIsCharging(false);
    }
    kbMoveDirRef.current = 0;
    hudMoveDirRef.current = 0;
    kbAngleDirRef.current = 0;
    hudAngleDirRef.current = 0;
    moveAccumSecRef.current = 0;
    angleAccumDegRef.current = 0;
    if (aimPreviewRef.current || dragModeRef.current === 'aim') {
      aimPreviewRef.current = null;
      aimDraggedEnoughRef.current = false;
      rendererRef.current?.setAimPreview(null);
      dragModeRef.current = 'none';
      dragPointerIdRef.current = null;
    }
    setChargingPower(0);
  }, []);

  const clearFinisherTimers = useCallback(() => {
    for (const id of finisherTimersRef.current) {
      window.clearTimeout(id);
    }
    finisherTimersRef.current = [];
  }, []);

  const assetsRef = useRef<LoadedAssets | null>(assets);
  const questAttemptIdRef = useRef<string | null>(questAttemptId);
  useEffect(() => {
    questAttemptIdRef.current = questAttemptId;
  }, [questAttemptId]);

  // Initialize deterministic engine, renderer, audio SFX/wind, quests, and multiplayer callbacks
  useEffect(() => {
    const engine = new GameEngine(matchOptions);
    if (initialSnapshot) {
      engine.loadSnapshot(initialSnapshot);
    }
    engineRef.current = engine;
    settledRef.current = false;
    firstShotTrackedRef.current = false;
    let disposed = false;
    storyUsedItemCountRef.current = 0;
    storyUsedModCountRef.current = 0;
    scoutIndexRef.current = 0;
    clearFinisherTimers();

    const perfTracker = new MatchPerformanceTracker();
    const detachPerfTracker = perfTracker.attachEngine(engine);
    perfTrackerRef.current = perfTracker;

    const playerTeam: TeamId =
      (isMultiplayer && localPlayerId
        ? engine.getUnit(localPlayerId)?.team
        : 'alpha') ?? 'alpha';

    const initialWindExp = computeWindExperienceProfile({
      localMatchesPlayed: profileStore.getMatchesPlayed(),
      storyStagesCompleted: storyStore ? storyStore.getSnapshot().completedCount : 0,
      battlePassXp: profileStore.getSnapshot().battlePass.xp,
    });

    const renderer = new BattleRenderer();
    if (assetsRef.current) renderer.setAssets(assetsRef.current);
    renderer.setExtendedAimSight(Boolean(extendedAimSight));
    renderer.setWindExperienceAssist(
      isMultiplayer ? 22 : initialWindExp.aimSightSteps,
      isMultiplayer ? 0.65 : initialWindExp.driftGuideStrength,
    );
    renderer.setPlayerTeam(playerTeam);
    renderer.attachEngine(engine);
    rendererRef.current = renderer;

    const audio = getAudioEngine();
    const detachAudio = audio.attachEventBus(engine.events);
    // Real mastered orchestral music runs via themeMusic in App.tsx; keep dynamic wind ambience live!
    audio.bgm.setWindAmbience(Math.abs(engine.state.wind));

    const offTurnStarted = engine.events.on('TURN_STARTED', () => {
      scoutIndexRef.current = 0;
      setScoutingTargetName(null);
    });
    const offProjFired = engine.events.on('PROJECTILE_FIRED', (ev) => {
      scoutIndexRef.current = 0;
      setScoutingTargetName(null);
      if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true') {
        captureEventLogRef.current.push({
          frame: manualFrameIndexRef.current,
          timeSec: Math.round((manualFrameIndexRef.current / 60) * 1000) / 1000,
          type: 'PROJECTILE_FIRED',
          detail: { weaponId: ev.weaponId, isUltimate: ev.isUltimate, x: ev.x, y: ev.y },
        });
      }
    });
    const offCaptureImpact =
      import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true'
        ? engine.events.on('PROJECTILE_IMPACT', (ev) => {
            captureEventLogRef.current.push({
              frame: manualFrameIndexRef.current,
              timeSec: Math.round((manualFrameIndexRef.current / 60) * 1000) / 1000,
              type: 'PROJECTILE_IMPACT',
              detail: { radius: ev.radius, element: ev.element, isUltimate: ev.isUltimate, x: ev.x, y: ev.y },
            });
          })
        : () => {};
    const offCaptureReaction =
      import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true'
        ? engine.events.on('ELEMENT_TRIGGERED', (ev) => {
            captureEventLogRef.current.push({
              frame: manualFrameIndexRef.current,
              timeSec: Math.round((manualFrameIndexRef.current / 60) * 1000) / 1000,
              type: 'ELEMENT_TRIGGERED',
              detail: { reaction: ev.reaction, x: ev.x, y: ev.y },
            });
          })
        : () => {};
    const offCaptureBossPhase =
      import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true'
        ? engine.events.on('BOSS_PHASE_CHANGED', (ev) => {
            captureEventLogRef.current.push({
              frame: manualFrameIndexRef.current,
              timeSec: Math.round((manualFrameIndexRef.current / 60) * 1000) / 1000,
              type: 'BOSS_PHASE_CHANGED',
              detail: { phase: ev.phase, hp: ev.hp },
            });
          })
        : () => {};
    const offCaptureKo =
      import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true'
        ? engine.events.on('UNIT_FELL', (ev) => {
            captureEventLogRef.current.push({
              frame: manualFrameIndexRef.current,
              timeSec: Math.round((manualFrameIndexRef.current / 60) * 1000) / 1000,
              type: 'UNIT_FELL',
              detail: { unitId: ev.unitId, reason: ev.reason, ko: ev.ko },
            });
          })
        : () => {};

    const detachQuests = profileStore.quests.attachEventBus(
      engine.events,
      () => getPlayerUnitIds(engine),
      playerTeam,
    );

    const offMatchEnded = engine.events.on('MATCH_ENDED', (ev) => {
      cancelAllActiveInputs();
      setScoutingTargetName(null);
      if (settledRef.current) return;
      settledRef.current = true;
      const myIds = getPlayerUnitIds(engine);
      let dmg = 0;
      let pitfalls = 0;
      let reactions = 0;
      let highAngles = 0;
      for (const id of myIds) {
        dmg += engine.state.stats.damageDealt[id] ?? 0;
        pitfalls += engine.state.stats.pitfallKills[id] ?? 0;
        reactions += engine.state.stats.elementalReactions[id] ?? 0;
        highAngles += engine.state.stats.highAngleHits[id] ?? 0;
      }
      const matchId = `match_${engine.state.seed}_${Date.now()}`;
      const breakdown = profileStore.settleMatchRewards(
        {
          won: ev.winnerTeam === playerTeam,
          damageDealt: dmg,
          pitfallKills: pitfalls,
          elementalReactions: reactions,
          highAngleHits: highAngles,
          bossDefeated: ev.bossDefeated,
        },
        {
          matchId,
          applyQuestProgress: false,
        },
      );

      // Build per-game FPS/frame-pacing performance summary + battle recap timeline
      const performanceSummary = perfTracker.buildPerformanceSummary();
      const durationSec = perfTracker.getElapsedSec();
      const recapPayload = perfTracker.buildRecapPayload({
        engine,
        playerUnitIds: myIds,
        playerTeam,
        won: ev.winnerTeam === playerTeam,
        bossDefeated: ev.bossDefeated,
        performance: performanceSummary,
      });

      const primaryUnit = engine.state.units.find((u) => myIds.has(u.id));
      let shotsFired = 0;
      let shotsHit = 0;
      for (const id of myIds) {
        shotsFired += engine.state.stats.shotsFired[id] ?? 0;
        shotsHit += engine.state.stats.shotsHit[id] ?? 0;
      }

      const platform = getPlatformClient();
      const finalStateHash = engine.getStateHash();
      const reviewDetail: BattleReviewDetail = {
        matchId,
        accountId: platform.getSnapshot().account?.accountId ?? null,
        displayName:
          platform.getSnapshot().account?.displayName ?? primaryUnit?.name ?? 'Commander',
        mode: engine.state.mode,
        mapId: engine.state.mapId,
        seed: engine.state.seed,
        winnerTeam: ev.winnerTeam,
        playerTeam,
        won: ev.winnerTeam === playerTeam,
        turns: engine.state.turnNumber,
        damageDealt: dmg,
        shotsFired,
        shotsHit,
        pitfallKills: pitfalls,
        elementalReactions: reactions,
        highAngleHits: highAngles,
        weaponId: primaryUnit?.weaponId ?? 'mortar',
        finalStateHash,
        durationSec,
        createdAt: Date.now(),
        commandsCount: recapPayload.timeline.length,
        performance: performanceSummary,
        recap: recapPayload,
      };
      saveLocalBattleRecap(reviewDetail);
      setBattleReview(reviewDetail);

      // Sync career statistics, per-game performance, battle recap & consent-gated telemetry
      if (!isMultiplayer) {
        void platform.recordLocalMatch({
          matchId,
          mode: engine.state.mode,
          mapId: engine.state.mapId,
          seed: engine.state.seed,
          winnerTeam: ev.winnerTeam,
          playerTeam,
          won: ev.winnerTeam === playerTeam,
          turns: engine.state.turnNumber,
          damageDealt: dmg,
          shotsFired,
          shotsHit,
          pitfallKills: pitfalls,
          elementalReactions: reactions,
          highAngleHits: highAngles,
          bossDefeated: ev.bossDefeated,
          weaponId: primaryUnit?.weaponId ?? 'mortar',
          finalStateHash,
          durationSec,
          performance: performanceSummary,
          recap: recapPayload,
        });
      } else {
        // Attach client-side FPS & recap to server-authoritative PvP match record
        setTimeout(() => {
          void platform.attachMatchTelemetry({
            seed: engine.state.seed,
            durationSec,
            performance: performanceSummary,
            recap: recapPayload,
          });
        }, 450);
      }

      platform.trackEvent('match_completed', 'gameplay', {
        mode: engine.state.mode,
        mapId: engine.state.mapId,
        won: ev.winnerTeam === playerTeam,
        turns: engine.state.turnNumber,
        durationSec,
        avgFps: performanceSummary.avgFps,
        perfGrade: performanceSummary.grade,
        multiplayer: isMultiplayer,
      });
      platform.trackEvent('game_performance', 'performance', {
        mode: engine.state.mode,
        mapId: engine.state.mapId,
        avgFps: performanceSummary.avgFps,
        minFps: performanceSummary.minFps,
        p95FrameMs: performanceSummary.p95FrameMs,
        jankFrames: performanceSummary.jankFrames,
        deviceClass: performanceSummary.deviceClass,
        grade: performanceSummary.grade,
      });

      setPostMatchRewards(breakdown);
      if (storyStage && storyStore) {
        const remainingHpPct =
          primaryUnit && primaryUnit.maxHp > 0
            ? Math.round((Math.max(0, primaryUnit.hp) / primaryUnit.maxHp) * 100)
            : 0;
        const summary = storyStore.completeStage(
          storyStage.stage,
          {
            won: ev.winnerTeam === playerTeam,
            turns: engine.state.turnNumber,
            damageDealt: dmg,
            shotsFired,
            shotsHit,
            pitfallKills: pitfalls,
            elementalReactions: reactions,
            highAngleHits: highAngles,
            usedItemCount: storyUsedItemCountRef.current,
            usedModifierCount: storyUsedModCountRef.current,
            remainingHpPct,
            bossDefeated: ev.bossDefeated,
          },
          profileStore,
        );
        getAudioEngine().setActiveStorySoundPack(storyStore.getEquippedSoundId());
        setStoryResult(summary);

        const questWon = ev.winnerTeam === playerTeam;
        void platform.recordQuestAttempt({
          attemptId: questAttemptIdRef.current || `qa_s${storyStage.stage}_${matchId}`,
          stage: storyStage.stage,
          act: storyStage.act,
          stageTitle: storyStage.title,
          mapId: storyStage.mapId,
          weaponId: primaryUnit?.weaponId ?? storyStage.recommendedWeaponId,
          status: questWon ? 'won' : 'lost',
          starsEarned: summary.starsEarned,
          objectiveCompleted: summary.objectiveCompleted,
          turns: engine.state.turnNumber,
          shotsFired,
          shotsHit,
          damageDealt: dmg,
          remainingHpPct,
          diedBeforeShooting: !questWon && shotsFired === 0,
          koReason: questWon ? 'none' : (primaryUnit?.koReason ?? 'damage'),
          durationSec,
          windScale: engine.state.windScale ?? storyStage.windScale,
        });
      }
      setHudState(structuredClone(engine.state));

      // Let the Two-Act Final Execution Kill-Cam Cinematic play out before presenting PostMatchModal!
      // (Suppressed during deterministic manual-step trailer capture so wall-clock timers never pop UI over victory!)
      clearFinisherTimers();
      if (!manualStepRef.current) {
        finisherTimersRef.current.push(
          window.setTimeout(() => {
            if (!manualStepRef.current) setFinisherSkipVisible(true);
          }, 950),
          window.setTimeout(() => {
            if (!manualStepRef.current) setPostMatchOpen(true);
          }, Math.round(FINISHER_CINEMATIC_SEC * 1000)),
        );
      }
    });

    if (isMultiplayer && multiplayerClient) {
      multiplayerClient.setCallbacks({
        onCommandAccepted: ({ command, expectedStateHash }) => {
          const res = engine.executeCommand(command);
          if (res.stateHash !== expectedStateHash) {
            multiplayerClient.requestSnapshot('hash_mismatch');
          }
          setHudState(structuredClone(engine.state));
        },
        onStateSnapshot: (snapshot) => {
          engine.loadSnapshot(snapshot);
          renderer.terrainRenderer.syncIfReplaced(engine.terrain);
          setHudState(structuredClone(engine.state));
        },
        onTurnTimeout: ({ unitId, expectedStateHash }) => {
          cancelAllActiveInputs();
          const res = engine.executeCommand({ type: 'SKIP_TURN', unitId });
          if (res.stateHash !== expectedStateHash) {
            multiplayerClient.requestSnapshot('hash_mismatch');
          }
          setHudState(structuredClone(engine.state));
        },
        onEmote: ({ playerId, emoteId }) => {
          engine.events.emit('EMOTE_SENT', { unitId: playerId, emoteId });
        },
      });
    }

    queueMicrotask(() => {
      if (disposed) return;
      setStoryUsedItemCount(0);
      setStoryUsedModCount(0);
      setPostMatchRewards(null);
      setStoryResult(null);
      setBattleReview(null);
      setScoutingTargetName(null);
      setPostMatchOpen(false);
      setFinisherSkipVisible(false);
      cancelAllActiveInputs();
      setHudState(structuredClone(engine.state));
    });

    // Expose QA hooks ONLY in local dev or explicit E2E test builds — NEVER in production bundles!
    if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true') {
      window.__FORTRESS_DEBUG__ = {
        getMetrics: () => renderer.getMetrics(),
        getState: () => structuredClone(engine.state),
        getStateHash: () => engine.getStateHash(),
        getActiveUnitScreenPos: () => {
          const canvas = canvasRef.current;
          const active = engine.getActiveUnit();
          if (!canvas || !active) return null;
          const rect = canvas.getBoundingClientRect();
          const pos = renderer.camera.worldToScreen(active.x, active.y - 24, rect.width, rect.height);
          return { x: rect.left + pos.x, y: rect.top + pos.y };
        },
        getAimPreview: () => (aimPreviewRef.current ? { ...aimPreviewRef.current } : null),
        executeCommand: (cmd) => dispatchCommand(cmd),
        setActiveUnitRage: (rage: number) => {
          const active = engine.getActiveUnit();
          if (active) {
            active.rage = Math.max(0, Math.min(active.maxRage, rage));
            if (active.rage < active.maxRage) {
              active.ultimateArmed = false;
            }
            engine.state.turnTimerSec = Math.max(engine.state.turnTimerSec, 15);
            setHudState(structuredClone(engine.state));
          }
        },
        forceBossPhase2: () => {
          const boss = engine.state.units.find((u) => u.isBoss);
          if (boss && boss.alive) {
            if (boss.armorPlates) {
              for (const p of boss.armorPlates) {
                p.hp = 0;
                p.destroyed = true;
              }
            }
            boss.hp = Math.round(boss.maxHp * 0.45);
            boss.bossPhase = 2;
            const player = engine.state.units.find((u) => u.team === 'alpha' && u.alive);
            boss.telegraph = {
              kind: 'meteor_barrage',
              targetX: player?.x ?? 380,
              targetY: player?.y ?? 460,
              radius: 82,
              triggersOnTurn: engine.state.turnNumber + 1,
            };
            engine.events.emit('BOSS_PHASE_CHANGED', {
              bossId: boss.id,
              phase: 2,
              hp: boss.hp,
            });
            setHudState(structuredClone(engine.state));
          }
        },
        forcePlayerWin: () => {
          for (const u of engine.state.units) {
            if (u.team !== playerTeam) {
              u.hp = 0;
              u.alive = false;
              u.koReason = 'damage';
            }
          }
          engine.state.projectiles = [];
          engine.state.pendingShots = [];
          engine.state.stats.damageDealt['player_1'] =
            (engine.state.stats.damageDealt['player_1'] ?? 0) + 1200;
          engine.state.phase = 'resolving';
          for (let i = 0; i < 36 && engine.getPhase() !== 'match_over'; i++) {
            engine.stepTick();
          }
          setHudState(structuredClone(engine.state));
        },
        forcePlayerDefeat: () => {
          for (const u of engine.state.units) {
            if (u.team === playerTeam) {
              u.hp = 0;
              u.alive = false;
              u.koReason = 'damage';
            }
          }
          engine.state.stats.damageDealt['player_1'] =
            (engine.state.stats.damageDealt['player_1'] ?? 0) + 185;
          engine.state.stats.elementalReactions['player_1'] =
            (engine.state.stats.elementalReactions['player_1'] ?? 0) + 1;
          engine.state.phase = 'resolving';
          engine.stepTick();
          setHudState(structuredClone(engine.state));
        },
        setManualStepMode: (enabled) => {
          manualStepRef.current = enabled;
          setCaptureActive(enabled);
          if (enabled) {
            manualFrameIndexRef.current = 0;
          }
        },
        stepFrame: (dtSec = FIXED_DT) => {
          if (manualStepFnRef.current) {
            return manualStepFnRef.current(dtSec);
          }
          return { frameIndex: manualFrameIndexRef.current, phase: engine.state.phase, projectiles: engine.state.projectiles.length };
        },
        setCamera: (x, y, zoom = 1.0, freePan = true) => {
          if (freePan) {
            renderer.camera.focusScoutTarget(x, y, zoom);
            renderer.camera.x = x;
            renderer.camera.y = y;
            renderer.camera.zoom = zoom;
          } else {
            renderer.camera.reset(x, y, zoom);
          }
        },
        setCinematicCamera: (x, y, fovZoom = 1.75, trauma) => {
          renderer.camera.setCinematicCamera(x, y, fovZoom, trauma);
        },
        setSmoothCinematicTarget: (x, y, fovZoom = 1.45, omega = 6.2, snap = false) => {
          renderer.camera.setSmoothCinematicTarget(x, y, fovZoom, omega, snap);
        },
        solveTrailerShot: (shooterId, targetId, preferHighAngle = false) => {
          const shooter = engine.getUnit(shooterId);
          const target = engine.getUnit(targetId);
          if (!shooter || !target) return null;
          const weapon = getWeaponConfig(shooter.weaponId);
          const physics = getPhysicsConfig();
          const facing: 1 | -1 = target.x >= shooter.x ? 1 : -1;
          const aimX = target.x;
          const aimY = target.y - (target.isBoss ? 52 : 22);
          const minA = Math.max(weapon.minAngleDeg, preferHighAngle ? 46 : Math.max(22, weapon.minAngleDeg));
          const maxA = Math.min(weapon.maxAngleDeg, preferHighAngle ? Math.min(76, weapon.maxAngleDeg) : Math.min(66, weapon.maxAngleDeg));

          let best: {
            facing: 1 | -1;
            angleDeg: number;
            power: number;
            flightTicks: number;
            impactX: number;
            impactY: number;
            apexY: number;
            missDistance: number;
            score: number;
          } | null = null;

          for (let a = minA; a <= maxA; a += 1.5) {
            const worldRad = computeWorldAngleRad(facing, shooter.slopeAngleRad, a);
            const muzzle = getMuzzlePosition({ x: shooter.x, y: shooter.y }, worldRad);
            for (let pi = 0; pi <= 56; pi++) {
              const p = MIN_POWER + (pi / 56) * (MAX_POWER - MIN_POWER);
              const sim = simulateBallisticShot(
                muzzle.x,
                muzzle.y,
                worldRad,
                p,
                weapon,
                engine.state.wind,
                physics,
                engine.terrain,
                engine.state.units,
                shooter.id,
                engine.state.suddenDeathWaterY,
                true,
              );
              const selfDist = Math.hypot(sim.impactX - shooter.x, sim.impactY - (shooter.y - 22));
              if (selfDist < 95) continue;
              let apexY = muzzle.y;
              for (const pt of sim.points) {
                if (pt.y < apexY) apexY = pt.y;
              }
              // Keep the entire parabolic arc inside the visible sky frame (never fly off top of screen!)
              if (apexY < 80) continue;
              const miss = Math.hypot(sim.impactX - aimX, sim.impactY - aimY);
              const ticks = sim.points.length;
              // Favor accurate hits with scenic 48..105-tick parabolic arcs
              const arcPenalty =
                ticks < 38 ? (38 - ticks) * 2.5 : ticks > 115 ? (ticks - 115) * 0.6 : 0;
              const anglePref = preferHighAngle ? Math.abs(a - 54) * 0.25 : Math.abs(a - 42) * 0.2;
              const score = miss + arcPenalty + anglePref;
              if (!best || score < best.score) {
                best = {
                  facing,
                  angleDeg: Math.round(a * 10) / 10,
                  power: Math.round(p * 10) / 10,
                  flightTicks: ticks,
                  impactX: sim.impactX,
                  impactY: sim.impactY,
                  apexY,
                  missDistance: Math.round(miss * 10) / 10,
                  score,
                };
              }
            }
          }
          if (!best) return null;
          return {
            facing: best.facing,
            angleDeg: best.angleDeg,
            power: best.power,
            flightTicks: best.flightTicks,
            impactX: best.impactX,
            impactY: best.impactY,
            apexY: best.apexY,
            missDistance: best.missDistance,
          };
        },
        clearCinematicCamera: () => {
          renderer.camera.clearCinematicCamera();
        },
        releaseCamera: () => {
          renderer.camera.clearCinematicCamera();
          renderer.camera.releaseFreePan();
        },
        setAimPreview: (preview) => {
          aimPreviewRef.current = preview;
          renderer.setAimPreview(preview);
          setChargingPower(preview && !preview.cancelled ? preview.power : 0);
        },
        setChargeState: (charging, power) => {
          chargingRef.current = charging;
          chargePowerRef.current = power;
          scrubPowerRef.current = charging ? power : null;
          setIsCharging(charging);
          setChargingPower(power);
        },
        setUnitState: (unitId, patch) => {
          const u = engine.getUnit(unitId);
          if (!u) return;
          if (patch.maxHp !== undefined) u.maxHp = patch.maxHp;
          if (patch.hp !== undefined) u.hp = patch.hp;
          if (patch.rage !== undefined) u.rage = patch.rage;
          if (patch.aimAngleDeg !== undefined) u.aimAngleDeg = patch.aimAngleDeg;
          if (patch.facing !== undefined) u.facing = patch.facing;
          if (patch.x !== undefined) u.x = patch.x;
          if (patch.y !== undefined) u.y = patch.y;
          if (patch.ultimateArmed !== undefined) u.ultimateArmed = patch.ultimateArmed;
          setHudState(structuredClone(engine.state));
        },
        setBattleTelemetry: (patch) => {
          if (patch.turnNumber !== undefined) engine.state.turnNumber = patch.turnNumber;
          if (patch.turnTimerSec !== undefined) engine.state.turnTimerSec = patch.turnTimerSec;
          if (patch.phase !== undefined) engine.state.phase = patch.phase;
          if (patch.activeUnitId !== undefined) engine.state.activeUnitId = patch.activeUnitId;
          if (patch.wind !== undefined) engine.state.wind = patch.wind;
          setHudState(structuredClone(engine.state));
        },
        setWind: (wind) => {
          engine.state.wind = wind;
          setHudState(structuredClone(engine.state));
        },
        spawnCaptureExplosion: (x, y, radius, element = 'fire', cosmeticId = 'exp_supernova_gold', isUltimate = false) => {
          renderer.vfx.spawnExplosion(x, y, radius, element, cosmeticId, isUltimate);
          renderer.camera.focusImpact(x, y, radius, isUltimate);
        },
        stageImpactClimax: (opts) => {
          const radius = opts.radius ?? 68;
          const element = opts.element ?? 'fire';
          const cosmeticId = opts.cosmeticId ?? 'exp_supernova_gold';
          const isUlt = Boolean(opts.isUltimate);
          if (opts.carveTerrain !== false) {
            const carved = engine.terrain.carveCircle(opts.x, opts.y, radius, Boolean(opts.pierceStone));
            if (carved.pixelsCarved > 0) {
              renderer.terrainRenderer.applyCarveUpdate(
                engine.terrain,
                opts.x,
                opts.y,
                radius,
                carved.dirtyRect,
                true,
              );
            }
          }
          renderer.vfx.spawnExplosion(opts.x, opts.y, radius, element, cosmeticId, isUlt);
          if (opts.hitUnitId) {
            const victim = engine.getUnit(opts.hitUnitId);
            if (victim && !victim.isBoss) {
              renderer.rigs.triggerHit(victim.id, 320);
            }
          }
          // Step VFX & hit-rig past the 95-140ms additive white flash into the 165ms painted-petal & recoil peak!
          const advSec = opts.advanceVfxSec ?? 0.165;
          const steps = Math.max(1, Math.round(advSec / (1 / 60)));
          for (let s = 0; s < steps; s++) {
            renderer.vfx.update(1 / 60, engine.state.wind, (tx, ty) => engine.terrain.isSolid(tx, ty));
            if (opts.hitUnitId) {
              const victim = engine.getUnit(opts.hitUnitId);
              if (victim && !victim.isBoss) {
                renderer.rigs.updateUnit(victim, 1 / 60, engine.state.wind, 0, false);
              }
            }
          }
          if (opts.floatingTexts) {
            for (const ft of opts.floatingTexts) {
              renderer.vfx.spawnFloatingText(ft.x, ft.y, ft.text, ft.color ?? '#ffe799', ft.scale ?? 1.25);
            }
            renderer.vfx.update(1 / 60, engine.state.wind, (tx, ty) => engine.terrain.isSolid(tx, ty));
          }
          setHudState(structuredClone(engine.state));
        },
        setCaptureGrade: (grade) => {
          setCaptureActive(Boolean(grade?.enabled));
          renderer.setCaptureGrade(grade);
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.style.filter = grade?.enabled && grade.cssFilter ? grade.cssFilter : '';
          }
        },
        getEventLog: () => [...captureEventLogRef.current],
        clearEventLog: () => {
          captureEventLogRef.current = [];
        },
        setHideHud: (hidden) => {
          setHideHud(hidden);
        },
        setSuppressAimGuide: (suppress) => {
          renderer.setSuppressAimGuide(suppress);
        },
      };
    }

    return () => {
      disposed = true;
      clearFinisherTimers();
      delete window.__FORTRESS_DEBUG__;
      offTurnStarted();
      offProjFired();
      offCaptureImpact();
      offCaptureReaction();
      offCaptureBossPhase();
      offCaptureKo();
      offMatchEnded();
      detachPerfTracker();
      perfTrackerRef.current = null;
      detachQuests();
      detachAudio();
      audio.bgm.stop();
      renderer.detachEngine();
      engineRef.current = null;
      rendererRef.current = null;
    };
  }, [
    matchOptions,
    initialSnapshot,
    profileStore,
    storyStage,
    storyStore,
    extendedAimSight,
    isMultiplayer,
    multiplayerClient,
    localPlayerId,
    getPlayerUnitIds,
    dispatchCommand,
    cancelAllActiveInputs,
    clearFinisherTimers,
  ]);

  // Keep renderer updated if assets arrive slightly after mount
  useEffect(() => {
    assetsRef.current = assets;
    if (assets && rendererRef.current) {
      rendererRef.current.setAssets(assets);
    }
  }, [assets]);

  // Sync wind experience aiming assist whenever profile updates
  useEffect(() => {
    if (!rendererRef.current || !windExperienceProfile) return;
    rendererRef.current.setWindExperienceAssist(
      isMultiplayer ? 22 : windExperienceProfile.aimSightSteps,
      isMultiplayer ? 0.65 : windExperienceProfile.driftGuideStrength,
    );
  }, [isMultiplayer, windExperienceProfile]);

  // Cancel held inputs cleanly if browser window loses focus
  useEffect(() => {
    const onBlur = () => cancelAllActiveInputs();
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [cancelAllActiveInputs]);

  // Fixed-timestep 60 Hz simulation, smooth continuous input, and render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let hudSyncAccum = 0;
    let lastChargeTickVal = 0;

    const runSingleTick = (dt: number, now: number) => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const canvas = canvasRef.current;

      if (engine && renderer && canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = canvas.clientWidth || window.innerWidth;
        const cssH = canvas.clientHeight || window.innerHeight;
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
        }

        const localCanAct = isLocalPlayersTurn(engine);

        // Guard: automatically cancel any stuck charge/drag/hold if turn ended or timer expired!
        if (!localCanAct) {
          if (
            chargingRef.current ||
            scrubPowerRef.current !== null ||
            aimPreviewRef.current !== null ||
            kbMoveDirRef.current !== 0 ||
            hudMoveDirRef.current !== 0 ||
            kbAngleDirRef.current !== 0 ||
            hudAngleDirRef.current !== 0
          ) {
            cancelAllActiveInputs();
          }
        } else {
          // Smooth continuous walk while holding A/D, Arrows, or HUD Move buttons
          const active = engine.getActiveUnit();
          const moveDir = hudMoveDirRef.current !== 0 ? hudMoveDirRef.current : kbMoveDirRef.current;
          if (active && moveDir !== 0 && !chargingRef.current && scrubPowerRef.current === null) {
            moveAccumSecRef.current += dt;
            if (moveAccumSecRef.current >= MOVE_PULSE_SEC) {
              moveAccumSecRef.current -= MOVE_PULSE_SEC;
              renderer.camera.releaseFreePan();
              dispatchCommand({ type: 'MOVE', unitId: active.id, direction: moveDir, steps: 1 });
            }
          } else {
            moveAccumSecRef.current = 0;
          }

          // Smooth continuous angle elevation while holding W/S, Up/Down, or HUD Angle buttons
          const angleDir =
            hudAngleDirRef.current !== 0 ? hudAngleDirRef.current : kbAngleDirRef.current;
          if (active && angleDir !== 0) {
            angleAccumDegRef.current += dt * ANGLE_DEG_PER_SEC * angleDir;
            if (Math.abs(angleAccumDegRef.current) >= 1) {
              const delta = Math.trunc(angleAccumDegRef.current);
              angleAccumDegRef.current -= delta;
              dispatchCommand({
                type: 'AIM',
                unitId: active.id,
                angleDeg: active.aimAngleDeg + delta,
              });
            }
          } else {
            angleAccumDegRef.current = 0;
          }

          // Dynamic 60 FPS power charge sweep while holding SPACE or HOLD FIRE
          if (chargingRef.current && !manualStepRef.current) {
            const elapsed = now - chargeStartMsRef.current;
            const pingPong = (elapsed % (CHARGE_FULL_MS * 2)) / CHARGE_FULL_MS;
            const ratio = pingPong <= 1 ? pingPong : 2 - pingPong;
            const pow = MIN_POWER + ratio * (MAX_POWER - MIN_POWER);
            chargePowerRef.current = pow;
            setChargingPower(pow);

            if (Math.abs(pow - lastChargeTickVal) >= 4) {
              lastChargeTickVal = pow;
              const hitMem =
                active?.lastPower !== null &&
                active?.lastPower !== undefined &&
                !crossedMemoryRef.current &&
                Math.abs(pow - active.lastPower) < 3.5;
              if (hitMem) crossedMemoryRef.current = true;
              getAudioEngine().soundBank.playChargeTick(pow, hitMem);
            }
          }

          // In local modes with a turn timer, never yank an active drag/charge out of the player's hands mid-aim!
          if (
            !isMultiplayer &&
            engine.state.turnTimerEnabled !== false &&
            (chargingRef.current || scrubPowerRef.current !== null || aimPreviewRef.current !== null)
          ) {
            engine.state.turnTimerSec = Math.max(engine.state.turnTimerSec, 2.5);
          }
        }

        // Compute live power ratio for canvas trajectory preview & muzzle charge aura
        const activePowerRatio = chargingRef.current
          ? chargePowerRef.current / MAX_POWER
          : scrubPowerRef.current !== null
            ? scrubPowerRef.current / MAX_POWER
            : 0;

        // In deterministic manual-step video capture mode, advance EXACTLY 1 physics tick BEFORE drawing canvas
        // so 1 video frame === 1 exact 60Hz physics step (zero float-accumulator 0-tick/2-tick projectile stutter!)
        let physicsMs = 0;
        if (manualStepRef.current) {
          const physStart = performance.now();
          engine.stepTick();
          accumulator = 0;
          physicsMs = performance.now() - physStart;
        }

        const ctx = canvas.getContext('2d');
        let hitStopped = false;
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const r = renderer.renderFrame(ctx, cssW, cssH, manualStepRef.current ? FIXED_DT : dt, activePowerRatio);
          hitStopped = r.hitStopped;
          ctx.restore();
        }

        // Advance deterministic 60 Hz physics in live wall-clock gameplay (paused cleanly during 40-80ms hit-stop!)
        if (!manualStepRef.current && !hitStopped) {
          const physStart = performance.now();
          accumulator += dt;
          let steps = 0;
          while (accumulator >= FIXED_DT && steps < 4) {
            engine.stepTick();
            accumulator -= FIXED_DT;
            steps++;
          }
          physicsMs = performance.now() - physStart;
        }
        return physicsMs;
      }
      return 0;
    };

    manualStepFnRef.current = (dtSec = FIXED_DT) => {
      const now = performance.now();
      runSingleTick(dtSec, now);
      manualFrameIndexRef.current += 1;
      const engine = engineRef.current;
      if (engine && manualFrameIndexRef.current % 4 === 0) {
        setHudState(structuredClone(engine.state));
      }
      return {
        frameIndex: manualFrameIndexRef.current,
        phase: engine?.state.phase ?? 'unknown',
        projectiles: engine?.state.projectiles.length ?? 0,
      };
    };

    const loop = (now: number) => {
      if (manualStepRef.current) {
        lastTs = now;
        rafId = requestAnimationFrame(loop);
        return;
      }
      const rawDeltaMs = now - lastTs;
      const dt = Math.min(0.05, Math.max(0.001, rawDeltaMs / 1000));
      lastTs = now;

      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const canvas = canvasRef.current;

      if (engine && renderer && canvas) {
        const physicsMs = runSingleTick(dt, now);

          // Fair AI turn execution (only in non-multiplayer modes)
          if (!isMultiplayer && engine.getPhase() === 'aiming') {
            const active = engine.getActiveUnit();
            if (active && active.isAI && !active.isBoss) {
              aiThinkTimerRef.current += dt;
              if (aiThinkTimerRef.current >= 0.55) {
                aiThinkTimerRef.current = 0;
                const snap = buildAIWorldSnapshot(engine);
                const decision = decideAITurnCommands(
                  snap,
                  engine.state.seed + engine.state.turnNumber * 17,
                );
                for (const cmd of decision.commands) {
                  engine.executeCommand(cmd);
                }
                if (engine.getPhase() === 'aiming') {
                  engine.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
                }
                setHudState(structuredClone(engine.state));
              }
            } else {
              aiThinkTimerRef.current = 0;
            }
          }

        // Record per-frame performance sample while match is active
        if (!settledRef.current && perfTrackerRef.current) {
          perfTrackerRef.current.recordFrame(
            rawDeltaMs,
            physicsMs,
            renderer.getMetrics().activeParticles,
          );
        }

        hudSyncAccum += dt;
        if (hudSyncAccum >= 0.1) {
          hudSyncAccum = 0;
          setHudState(structuredClone(engine.state));
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isMultiplayer, isLocalPlayersTurn, dispatchCommand, cancelAllActiveInputs]);

  const activeUnit = hudState?.units.find((u) => u.id === hudState.activeUnitId) ?? null;
  const canControl = Boolean(
    hudState &&
      hudState.phase === 'aiming' &&
      activeUnit &&
      activeUnit.alive &&
      !activeUnit.isAI &&
      (!isMultiplayer || activeUnit.id === localPlayerId),
  );

  const handleCenterCamera = useCallback(() => {
    rendererRef.current?.camera.releaseFreePan();
    scoutIndexRef.current = 0;
    setScoutingTargetName(null);
  }, []);

  const handleScoutEnemy = useCallback(() => {
    const engine = engineRef.current;
    const renderer = rendererRef.current;
    if (!engine || !renderer || engine.getPhase() === 'match_over') return;

    const myTeam: TeamId =
      (isMultiplayer && localPlayerId
        ? engine.getUnit(localPlayerId)?.team
        : 'alpha') ?? 'alpha';
    const enemies = engine.state.units.filter((u) => u.alive && u.team !== myTeam);
    if (enemies.length === 0) return;

    // Cycle through each living enemy, then smoothly return to your own King!
    if (scoutingTargetName !== null && scoutIndexRef.current >= enemies.length) {
      handleCenterCamera();
      return;
    }

    const idx = scoutIndexRef.current % enemies.length;
    const target = enemies[idx]!;
    scoutIndexRef.current = idx + 1;
    renderer.camera.focusScoutTarget(target.x, target.y - (target.isBoss ? 48 : 30), 1.06);
    setScoutingTargetName(target.name);
  }, [isMultiplayer, localPlayerId, scoutingTargetName, handleCenterCamera]);

  const startCharge = useCallback(() => {
    const engine = engineRef.current;
    if (!isLocalPlayersTurn(engine) || chargingRef.current) return;
    getAudioEngine().unlock();
    handleCenterCamera();
    scrubPowerRef.current = null;
    chargingRef.current = true;
    crossedMemoryRef.current = false;
    chargeStartMsRef.current = performance.now();
    chargePowerRef.current = MIN_POWER;
    setIsCharging(true);
    setChargingPower(MIN_POWER);
  }, [isLocalPlayersTurn, handleCenterCamera]);

  const releaseCharge = useCallback(() => {
    if (!chargingRef.current) return;
    const powerToFire = Math.round(chargePowerRef.current * 10) / 10;
    chargingRef.current = false;
    chargePowerRef.current = 0;
    setIsCharging(false);
    setChargingPower(0);
    const engine = engineRef.current;
    const active = engine?.getActiveUnit();
    if (!engine || !active || !isLocalPlayersTurn(engine)) return;
    dispatchCommand({
      type: 'FIRE',
      unitId: active.id,
      angleDeg: active.aimAngleDeg,
      power: Math.max(MIN_POWER, Math.min(MAX_POWER, powerToFire)),
    });
  }, [isLocalPlayersTurn, dispatchCommand]);

  // Interactive Power Bar live scrub (updates bar + live canvas trajectory at 60 FPS!)
  const handlePowerScrub = useCallback(
    (power: number | null) => {
      if (power === null) {
        scrubPowerRef.current = null;
        if (!chargingRef.current) {
          setIsCharging(false);
          setChargingPower(0);
        }
        return;
      }
      if (!isLocalPlayersTurn(engineRef.current)) return;
      getAudioEngine().unlock();
      handleCenterCamera();
      const clamped = Math.max(MIN_POWER, Math.min(MAX_POWER, Math.round(power * 10) / 10));
      scrubPowerRef.current = clamped;
      setIsCharging(true);
      setChargingPower(clamped);
    },
    [isLocalPlayersTurn, handleCenterCamera],
  );

  const handlePowerScrubRelease = useCallback(
    (power: number | null) => {
      scrubPowerRef.current = null;
      setIsCharging(false);
      setChargingPower(0);
      if (power === null) return;
      const engine = engineRef.current;
      const active = engine?.getActiveUnit();
      if (!engine || !active || !isLocalPlayersTurn(engine)) return;
      dispatchCommand({
        type: 'FIRE',
        unitId: active.id,
        angleDeg: active.aimAngleDeg,
        power: Math.max(MIN_POWER, Math.min(MAX_POWER, Math.round(power * 10) / 10)),
      });
    },
    [isLocalPlayersTurn, dispatchCommand],
  );

  // Smooth HUD move / angle hold handlers (work for both quick taps and press-and-hold!)
  const startHudMove = useCallback(
    (dir: -1 | 1) => {
      const engine = engineRef.current;
      const active = engine?.getActiveUnit();
      if (!engine || !active || !isLocalPlayersTurn(engine)) return;
      getAudioEngine().unlock();
      handleCenterCamera();
      hudMoveDirRef.current = dir;
      moveAccumSecRef.current = 0;
      dispatchCommand({ type: 'MOVE', unitId: active.id, direction: dir, steps: 1 });
    },
    [isLocalPlayersTurn, dispatchCommand, handleCenterCamera],
  );

  const stopHudMove = useCallback(() => {
    hudMoveDirRef.current = 0;
    moveAccumSecRef.current = 0;
  }, []);

  const startHudAngle = useCallback(
    (dir: -1 | 1) => {
      const engine = engineRef.current;
      const active = engine?.getActiveUnit();
      if (!engine || !active || !isLocalPlayersTurn(engine)) return;
      getAudioEngine().unlock();
      hudAngleDirRef.current = dir;
      angleAccumDegRef.current = 0;
      dispatchCommand({
        type: 'AIM',
        unitId: active.id,
        angleDeg: active.aimAngleDeg + dir * 2,
      });
    },
    [isLocalPlayersTurn, dispatchCommand],
  );

  const stopHudAngle = useCallback(() => {
    hudAngleDirRef.current = 0;
    angleAccumDegRef.current = 0;
  }, []);

  // Direct touch/pointer drag aim calculator:
  // Power increases smoothly as pointer moves FARTHER from the King/cannon, decreases as it approaches,
  // and cancels safely if released directly over the King.
  const updateDirectAimFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const canvas = canvasRef.current;
      if (!engine || !renderer || !canvas) return;
      const active = engine.getActiveUnit();
      if (!active || !isLocalPlayersTurn(engine)) return;

      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const world = renderer.camera.screenToWorld(sx, sy, rect.width, rect.height);

      const rig = renderer.rigs.get(active.id);
      const originX = rig?.state.initialized ? rig.state.visualX : active.x;
      const originY = (rig?.state.initialized ? rig.state.visualY : active.y) - 24;
      const dx = world.x - originX;
      const dy = world.y - originY;
      const dist = Math.hypot(dx, dy);

      const dragTravel = Math.hypot(
        clientX - aimStartScreenRef.current.x,
        clientY - aimStartScreenRef.current.y,
      );
      if (dragTravel >= AIM_MIN_DRAG_PX) {
        aimDraggedEnoughRef.current = true;
      }

      const weapon = getWeaponConfig(active.weaponId);

      // Flip facing cleanly in place (steps: 0 = 0 AP cost, never walks off ledges!)
      if (Math.abs(dx) > 18) {
        const desiredFacing: 1 | -1 = dx >= 0 ? 1 : -1;
        if (desiredFacing !== active.facing) {
          dispatchCommand({ type: 'MOVE', unitId: active.id, direction: desiredFacing, steps: 0 });
        }
      }

      const rawWorldAngle = Math.atan2(dy, dx);
      let localRad =
        active.facing === 1
          ? active.slopeAngleRad - rawWorldAngle
          : rawWorldAngle - Math.PI - active.slopeAngleRad;

      // Normalize into (-PI, PI]
      while (localRad > Math.PI) localRad -= Math.PI * 2;
      while (localRad <= -Math.PI) localRad += Math.PI * 2;

      const rawDeg = (localRad * 180) / Math.PI;
      const clampedDeg = Math.max(
        weapon.minAngleDeg,
        Math.min(weapon.maxAngleDeg, Math.round(rawDeg * 10) / 10),
      );

      const cancelled = dist < AIM_CANCEL_WORLD_DIST;
      const ratio = Math.max(
        0,
        Math.min(1, (dist - AIM_CANCEL_WORLD_DIST) / (AIM_MAX_WORLD_DIST - AIM_CANCEL_WORLD_DIST)),
      );
      const power = Math.round((MIN_POWER + ratio * (MAX_POWER - MIN_POWER)) * 10) / 10;

      // Keep unit aim angle synced live so the King's gun tracks the finger smoothly!
      if (!cancelled && Math.abs(active.aimAngleDeg - clampedDeg) >= 0.4) {
        dispatchCommand({ type: 'AIM', unitId: active.id, angleDeg: clampedDeg });
      }

      const nextPreview: AimDragPreview = {
        active: true,
        cancelled,
        angleDeg: clampedDeg,
        power,
        pointerWorldX: world.x,
        pointerWorldY: world.y,
      };
      aimPreviewRef.current = nextPreview;
      renderer.setAimPreview(nextPreview);
      setChargingPower(cancelled ? 0 : power);
    },
    [isLocalPlayersTurn, dispatchCommand],
  );

  // Keyboard controls: Tab/E scout enemy, C center camera, A/D move, W/S angle, Space hold-to-charge & release-to-fire
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const engine = engineRef.current;
      if (!engine || engine.getPhase() === 'match_over') return;

      if (e.code === 'Tab' || e.code === 'KeyE') {
        e.preventDefault();
        if (!e.repeat) handleScoutEnemy();
        return;
      }
      if (e.code === 'KeyC') {
        e.preventDefault();
        if (!e.repeat) handleCenterCamera();
        return;
      }

      const active = engine.getActiveUnit();
      if (!active || !isLocalPlayersTurn(engine)) return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        if (!e.repeat) {
          kbMoveDirRef.current = -1;
          moveAccumSecRef.current = 0;
          handleCenterCamera();
          dispatchCommand({ type: 'MOVE', unitId: active.id, direction: -1, steps: 1 });
        }
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        if (!e.repeat) {
          kbMoveDirRef.current = 1;
          moveAccumSecRef.current = 0;
          handleCenterCamera();
          dispatchCommand({ type: 'MOVE', unitId: active.id, direction: 1, steps: 1 });
        }
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) {
          kbAngleDirRef.current = 1;
          angleAccumDegRef.current = 0;
          dispatchCommand({ type: 'AIM', unitId: active.id, angleDeg: active.aimAngleDeg + 1 });
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        if (!e.repeat) {
          kbAngleDirRef.current = -1;
          angleAccumDegRef.current = 0;
          dispatchCommand({ type: 'AIM', unitId: active.id, angleDeg: active.aimAngleDeg - 1 });
        }
      } else if (e.code === 'KeyP' || e.code === 'KeyR') {
        e.preventDefault();
        if (!e.repeat && active.rage >= active.maxRage) {
          dispatchCommand({
            type: 'ARM_ULTIMATE',
            unitId: active.id,
            armed: !active.ultimateArmed,
          });
        }
      } else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
        e.preventDefault();
        if (!e.repeat) {
          const modMap: Record<string, ComboModifierId> = {
            Digit1: 'damage_50',
            Digit2: 'triple_shot',
            Digit3: 'double_turn',
          };
          const modId = modMap[e.code];
          if (modId) {
            dispatchCommand({ type: 'TOGGLE_MODIFIER', unitId: active.id, modifierId: modId });
          }
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        if (!e.repeat) startCharge();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        if (kbMoveDirRef.current === -1) kbMoveDirRef.current = 0;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        if (kbMoveDirRef.current === 1) kbMoveDirRef.current = 0;
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        if (kbAngleDirRef.current === 1) kbAngleDirRef.current = 0;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        if (kbAngleDirRef.current === -1) kbAngleDirRef.current = 0;
      } else if (e.code === 'Space') {
        e.preventDefault();
        releaseCharge();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    isLocalPlayersTurn,
    dispatchCommand,
    startCharge,
    releaseCharge,
    handleScoutEnemy,
    handleCenterCamera,
  ]);

  const controlledUnit =
    isMultiplayer && localPlayerId
      ? hudState?.units.find((u) => u.id === localPlayerId) ?? activeUnit
      : activeUnit;

  const playerTeam: TeamId =
    (isMultiplayer && localPlayerId
      ? hudState?.units.find((u) => u.id === localPlayerId)?.team
      : 'alpha') ?? 'alpha';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#7ec3ec] select-none"
      data-testid="battle-scene"
    >
      <canvas
        ref={canvasRef}
        data-testid="battle-canvas"
        className="block h-full w-full cursor-crosshair touch-none"
        onPointerDown={(e) => {
          const canvas = canvasRef.current;
          const engine = engineRef.current;
          const renderer = rendererRef.current;
          if (!canvas || !engine || !renderer) return;

          getAudioEngine().unlock();
          canvas.setPointerCapture?.(e.pointerId);
          activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

          // 2-finger pinch zoom cancels single-finger aim/pan cleanly
          if (activePointersRef.current.size === 2) {
            clearDirectAim();
            const pts = Array.from(activePointersRef.current.values());
            const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
            pinchStartRef.current = { dist: Math.max(10, dist), zoom: renderer.camera.zoom };
            return;
          }

          if (activePointersRef.current.size > 2) return;

          const rect = canvas.getBoundingClientRect();
          const sx = e.clientX - rect.left;
          const sy = e.clientY - rect.top;

          // Tap/Click directly on an Off-Screen Enemy Edge Indicator to glide smoothly to that enemy!
          const edgeEnemy = renderer.hitTestOffscreenEnemy(sx, sy);
          if (edgeEnemy) {
            renderer.camera.focusScoutTarget(
              edgeEnemy.x,
              edgeEnemy.y - (edgeEnemy.isBoss ? 48 : 30),
              1.06,
            );
            setScoutingTargetName(edgeEnemy.name);
            dragModeRef.current = 'none';
            dragPointerIdRef.current = null;
            return;
          }

          const active = engine.getActiveUnit();
          if (isLocalPlayersTurn(engine) && active && active.alive) {
            const rig = renderer.rigs.get(active.id);
            const ux = rig?.state.initialized ? rig.state.visualX : active.x;
            const uy = rig?.state.initialized ? rig.state.visualY : active.y;
            const unitScreen = renderer.camera.worldToScreen(ux, uy - 24, rect.width, rect.height);
            const screenDist = Math.hypot(sx - unitScreen.x, sy - unitScreen.y);
            if (screenDist <= AIM_GRAB_SCREEN_RADIUS) {
              handleCenterCamera();
              dragModeRef.current = 'aim';
              dragPointerIdRef.current = e.pointerId;
              aimStartScreenRef.current = { x: e.clientX, y: e.clientY };
              aimDraggedEnoughRef.current = false;
              updateDirectAimFromClient(e.clientX, e.clientY);
              return;
            }
          }

          dragModeRef.current = 'pan';
          dragPointerIdRef.current = e.pointerId;
          panLastRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          if (!activePointersRef.current.has(e.pointerId)) return;
          activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (activePointersRef.current.size === 2 && pinchStartRef.current) {
            const pts = Array.from(activePointersRef.current.values());
            const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);
            const scale = dist / pinchStartRef.current.dist;
            rendererRef.current?.camera.setZoom(pinchStartRef.current.zoom * scale);
            return;
          }

          if (dragPointerIdRef.current !== e.pointerId) return;

          if (dragModeRef.current === 'aim') {
            updateDirectAimFromClient(e.clientX, e.clientY);
          } else if (dragModeRef.current === 'pan') {
            const dx = e.clientX - panLastRef.current.x;
            const dy = e.clientY - panLastRef.current.y;
            panLastRef.current = { x: e.clientX, y: e.clientY };
            if (Math.hypot(dx, dy) > 1) {
              rendererRef.current?.camera.panByScreenDelta(dx, dy);
            }
          }
        }}
        onPointerUp={(e) => {
          activePointersRef.current.delete(e.pointerId);
          if (activePointersRef.current.size < 2) {
            pinchStartRef.current = null;
          }

          if (dragPointerIdRef.current !== e.pointerId) return;

          if (dragModeRef.current === 'aim') {
            const preview = aimPreviewRef.current;
            const draggedEnough = aimDraggedEnoughRef.current;
            const engine = engineRef.current;
            const active = engine?.getActiveUnit();
            clearDirectAim();
            if (
              draggedEnough &&
              preview &&
              !preview.cancelled &&
              engine &&
              active &&
              isLocalPlayersTurn(engine)
            ) {
              dispatchCommand({
                type: 'FIRE',
                unitId: active.id,
                angleDeg: preview.angleDeg,
                power: preview.power,
              });
            }
          } else {
            dragModeRef.current = 'none';
            dragPointerIdRef.current = null;
          }
        }}
        onPointerCancel={(e) => {
          activePointersRef.current.delete(e.pointerId);
          pinchStartRef.current = null;
          if (dragPointerIdRef.current === e.pointerId) {
            clearDirectAim();
          }
        }}
        onDoubleClick={() => {
          handleCenterCamera();
        }}
        onWheel={(e) => {
          const cam = rendererRef.current?.camera;
          if (cam) {
            cam.setZoom(cam.zoom + (e.deltaY < 0 ? 0.08 : -0.08));
          }
        }}
      />

      {hudState && hudState.phase !== 'match_over' && !hideHud && (
        <BattleHUD
          state={hudState}
          controlledUnit={controlledUnit}
          canControl={canControl}
          chargingPower={chargingPower}
          isCharging={isCharging}
          onMoveHoldStart={startHudMove}
          onMoveHoldEnd={stopHudMove}
          onAngleHoldStart={startHudAngle}
          onAngleHoldEnd={stopHudAngle}
          onSetAngle={(angleDeg) => {
            if (activeUnit)
              dispatchCommand({
                type: 'AIM',
                unitId: activeUnit.id,
                angleDeg,
              });
          }}
          onSelectWeapon={(weaponId) => {
            if (activeUnit)
              dispatchCommand({ type: 'SELECT_WEAPON', unitId: activeUnit.id, weaponId });
          }}
          onToggleModifier={(modifierId: ComboModifierId) => {
            if (activeUnit)
              dispatchCommand({ type: 'TOGGLE_MODIFIER', unitId: activeUnit.id, modifierId });
          }}
          onUseItem={(itemId: ItemId) => {
            if (activeUnit) dispatchCommand({ type: 'USE_ITEM', unitId: activeUnit.id, itemId });
          }}
          onToggleUltimate={() => {
            if (activeUnit)
              dispatchCommand({
                type: 'ARM_ULTIMATE',
                unitId: activeUnit.id,
                armed: !activeUnit.ultimateArmed,
              });
          }}
          onChargeStart={startCharge}
          onChargeRelease={releaseCharge}
          onPowerScrub={handlePowerScrub}
          onPowerScrubRelease={handlePowerScrubRelease}
          onSendEmote={(emoteId: EmoteId) => {
            const unitId = controlledUnit?.id ?? activeUnit?.id;
            if (!unitId) return;
            if (isMultiplayer && multiplayerClient) {
              multiplayerClient.sendEmote(emoteId);
            } else {
              dispatchCommand({ type: 'EMOTE', unitId, emoteId });
            }
          }}
          onMiniMapJump={(wx, wy) => {
            setScoutingTargetName('Battlefield');
            rendererRef.current?.camera.jumpToWorldPoint(wx, wy);
          }}
          onCenterCamera={handleCenterCamera}
          onScoutEnemy={handleScoutEnemy}
          scoutingTargetName={scoutingTargetName}
          windExperienceProfile={windExperienceProfile}
          suppressCoachingAlerts={captureActive}
          onOpenAudio={onOpenAudio}
          onExitMenu={() => {
            if (!settledRef.current && engineRef.current) {
              const liveState = engineRef.current.state;
              const platform = getPlatformClient();
              platform.trackEvent('match_abandoned', 'gameplay', {
                mode: liveState.mode,
                mapId: liveState.mapId,
                turns: liveState.turnNumber,
                firedShot: firstShotTrackedRef.current,
              });
              if (storyStage) {
                const myUnits = liveState.units.filter((u) => !u.isAI && u.team === playerTeam);
                let liveFired = 0;
                let liveHit = 0;
                let liveDmg = 0;
                for (const u of myUnits) {
                  liveFired += liveState.stats.shotsFired[u.id] ?? 0;
                  liveHit += liveState.stats.shotsHit[u.id] ?? 0;
                  liveDmg += liveState.stats.damageDealt[u.id] ?? 0;
                }
                const elapsedSec = perfTrackerRef.current
                  ? Math.max(1, Math.round((Date.now() - perfTrackerRef.current.startedAt) / 1000))
                  : 1;
                void platform.recordQuestAttempt({
                  attemptId:
                    questAttemptIdRef.current || `qa_s${storyStage.stage}_abn_${Date.now()}`,
                  stage: storyStage.stage,
                  act: storyStage.act,
                  stageTitle: storyStage.title,
                  mapId: storyStage.mapId,
                  weaponId: myUnits[0]?.weaponId ?? storyStage.recommendedWeaponId,
                  status: 'abandoned',
                  turns: liveState.turnNumber,
                  shotsFired: liveFired,
                  shotsHit: liveHit,
                  damageDealt: liveDmg,
                  durationSec: elapsedSec,
                  windScale: liveState.windScale ?? storyStage.windScale,
                });
              }
            }
            onReturnMenu();
          }}
        />
      )}

      {/* Compact Collapsible Live Story Pro Coach Overlay (non-blocking!) */}
      {storyStage && hudState && hudState.phase !== 'match_over' && (() => {
        const myIds = new Set(
          hudState.units.filter((u) => !u.isAI && u.team === playerTeam).map((u) => u.id),
        );
        let dmg = 0;
        let fired = 0;
        let hit = 0;
        let pitfalls = 0;
        let reactions = 0;
        let highAngles = 0;
        for (const id of myIds) {
          dmg += hudState.stats.damageDealt[id] ?? 0;
          fired += hudState.stats.shotsFired[id] ?? 0;
          hit += hudState.stats.shotsHit[id] ?? 0;
          pitfalls += hudState.stats.pitfallKills[id] ?? 0;
          reactions += hudState.stats.elementalReactions[id] ?? 0;
          highAngles += hudState.stats.highAngleHits[id] ?? 0;
        }
        const playerHero = hudState.units.find((u) => myIds.has(u.id));
        const liveHpPct =
          playerHero && playerHero.maxHp > 0
            ? Math.round((Math.max(0, playerHero.hp) / playerHero.maxHp) * 100)
            : 0;
        const liveObjectiveDone = evaluateProObjective(storyStage, {
          won: false,
          turns: hudState.turnNumber,
          damageDealt: dmg,
          shotsFired: fired,
          shotsHit: hit,
          pitfallKills: pitfalls,
          elementalReactions: reactions,
          highAngleHits: highAngles,
          usedItemCount: storyUsedItemCount,
          usedModifierCount: storyUsedModCount,
          remainingHpPct: liveHpPct,
          bossDefeated: hudState.stats.bossDefeated,
        });
        const leadMonsterId = storyStage.enemies[0]?.monsterId;
        return (
          <div
            data-testid="story-coach-banner"
            className="pointer-events-auto fixed left-2 top-[62px] z-30 w-[248px] rounded-xl border-2 border-[#e7b546]/70 bg-[#07162e]/92 shadow-[0_8px_22px_rgba(0,0,0,0.55)] backdrop-blur-sm sm:left-3 sm:top-[68px] sm:w-[292px]"
          >
            <button
              type="button"
              onClick={() => setCoachExpanded((v) => !v)}
              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
            >
              <div className="flex min-w-0 items-center gap-2">
                {leadMonsterId && (
                  <img
                    src={STORY_MONSTER_ART[leadMonsterId]}
                    alt=""
                    aria-hidden="true"
                    className="h-7 w-7 shrink-0 rounded-lg border border-[#e7b546]/50 bg-[#0b1f3f] object-contain"
                  />
                )}
                <div className="min-w-0">
                  <p className="truncate font-royal text-[10px] font-black uppercase tracking-wider text-[#ffe082]">
                    Quest {storyStage.stage}/20 • {storyStage.title}
                  </p>
                  <p className="flex items-center gap-1 truncate text-[10.5px] font-bold text-[#d8ebff]">
                    {liveObjectiveDone ? (
                      <span className="inline-flex items-center gap-0.5 font-black text-[#5cf2a4]">
                        <Check className="h-3 w-3" /> Pro Objective Mastered!
                      </span>
                    ) : (
                      <>
                        <Target className="h-3 w-3 shrink-0 text-[#38bdf8]" />
                        <span className="truncate">{storyStage.objective.label}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              {coachExpanded ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-[#ffd866]" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-[#ffd866]" />
              )}
            </button>
            {coachExpanded && (
              <div className="space-y-1.5 border-t border-[#e7b546]/35 px-2.5 pb-2 pt-1.5 text-[10.5px] text-[#cfe3fa]">
                <p className="font-bold text-[#7dd3fc]">Lesson: {storyStage.skillBadge}</p>
                {storyStage.proTips.map((tip, i) => (
                  <p key={i} className="flex items-start gap-1 leading-snug">
                    <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-[#ffd866]" />
                    <span>{tip}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Subtle skip control during the dramatic Final Execution Kill-Cam */}
      {hudState?.phase === 'match_over' && !postMatchOpen && finisherSkipVisible && (
        <button
          type="button"
          data-testid="finisher-skip-btn"
          onClick={() => {
            clearFinisherTimers();
            setPostMatchOpen(true);
          }}
          className="fixed bottom-12 right-4 z-40 rounded-full border-2 border-[#f5cb69] bg-[#0b1f3f]/90 px-4 py-1.5 font-royal text-xs font-extrabold uppercase tracking-wider text-[#fff4cc] shadow-[0_8px_22px_rgba(0,0,0,0.6)] backdrop-blur-sm transition hover:brightness-115 active:scale-95"
        >
          Continue →
        </button>
      )}

      {hudState?.phase === 'match_over' && hudState.winnerTeam && postMatchOpen && (
        <PostMatchModal
          winnerTeam={hudState.winnerTeam}
          playerTeam={playerTeam}
          bossDefeated={hudState.stats.bossDefeated}
          turns={hudState.turnNumber}
          damageDealt={Object.entries(hudState.stats.damageDealt)
            .filter(([id]) => {
              const u = hudState.units.find((x) => x.id === id);
              return u && u.team === playerTeam;
            })
            .reduce((s, [, v]) => s + v, 0)}
          pitfallKills={Object.entries(hudState.stats.pitfallKills)
            .filter(([id]) => {
              const u = hudState.units.find((x) => x.id === id);
              return u && u.team === playerTeam;
            })
            .reduce((s, [, v]) => s + v, 0)}
          elementalReactions={Object.entries(hudState.stats.elementalReactions)
            .filter(([id]) => {
              const u = hudState.units.find((x) => x.id === id);
              return u && u.team === playerTeam;
            })
            .reduce((s, [, v]) => s + v, 0)}
          highAngleHits={Object.entries(hudState.stats.highAngleHits)
            .filter(([id]) => {
              const u = hudState.units.find((x) => x.id === id);
              return u && u.team === playerTeam;
            })
            .reduce((s, [, v]) => s + v, 0)}
          rewards={postMatchRewards}
          storyResult={storyResult}
          battleReview={battleReview}
          profileStore={profileStore}
          onPlayAgain={onPlayAgain}
          onReturnMenu={onReturnMenu}
          onReturnStoryMap={onReturnStoryMap}
          onNextStoryStage={
            storyStage && storyStage.stage < 20 && onStoryNextStage
              ? () => onStoryNextStage(storyStage.stage + 1)
              : undefined
          }
          onOpenBattlePass={onOpenBattlePass}
          onOpenQuests={onOpenQuests}
        />
      )}
    </div>
  );
};
