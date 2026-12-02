// Live 60 Hz Deterministic Battle Scene integrating GameEngine, BattleRenderer,
// Direct Touch-Drag Aiming + Pinch Zoom + Camera Pan, Fair AI controller,
// WebSocket multiplayer command sync, WebAudio, and ProfileStore quests.

import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { GameEngine, getWeaponConfig, type MatchInitOptions } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';
import {
  BattleRenderer,
  type AimDragPreview,
  type LoadedAssets,
  type RendererMetrics,
} from '@render/index';
import { getAudioEngine } from '@audio/index';
import type { MatchRewardBreakdown, ProfileStore } from '@economy/index';
import { BattleHUD } from '@ui/BattleHUD';
import { PostMatchModal } from '@ui/PostMatchModal';
import type { MultiplayerClient } from './multiplayerClient';

export interface BattleSceneProps {
  matchOptions: MatchInitOptions;
  initialSnapshot?: SerializedSnapshot | null;
  multiplayerClient?: MultiplayerClient | null;
  localPlayerId?: string | null;
  assets: LoadedAssets | null;
  profileStore: ProfileStore;
  onPlayAgain: () => void;
  onReturnMenu: () => void;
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
      forceBossPhase2: () => void;
      forcePlayerWin: () => void;
    };
  }
}

const AIM_CANCEL_WORLD_DIST = 26;
const AIM_MAX_WORLD_DIST = 236;
const AIM_GRAB_SCREEN_RADIUS = 190;

export const BattleScene: React.FC<BattleSceneProps> = ({
  matchOptions,
  initialSnapshot,
  multiplayerClient,
  localPlayerId,
  assets,
  profileStore,
  onPlayAgain,
  onReturnMenu,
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

  const chargingRef = useRef(false);
  const chargeStartMsRef = useRef(0);
  const chargePowerRef = useRef(0);
  const crossedMemoryRef = useRef(false);
  const aiThinkTimerRef = useRef(0);
  const settledRef = useRef(false);

  // Pointer gestures: direct aim drag, camera pan, and 2-finger pinch zoom
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const dragModeRef = useRef<'none' | 'pan' | 'aim'>('none');
  const dragPointerIdRef = useRef<number | null>(null);
  const panLastRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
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

  const dispatchCommand = useCallback(
    (cmd: GameCommand) => {
      const engine = engineRef.current;
      if (!engine) return;
      if (isMultiplayer && multiplayerClient) {
        multiplayerClient.sendGameCommand(engine.state.turnNumber, cmd);
      } else {
        engine.executeCommand(cmd);
        setHudState(structuredClone(engine.state));
      }
    },
    [isMultiplayer, multiplayerClient],
  );

  const assetsRef = useRef<LoadedAssets | null>(assets);
  assetsRef.current = assets;

  // Initialize deterministic engine, renderer, audio SFX/wind, quests, and multiplayer callbacks
  useEffect(() => {
    const engine = new GameEngine(matchOptions);
    if (initialSnapshot) {
      engine.loadSnapshot(initialSnapshot);
    }
    engineRef.current = engine;
    settledRef.current = false;
    setPostMatchRewards(null);

    const renderer = new BattleRenderer();
    if (assetsRef.current) renderer.setAssets(assetsRef.current);
    renderer.attachEngine(engine);
    rendererRef.current = renderer;

    const audio = getAudioEngine();
    const detachAudio = audio.attachEventBus(engine.events);
    // Real mastered orchestral music runs via themeMusic in App.tsx; keep dynamic wind ambience live!
    audio.bgm.setWindAmbience(Math.abs(engine.state.wind));

    const playerTeam: TeamId =
      (isMultiplayer && localPlayerId
        ? engine.getUnit(localPlayerId)?.team
        : 'alpha') ?? 'alpha';

    const detachQuests = profileStore.quests.attachEventBus(
      engine.events,
      () => getPlayerUnitIds(engine),
      playerTeam,
    );

    const offMatchEnded = engine.events.on('MATCH_ENDED', (ev) => {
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
          matchId: `match_${engine.state.seed}_${Date.now()}`,
          applyQuestProgress: false,
        },
      );
      setPostMatchRewards(breakdown);
      setHudState(structuredClone(engine.state));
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

    setHudState(structuredClone(engine.state));

    // Expose read-only metrics + QA helper hooks on window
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
        engine.state.stats.damageDealt['player_1'] =
          (engine.state.stats.damageDealt['player_1'] ?? 0) + 1200;
        engine.state.phase = 'resolving';
        engine.stepTick();
        setHudState(structuredClone(engine.state));
      },
    };

    return () => {
      delete window.__FORTRESS_DEBUG__;
      offMatchEnded();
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
    isMultiplayer,
    multiplayerClient,
    localPlayerId,
    getPlayerUnitIds,
    dispatchCommand,
  ]);

  // Keep renderer updated if assets arrive slightly after mount
  useEffect(() => {
    if (assets && rendererRef.current) {
      rendererRef.current.setAssets(assets);
    }
  }, [assets]);

  // Fixed-timestep 60 Hz simulation + render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let hudSyncAccum = 0;
    let lastChargeTickVal = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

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

        // Update power charge sweep while player holds SPACE or FIRE
        if (chargingRef.current) {
          const elapsed = now - chargeStartMsRef.current;
          const pingPong = (elapsed % (CHARGE_FULL_MS * 2)) / CHARGE_FULL_MS;
          const ratio = pingPong <= 1 ? pingPong : 2 - pingPong;
          const pow = MIN_POWER + ratio * (MAX_POWER - MIN_POWER);
          chargePowerRef.current = pow;
          setChargingPower(pow);

          const active = engine.getActiveUnit();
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

        const ctx = canvas.getContext('2d');
        let hitStopped = false;
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const r = renderer.renderFrame(
            ctx,
            cssW,
            cssH,
            dt,
            chargingRef.current ? chargePowerRef.current / MAX_POWER : 0,
          );
          hitStopped = r.hitStopped;
          ctx.restore();
        }

        // Advance deterministic 60 Hz physics (paused cleanly during 40-80ms hit-stop!)
        if (!hitStopped) {
          accumulator += dt;
          let steps = 0;
          while (accumulator >= FIXED_DT && steps < 4) {
            engine.stepTick();
            accumulator -= FIXED_DT;
            steps++;
          }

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
  }, [isMultiplayer]);

  const activeUnit = hudState?.units.find((u) => u.id === hudState.activeUnitId) ?? null;
  const canControl = Boolean(
    hudState &&
      hudState.phase === 'aiming' &&
      activeUnit &&
      activeUnit.alive &&
      !activeUnit.isAI &&
      (!isMultiplayer || activeUnit.id === localPlayerId),
  );

  const startCharge = useCallback(() => {
    if (!canControl || chargingRef.current) return;
    getAudioEngine().unlock();
    chargingRef.current = true;
    crossedMemoryRef.current = false;
    chargeStartMsRef.current = performance.now();
    chargePowerRef.current = MIN_POWER;
    setIsCharging(true);
    setChargingPower(MIN_POWER);
  }, [canControl]);

  const releaseCharge = useCallback(() => {
    if (!chargingRef.current) return;
    chargingRef.current = false;
    setIsCharging(false);
    const engine = engineRef.current;
    const active = engine?.getActiveUnit();
    if (!engine || !active || !canControl) return;
    dispatchCommand({
      type: 'FIRE',
      unitId: active.id,
      angleDeg: active.aimAngleDeg,
      power: Math.round(chargePowerRef.current * 10) / 10,
    });
  }, [canControl, dispatchCommand]);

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
      if (!active || !active.alive || active.isAI || engine.getPhase() !== 'aiming') return;

      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const world = renderer.camera.screenToWorld(sx, sy, rect.width, rect.height);

      const originX = active.x;
      const originY = active.y - 24;
      const dx = world.x - originX;
      const dy = world.y - originY;
      const dist = Math.hypot(dx, dy);

      const weapon = getWeaponConfig(active.weaponId);

      // Flip facing cleanly if player drags across to the other side
      if (Math.abs(dx) > 18) {
        const desiredFacing: 1 | -1 = dx >= 0 ? 1 : -1;
        if (desiredFacing !== active.facing) {
          dispatchCommand({ type: 'MOVE', unitId: active.id, direction: desiredFacing, steps: 1 });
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
    [dispatchCommand],
  );

  const clearDirectAim = useCallback(() => {
    aimPreviewRef.current = null;
    rendererRef.current?.setAimPreview(null);
    dragModeRef.current = 'none';
    dragPointerIdRef.current = null;
    setChargingPower(0);
  }, []);

  // Keyboard controls: A/D move, W/S angle, Space hold-to-charge & release-to-fire
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const engine = engineRef.current;
      const active = engine?.getActiveUnit();
      if (!engine || !active || !canControl) return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        dispatchCommand({ type: 'MOVE', unitId: active.id, direction: -1, steps: 3 });
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        dispatchCommand({ type: 'MOVE', unitId: active.id, direction: 1, steps: 3 });
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        dispatchCommand({ type: 'AIM', unitId: active.id, angleDeg: active.aimAngleDeg + 2 });
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        dispatchCommand({ type: 'AIM', unitId: active.id, angleDeg: active.aimAngleDeg - 2 });
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) startCharge();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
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
  }, [canControl, dispatchCommand, startCharge, releaseCharge]);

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

          const active = engine.getActiveUnit();
          if (canControl && active && active.alive) {
            const unitScreen = renderer.camera.worldToScreen(
              active.x,
              active.y - 24,
              rect.width,
              rect.height,
            );
            const screenDist = Math.hypot(sx - unitScreen.x, sy - unitScreen.y);
            if (screenDist <= AIM_GRAB_SCREEN_RADIUS) {
              dragModeRef.current = 'aim';
              dragPointerIdRef.current = e.pointerId;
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
            const engine = engineRef.current;
            const active = engine?.getActiveUnit();
            clearDirectAim();
            if (preview && !preview.cancelled && engine && active && canControl) {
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
          rendererRef.current?.camera.releaseFreePan();
        }}
        onWheel={(e) => {
          const cam = rendererRef.current?.camera;
          if (cam) {
            cam.setZoom(cam.zoom + (e.deltaY < 0 ? 0.08 : -0.08));
          }
        }}
      />

      {hudState && (
        <BattleHUD
          state={hudState}
          controlledUnit={controlledUnit}
          canControl={canControl}
          chargingPower={chargingPower}
          isCharging={isCharging}
          onMove={(dir) => {
            if (activeUnit)
              dispatchCommand({ type: 'MOVE', unitId: activeUnit.id, direction: dir, steps: 4 });
          }}
          onAdjustAngle={(delta) => {
            if (activeUnit)
              dispatchCommand({
                type: 'AIM',
                unitId: activeUnit.id,
                angleDeg: activeUnit.aimAngleDeg + delta,
              });
          }}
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
          onQuickPowerFire={(power) => {
            if (activeUnit && canControl) {
              getAudioEngine().unlock();
              dispatchCommand({
                type: 'FIRE',
                unitId: activeUnit.id,
                angleDeg: activeUnit.aimAngleDeg,
                power,
              });
            }
          }}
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
            rendererRef.current?.camera.jumpToWorldPoint(wx, wy);
          }}
          onOpenAudio={onOpenAudio}
          onExitMenu={onReturnMenu}
        />
      )}

      {hudState?.phase === 'match_over' && hudState.winnerTeam && (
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
          profileStore={profileStore}
          onPlayAgain={onPlayAgain}
          onReturnMenu={onReturnMenu}
          onOpenBattlePass={onOpenBattlePass}
          onOpenQuests={onOpenQuests}
        />
      )}
    </div>
  );
};
