// Complete HTML5 Canvas 2D Battle Renderer.
// Integrates hand-painted battle-v5 daylight scenery (sky, clouds, alpine royal valley),
// offscreen dirty-rect painted destructible terrain with grass crust & scorch rims,
// walking Living King skeletal rigs holding guns, PvE Boss rig + telegraphs,
// slope-rotated angle envelopes, exact simulateBallisticShot aiming guides,
// animated water/lava hazards, and pooled 5-stage VFX.

import { WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import type { EmoteId, MapId, UnitState } from '@shared/types';
import {
  computeWorldAngleRad,
  getMapConfig,
  getMuzzlePosition,
  getPhysicsConfig,
  getWeaponConfig,
  simulateBallisticShot,
  type GameEngine,
} from '@core/index';
import {
  CharacterRigManager,
  WEIGHT_TIMING_PROFILES,
  computeGroundedShadow,
  computeProjectileVelocityScale,
  drawBossMinion,
  drawBossRig,
  drawCharacterRig,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  volumePreservingScale,
  type WeightClass,
} from '@animation/index';
import {
  getMonsterSpriteImage,
  getRealmVistaImage,
  preloadAllVfxBursts,
  preloadMonsterSprite,
  preloadRealmVista,
} from '@sprites/aaaArt';
import { battleArt } from '@sprites/battleArt';
import { VfxEngine } from '@vfx/vfxEngine';
import type { LoadedAssets } from './assetLoader';
import { CameraController } from './camera';
import { TerrainRenderer } from './terrainRenderer';

interface ActiveEmoteBubble {
  unitId: string;
  emoteId: EmoteId;
  remainingSec: number;
}

export interface AimDragPreview {
  active: boolean;
  cancelled: boolean;
  angleDeg: number;
  power: number;
  pointerWorldX: number;
  pointerWorldY: number;
}

export interface CapturePostGrade {
  enabled: boolean;
  warmRimAlpha?: number;
  rimXRatio?: number;
  rimYRatio?: number;
  vignetteAlpha?: number;
  bloomAlpha?: number;
  sunRayAlpha?: number;
  cssFilter?: string;
}

export interface RendererMetrics {
  framesRendered: number;
  avgFrameMs: number;
  fps: number;
  dirtyRectUpdates: number;
  activeParticles: number;
}

/** Total duration of the dramatic two-act Final Execution Kill-Cam before PostMatchModal opens. */
export const FINISHER_CINEMATIC_SEC = 2.85;

interface UnitKoAnim {
  elapsed: number;
  duration: number;
  dirX: number;
  secondaryBurstFired: boolean;
  bossBlastStage: number;
  isBoss: boolean;
}

interface LastKillContext {
  victimId: string;
  victimName: string;
  victimX: number;
  victimY: number;
  isBoss: boolean;
  killerName: string;
  koReason: 'damage' | 'pitfall' | 'water' | 'lava';
  element: 'physical' | 'fire' | 'ice' | 'lightning' | 'oil' | 'gravity';
  explosionCosmeticId: string;
}

export interface FinisherState {
  active: boolean;
  elapsed: number;
  totalDuration: number;
  victimX: number;
  victimY: number;
  victimName: string;
  killerName: string;
  winnerTeam: 'alpha' | 'bravo' | 'draw';
  isBoss: boolean;
  koReason: 'damage' | 'pitfall' | 'water' | 'lava';
  celebrationPanned: boolean;
}

interface OffscreenEnemyBadge {
  unitId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const BIOME_SKY_TINT: Record<MapId, { overlay: string; valleyAlpha: number }> = {
  floating_islands: { overlay: 'rgba(255, 248, 225, 0.04)', valleyAlpha: 0.96 },
  twin_towers: { overlay: 'rgba(255, 224, 166, 0.14)', valleyAlpha: 0.94 },
  destructible_cavern: { overlay: 'rgba(194, 65, 12, 0.24)', valleyAlpha: 0.85 },
  narrow_bridge: { overlay: 'rgba(186, 230, 253, 0.22)', valleyAlpha: 0.9 },
  multi_tier_fortress: { overlay: 'rgba(180, 120, 48, 0.16)', valleyAlpha: 0.92 },
  emerald_valley: { overlay: 'rgba(167, 243, 208, 0.08)', valleyAlpha: 0.98 },
  frostpeak_glacier: { overlay: 'rgba(147, 197, 253, 0.26)', valleyAlpha: 0.88 },
  sunken_colosseum: { overlay: 'rgba(245, 158, 11, 0.18)', valleyAlpha: 0.91 },
  obsidian_crater: { overlay: 'rgba(220, 38, 38, 0.22)', valleyAlpha: 0.84 },
  bramble_hollow: { overlay: 'rgba(134, 239, 172, 0.08)', valleyAlpha: 0.96 },
  whispering_mire: { overlay: 'rgba(20, 184, 166, 0.18)', valleyAlpha: 0.9 },
  shadow_spire: { overlay: 'rgba(124, 58, 237, 0.22)', valleyAlpha: 0.86 },
  sovereign_citadel: { overlay: 'rgba(245, 158, 11, 0.16)', valleyAlpha: 0.93 },
  north_pole_citadel: { overlay: 'rgba(110, 242, 212, 0.14)', valleyAlpha: 0.92 },
};

export class BattleRenderer {
  readonly camera = new CameraController();
  readonly terrainRenderer = new TerrainRenderer(WORLD_WIDTH, WORLD_HEIGHT);
  readonly rigs = new CharacterRigManager();
  readonly vfx = new VfxEngine();

  private assets: LoadedAssets | null = null;
  private engine: GameEngine | null = null;
  private unsubscribers: Array<() => void> = [];
  private activeEmotes: ActiveEmoteBubble[] = [];
  private aimPreview: AimDragPreview | null = null;
  private bossHitFlashSec = 0;
  private unitHitFlashSec = new Map<string, number>();
  private koAnims = new Map<string, UnitKoAnim>();
  private lastKillContext: LastKillContext | null = null;
  private finisher: FinisherState | null = null;
  private offscreenEnemyBadges: OffscreenEnemyBadge[] = [];
  private localPlayerTeam: 'alpha' | 'bravo' = 'alpha';
  private extendedAimSight = false;
  private aimSightSteps = 22;
  private driftGuideStrength = 0.65;
  private timeSec = 0;
  private windScrollPx = 0;
  private cloudScrollPx = 0;
  private captureGrade: CapturePostGrade | null = null;
  private suppressAimGuide = false;

  // Performance metrics for QA / smoke assertions
  private framesRendered = 0;
  private frameMsSum = 0;
  private recentFrameMs = 16.6;

  setAssets(assets: LoadedAssets): void {
    this.assets = assets;
    if (this.engine) {
      this.terrainRenderer.bindMap(this.engine.state.mapId, assets, this.engine.terrain);
    }
  }

  setAimPreview(preview: AimDragPreview | null): void {
    this.aimPreview = preview;
  }

  setExtendedAimSight(enabled: boolean): void {
    this.extendedAimSight = enabled;
  }

  setWindExperienceAssist(aimSightSteps: number, driftGuideStrength: number): void {
    this.aimSightSteps = Math.max(22, Math.min(42, Math.round(aimSightSteps)));
    this.driftGuideStrength = Math.max(0, Math.min(1, driftGuideStrength));
  }

  setPlayerTeam(team: 'alpha' | 'bravo'): void {
    this.localPlayerTeam = team;
  }

  setCaptureGrade(grade: CapturePostGrade | null): void {
    this.captureGrade = grade;
  }

  setSuppressAimGuide(suppress: boolean): void {
    this.suppressAimGuide = suppress;
  }

  attachEngine(engine: GameEngine): void {
    this.detachEngine();
    this.engine = engine;
    this.rigs.clear();
    this.vfx.clear();
    this.activeEmotes = [];
    this.aimPreview = null;
    this.bossHitFlashSec = 0;
    this.unitHitFlashSec.clear();
    this.koAnims.clear();
    this.lastKillContext = null;
    this.finisher = null;
    this.offscreenEnemyBadges = [];

    if (this.assets) {
      this.terrainRenderer.bindMap(engine.state.mapId, this.assets, engine.terrain);
    }
    preloadRealmVista(engine.state.mapId);
    preloadAllVfxBursts();
    for (const u of engine.state.units) {
      if (u.monsterId) {
        preloadMonsterSprite(u.monsterId);
      }
    }

    const active = engine.getActiveUnit();
    this.camera.reset(active?.x ?? WORLD_WIDTH * 0.5, active?.y ?? WORLD_HEIGHT * 0.5, 1.0);

    const bus = engine.events;

    this.unsubscribers.push(
      bus.on('TURN_STARTED', () => {
        // Always smoothly return camera to active King at turn switch (clears stale free-pan!)
        this.camera.releaseFreePan();
      }),
    );

    this.unsubscribers.push(
      bus.on('TERRAIN_CARVED', (ev) => {
        this.terrainRenderer.applyCarveUpdate(
          engine.terrain,
          ev.x,
          ev.y,
          ev.radius,
          ev.dirtyRect,
          ev.scorchRim,
        );
      }),
    );

    this.unsubscribers.push(
      bus.on('PROJECTILE_FIRED', (ev) => {
        const owner = engine.getUnit(ev.ownerId);
        const weapon = getWeaponConfig(ev.weaponId);
        this.rigs.triggerFire(ev.ownerId, ev.power, ev.isUltimate);
        const angleRad = Math.atan2(ev.vy, ev.vx);
        this.vfx.spawnMuzzleFlash(ev.x, ev.y, angleRad, weapon.color, ev.isUltimate);
        if (owner && !owner.isBoss && weapon.animFamily === 'musket') {
          // Medieval flintlock & blunderbuss eject glowing spark & spent paper-wad flash
          this.vfx.spawnShellCasing(owner.x, owner.y - 26, owner.facing);
        }
        this.camera.releaseFreePan();
      }),
    );

    this.unsubscribers.push(
      bus.on('PROJECTILE_IMPACT', (ev) => {
        const owner = engine.getUnit(ev.ownerId);
        const expCosmetic = owner?.cosmetics.explosionId ?? 'exp_standard';
        this.vfx.spawnExplosion(ev.x, ev.y, ev.radius, ev.element, expCosmetic, ev.isUltimate);
        this.camera.focusImpact(ev.x, ev.y, ev.radius, ev.isUltimate);
      }),
    );

    this.unsubscribers.push(
      bus.on('ELEMENT_TRIGGERED', (ev) => {
        const label =
          ev.reaction === 'OIL_FIRE'
            ? 'OIL + FIRE!'
            : ev.reaction === 'WATER_LIGHTNING'
              ? 'WATER + LIGHTNING!'
              : 'FROZEN!';
        const color =
          ev.reaction === 'OIL_FIRE'
            ? '#fb923c'
            : ev.reaction === 'WATER_LIGHTNING'
              ? '#fde047'
              : '#7dd3fc';
        this.vfx.spawnFloatingText(ev.x, ev.y - 36, label, color, 1.45);
        const el =
          ev.reaction === 'OIL_FIRE'
            ? 'fire'
            : ev.reaction === 'WATER_LIGHTNING'
              ? 'lightning'
              : 'ice';
        this.vfx.spawnExplosion(ev.x, ev.y, ev.radius * 0.72, el, 'exp_standard', false);
        if (ev.reaction === 'OIL_FIRE') {
          this.vfx.spawnPaintedBurst(ev.x, ev.y, ev.radius * 0.95, 'alchemy_splash', true);
        } else if (ev.reaction === 'WATER_LIGHTNING') {
          this.vfx.spawnPaintedBurst(ev.x, ev.y, ev.radius * 0.95, 'lightning_arc', true);
        } else {
          this.vfx.spawnPaintedBurst(ev.x, ev.y, ev.radius * 0.95, 'frost_shatter', true);
        }
        this.camera.addTrauma(0.45);
      }),
    );

    this.unsubscribers.push(
      bus.on('UNIT_DAMAGED', (ev) => {
        const target = engine.getUnit(ev.unitId);
        const attacker = ev.attackerId ? engine.getUnit(ev.attackerId) : undefined;
        if (target?.isBoss) {
          this.bossHitFlashSec = 0.14;
        } else if (target?.monsterId) {
          this.unitHitFlashSec.set(ev.unitId, 0.16);
          this.rigs.triggerHit(ev.unitId, ev.amount);
        } else {
          this.rigs.triggerHit(ev.unitId, ev.amount);
        }
        if (ev.isCrit) {
          this.vfx.spawnPaintedBurst(ev.x, ev.y - 10, 48, 'royal_crown_burst', false);
        }
        const total = ev.amount + ev.shieldAbsorbed;
        if (total > 0) {
          const prefix = ev.isCrit ? 'CRIT! ' : '';
          const color = ev.isCrit ? '#facc15' : ev.element === 'ice' ? '#7dd3fc' : '#f87171';
          this.vfx.spawnFloatingText(ev.x, ev.y - 14, `${prefix}-${total}`, color, ev.isCrit ? 1.35 : 1.05);
        }
        if (ev.isHighAngle) {
          this.vfx.spawnFloatingText(ev.x, ev.y - 42, 'HIGH ANGLE +15%', '#38bdf8', 1.15);
        }

        // Start visible KO execution animation & record final-blow context whenever a unit drops to 0 HP!
        if (target && ev.remainingHp <= 0) {
          const launchDir = attacker ? (target.x >= attacker.x ? 1 : -1) : -target.facing;
          this.startUnitKoAnim(target, launchDir);
          this.lastKillContext = {
            victimId: target.id,
            victimName: target.name,
            victimX: target.x,
            victimY: target.y - (target.isBoss ? 48 : 26),
            isBoss: target.isBoss,
            killerName: attacker?.name ?? 'Artillery',
            koReason: 'damage',
            element: ev.element,
            explosionCosmeticId: attacker?.cosmetics.explosionId ?? 'exp_standard',
          };
        }
      }),
    );

    this.unsubscribers.push(
      bus.on('UNIT_FELL', (ev) => {
        if (ev.ko) {
          const target = engine.getUnit(ev.unitId);
          const attacker = ev.attackerId ? engine.getUnit(ev.attackerId) : undefined;
          const txt =
            ev.reason === 'lava'
              ? 'MAGMA KO!'
              : ev.reason === 'water'
                ? 'SPLASH KO!'
                : 'PITFALL KO!';
          const clampedY = Math.min(ev.y, WORLD_HEIGHT - 80);
          this.vfx.spawnFloatingText(ev.x, clampedY, txt, '#f43f5e', 1.5);
          this.camera.addTrauma(0.55);
          if (target) {
            this.startUnitKoAnim(target, -target.facing);
            this.lastKillContext = {
              victimId: target.id,
              victimName: target.name,
              victimX: ev.x,
              victimY: clampedY,
              isBoss: target.isBoss,
              killerName: attacker?.name ?? 'Gravity',
              koReason: ev.reason === 'lava' ? 'lava' : ev.reason === 'water' ? 'water' : 'pitfall',
              element: ev.reason === 'lava' ? 'fire' : ev.reason === 'water' ? 'ice' : 'physical',
              explosionCosmeticId: attacker?.cosmetics.explosionId ?? 'exp_standard',
            };
          }
        } else if (ev.damage > 0) {
          this.vfx.spawnFloatingText(ev.x, ev.y - 24, `FALL -${ev.damage}`, '#fbbf24', 1.0);
        }
      }),
    );

    this.unsubscribers.push(
      bus.on('ULTIMATE_TRIGGERED', (ev) => {
        const weapon = getWeaponConfig(ev.weaponId);
        this.vfx.triggerUltimateCutIn(ev.unitName, ev.team, weapon.name);
        this.camera.addTrauma(0.5);
      }),
    );

    this.unsubscribers.push(
      bus.on('BOSS_PHASE_CHANGED', (ev) => {
        const boss = engine.getUnit(ev.bossId);
        if (boss) {
          this.vfx.spawnExplosion(boss.x, boss.y - 44, 110, 'fire', 'exp_supernova_gold', true);
          this.vfx.spawnFloatingText(boss.x, boss.y - 110, 'PHASE 2 — ENRAGED!', '#f43f5e', 1.6);
        }
        this.camera.addTrauma(0.85);
      }),
    );

    this.unsubscribers.push(
      bus.on('SUDDEN_DEATH_STARTED', () => {
        this.vfx.spawnFloatingText(WORLD_WIDTH * 0.5, 220, 'SUDDEN DEATH!', '#ef4444', 1.75);
        this.camera.addTrauma(0.6);
      }),
    );

    this.unsubscribers.push(
      bus.on('EMOTE_SENT', (ev) => {
        this.activeEmotes = this.activeEmotes.filter((e) => e.unitId !== ev.unitId);
        this.activeEmotes.push({ unitId: ev.unitId, emoteId: ev.emoteId, remainingSec: 2.6 });
      }),
    );

    this.unsubscribers.push(
      bus.on('MATCH_ENDED', (ev) => {
        if (ev.winnerTeam !== 'draw') {
          for (const u of engine.state.units) {
            if (u.alive && u.team === ev.winnerTeam) {
              this.rigs.triggerVictory(u.id);
            }
          }
        }

        // Launch the dramatic Two-Act Final Execution Kill-Cam Cinematic!
        const loserTeam = ev.winnerTeam === 'alpha' ? 'bravo' : ev.winnerTeam === 'bravo' ? 'alpha' : null;
        const fallbackVictim =
          engine.state.units.find((u) => u.isBoss && !u.alive) ??
          engine.state.units.find((u) => !u.alive && (!loserTeam || u.team === loserTeam)) ??
          engine.state.units[engine.state.units.length - 1];
        const fallbackWinner =
          engine.state.units.find((u) => u.alive && u.team === ev.winnerTeam) ??
          engine.state.units.find((u) => u.team === ev.winnerTeam);

        // Ensure every freshly killed unit without a running KO animation plays one (e.g. instant KO / QA trigger)
        for (const u of engine.state.units) {
          if (!u.alive && !this.koAnims.has(u.id)) {
            this.startUnitKoAnim(u, -u.facing);
          }
        }

        const ctxKill = this.lastKillContext;
        const victimX = ctxKill?.victimX ?? fallbackVictim?.x ?? WORLD_WIDTH * 0.5;
        const victimY = Math.min(
          WORLD_HEIGHT - 70,
          ctxKill?.victimY ?? (fallbackVictim ? fallbackVictim.y - (fallbackVictim.isBoss ? 48 : 26) : WORLD_HEIGHT * 0.5),
        );
        const victimName = ctxKill?.victimName ?? fallbackVictim?.name ?? 'Enemy';
        const killerName = ctxKill?.killerName ?? fallbackWinner?.name ?? 'Commander';
        const isBossKill = Boolean(ctxKill?.isBoss || ev.bossDefeated || fallbackVictim?.isBoss);
        const koReason = ctxKill?.koReason ?? 'damage';
        const expId = ctxKill?.explosionCosmeticId ?? fallbackWinner?.cosmetics.explosionId ?? 'exp_supernova_gold';

        this.finisher = {
          active: true,
          elapsed: 0,
          totalDuration: FINISHER_CINEMATIC_SEC,
          victimX,
          victimY,
          victimName,
          killerName,
          winnerTeam: ev.winnerTeam,
          isBoss: isBossKill,
          koReason,
          celebrationPanned: false,
        };

        // Act 1: Bullet-Time Kill-Cam zoom tightly onto executed enemy + 95ms hit-stop + crisp finisher burst!
        this.camera.focusFinisher(victimX, victimY - 12, isBossKill ? 1.22 : 1.28, 1.68, 95, 0.92);
        this.vfx.spawnExplosion(
          victimX,
          victimY + 8,
          isBossKill ? 102 : 74,
          ctxKill?.element ?? 'fire',
          expId === 'exp_standard' ? 'exp_supernova_gold' : expId,
          false,
        );
        this.vfx.spawnPaintedBurst(victimX, victimY - 6, isBossKill ? 116 : 86, 'royal_crown_burst', true);
      }),
    );
  }

  private startUnitKoAnim(unit: UnitState, dirX: number): void {
    if (this.koAnims.has(unit.id)) return;
    this.koAnims.set(unit.id, {
      elapsed: 0,
      duration: unit.isBoss ? 1.65 : unit.monsterId ? 1.35 : 1.1,
      dirX: dirX === 0 ? 1 : Math.sign(dirX),
      secondaryBurstFired: false,
      bossBlastStage: 0,
      isBoss: unit.isBoss,
    });
  }

  isFinisherActive(): boolean {
    return Boolean(this.finisher?.active);
  }

  getFinisherState(): FinisherState | null {
    return this.finisher ? { ...this.finisher } : null;
  }

  /**
   * Returns the enemy UnitState if the given canvas CSS point hits one of the
   * clickable off-screen enemy edge indicator pills, otherwise null.
   */
  hitTestOffscreenEnemy(sx: number, sy: number): UnitState | null {
    if (!this.engine || this.finisher?.active) return null;
    for (const badge of this.offscreenEnemyBadges) {
      if (sx >= badge.x && sx <= badge.x + badge.w && sy >= badge.y && sy <= badge.y + badge.h) {
        const u = this.engine.getUnit(badge.unitId);
        if (u && u.alive) return u;
      }
    }
    return null;
  }

  detachEngine(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers = [];
    this.engine = null;
  }

  getMetrics(): RendererMetrics {
    const avg = this.framesRendered > 0 ? this.frameMsSum / this.framesRendered : 16.6;
    return {
      framesRendered: this.framesRendered,
      avgFrameMs: Math.round(avg * 100) / 100,
      fps: this.recentFrameMs > 0 ? Math.round(1000 / Math.max(1, this.recentFrameMs)) : 60,
      dirtyRectUpdates: this.terrainRenderer.dirtyRectUpdateCount,
      activeParticles: this.vfx.getActiveParticleCount(),
    };
  }

  /** Updates rigs, VFX, camera tracking, and draws a full frame to the target canvas. */
  renderFrame(
    ctx: CanvasRenderingContext2D,
    viewportWidth: number,
    viewportHeight: number,
    dtSec: number,
    chargeRatio: number,
  ): { hitStopped: boolean } {
    const t0 = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    this.timeSec += dt;

    const engine = this.engine;
    const assets = this.assets;
    if (!engine) {
      ctx.fillStyle = '#8ec5ea';
      ctx.fillRect(0, 0, viewportWidth, viewportHeight);
      return { hitStopped: false };
    }

    // Drift clouds & atmospheric wind ribbons with battlefield wind
    this.cloudScrollPx = (this.cloudScrollPx + (10 + engine.state.wind * 4.2) * dt) % 2400;
    const windSign = engine.state.wind >= 0 ? 1 : -1;
    const windSpeedPx = (58 + Math.abs(engine.state.wind) * 42) * windSign;
    this.windScrollPx = (this.windScrollPx + windSpeedPx * dt) % 3200;

    // Keep terrain synced if snapshot replaced terrain wholesale
    this.terrainRenderer.syncIfReplaced(engine.terrain);

    // Camera target logic: follow flying projectile, otherwise frame active unit smoothly
    if (engine.state.projectiles.length > 0) {
      const lead = engine.state.projectiles[0]!;
      this.camera.setTarget(lead.x, Math.max(180, lead.y), 1.06);
    } else {
      const active = engine.getActiveUnit();
      if (active && active.alive) {
        const activeRig = !active.isBoss && !active.isMinion ? this.rigs.get(active.id) : undefined;
        const focusX = activeRig?.state.initialized ? activeRig.state.visualX : active.x;
        const focusY = activeRig?.state.initialized ? activeRig.state.visualY : active.y;
        this.camera.setTarget(focusX, focusY - 40, 1.0);
      }
    }

    const camRes = this.camera.update(dt, viewportWidth, viewportHeight);

    // Bullet-Time Slow-Motion during Act 1 of the Final Execution Kill-Cam (0.28x -> smoothly 1.0x)
    let animDt = dt;
    if (this.finisher?.active) {
      this.finisher.elapsed += dt;
      const el = this.finisher.elapsed;
      if (el < 0.95) {
        animDt = dt * 0.28;
      } else if (el < 1.48) {
        const ramp = easeInOutCubic((el - 0.95) / 0.53);
        animDt = dt * (0.28 + ramp * 0.72);
      }

      // Act 2 (1.65s): Smoothly pan from executed enemy to victorious King celebrating!
      if (el >= 1.65 && !this.finisher.celebrationPanned) {
        this.finisher.celebrationPanned = true;
        if (this.finisher.winnerTeam !== 'draw') {
          const winner =
            engine.state.units.find((u) => u.alive && u.team === this.finisher!.winnerTeam) ??
            engine.state.units.find((u) => u.team === this.finisher!.winnerTeam);
          if (winner) {
            this.camera.focusFinisher(winner.x, winner.y - 36, 1.14, 1.45, 0, 0.14);
            this.vfx.spawnPaintedBurst(winner.x - 56, winner.y - 84, 62, 'royal_crown_burst', false);
            this.vfx.spawnPaintedBurst(winner.x + 56, winner.y - 92, 62, 'royal_crown_burst', false);
          }
        }
      }
    }

    const effectiveChargeRatio =
      this.aimPreview?.active && !this.aimPreview.cancelled
        ? Math.max(chargeRatio, this.aimPreview.power / 100)
        : chargeRatio;

    if (!camRes.frozen) {
      const mapCfg = getMapConfig(engine.state.mapId);
      // Update unit skeletal rigs & footstep dust
      for (const u of engine.state.units) {
        if (u.isBoss) continue;
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        const dust = this.rigs.updateUnit(
          u,
          animDt,
          engine.state.wind,
          isActive ? effectiveChargeRatio : 0,
          isActive,
        );
        if (dust && u.alive && u.grounded) {
          this.vfx.spawnDustStep(u.x, u.y);
        }
      }

      // Advance per-unit KO animations & secondary execution bursts for Monsters and Ironclad Boss!
      for (const [uid, ko] of this.koAnims) {
        ko.elapsed += animDt;
        const prog = Math.min(1, ko.elapsed / Math.max(0.01, ko.duration));
        const unit = engine.getUnit(uid);
        if (unit) {
          if (ko.isBoss) {
            const stages = [0.16, 0.42, 0.72];
            if (ko.bossBlastStage < stages.length && prog >= stages[ko.bossBlastStage]!) {
              const ox = (ko.bossBlastStage - 1) * 34;
              const oy = -36 - (ko.bossBlastStage % 2) * 28;
              this.vfx.spawnExplosion(unit.x + ox, unit.y + oy, 78 + ko.bossBlastStage * 16, 'fire', 'exp_supernova_gold', ko.bossBlastStage === 2);
              this.camera.addTrauma(0.45);
              ko.bossBlastStage++;
            }
          } else if (unit.monsterId && !ko.secondaryBurstFired && prog >= 0.45) {
            ko.secondaryBurstFired = true;
            const bx = unit.x + ko.dirX * 34;
            const by = unit.y - 54;
            this.vfx.spawnPaintedBurst(bx, by, 72, 'royal_crown_burst', false);
            this.vfx.spawnExplosion(bx, by, 58, 'fire', 'exp_supernova_gold', false);
          }
        }
      }

      // Emit cosmetic trails from active projectiles
      for (const p of engine.state.projectiles) {
        if (!p.active) continue;
        const owner = engine.getUnit(p.ownerId);
        const w = getWeaponConfig(p.weaponId);
        const trailId = owner?.cosmetics.trailId ?? 'trail_standard';
        this.vfx.spawnTrailParticle(p.x, p.y, p.vx, p.vy, trailId, w.trailColor);
      }

      // Update ambient weather & pooled 5-stage particles (bouncing off real Uint8Array terrain!)
      this.vfx.updateAmbientWeather(animDt, mapCfg.ambientKind, engine.state.wind, {
        x: 0,
        y: 0,
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
      });
      this.vfx.update(animDt, engine.state.wind, (x, y) => engine.terrain.isSolid(x, y));

      // Decay boss flash, monster hit flashes & emote bubbles
      if (this.bossHitFlashSec > 0) {
        this.bossHitFlashSec = Math.max(0, this.bossHitFlashSec - animDt);
      }
      for (const [uid, rem] of this.unitHitFlashSec) {
        const next = rem - animDt;
        if (next <= 0) this.unitHitFlashSec.delete(uid);
        else this.unitHitFlashSec.set(uid, next);
      }
      for (const em of this.activeEmotes) em.remainingSec -= dt;
      this.activeEmotes = this.activeEmotes.filter((e) => e.remainingSec > 0);
    }

    // -------------------------------------------------------------------------
    // DRAW PASS
    // -------------------------------------------------------------------------
    ctx.save();
    this.drawParallaxBackground(ctx, engine.state.mapId, viewportWidth, viewportHeight);
    if (!this.captureGrade?.enabled) {
      this.drawAtmosphericWindStreamlines(ctx, engine.state.wind, viewportWidth, viewportHeight);
    }

    // Apply dynamic world camera transform
    ctx.save();
    this.camera.applyTransform(ctx, viewportWidth, viewportHeight);

    // 1. Destructible painted terrain offscreen canvas (high-quality bicubic/bilinear filtering at 1.8x zoom)
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.terrainRenderer.canvas, 0, 0);

    // 2. Animated Water / Lava hazard sea & Sudden Death rising wave
    this.drawHazardWater(ctx, engine);

    // 3. Active unit slope-rotated angle envelope + exact ballistic trajectory preview
    const activeUnit = engine.getActiveUnit();
    if (!this.suppressAimGuide && activeUnit && activeUnit.alive && !activeUnit.isBoss && engine.state.phase === 'aiming') {
      this.drawAngleEnvelope(
        ctx,
        engine,
        activeUnit,
        effectiveChargeRatio,
        viewportWidth,
        viewportHeight,
      );
    }

    // 4. Units (Walking Living Kings Holding Guns + Boss Rig + Minions + Royal Nameplates)
    const imgMap = assets?.images ?? {};
    for (const u of engine.state.units) {
      const koRec = this.koAnims.get(u.id);
      const koProgress = koRec ? Math.min(1, koRec.elapsed / Math.max(0.01, koRec.duration)) : 0;

      // Grounded contact shadow + crisp rim-light separation during high-DPI store captures
      if (this.captureGrade?.enabled && u.alive) {
        const rigRef = !u.isBoss && !u.isMinion ? this.rigs.get(u.id) : undefined;
        const ux = rigRef?.state.initialized ? rigRef.state.visualX : u.x;
        const uy = rigRef?.state.initialized ? rigRef.state.visualY : u.y;
        const rad = u.isBoss ? 112 : u.monsterId ? 56 * (u.monsterScale ?? 1) : 44;
        ctx.save();
        // Grounded ambient occlusion contact shadow
        const aoGrad = ctx.createRadialGradient(ux, uy + 2, 2, ux, uy + 2, rad * 0.92);
        aoGrad.addColorStop(0, 'rgba(5, 11, 24, 0.62)');
        aoGrad.addColorStop(0.55, 'rgba(5, 11, 24, 0.28)');
        aoGrad.addColorStop(1, 'rgba(5, 11, 24, 0)');
        ctx.fillStyle = aoGrad;
        ctx.beginPath();
        ctx.ellipse(ux, uy + 2, rad * 0.92, Math.max(9, rad * 0.24), 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle warm key/rim separation halo behind silhouette (never clips to white)
        const cy = uy - (u.isBoss ? 78 : 34);
        const rimG = ctx.createRadialGradient(ux - 6, cy - 6, rad * 0.15, ux, cy, rad * 1.18);
        const isAlpha = u.team === 'alpha';
        rimG.addColorStop(0, isAlpha ? 'rgba(255, 214, 112, 0.26)' : 'rgba(114, 218, 255, 0.24)');
        rimG.addColorStop(0.6, isAlpha ? 'rgba(240, 148, 42, 0.10)' : 'rgba(42, 128, 232, 0.10)');
        rimG.addColorStop(1, 'rgba(8, 19, 40, 0)');
        ctx.fillStyle = rimG;
        ctx.beginPath();
        ctx.arc(ux, cy, rad * 1.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (u.isBoss) {
        drawBossRig(ctx, u, imgMap, this.timeSec, {
          hitFlashSec: this.bossHitFlashSec,
          drawTelegraph: true,
          koProgress,
        });
      } else if (u.isMinion) {
        drawBossMinion(ctx, u, imgMap, this.timeSec, 0, koProgress);
      } else if (u.monsterId) {
        const rig = this.rigs.getOrCreate(u);
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        const rx = rig.state.initialized ? rig.state.visualX : u.x;
        const ry = rig.state.initialized ? rig.state.visualY : u.y;
        this.drawMonsterUnit(
          ctx,
          u,
          rig.state,
          rx,
          ry,
          isActive,
          isActive ? effectiveChargeRatio : 0,
          koProgress,
          koRec?.dirX ?? -u.facing,
        );
      } else {
        const rig = this.rigs.getOrCreate(u);
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        drawCharacterRig(
          ctx,
          u,
          rig.state,
          imgMap,
          this.timeSec,
          engine.state.wind,
          isActive ? effectiveChargeRatio : 0,
          isActive,
        );
      }
    }

    // 5. Projectiles using manifest sprites (spinning thrown blades/axes/boulders vs tangential arrows/bolts!)
    const SPIN_WEAPONS = new Set([
      'throwing_knives',
      'boomerang',
      'ricochet_disc',
      'mortar',
      'gravity_mortar',
      'oil_canister',
      'cluster_bomb',
    ]);
    for (const p of engine.state.projectiles) {
      if (!p.active) continue;
      const spriteKey = p.isTeleport ? 'proj_paper_plane' : `proj_${p.weaponId}`;
      const img = imgMap[spriteKey] ?? imgMap['proj_mortar'];
      const dirSign = p.vx >= 0 ? 1 : -1;
      const velAngle = Math.atan2(p.vy, p.vx);
      const isSpinning = !p.isTeleport && SPIN_WEAPONS.has(p.weaponId);
      // Principles #1 (Squash & Stretch) + #7 (Arcs): stretch projectiles dynamically along ballistic velocity vector!
      const velStretch = computeProjectileVelocityScale(p.vx, p.vy);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(velAngle);
      ctx.scale(velStretch.sx, velStretch.sy);
      if (isSpinning) {
        ctx.rotate(p.ageTicks * 0.38 * dirSign - velAngle);
      }
      if (p.isUltimate) {
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 18;
      }
      if (img) {
        const w = p.isTeleport ? 36 : p.isUltimate ? 34 : 26;
        const h = p.isTeleport ? 24 : p.isUltimate ? 34 : 26;
        ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
      }
      ctx.restore();
    }

    // 6. Pooled 5-stage world VFX (particles, shockwaves/reticles, bouncing debris, painted bursts)
    this.vfx.renderEffects(ctx);

    // 6.5. Royal Nameplates & Boss HP Bars rendered ABOVE world blast-radius reticles & particles for crystal legibility!
    for (const u of engine.state.units) {
      if (!u.alive) continue;
      if (u.isBoss) {
        this.drawBossOverheadBar(ctx, u);
      } else if (u.isMinion) {
        this.drawUnitNameplate(ctx, u, u.id === engine.state.activeUnitId);
      } else if (u.monsterId) {
        const rig = this.rigs.getOrCreate(u);
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        const rx = rig.state.initialized ? rig.state.visualX : u.x;
        const ry = rig.state.initialized ? rig.state.visualY : u.y;
        const scale = u.monsterScale ?? 1;
        const extraLift = Math.round((scale - 1) * 44) + 12;
        this.drawUnitNameplate(ctx, u, isActive, rx, ry - extraLift);
      } else {
        const rig = this.rigs.getOrCreate(u);
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        this.drawUnitNameplate(
          ctx,
          u,
          isActive,
          rig.state.initialized ? rig.state.visualX : u.x,
          rig.state.initialized ? rig.state.visualY : u.y,
        );
      }
    }

    // 6.8. Floating combat text callouts above nameplates
    this.vfx.renderFloatingTexts(ctx);

    // 7. Quick-Emote sticker bubbles with Principle #10 Exaggeration pop-in overshoot!
    for (const em of this.activeEmotes) {
      const u = engine.getUnit(em.unitId);
      if (!u || !u.alive) continue;
      const sprite = imgMap[`emote_${em.emoteId}`];
      const elapsedEm = Math.max(0, 2.2 - em.remainingSec);
      const popScale = elapsedEm < 0.28 ? easeOutBack(elapsedEm / 0.28, 1.9) : 1;
      const bob = Math.sin(this.timeSec * 5.2) * 2.5;
      const bx = u.x;
      const by = u.y - (u.isBoss ? 132 : 98) + bob;
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(popScale, popScale);
      ctx.fillStyle = 'rgba(255, 249, 232, 0.95)';
      ctx.strokeStyle = '#c48f2e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-28, -28, 56, 56, 12);
      ctx.fill();
      ctx.stroke();
      if (sprite) {
        ctx.drawImage(sprite, -24, -24, 48, 48);
      }
      ctx.restore();
    }

    ctx.restore(); // end world camera transform

    // 8. Clickable Off-Screen Enemy Edge Indicators during aiming phase (Desktop + Mobile!)
    this.offscreenEnemyBadges = [];
    if (!this.finisher?.active && engine.state.phase === 'aiming') {
      this.drawOffscreenEnemyIndicators(ctx, engine, viewportWidth, viewportHeight);
    }

    // 9. Dramatic 0.52s "POW!" Ultimate Cut-In screen overlay
    this.vfx.renderUltimateOverlay(ctx, viewportWidth, viewportHeight);

    // 10. Dramatic Two-Act Final Execution Kill-Cam Cinematic Staging Overlay!
    if (this.finisher?.active) {
      this.drawFinisherOverlay(ctx, viewportWidth, viewportHeight);
    }

    // 11. Optional DEV/E2E store-capture lighting & atmospheric depth post-pass
    if (this.captureGrade?.enabled) {
      this.drawCapturePostGrade(ctx, viewportWidth, viewportHeight, this.captureGrade);
    }

    ctx.restore();

    const frameMs = performance.now() - t0;
    this.framesRendered++;
    this.frameMsSum += frameMs;
    this.recentFrameMs = this.recentFrameMs * 0.85 + Math.max(1, frameMs) * 0.15;

    return { hitStopped: camRes.frozen };
  }

  private drawParallaxBackground(
    ctx: CanvasRenderingContext2D,
    mapId: MapId,
    vw: number,
    vh: number,
  ): void {
    const realmVista = getRealmVistaImage(mapId);
    const paintedSky = battleArt.get('sky');
    const paintedValley = battleArt.get('valley');
    const paintedCloud = battleArt.get('cloud');
    const tint = BIOME_SKY_TINT[mapId] ?? BIOME_SKY_TINT.floating_islands;

    const camOffsetX = this.camera.x - WORLD_WIDTH * 0.5;
    const camOffsetY = this.camera.y - WORLD_HEIGHT * 0.5;

    // 0. Dedicated Nano Banana AAA painted realm vista (unique per map!) with cover parallax & soft atmosphere
    if (realmVista) {
      ctx.save();
      const coverScale = Math.max(
        (vw * 1.18) / Math.max(1, realmVista.width),
        (vh * 1.08) / Math.max(1, realmVista.height),
      );
      const vistaW = realmVista.width * coverScale;
      const vistaH = realmVista.height * coverScale;
      const maxShiftX = Math.max(0, vistaW - vw);
      const maxShiftY = Math.max(0, vistaH - vh);
      const baseVx = -maxShiftX * 0.5 - camOffsetX * 0.14;
      const baseVy = -maxShiftY * 0.5 - camOffsetY * 0.08;
      const vx = Math.max(-maxShiftX, Math.min(0, baseVx));
      const vy = Math.max(-maxShiftY, Math.min(0, baseVy));
      ctx.drawImage(realmVista, vx, vy, vistaW, vistaH);
      ctx.restore();

      // Gentle wind-driven painted clouds across open-sky realms (skip underground cavern)
      if (paintedCloud && mapId !== 'destructible_cavern') {
        ctx.save();
        ctx.globalAlpha = 0.28;
        const cloudW = Math.max(360, vw * 0.4);
        const cloudH = cloudW * (paintedCloud.height / Math.max(1, paintedCloud.width));
        const span = vw + cloudW + 240;
        const x1 = (((this.cloudScrollPx * 0.85 - camOffsetX * 0.08) % span) + span) % span - cloudW;
        const x2 = (((this.cloudScrollPx * 0.52 + span * 0.52 - camOffsetX * 0.05) % span) + span) % span - cloudW;
        ctx.drawImage(paintedCloud, x1, vh * 0.03, cloudW, cloudH);
        ctx.globalAlpha = 0.18;
        ctx.drawImage(paintedCloud, x2, vh * 0.12, cloudW * 0.78, cloudH * 0.78);
        ctx.restore();
      }

      // Subtle contrast haze so destructible terrain, Kings, and aiming trajectories pop sharply
      const hazeGrad = ctx.createLinearGradient(0, 0, 0, vh);
      hazeGrad.addColorStop(0, 'rgba(8, 20, 42, 0.08)');
      hazeGrad.addColorStop(0.55, 'rgba(10, 24, 48, 0.12)');
      hazeGrad.addColorStop(1, 'rgba(6, 16, 34, 0.28)');
      ctx.fillStyle = hazeGrad;
      ctx.fillRect(0, 0, vw, vh);
      return;
    }

    if (paintedSky && paintedValley) {
      // 1. Hand-painted daylight royal sky
      ctx.drawImage(paintedSky, 0, 0, vw, vh);

      // 2. Drifting painted clouds responding to live wind
      if (paintedCloud) {
        ctx.save();
        ctx.globalAlpha = 0.86;
        const cloudW = Math.max(360, vw * 0.42);
        const cloudH = cloudW * (paintedCloud.height / Math.max(1, paintedCloud.width));
        const span = vw + cloudW + 240;
        const x1 = (((this.cloudScrollPx * 0.85 - camOffsetX * 0.08) % span) + span) % span - cloudW;
        const x2 = (((this.cloudScrollPx * 0.52 + span * 0.52 - camOffsetX * 0.05) % span) + span) % span - cloudW;
        ctx.drawImage(paintedCloud, x1, vh * 0.04, cloudW, cloudH);
        ctx.globalAlpha = 0.65;
        ctx.drawImage(paintedCloud, x2, vh * 0.13, cloudW * 0.78, cloudH * 0.78);
        ctx.restore();
      }

      // 3. Hand-painted sunlit alpine castle, aqueduct & waterfalls valley parallax (cover-fitted, zero edge seam!)
      ctx.save();
      ctx.globalAlpha = tint.valleyAlpha;
      const coverScale = Math.max(
        (vw * 1.24) / Math.max(1, paintedValley.width),
        (vh * 1.08) / Math.max(1, paintedValley.height),
      );
      const valleyW = paintedValley.width * coverScale;
      const valleyH = paintedValley.height * coverScale;
      const maxShiftX = Math.max(0, valleyW - vw);
      const maxShiftY = Math.max(0, valleyH - vh);
      const baseVx = -maxShiftX * 0.5 - camOffsetX * 0.14;
      const baseVy = -maxShiftY * 0.5 - camOffsetY * 0.08;
      const vx = Math.max(-maxShiftX, Math.min(0, baseVx));
      const vy = Math.max(-maxShiftY, Math.min(0, baseVy));
      ctx.drawImage(paintedValley, vx, vy, valleyW, valleyH);
      ctx.restore();

      // 4. Subtle biome atmosphere glaze so each map feels distinct yet hand-painted
      ctx.fillStyle = tint.overlay;
      ctx.fillRect(0, 0, vw, vh);
      return;
    }

    // Graceful fallback if battle-v5 artwork hasn't finished decoding yet
    const mapCfg = getMapConfig(mapId);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, vh);
    skyGrad.addColorStop(0, mapCfg.palette.skyTop);
    skyGrad.addColorStop(1, mapCfg.palette.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, vw, vh);
  }

  private drawAtmosphericWindStreamlines(
    ctx: CanvasRenderingContext2D,
    wind: number,
    vw: number,
    vh: number,
  ): void {
    const absWind = Math.abs(wind);
    if (absWind < 0.75) return;

    const norm = Math.min(1, (absWind - 0.5) / 8.5);
    const ribbonCount = Math.min(11, Math.max(3, Math.round(2 + absWind * 1.05)));
    const dir = wind >= 0 ? 1 : -1;
    const baseLen = 68 + norm * 140;
    const span = vw + baseLen * 2 + 160;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < ribbonCount; i++) {
      const seedPhase = i * 137.5;
      const laneRatio = 0.11 + ((i * 0.618034) % 1) * 0.56;
      const speedMul = 0.78 + (i % 4) * 0.16;
      const rawX = (this.windScrollPx * speedMul + seedPhase * 9.3 * dir) % span;
      const headX = dir > 0 ? ((rawX + span) % span) - baseLen : vw + baseLen - (((-rawX) % span + span) % span);
      const tailX = headX - dir * baseLen * (0.75 + (i % 3) * 0.18);
      const midX = (headX + tailX) * 0.5;
      const baseY = vh * laneRatio + Math.sin(this.timeSec * 1.6 + i * 1.9) * (6 + norm * 10);
      const waveAmp = (4 + norm * 9) * (i % 2 === 0 ? 1 : -1);

      const alpha = (0.08 + norm * 0.22) * (0.72 + (i % 3) * 0.14);
      const grad = ctx.createLinearGradient(tailX, baseY, headX, baseY);
      grad.addColorStop(0, 'rgba(220, 244, 255, 0)');
      grad.addColorStop(
        0.55,
        absWind >= 5.5
          ? `rgba(255, 224, 158, ${alpha.toFixed(3)})`
          : `rgba(214, 243, 255, ${alpha.toFixed(3)})`,
      );
      grad.addColorStop(
        0.92,
        absWind >= 7.5
          ? `rgba(255, 176, 124, ${(alpha * 1.25).toFixed(3)})`
          : `rgba(240, 250, 255, ${(alpha * 1.15).toFixed(3)})`,
      );
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.3 + norm * 1.7;
      ctx.beginPath();
      ctx.moveTo(tailX, baseY);
      ctx.quadraticCurveTo(midX, baseY + waveAmp, headX, baseY - waveAmp * 0.35);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawHazardWater(ctx: CanvasRenderingContext2D, engine: GameEngine): void {
    const mapCfg = getMapConfig(engine.state.mapId);
    const waterY = engine.state.suddenDeathWaterY;
    if (waterY >= WORLD_HEIGHT + 20) return;

    const isLava = mapCfg.hazardType === 'lava';
    ctx.save();

    const grad = ctx.createLinearGradient(0, waterY, 0, WORLD_HEIGHT);
    if (isLava) {
      grad.addColorStop(0, 'rgba(251, 146, 60, 0.92)');
      grad.addColorStop(0.25, 'rgba(239, 68, 68, 0.94)');
      grad.addColorStop(1, 'rgba(127, 29, 29, 0.98)');
    } else {
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
      grad.addColorStop(0.35, 'rgba(14, 116, 144, 0.82)');
      grad.addColorStop(1, 'rgba(12, 74, 110, 0.92)');
    }

    ctx.beginPath();
    ctx.moveTo(0, WORLD_HEIGHT);
    for (let x = 0; x <= WORLD_WIDTH; x += 24) {
      const wave =
        Math.sin(x * 0.02 + this.timeSec * (isLava ? 2.4 : 3.6)) * 4 +
        Math.cos(x * 0.045 - this.timeSec * 2.1) * 2;
      ctx.lineTo(x, waterY + wave);
    }
    ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Glowing foam / magma crest line
    ctx.strokeStyle = isLava ? 'rgba(254, 240, 138, 0.95)' : 'rgba(224, 242, 254, 0.88)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_WIDTH; x += 24) {
      const wave =
        Math.sin(x * 0.02 + this.timeSec * (isLava ? 2.4 : 3.6)) * 4 +
        Math.cos(x * 0.045 - this.timeSec * 2.1) * 2;
      if (x === 0) ctx.moveTo(x, waterY + wave);
      else ctx.lineTo(x, waterY + wave);
    }
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Draws the slope-rotated Royal War angle fan envelope, previous-shot memory tick,
   * and exact simulateBallisticShot() opening trajectory preview while dragging or charging!
   */
  private drawAngleEnvelope(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    unit: UnitState,
    chargeRatio: number,
    viewportWidth: number,
    viewportHeight: number,
  ): void {
    const weapon = getWeaponConfig(unit.weaponId);
    const rig = this.rigs.get(unit.id);
    const ux = rig?.state.initialized ? rig.state.visualX : unit.x;
    const uy = rig?.state.initialized ? rig.state.visualY : unit.y;
    const uSlope = rig?.state.initialized ? rig.state.visualSlopeRad : unit.slopeAngleRad;
    const cx = ux;
    const cy = uy - 24;
    const radius = 58;

    const preview = this.aimPreview?.active ? this.aimPreview : null;
    const displayAngleDeg = preview ? preview.angleDeg : unit.aimAngleDeg;

    const minWorld = computeWorldAngleRad(unit.facing, uSlope, weapon.minAngleDeg);
    const maxWorld = computeWorldAngleRad(unit.facing, uSlope, weapon.maxAngleDeg);
    const curWorld = computeWorldAngleRad(unit.facing, uSlope, displayAngleDeg);

    ctx.save();

    // Valid slope-rotated angle sector wedge (Warm Royal Gold / Navy readability over daylight sky)
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    if (unit.facing === 1) {
      ctx.arc(cx, cy, radius, maxWorld, minWorld, false);
    } else {
      ctx.arc(cx, cy, radius, minWorld, maxWorld, false);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 45, 80, 0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 211, 108, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Previous-shot angle memory tick
    if (unit.lastAngleDeg !== null) {
      const lastWorld = computeWorldAngleRad(unit.facing, uSlope, unit.lastAngleDeg);
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(lastWorld) * 24, cy + Math.sin(lastWorld) * 24);
      ctx.lineTo(cx + Math.cos(lastWorld) * (radius + 8), cy + Math.sin(lastWorld) * (radius + 8));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Exact 60 Hz ballistic opening trajectory guide (when dragging OR charging OR scrubbing bar!)
    const visualMuzzle = getMuzzlePosition({ x: ux, y: uy }, curWorld);
    const exactWorld = computeWorldAngleRad(unit.facing, unit.slopeAngleRad, displayAngleDeg);
    const exactMuzzle = getMuzzlePosition(unit, exactWorld);
    const previewPower = preview
      ? preview.cancelled
        ? 0
        : preview.power
      : chargeRatio > 0.03
        ? Math.max(5, chargeRatio * 100)
        : 0;

    if (previewPower >= 5) {
      const sim = simulateBallisticShot(
        exactMuzzle.x,
        exactMuzzle.y,
        exactWorld,
        previewPower,
        weapon,
        engine.state.wind,
        getPhysicsConfig(),
        engine.terrain,
        engine.state.units,
        unit.id,
        engine.state.suddenDeathWaterY,
        true,
      );
      // Draw the exact opening arc (extended automatically for beginners or when Ranger's Wind Sight PvE perk is active!)
      const isCapture = Boolean(this.captureGrade?.enabled);
      const targetSightDots = isCapture
        ? 46
        : Math.max(this.extendedAimSight ? 38 : 22, this.aimSightSteps);
      let maxDots = Math.min(sim.points.length, targetSightDots);
      if (isCapture) {
        // Clamp trajectory arc before top HUD / editorial headline band so zero dots or target rings clip top UI!
        const minSafeScreenY = Math.max(76, viewportHeight * 0.22);
        for (let i = 1; i < maxDots; i++) {
          const sy = (sim.points[i]!.y - this.camera.y) * this.camera.zoom + viewportHeight * 0.5;
          if (sy < minSafeScreenY) {
            maxDots = i;
            break;
          }
        }
      }

      // Zero-Wind Reference Ghost Arc + Horizontal Wind-Push Vectors so beginners SEE wind bending their shot!
      if (
        !isCapture &&
        this.driftGuideStrength > 0.05 &&
        Math.abs(engine.state.wind) >= 0.65 &&
        weapon.windFactor > 0.05 &&
        maxDots > 5
      ) {
        const simNoWind = simulateBallisticShot(
          exactMuzzle.x,
          exactMuzzle.y,
          exactWorld,
          previewPower,
          weapon,
          0,
          getPhysicsConfig(),
          engine.terrain,
          engine.state.units,
          unit.id,
          engine.state.suddenDeathWaterY,
          true,
        );
        const ghostDots = Math.min(maxDots, simNoWind.points.length);
        if (ghostDots > 5) {
          const endWindPt = sim.points[ghostDots - 1]!;
          const endCalmPt = simNoWind.points[ghostDots - 1]!;
          const endDriftX = endWindPt.x - endCalmPt.x;
          if (Math.abs(endDriftX) >= 4.5) {
            const gAlpha = Math.min(0.62, (0.28 + Math.min(1, Math.abs(endDriftX) / 70) * 0.28) * (0.55 + this.driftGuideStrength * 0.45));
            ctx.save();
            // 1. Dashed Silver-Blue Zero-Wind Baseline ("where shot goes in 0 wind")
            ctx.beginPath();
            for (let i = 1; i < ghostDots; i++) {
              const gp = simNoWind.points[i]!;
              if (i === 1) ctx.moveTo(gp.x, gp.y);
              else ctx.lineTo(gp.x, gp.y);
            }
            ctx.strokeStyle = `rgba(190, 228, 255, ${gAlpha.toFixed(3)})`;
            ctx.lineWidth = 2.0;
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);

            // 2. Sideways Wind-Push Vectors connecting Zero-Wind baseline -> Wind-Curved trajectory
            const anchorIndices = [Math.floor(ghostDots * 0.58), ghostDots - 1];
            const isStrongPush = Math.abs(engine.state.wind) >= 5.0;
            const vecColor = isStrongPush
              ? `rgba(255, 152, 92, ${Math.min(0.9, gAlpha * 1.45).toFixed(3)})`
              : `rgba(122, 228, 255, ${Math.min(0.88, gAlpha * 1.4).toFixed(3)})`;
            ctx.strokeStyle = vecColor;
            ctx.fillStyle = vecColor;
            ctx.lineWidth = 1.9;
            for (const idx of anchorIndices) {
              const cp = simNoWind.points[idx];
              const wp = sim.points[idx];
              if (!cp || !wp) continue;
              const dx = wp.x - cp.x;
              const dy = wp.y - cp.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 7) continue;
              ctx.beginPath();
              ctx.moveTo(cp.x, cp.y);
              ctx.lineTo(wp.x, wp.y);
              ctx.stroke();
              // Small directional arrowhead pointing toward the wind-bent arc
              const uxVec = dx / dist;
              const uyVec = dy / dist;
              const headLen = Math.min(6.5, dist * 0.42);
              ctx.beginPath();
              ctx.moveTo(wp.x, wp.y);
              ctx.lineTo(
                wp.x - uxVec * headLen - uyVec * headLen * 0.58,
                wp.y - uyVec * headLen + uxVec * headLen * 0.58,
              );
              ctx.lineTo(
                wp.x - uxVec * headLen + uyVec * headLen * 0.58,
                wp.y - uyVec * headLen - uxVec * headLen * 0.58,
              );
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }
      if (isCapture && maxDots > 2) {
        // High-readability dark-stroked golden trajectory curve so aiming reads at 150px thumbnail scale
        ctx.save();
        ctx.beginPath();
        for (let i = 1; i < maxDots; i++) {
          const pt = sim.points[i]!;
          if (i === 1) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = 'rgba(8, 19, 40, 0.78)';
        ctx.lineWidth = 7.5;
        ctx.setLineDash([10, 8]);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 224, 112, 0.92)';
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.setLineDash([]);
        const tipPt = sim.points[maxDots - 1]!;
        ctx.strokeStyle = '#081328';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(tipPt.x, tipPt.y, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ff7a2f';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(tipPt.x, tipPt.y, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (let i = 1; i < maxDots; i++) {
        const pt = sim.points[i]!;
        const t = i / maxDots;
        const alpha = (1 - t * 0.72) * 0.96;
        const dotR = Math.max(isCapture ? 3.2 : 2.2, (isCapture ? 6.0 : 4.6) * (1 - t * 0.4));
        ctx.fillStyle = 'rgba(16, 30, 54, 0.72)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR + 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = unit.teleportArmed
          ? `rgba(52, 211, 153, ${alpha})`
          : unit.ultimateArmed
            ? `rgba(254, 215, 102, ${alpha})`
            : `rgba(255, 241, 178, ${alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Direct touch/pointer drag tether & live readout pill
    if (preview) {
      ctx.save();
      ctx.strokeStyle = preview.cancelled ? 'rgba(248, 113, 113, 0.75)' : 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(preview.pointerWorldX, preview.pointerWorldY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Target handle ring at finger/cursor
      ctx.fillStyle = preview.cancelled ? 'rgba(185, 28, 28, 0.9)' : 'rgba(16, 45, 80, 0.9)';
      ctx.strokeStyle = preview.cancelled ? '#fca5a5' : '#f7d276';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(preview.pointerWorldX, preview.pointerWorldY, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Floating Royal Brass readout badge above pointer (clamped inside visible viewport!)
      const absLiveWind = Math.abs(engine.state.wind);
      const windSuffix =
        !this.captureGrade?.enabled && absLiveWind >= 1.2 && !preview.cancelled
          ? ` • ${engine.state.wind > 0 ? '→' : '←'} ${absLiveWind.toFixed(1)}`
          : '';
      const text = preview.cancelled
        ? 'CANCEL'
        : `${Math.round(preview.angleDeg)}° • ${Math.round(preview.power)} PWR${windSuffix}`;
      ctx.font = '800 12px "Cinzel", Georgia, serif';
      const padW = Math.max(82, ctx.measureText(text).width + 20);
      const halfViewW = viewportWidth / (2 * Math.max(0.5, this.camera.zoom));
      const halfViewH = viewportHeight / (2 * Math.max(0.5, this.camera.zoom));
      const minPx = this.camera.x - halfViewW + padW * 0.5 + 10;
      const maxPx = this.camera.x + halfViewW - padW * 0.5 - 10;
      const minPy = this.camera.y - halfViewH + 26;
      const maxPy = this.camera.y + halfViewH - 26;
      const px = Math.max(minPx, Math.min(maxPx, preview.pointerWorldX));
      const py = Math.max(minPy, Math.min(maxPy, preview.pointerWorldY - 28));
      ctx.fillStyle = preview.cancelled ? 'rgba(127, 29, 29, 0.94)' : 'rgba(16, 38, 68, 0.94)';
      ctx.strokeStyle = preview.cancelled ? '#fca5a5' : '#e5ba60';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(px - padW * 0.5, py - 13, padW, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff5cf';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px, py);
      ctx.restore();
    }

    // Current aim ray
    const rayLen = radius + 18 + chargeRatio * 24;
    ctx.strokeStyle = 'rgba(16, 28, 48, 0.7)';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(visualMuzzle.x, visualMuzzle.y);
    ctx.lineTo(cx + Math.cos(curWorld) * rayLen, cy + Math.sin(curWorld) * rayLen);
    ctx.stroke();

    ctx.strokeStyle = unit.teleportArmed
      ? '#34d399'
      : unit.ultimateArmed
        ? '#facc15'
        : '#ffcf5c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(visualMuzzle.x, visualMuzzle.y);
    ctx.lineTo(cx + Math.cos(curWorld) * rayLen, cy + Math.sin(curWorld) * rayLen);
    ctx.stroke();

    // Aim reticle tip dot
    ctx.fillStyle = '#fff9df';
    ctx.strokeStyle = '#10243f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(curWorld) * rayLen, cy + Math.sin(curWorld) * rayLen, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp degree readout pill beside unit (hidden if drag pill already displays it)
    if (!preview) {
      const labelX = cx + Math.cos(curWorld) * (radius + 34);
      const labelY = cy + Math.sin(curWorld) * (radius + 34);
      ctx.font = '800 12px "Cinzel", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(16, 40, 74, 0.92)';
      ctx.strokeStyle = '#e5ba60';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(labelX - 22, labelY - 11, 44, 22, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff5c8';
      ctx.fillText(`${Math.round(displayAngleDeg)}°`, labelX, labelY);
    }

    ctx.restore();
  }

  private drawMonsterUnit(
    ctx: CanvasRenderingContext2D,
    unit: UnitState,
    rigState: { squashSpring: { value: number }; torsoLeanSpring: { value: number }; walkCycleRad: number; walkBlend: number },
    renderX: number,
    renderY: number,
    isActive: boolean,
    chargeRatio: number,
    koProgress = 0,
    koDirX = 1,
  ): void {
    const isDying = !unit.alive && koProgress > 0 && koProgress < 1;
    if ((!unit.alive && !isDying) || !unit.monsterId) return;
    const sprite = getMonsterSpriteImage(unit.monsterId);
    const scale = unit.monsterScale ?? 1;
    const isStoryBoss = scale >= 1.24;
    const baseSize = 90 * scale;

    // Principle #9 (Timing) & #11 (Solid Drawing): True flying beasts hover in curved arcs;
    // ALL grounded beasts keep feet 100% PLANTED on the terrain (ZERO idle floating!).
    const isFlyingMonster =
      unit.monsterId === 'pyro_imp' ||
      unit.monsterId === 'storm_gargoyle' ||
      unit.monsterId === 'ember_wyrm' ||
      unit.monsterId === 'shadow_lich';

    const weightClass: WeightClass =
      unit.monsterId === 'ironwood_golem' ||
      unit.monsterId === 'crimson_sovereign' ||
      unit.monsterId === 'frost_yeti'
        ? 'colossal'
        : unit.monsterId === 'goblin_sapper' ||
            unit.monsterId === 'skeleton_archer' ||
            unit.monsterId === 'pyro_imp'
          ? 'nimble'
          : isStoryBoss
            ? 'heavy'
            : 'standard';
    const timing = WEIGHT_TIMING_PROFILES[weightClass];

    const phaseSeed = renderX * 0.017;
    const breathWave = Math.sin(this.timeSec * timing.breathRateRad + phaseSeed);
    const hoverHeight = isFlyingMonster ? 11 + Math.sin(this.timeSec * 3.8 + phaseSeed) * 5.0 : 0;
    const hoverArcX = isFlyingMonster ? Math.cos(this.timeSec * 1.9 + phaseSeed) * 2.8 : 0;
    const walkStepLift =
      !isFlyingMonster && rigState.walkBlend > 0.02
        ? Math.abs(Math.sin(rigState.walkCycleRad)) * 3.2 * rigState.walkBlend
        : 0;
    const hitFlash = this.unitHitFlashSec.get(unit.id) ?? 0;

    // Principle #1 (Volume-Preserving Squash & Stretch) + #2 (Charge Anticipation crouch) + Spring impact
    const chargeSquash = chargeRatio * 0.12;
    const hitSquash = hitFlash > 0 ? 0.09 : 0;
    const targetSy =
      (1 + breathWave * timing.breathAmp - chargeSquash - hitSquash) * rigState.squashSpring.value;
    const { sx: breatheX, sy: breatheY } = volumePreservingScale(targetSy, 0.78, 1.24);
    const shadow = computeGroundedShadow(hoverHeight + walkStepLift, breatheX, 38);

    ctx.save();
    ctx.translate(renderX, renderY);

    if (isDying) {
      // Dramatic Story Monster Execution Arc: initial impact crush -> parabolic knockback spin -> shatter fade!
      const p = koProgress;
      const knockX = koDirX * p * 68;
      const knockArcY = -Math.sin(Math.min(1, p * 1.1) * Math.PI) * 66 + p * p * 28;
      const fadeAlpha = Math.max(0, 1 - Math.max(0, (p - 0.56) / 0.44));
      const impactSquash = p < 0.14 ? 0.74 + (p / 0.14) * 0.36 : 1 + Math.sin(p * Math.PI) * 0.12;
      const { sx: koSx, sy: koSy } = volumePreservingScale(impactSquash, 0.72, 1.28);

      ctx.globalAlpha = fadeAlpha;
      ctx.translate(knockX, -baseSize * 0.45 + knockArcY);
      ctx.rotate(koDirX * p * 6.4);
      ctx.scale((unit.facing === 1 ? -1 : 1) * koSx, koSy);
      ctx.translate(0, baseSize * 0.45);

      if (sprite) {
        ctx.save();
        if (p < 0.28 || (p > 0.44 && p < 0.6)) {
          ctx.filter = 'brightness(2.35) contrast(1.2)';
        }
        ctx.drawImage(sprite, -baseSize * 0.5, -baseSize + 7, baseSize, baseSize);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // Physically coupled grounded contact shadow (tight beneath feet; shrinks ONLY for true flyers!)
    ctx.fillStyle = `rgba(7, 15, 28, ${(0.5 * shadow.alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(
      hoverArcX * 0.45,
      2,
      baseSize * 0.34 * shadow.scaleX,
      6.5 * Math.min(1.3, scale) * shadow.scaleY,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    // Boss or active-turn arcane ground aura ring (locked to terrain plane)
    if (isStoryBoss || isActive) {
      const pulse = 0.72 + Math.sin(this.timeSec * 5.2) * 0.25;
      ctx.save();
      ctx.strokeStyle = isStoryBoss
        ? `rgba(250, 204, 21, ${0.85 * pulse})`
        : `rgba(248, 113, 113, ${0.75 * pulse})`;
      ctx.lineWidth = isStoryBoss ? 2.8 : 2.0;
      ctx.beginPath();
      ctx.ellipse(0, 2, baseSize * 0.42, 9 * Math.min(1.35, scale), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Apply elevation ONLY for flyers or active stride step (ZERO grounded idle floating!)
    const strideTilt = Math.sin(rigState.walkCycleRad) * 0.06 * rigState.walkBlend;
    const lean =
      Math.max(-0.24, Math.min(0.24, unit.slopeAngleRad * 0.55)) +
      rigState.torsoLeanSpring.value * 0.4 +
      strideTilt;
    ctx.translate(hoverArcX, -(hoverHeight + walkStepLift));
    ctx.rotate(lean);
    // Monster cutouts face left toward Player by default; pivot anchored cleanly at boot sole (0, 0)
    ctx.scale((unit.facing === 1 ? -1 : 1) * breatheX, breatheY);

    if (sprite) {
      ctx.save();
      if (isStoryBoss) {
        ctx.shadowColor = 'rgba(250, 204, 21, 0.48)';
        ctx.shadowBlur = 14;
      }
      if (hitFlash > 0) {
        ctx.filter = 'brightness(2.05) contrast(1.15)';
      }
      ctx.drawImage(sprite, -baseSize * 0.5, -baseSize + 7, baseSize, baseSize);
      ctx.restore();
    } else {
      ctx.fillStyle = hitFlash > 0 ? '#fef08a' : '#dc2626';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -baseSize * 0.45, baseSize * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Status visual badges (Burning / Frozen / Oiled / Shielded)
    if (unit.statuses.some((s) => s.type === 'frozen')) {
      ctx.fillStyle = 'rgba(125, 211, 252, 0.36)';
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-baseSize * 0.36, -baseSize * 0.85, baseSize * 0.72, baseSize * 0.82, 10);
      ctx.fill();
      ctx.stroke();
    }
    if (unit.statuses.some((s) => s.type === 'burning')) {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.85)';
      ctx.beginPath();
      ctx.arc(baseSize * 0.22, -baseSize * 0.72, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawUnitNameplate(
    ctx: CanvasRenderingContext2D,
    unit: UnitState,
    isActive: boolean,
    renderX = unit.x,
    renderY = unit.y,
  ): void {
    const x = renderX;
    const y = renderY - 82;
    const barW = 58;
    const barH = 7;
    const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));
    const teamColor = unit.team === 'alpha' ? '#2596ff' : '#e04838';

    ctx.save();
    // Active turn pulsing golden royal pennant arrow
    if (isActive) {
      const bob = Math.sin(this.timeSec * 7) * 3.5;
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#4a2b07';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x, y - 18 + bob);
      ctx.lineTo(x - 7, y - 28 + bob);
      ctx.lineTo(x + 7, y - 28 + bob);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Crisp Royal Nameplate pill (high contrast over sunlit valley!)
    ctx.font = '800 11px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    const labelW = Math.max(58, ctx.measureText(unit.name).width + 12);
    ctx.fillStyle = 'rgba(14, 34, 62, 0.86)';
    ctx.strokeStyle = isActive ? '#f5cb69' : 'rgba(229, 186, 96, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.roundRect(x - labelW * 0.5, y - 18, labelW, 15, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isActive ? '#fff2b0' : '#f8f2e2';
    ctx.fillText(unit.name, x, y - 7);

    // HP Bar with gilded gold border
    ctx.fillStyle = '#0e1d33';
    ctx.fillRect(x - barW * 0.5 - 1.5, y - 1.5, barW + 3, barH + 3);
    ctx.strokeStyle = '#d7a84b';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x - barW * 0.5 - 1.5, y - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = hpRatio > 0.3 ? teamColor : '#ef4444';
    ctx.fillRect(x - barW * 0.5, y, barW * hpRatio, barH);

    // Shield overlay bar
    if (unit.shieldHp > 0) {
      const shW = Math.min(barW, (unit.shieldHp / unit.maxHp) * barW * 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(x - barW * 0.5, y - 3.5, shW, 2.5);
    }

    // Mini Rage bar
    if (unit.rage > 0 && !unit.isMinion) {
      const rW = (unit.rage / unit.maxRage) * barW;
      ctx.fillStyle = unit.rage >= unit.maxRage ? '#facc15' : '#f97316';
      ctx.fillRect(x - barW * 0.5, y + barH + 2, rW, 2.5);
    }

    ctx.restore();
  }

  private drawBossOverheadBar(ctx: CanvasRenderingContext2D, boss: UnitState): void {
    const x = boss.x;
    const y = boss.y - 118;
    const barW = 148;
    const barH = 11;
    const hpRatio = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));

    ctx.save();
    ctx.font = '800 12px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    const label = `${boss.name} ${boss.bossPhase === 2 ? '• PHASE 2' : '• PHASE 1'}`;
    const labelW = Math.max(148, ctx.measureText(label).width + 18);
    ctx.fillStyle = 'rgba(26, 14, 18, 0.9)';
    ctx.strokeStyle = boss.bossPhase === 2 ? '#f87171' : '#e5ba60';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x - labelW * 0.5, y - 22, labelW, 18, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = boss.bossPhase === 2 ? '#fecaca' : '#fde68a';
    ctx.fillText(label, x, y - 9);

    ctx.fillStyle = '#1a0f12';
    ctx.fillRect(x - barW * 0.5 - 2, y - 2, barW + 4, barH + 4);
    ctx.strokeStyle = '#e5ba60';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x - barW * 0.5 - 2, y - 2, barW + 4, barH + 4);
    ctx.fillStyle = boss.bossPhase === 2 ? '#dc2626' : '#ea580c';
    ctx.fillRect(x - barW * 0.5, y, barW * hpRatio, barH);

    // Phase 2 threshold tick at 55%
    ctx.fillStyle = '#fff9db';
    ctx.fillRect(x - barW * 0.5 + barW * 0.55, y - 1, 2, barH + 2);
    ctx.restore();
  }

  /**
   * Draws clickable crimson-gold edge indicators pointing toward any living enemy unit
   * currently outside the visible viewport (especially crucial on portrait mobile screens!).
   */
  private drawOffscreenEnemyIndicators(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    vw: number,
    vh: number,
  ): void {
    const active = engine.getActiveUnit();
    if (!active || !active.alive) return;

    const enemies = engine.state.units.filter((u) => u.alive && u.team !== active.team);
    if (enemies.length === 0) return;

    const marginX = 22;
    const minY = Math.max(82, vh * 0.14);
    const maxY = Math.max(minY + 60, vh - 210);
    const pillH = 38;

    const leftStack: Array<{ u: UnitState; sy: number; distM: number }> = [];
    const rightStack: Array<{ u: UnitState; sy: number; distM: number }> = [];

    for (const enemy of enemies) {
      const sp = this.camera.worldToScreen(enemy.x, enemy.y - (enemy.isBoss ? 52 : 34), vw, vh);
      if (sp.x >= marginX && sp.x <= vw - marginX && sp.y >= 40 && sp.y <= vh - 90) {
        continue; // Already visible on screen!
      }
      const distM = Math.max(1, Math.round(Math.hypot(enemy.x - active.x, enemy.y - active.y) / 10));
      const clampedY = Math.max(minY, Math.min(maxY, sp.y));
      if (sp.x < vw * 0.5) {
        leftStack.push({ u: enemy, sy: clampedY, distM });
      } else {
        rightStack.push({ u: enemy, sy: clampedY, distM });
      }
    }

    const drawSideStack = (
      items: Array<{ u: UnitState; sy: number; distM: number }>,
      side: 'left' | 'right',
    ) => {
      items.sort((a, b) => a.sy - b.sy);
      let lastBottom = minY - 8;
      const pulse = Math.sin(this.timeSec * 5.2);

      for (const item of items) {
        const py = Math.max(lastBottom + 6, Math.min(maxY - pillH, item.sy - pillH * 0.5));
        lastBottom = py + pillH;

        const shortName =
          item.u.name.length > 12 ? `${item.u.name.slice(0, 11)}…` : item.u.name;
        const label = side === 'left' ? `◀ ${shortName}` : `${shortName} ▶`;
        const sub = `${item.distM}m • VIEW`;

        ctx.save();
        ctx.font = '800 11px "Cinzel", Georgia, serif';
        const textW = Math.max(ctx.measureText(label).width, 64);
        const pillW = Math.min(132, Math.max(92, textW + 22));
        const nudge = (side === 'right' ? 1 : -1) * (pulse * 2.5);
        const px = side === 'left' ? 10 + nudge : vw - pillW - 10 + nudge;

        this.offscreenEnemyBadges.push({
          unitId: item.u.id,
          x: Math.max(0, px - 6),
          y: py - 4,
          w: pillW + 12,
          h: pillH + 8,
        });

        // Royal Crimson & Gold glassmorphic pill
        const bgGrad = ctx.createLinearGradient(px, py, px, py + pillH);
        bgGrad.addColorStop(0, 'rgba(122, 24, 30, 0.94)');
        bgGrad.addColorStop(1, 'rgba(64, 14, 22, 0.95)');
        ctx.fillStyle = bgGrad;
        ctx.strokeStyle = `rgba(251, 211, 108, ${(0.78 + pulse * 0.18).toFixed(2)})`;
        ctx.lineWidth = 1.9;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.roundRect(px, py, pillW, pillH, 10);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Enemy Name + Directional Arrow
        ctx.fillStyle = '#fff3c9';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + pillW * 0.5, py + 12);

        // Distance + Tap to scout hint
        ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#fecaca';
        ctx.fillText(sub, px + pillW * 0.5, py + 23.5);

        // Micro HP bar along bottom inside pill
        const hpRatio = Math.max(0, Math.min(1, item.u.hp / Math.max(1, item.u.maxHp)));
        const barX = px + 10;
        const barW = pillW - 20;
        const barY = py + pillH - 6.5;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(barX, barY, barW, 3.5);
        ctx.fillStyle = item.u.isBoss ? '#f59e0b' : '#f87171';
        ctx.fillRect(barX, barY, barW * hpRatio, 3.5);

        ctx.restore();
      }
    };

    drawSideStack(leftStack, 'left');
    drawSideStack(rightStack, 'right');
  }

  /**
   * Renders the dramatic Two-Act Final Execution Kill-Cam staging overlay:
   * sliding cinematic letterbox bars, radial focus spotlight, and gilded execution banner!
   */
  private drawFinisherOverlay(
    ctx: CanvasRenderingContext2D,
    vw: number,
    vh: number,
  ): void {
    const f = this.finisher;
    if (!f || !f.active) return;

    const el = f.elapsed;
    const enterT = easeOutCubic(Math.min(1, el / 0.28));
    const exitT = el > f.totalDuration - 0.3 ? Math.max(0, (f.totalDuration - el) / 0.3) : 1;
    const alpha = Math.max(0, Math.min(1, enterT * exitT));

    ctx.save();

    // 1. Subtle radial spotlight vignette (Principle #3: Staging — keeps focus tightly on target!)
    const vigGrad = ctx.createRadialGradient(
      vw * 0.5,
      vh * 0.48,
      Math.min(vw, vh) * 0.22,
      vw * 0.5,
      vh * 0.5,
      Math.max(vw, vh) * 0.72,
    );
    vigGrad.addColorStop(0, 'rgba(6, 12, 24, 0)');
    vigGrad.addColorStop(1, `rgba(6, 12, 24, ${(0.52 * alpha).toFixed(3)})`);
    ctx.fillStyle = vigGrad;
    ctx.fillRect(0, 0, vw, vh);

    // 2. Smoothly sliding top & bottom cinema letterbox bars
    const maxBarH = Math.max(24, Math.min(44, Math.round(vh * 0.068)));
    const barH = maxBarH * alpha;
    ctx.fillStyle = '#050b16';
    ctx.fillRect(0, 0, vw, barH);
    ctx.fillRect(0, vh - barH, vw, barH);

    // Gold hairline trim along letterbox inner edges
    ctx.fillStyle = `rgba(245, 203, 105, ${(0.65 * alpha).toFixed(3)})`;
    ctx.fillRect(0, barH - 1.5, vw, 1.5);
    ctx.fillRect(0, vh - barH, vw, 1.5);

    // 3. Initial bright golden impact flash pulse (0.00s - 0.22s)
    if (el < 0.22) {
      const flash = (1 - el / 0.22) * 0.32;
      ctx.fillStyle = `rgba(255, 246, 200, ${flash.toFixed(3)})`;
      ctx.fillRect(0, 0, vw, vh);
    }

    // 4. Heraldic Execution / Victory Banner bursting in with Principle #10 easeOutBack overshoot!
    const bannerDelay = 0.08;
    if (el >= bannerDelay) {
      const bProgress = Math.min(1, (el - bannerDelay) / 0.34);
      const popScale = easeOutBack(bProgress, 1.85);
      const isAct2 = el >= 1.65;
      const isSmall = vw < 520;

      const headline = isAct2
        ? f.winnerTeam === 'draw'
          ? 'ROYAL DRAW!'
          : f.winnerTeam === this.localPlayerTeam
            ? 'ROYAL VICTORY!'
            : 'DEFEAT!'
        : f.isBoss
          ? 'BOSS SLAIN!'
          : f.koReason === 'lava'
            ? 'MAGMA EXECUTION!'
            : f.koReason === 'water' || f.koReason === 'pitfall'
              ? 'PITFALL EXECUTION!'
              : 'FINAL EXECUTION!';

      const subtitle = isAct2
        ? `${f.killerName} conquered the arena`
        : `${f.killerName} eliminated ${f.victimName}`;

      const bannerY = barH + (isSmall ? 46 : 54);
      const titleSize = isSmall ? 18 : 26;
      const subSize = isSmall ? 11 : 13;

      ctx.save();
      ctx.translate(vw * 0.5, bannerY);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = Math.min(1, exitT);

      ctx.font = `900 ${titleSize}px "Cinzel", Georgia, serif`;
      const tw = ctx.measureText(headline).width;
      const boxW = Math.min(vw - 24, Math.max(isSmall ? 240 : 320, tw + 56));
      const boxH = isSmall ? 56 : 66;

      // Dark royal crimson / sapphire plaque with forged gold border
      const plaqueGrad = ctx.createLinearGradient(0, -boxH * 0.5, 0, boxH * 0.5);
      if (isAct2) {
        plaqueGrad.addColorStop(0, 'rgba(18, 52, 98, 0.94)');
        plaqueGrad.addColorStop(1, 'rgba(8, 24, 52, 0.96)');
      } else {
        plaqueGrad.addColorStop(0, 'rgba(128, 22, 28, 0.95)');
        plaqueGrad.addColorStop(1, 'rgba(52, 10, 18, 0.96)');
      }
      ctx.fillStyle = plaqueGrad;
      ctx.strokeStyle = '#f6cb69';
      ctx.lineWidth = 2.4;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Headline text with embossed shadow
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(12, 16, 28, 0.85)';
      ctx.fillText(headline, 0, -6 + 2);
      ctx.fillStyle = isAct2 ? '#ffe588' : '#fff3c4';
      ctx.fillText(headline, 0, -6);

      // Subtitle
      ctx.font = `700 ${subSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = isAct2 ? '#bae6fd' : '#fecaca';
      ctx.fillText(subtitle, 0, 16);

      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Storefront-capture post-processing pass translating art-direction lighting deltas
   * (warm sunlit rim glow, diagonal atmospheric god-rays, and soft peripheral vignette)
   * directly inside the live Canvas 2D renderer without fabricating gameplay elements.
   */
  private drawCapturePostGrade(
    ctx: CanvasRenderingContext2D,
    vw: number,
    vh: number,
    grade: CapturePostGrade,
  ): void {
    ctx.save();

    // Restrained upper-left warm key light (soft-light preserves rich shadow blacks without milky haze!)
    const sunAlpha = grade.sunRayAlpha ?? 0.1;
    if (sunAlpha > 0.001) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      const rayGrad = ctx.createLinearGradient(vw * 0.08, 0, vw * 0.72, vh * 0.82);
      rayGrad.addColorStop(0, `rgba(255, 228, 158, ${Math.min(0.42, sunAlpha * 1.6).toFixed(3)})`);
      rayGrad.addColorStop(0.5, `rgba(240, 184, 64, ${(sunAlpha * 0.65).toFixed(3)})`);
      rayGrad.addColorStop(1, 'rgba(10, 24, 52, 0.18)');
      ctx.fillStyle = rayGrad;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // Subtle focal rim warmth (tightly localized, never clipping highlights)
    const rimAlpha = grade.warmRimAlpha ?? 0.12;
    if (rimAlpha > 0.001) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      const rx = vw * (grade.rimXRatio ?? 0.52);
      const ry = vh * (grade.rimYRatio ?? 0.42);
      const rad = Math.max(vw, vh) * 0.45;
      const rimGrad = ctx.createRadialGradient(rx, ry, rad * 0.04, rx, ry, rad);
      rimGrad.addColorStop(0, `rgba(255, 224, 140, ${Math.min(0.45, rimAlpha * 1.4).toFixed(3)})`);
      rimGrad.addColorStop(0.55, `rgba(255, 138, 48, ${(rimAlpha * 0.4).toFixed(3)})`);
      rimGrad.addColorStop(1, 'rgba(8, 19, 40, 0)');
      ctx.fillStyle = rimGrad;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }

    // Restrained projectile ember halo (strictly amber/gold, zero whiteout)
    const bloomAlpha = grade.bloomAlpha ?? 0.08;
    if (bloomAlpha > 0.001 && this.engine && this.engine.state.projectiles.length > 0) {
      const lead = this.engine.state.projectiles[0]!;
      const sp = this.camera.worldToScreen(lead.x, lead.y, vw, vh);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const bGrad = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 84);
      bGrad.addColorStop(0, `rgba(255, 212, 118, ${Math.min(0.38, bloomAlpha * 1.4).toFixed(3)})`);
      bGrad.addColorStop(0.5, `rgba(255, 122, 47, ${(bloomAlpha * 0.65).toFixed(3)})`);
      bGrad.addColorStop(1, 'rgba(255, 110, 20, 0)');
      ctx.fillStyle = bGrad;
      ctx.fillRect(sp.x - 84, sp.y - 84, 168, 168);
      ctx.restore();
    }

    // Crisp dark royal vignette framing peripheral edges for focal value hierarchy
    const vigAlpha = grade.vignetteAlpha ?? 0.34;
    if (vigAlpha > 0.001) {
      const vigGrad = ctx.createRadialGradient(
        vw * 0.5,
        vh * 0.48,
        Math.min(vw, vh) * 0.36,
        vw * 0.5,
        vh * 0.5,
        Math.max(vw, vh) * 0.74,
      );
      vigGrad.addColorStop(0, 'rgba(6, 15, 34, 0)');
      vigGrad.addColorStop(0.7, `rgba(6, 15, 34, ${(vigAlpha * 0.32).toFixed(3)})`);
      vigGrad.addColorStop(1, `rgba(5, 12, 26, ${vigAlpha.toFixed(3)})`);
      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, vw, vh);
    }

    ctx.restore();
  }
}
