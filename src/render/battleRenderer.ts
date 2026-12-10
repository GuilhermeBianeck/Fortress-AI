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
  easeOutBack,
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

export interface RendererMetrics {
  framesRendered: number;
  avgFrameMs: number;
  fps: number;
  dirtyRectUpdates: number;
  activeParticles: number;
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
  private extendedAimSight = false;
  private timeSec = 0;
  private cloudScrollPx = 0;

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

  attachEngine(engine: GameEngine): void {
    this.detachEngine();
    this.engine = engine;
    this.rigs.clear();
    this.vfx.clear();
    this.activeEmotes = [];
    this.aimPreview = null;
    this.bossHitFlashSec = 0;
    this.unitHitFlashSec.clear();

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
      }),
    );

    this.unsubscribers.push(
      bus.on('UNIT_FELL', (ev) => {
        if (ev.ko) {
          const txt =
            ev.reason === 'lava'
              ? 'MAGMA KO!'
              : ev.reason === 'water'
                ? 'SPLASH KO!'
                : 'PITFALL KO!';
          this.vfx.spawnFloatingText(ev.x, Math.min(ev.y, WORLD_HEIGHT - 80), txt, '#f43f5e', 1.5);
          this.camera.addTrauma(0.55);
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
      }),
    );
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

    // Drift clouds gently with battlefield wind
    this.cloudScrollPx = (this.cloudScrollPx + (10 + engine.state.wind * 4.2) * dt) % 2400;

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
          dt,
          engine.state.wind,
          isActive ? effectiveChargeRatio : 0,
          isActive,
        );
        if (dust && u.alive && u.grounded) {
          this.vfx.spawnDustStep(u.x, u.y);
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
      this.vfx.updateAmbientWeather(dt, mapCfg.ambientKind, engine.state.wind, {
        x: 0,
        y: 0,
        width: WORLD_WIDTH,
        height: WORLD_HEIGHT,
      });
      this.vfx.update(dt, engine.state.wind, (x, y) => engine.terrain.isSolid(x, y));

      // Decay boss flash, monster hit flashes & emote bubbles
      if (this.bossHitFlashSec > 0) {
        this.bossHitFlashSec = Math.max(0, this.bossHitFlashSec - dt);
      }
      for (const [uid, rem] of this.unitHitFlashSec) {
        const next = rem - dt;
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

    // Apply dynamic world camera transform
    ctx.save();
    this.camera.applyTransform(ctx, viewportWidth, viewportHeight);

    // 1. Destructible painted terrain offscreen canvas
    ctx.drawImage(this.terrainRenderer.canvas, 0, 0);

    // 2. Animated Water / Lava hazard sea & Sudden Death rising wave
    this.drawHazardWater(ctx, engine);

    // 3. Active unit slope-rotated angle envelope + exact ballistic trajectory preview
    const activeUnit = engine.getActiveUnit();
    if (activeUnit && activeUnit.alive && !activeUnit.isBoss && engine.state.phase === 'aiming') {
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
      if (u.isBoss) {
        drawBossRig(ctx, u, imgMap, this.timeSec, {
          hitFlashSec: this.bossHitFlashSec,
          drawTelegraph: true,
        });
        if (u.alive) this.drawBossOverheadBar(ctx, u);
      } else if (u.isMinion) {
        drawBossMinion(ctx, u, imgMap, this.timeSec);
        if (u.alive) this.drawUnitNameplate(ctx, u, u.id === engine.state.activeUnitId);
      } else if (u.monsterId) {
        const rig = this.rigs.getOrCreate(u);
        const isActive = u.id === engine.state.activeUnitId && engine.state.phase === 'aiming';
        const rx = rig.state.initialized ? rig.state.visualX : u.x;
        const ry = rig.state.initialized ? rig.state.visualY : u.y;
        this.drawMonsterUnit(ctx, u, rig.state, rx, ry, isActive, isActive ? effectiveChargeRatio : 0);
        if (u.alive) {
          const scale = u.monsterScale ?? 1;
          const extraLift = Math.round((scale - 1) * 44) + 12;
          this.drawUnitNameplate(ctx, u, isActive, rx, ry - extraLift);
        }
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
        if (u.alive) {
          this.drawUnitNameplate(
            ctx,
            u,
            isActive,
            rig.state.initialized ? rig.state.visualX : u.x,
            rig.state.initialized ? rig.state.visualY : u.y,
          );
        }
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

    // 6. Pooled 5-stage VFX (particles, shockwaves, bouncing debris, floating texts)
    this.vfx.render(ctx);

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

    // 8. Dramatic 0.52s "POW!" Ultimate Cut-In screen overlay
    this.vfx.renderUltimateOverlay(ctx, viewportWidth, viewportHeight);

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
      // Draw the exact opening arc (extended to 38 steps when Ranger's Wind Sight / Sovereign Aura PvE perk is active!)
      const maxDots = Math.min(sim.points.length, this.extendedAimSight ? 38 : 22);
      for (let i = 1; i < maxDots; i++) {
        const pt = sim.points[i]!;
        const t = i / maxDots;
        const alpha = (1 - t * 0.78) * 0.95;
        const dotR = Math.max(2.2, 4.6 * (1 - t * 0.45));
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
      const text = preview.cancelled
        ? 'CANCEL'
        : `${Math.round(preview.angleDeg)}° • ${Math.round(preview.power)} PWR`;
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
  ): void {
    if (!unit.alive || !unit.monsterId) return;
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
}
