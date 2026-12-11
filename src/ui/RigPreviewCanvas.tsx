import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Sparkles, Wind } from 'lucide-react';
import { CharacterRig, drawCharacterRig, getWeaponMuzzlePosition } from '@animation/rig';
import { getAudioEngine } from '@audio/index';
import { getWeaponConfig } from '@core/index';
import type { LoadedAssets } from '@render/assetLoader';
import { battleArt } from '@sprites/battleArt';
import { TERRAIN_MAT } from '@shared/constants';
import type { CosmeticLoadout, ElementType, UnitState, WeaponId } from '@shared/types';
import { VfxEngine } from '@vfx/vfxEngine';

export interface RigPreviewCanvasProps {
  cosmetics: CosmeticLoadout;
  weaponId?: WeaponId;
  assets: LoadedAssets | null;
  width?: number;
  height?: number;
  showTestFireButton?: boolean;
  onTestFire?: () => void;
}

interface PreviewProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  ageSec: number;
  flightDurationSec: number;
  weaponId: WeaponId;
  element: ElementType;
  trailId: string;
  explosionId: string;
  trailColor: string;
  weaponColor: string;
  trailAccumSec: number;
}

interface TargetDummyState {
  x: number;
  y: number;
  angle: number;
  angularVel: number;
  hitFlashSec: number;
  hits: number;
}

const SCENE_W = 360;
const SCENE_H = 220;
const GROUND_Y = 170;
const UNIT_X = 76;
const DUMMY_X = 282;
const DUMMY_HIT_Y = 136;

const TRAIL_DISPLAY_NAMES: Record<string, string> = {
  trail_standard: 'Classic Powder Smoke',
  trail_torch_embers: 'Siege Torch Embers',
  trail_plasma_arc: 'Archmage Rune Stream',
  trail_frost_petals: 'Frostpeak Snowfall',
  trail_solar_flare: 'Solar Flare Comet',
  trail_valkyrie_feathers: 'Valkyrie Feathers',
  trail_aurora_prism: 'Aurora Starlight',
  trail_dragonfire_comet: 'Dragonfire Starlight',
  trail_christmas_sleigh: 'Sleigh-Bell Stardust',
};

const EXPLOSION_DISPLAY_NAMES: Record<string, string> = {
  exp_standard: 'Siege Powder Blast',
  exp_cyber_nova: 'Arcane Sigil Nova',
  exp_frost_shatter: 'Glacial Shatter',
  exp_emerald_alchemy: 'Emerald Greek-Fire',
  exp_valkyrie_smite: 'Valkyrie Smite',
  exp_supernova_gold: 'Imperial Supernova',
  exp_dragon_supernova: 'Dragon Sovereign Nova',
  exp_christmas_starburst: 'Star of Winter Nova',
};

const BANNER_STYLES: Record<string, { label: string; bg: string; border: string; text: string }> = {
  banner_standard: {
    label: 'FORTRESS KO',
    bg: 'rgba(16, 45, 80, 0.92)',
    border: '#e5ba60',
    text: '#fff4ce',
  },
  banner_archer: {
    label: 'SHERWOOD BULLSEYE',
    bg: 'rgba(12, 68, 36, 0.94)',
    border: '#4ade80',
    text: '#dcfce7',
  },
  banner_shieldmaiden: {
    label: 'VALKYRIE SHIELD WALL',
    bg: 'rgba(14, 52, 108, 0.94)',
    border: '#7dd3fc',
    text: '#e0f2fe',
  },
  banner_inferno: {
    label: 'INFERNO ACE',
    bg: 'rgba(124, 34, 18, 0.94)',
    border: '#fbbf24',
    text: '#fef08a',
  },
  banner_archmage: {
    label: 'STARWEAVER ARCANE',
    bg: 'rgba(46, 26, 102, 0.94)',
    border: '#c084fc',
    text: '#f5d0fe',
  },
  banner_celestial: {
    label: 'CELESTIAL SOVEREIGN',
    bg: 'rgba(67, 22, 102, 0.94)',
    border: '#facc15',
    text: '#fff5b5',
  },
  banner_yuletide_king: {
    label: 'YULETIDE SOVEREIGN',
    bg: 'rgba(136, 19, 34, 0.95)',
    border: '#fde047',
    text: '#fff7d1',
  },
};

function createPreviewUnit(weaponId: WeaponId, cosmetics: CosmeticLoadout): UnitState {
  return {
    id: 'preview_rig_unit',
    name: 'Royal Sovereign',
    team: 'alpha',
    isAI: false,
    isBoss: false,
    isMinion: false,
    x: UNIT_X,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing: 1,
    slopeAngleRad: 0,
    grounded: true,
    airborneTime: 0,
    fallStartY: GROUND_Y,
    hp: 1000,
    maxHp: 1000,
    shieldHp: 0,
    ap: 100,
    maxAp: 100,
    rage: 0,
    maxRage: 100,
    turnDelay: 0,
    alive: true,
    weaponId,
    aimAngleDeg: 34,
    lastPower: 80,
    lastAngleDeg: 34,
    activeModifiers: [],
    powerBoostActive: false,
    diggingChargeActive: false,
    ultimateArmed: false,
    teleportArmed: false,
    itemUses: {
      paper_plane: 0,
      shield: 0,
      heal: 0,
      wind_reversal: 0,
      digging_charge: 0,
      power_boost: 0,
    },
    statuses: [],
    cosmetics: {
      ...cosmetics,
      emoteIds: [...cosmetics.emoteIds],
    },
  };
}

function isPreviewSolidTerrain(x: number, y: number): boolean {
  if (y < GROUND_Y) return false;
  const onLeftIsland = x >= 12 && x <= 146 && y <= GROUND_Y + 48;
  const onRightIsland = x >= 210 && x <= 348 && y <= GROUND_Y + 48;
  return onLeftIsland || onRightIsland;
}

function drawRoyalGroundPlatform(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const earthImg = battleArt.get('earth');
  const grassImg = battleArt.get('grass');

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 8, y);
  ctx.lineTo(x + w - 8, y);
  ctx.quadraticCurveTo(x + w, y, x + w - 2, y + 10);
  ctx.lineTo(x + w - 12, y + h - 6);
  ctx.quadraticCurveTo(x + w * 0.5, y + h + 6, x + 12, y + h - 6);
  ctx.lineTo(x + 2, y + 10);
  ctx.quadraticCurveTo(x, y, x + 8, y);
  ctx.closePath();

  ctx.save();
  ctx.clip();
  if (earthImg) {
    ctx.drawImage(earthImg, x, y, w, h + 10);
  } else {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, '#8d5b34');
    grad.addColorStop(1, '#4c2f1b');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h + 10);
  }
  ctx.restore();

  ctx.strokeStyle = '#3b2413';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Painted grass turf cap
  if (grassImg) {
    ctx.drawImage(grassImg, x - 2, y - 6, w + 4, 20);
  } else {
    ctx.fillStyle = '#57a832';
    ctx.fillRect(x + 4, y - 2, w - 8, 8);
  }

  ctx.restore();
}

function drawTargetDummy(ctx: CanvasRenderingContext2D, dummy: TargetDummyState): void {
  ctx.save();
  ctx.translate(dummy.x, dummy.y);

  ctx.fillStyle = 'rgba(20, 28, 18, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(dummy.angle);

  ctx.fillStyle = '#5c4028';
  ctx.strokeStyle = '#24170c';
  ctx.lineWidth = 1.6;
  ctx.fillRect(-10, -5, 20, 5);
  ctx.strokeRect(-10, -5, 20, 5);

  ctx.fillStyle = '#8b572a';
  ctx.fillRect(-3.5, -36, 7, 31);
  ctx.strokeRect(-3.5, -36, 7, 31);

  ctx.fillStyle = '#75461f';
  ctx.fillRect(-15, -29, 30, 5);
  ctx.strokeRect(-15, -29, 30, 5);

  const cy = -29;
  ctx.beginPath();
  ctx.arc(0, cy, 13, 0, Math.PI * 2);
  ctx.fillStyle = '#fff9e6';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#3e2715';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, cy, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = '#d93829';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, cy, 5.8, 0, Math.PI * 2);
  ctx.fillStyle = '#fff9e6';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, cy, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = '#e5a922';
  ctx.fill();

  // Iron knight helm atop archery target
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(0, -44, 8, Math.PI, 0);
  ctx.lineTo(10, -43);
  ctx.lineTo(-10, -43);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (dummy.hitFlashSec > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.85, (dummy.hitFlashSec / 0.12) * 0.85);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export const RigPreviewCanvas: React.FC<RigPreviewCanvasProps> = ({
  cosmetics,
  weaponId = 'mortar',
  assets,
  width = 360,
  height = 220,
  showTestFireButton = true,
  onTestFire,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigRef = useRef<CharacterRig>(new CharacterRig(UNIT_X, GROUND_Y));
  const vfxRef = useRef<VfxEngine>(
    new VfxEngine({
      particlePoolSize: 320,
      shockwavePoolSize: 16,
      floatingTextPoolSize: 16,
      ambientParticleCount: 16,
    }),
  );
  const projectilesRef = useRef<PreviewProjectile[]>([]);
  const dummyRef = useRef<TargetDummyState>({
    x: DUMMY_X,
    y: GROUND_Y,
    angle: 0,
    angularVel: 0,
    hitFlashSec: 0,
    hits: 0,
  });
  const shakeSecRef = useRef(0);
  const bannerTimerSecRef = useRef(0);

  const cosmeticsRef = useRef<CosmeticLoadout>(cosmetics);
  const weaponIdRef = useRef<WeaponId>(weaponId);
  const assetsRef = useRef<LoadedAssets | null>(assets);

  const [isFiring, setIsFiring] = useState(false);

  useEffect(() => {
    cosmeticsRef.current = cosmetics;
  }, [cosmetics]);

  useEffect(() => {
    weaponIdRef.current = weaponId;
  }, [weaponId]);

  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);

  const handleTestFire = useCallback(() => {
    const activeWeaponId = weaponIdRef.current;
    const activeCosmetics = cosmeticsRef.current;
    const weapon = getWeaponConfig(activeWeaponId);
    const rig = rigRef.current;
    const vfx = vfxRef.current;

    rig.triggerFire(80, false);

    try {
      const audio = getAudioEngine();
      void audio.unlock();
      audio.soundBank.playCannonFire(activeWeaponId, false);
    } catch {
      // Safe fallback
    }

    const previewUnit = createPreviewUnit(activeWeaponId, activeCosmetics);
    const muzzle = getWeaponMuzzlePosition(previewUnit, rig.state);

    const flightDurationSec = 0.5;
    const gravity = 640;
    const vx = (DUMMY_X - muzzle.x) / flightDurationSec;
    const vy =
      (DUMMY_HIT_Y - muzzle.y - 0.5 * gravity * flightDurationSec * flightDurationSec) /
      flightDurationSec;
    const launchAngleRad = Math.atan2(vy, vx);

    vfx.spawnMuzzleFlash(muzzle.x, muzzle.y, launchAngleRad, weapon.color, false);
    vfx.spawnShellCasing(UNIT_X, GROUND_Y - 26, 1);

    projectilesRef.current.push({
      x: muzzle.x,
      y: muzzle.y,
      vx,
      vy,
      gravity,
      ageSec: 0,
      flightDurationSec,
      weaponId: activeWeaponId,
      element: weapon.element,
      trailId: activeCosmetics.trailId,
      explosionId: activeCosmetics.explosionId,
      trailColor: weapon.trailColor,
      weaponColor: weapon.color,
      trailAccumSec: 0,
    });

    setIsFiring(true);
    onTestFire?.();
  }, [onTestFire]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedSec = 0;
    let disposed = false;

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));

    const scaleX = (width * dpr) / SCENE_W;
    const scaleY = (height * dpr) / SCENE_H;

    const renderFrame = (now: number): void => {
      if (disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsedSec += dt;

      const currentCosmetics = cosmeticsRef.current;
      const currentWeaponId = weaponIdRef.current;
      const currentAssets = assetsRef.current;
      const imageMap = currentAssets?.images ?? {};
      const rig = rigRef.current;
      const vfx = vfxRef.current;
      const dummy = dummyRef.current;

      const wind = 3.2 + Math.sin(elapsedSec * 0.95) * 2.1;
      const unit = createPreviewUnit(currentWeaponId, currentCosmetics);
      unit.aimAngleDeg = 34 + Math.sin(elapsedSec * 1.4) * 3.2;

      rig.update(unit, dt, wind, 0, true);

      const activeProjectiles = projectilesRef.current;
      let anyInFlight = false;
      for (let i = activeProjectiles.length - 1; i >= 0; i--) {
        const p = activeProjectiles[i]!;
        const prevX = p.x;
        const prevY = p.y;
        p.ageSec += dt;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        p.trailAccumSec += dt;
        if (p.trailAccumSec >= 0.014) {
          p.trailAccumSec = 0;
          const midX = (prevX + p.x) * 0.5;
          const midY = (prevY + p.y) * 0.5;
          vfx.spawnTrailParticle(midX, midY, p.vx, p.vy, p.trailId, p.trailColor);
          vfx.spawnTrailParticle(p.x, p.y, p.vx, p.vy, p.trailId, p.trailColor);
        }

        const hitDummy =
          p.ageSec >= p.flightDurationSec ||
          (p.x >= DUMMY_X - 10 && Math.abs(p.y - DUMMY_HIT_Y) < 22);

        if (hitDummy) {
          const impactX = DUMMY_X;
          const impactY = DUMMY_HIT_Y;
          vfx.spawnExplosion(impactX, impactY, 44, p.element, p.explosionId, false);
          vfx.spawnFloatingText(impactX, impactY - 26, 'DIRECT HIT!', '#fde047', 0.85);

          try {
            const audio = getAudioEngine();
            audio.soundBank.playImpact(TERRAIN_MAT.SOIL, 44, p.element);
          } catch {
            // Safe audio no-op
          }

          dummy.angularVel += 7.4;
          dummy.hitFlashSec = 0.12;
          dummy.hits += 1;
          shakeSecRef.current = 0.22;
          bannerTimerSecRef.current = 1.35;
          activeProjectiles.splice(i, 1);
        } else {
          anyInFlight = true;
        }
      }

      if (!anyInFlight && activeProjectiles.length === 0) {
        setIsFiring((prev) => (prev ? false : prev));
      }

      const springK = 140;
      const damping = 9.5;
      const accel = -springK * dummy.angle - damping * dummy.angularVel;
      dummy.angularVel += accel * dt;
      dummy.angle = Math.max(-0.52, Math.min(0.52, dummy.angle + dummy.angularVel * dt));
      if (dummy.hitFlashSec > 0) dummy.hitFlashSec = Math.max(0, dummy.hitFlashSec - dt);
      if (shakeSecRef.current > 0) shakeSecRef.current = Math.max(0, shakeSecRef.current - dt);
      if (bannerTimerSecRef.current > 0) {
        bannerTimerSecRef.current = Math.max(0, bannerTimerSecRef.current - dt);
      }

      vfx.updateAmbientWeather(dt, 'leaves', wind, {
        x: 0,
        y: 0,
        width: SCENE_W,
        height: SCENE_H,
      });
      vfx.update(dt, wind, isPreviewSolidTerrain);

      // ==== RENDER ROYAL COURTYARD PREVIEW STAGE ====
      ctx.save();
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      if (shakeSecRef.current > 0) {
        const intensity = (shakeSecRef.current / 0.22) * 3.8;
        ctx.translate(
          Math.sin(elapsedSec * 92) * intensity,
          Math.cos(elapsedSec * 77) * intensity,
        );
      }

      // 1. Hand-painted sunlit battle-v5 sky, clouds & alpine royal valley!
      const paintedSky = battleArt.get('sky');
      const paintedValley = battleArt.get('valley');
      const paintedCloud = battleArt.get('cloud');

      if (paintedSky) {
        ctx.drawImage(paintedSky, -10, -10, SCENE_W + 20, SCENE_H + 20);
      } else {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, SCENE_H);
        skyGrad.addColorStop(0, '#58a8df');
        skyGrad.addColorStop(1, '#cbe7f8');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(-10, -10, SCENE_W + 20, SCENE_H + 20);
      }

      if (paintedCloud) {
        const cx = ((elapsedSec * 14) % (SCENE_W + 180)) - 140;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.drawImage(paintedCloud, cx, 8, 150, 42);
        ctx.restore();
      }

      if (paintedValley) {
        ctx.drawImage(paintedValley, -10, 6, SCENE_W + 20, SCENE_H);
      }

      // Dashed golden ballistic preview guide arc
      ctx.save();
      ctx.strokeStyle = 'rgba(16, 42, 74, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(UNIT_X + 20, GROUND_Y - 30);
      ctx.quadraticCurveTo((UNIT_X + DUMMY_X) * 0.5, 42, DUMMY_X, DUMMY_HIT_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Painted royal earth & flowered grass pedestals
      drawRoyalGroundPlatform(ctx, 12, GROUND_Y, 134, 46);
      drawRoyalGroundPlatform(ctx, 210, GROUND_Y, 138, 46);

      // 3. Target dummy
      drawTargetDummy(ctx, dummy);

      // 4. Walking Painted Living King Holding Guns
      drawCharacterRig(ctx, unit, rig.state, imageMap, elapsedSec, wind, 0, true);

      // 5. In-flight test projectiles
      for (const p of activeProjectiles) {
        const projSprite = imageMap[`proj_${p.weaponId}`] ?? imageMap['proj_mortar'];
        const rot = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(rot);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(0, 0, 1, 0, 0, 13);
        aura.addColorStop(0, '#ffffff');
        aura.addColorStop(0.45, p.trailColor);
        aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (projSprite) {
          ctx.drawImage(projSprite, -11, -11, 22, 22);
        } else {
          ctx.fillStyle = p.weaponColor;
          ctx.beginPath();
          ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. 5-Stage VFX
      vfx.render(ctx);

      // 7. Live Kill Banner preview callout
      if (bannerTimerSecRef.current > 0) {
        const style =
          BANNER_STYLES[currentCosmetics.killBannerId] ?? BANNER_STYLES['banner_standard']!;
        const alpha = Math.min(1, bannerTimerSecRef.current * 2.5);
        ctx.save();
        ctx.globalAlpha = alpha;
        const bw = 138;
        const bh = 21;
        const bx = SCENE_W - bw - 10;
        const by = 36;
        ctx.fillStyle = style.bg;
        ctx.strokeStyle = style.border;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = style.text;
        ctx.font = '800 9.5px "Cinzel", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(style.label, bx + bw * 0.5, by + bh * 0.5 + 0.5);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [width, height]);

  const activeWeapon = getWeaponConfig(weaponId);
  const trailLabel = TRAIL_DISPLAY_NAMES[cosmetics.trailId] ?? cosmetics.trailId;
  const explosionLabel = EXPLOSION_DISPLAY_NAMES[cosmetics.explosionId] ?? cosmetics.explosionId;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative overflow-hidden rounded-xl border-2 border-[#e6b348] bg-[#0a1d3a] shadow-inner">
        <canvas
          ref={canvasRef}
          data-testid="rig-preview-canvas"
          style={{ aspectRatio: `${width} / ${height}` }}
          className="block h-auto w-full"
        />

        {/* Top Royal Brass telemetry pills (spaced cleanly across full width so zero overlap with kill banner) */}
        <div className="pointer-events-none absolute left-2 right-2 top-2 flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded border border-[#e5ba60] bg-[#102d50]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#ffe8a3]">
            <Crosshair className="h-3 w-3 shrink-0" />
            <span className="truncate">{activeWeapon.name}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[#c69a4b] bg-[#102d50]/85 px-1.5 py-0.5 text-[10px] font-bold text-[#95f2c0]">
            <Wind className="h-3 w-3 shrink-0" />
            LIVE 60 FPS
          </span>
        </div>

        {/* Bottom active VFX pills */}
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1 text-[10px]">
          <span className="inline-flex items-center gap-1 rounded border border-[#84d1fa]/60 bg-[#0d2747]/88 px-1.5 py-0.5 font-bold text-[#c7ecff]">
            <Sparkles className="h-2.5 w-2.5" />
            {trailLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-[#e5ba60]/70 bg-[#0d2747]/88 px-1.5 py-0.5 font-bold text-[#ffe59e]">
            <Flame className="h-2.5 w-2.5" />
            {explosionLabel}
          </span>
        </div>
      </div>

      {showTestFireButton && (
        <button
          type="button"
          data-testid="test-fire-preview-btn"
          onClick={handleTestFire}
          className="royal-btn-crimson w-full text-sm uppercase"
        >
          <Flame
            className={`h-4 w-4 text-[#ffe082] transition-transform ${isFiring ? 'scale-125' : ''}`}
          />
          <span>Test Fire Preview</span>
        </button>
      )}
    </div>
  );
};
