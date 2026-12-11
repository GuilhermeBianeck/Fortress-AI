// Ironclad Dreadnought Boss Rig & Forge Drone Minion renderer.
// Uses boss_chassis, boss_plate_intact, boss_plate_cracked, boss_core, boss_telegraph, and boss_minion.

import type { BossArmorPlate, BossTelegraph, UnitState } from '@shared/types';
import {
  WEIGHT_TIMING_PROFILES,
  computeGroundedShadow,
  volumePreservingScale,
} from './principles';
import type { AssetImageMap } from './rig';

export interface BossRigRenderOptions {
  hitFlashSec?: number;
  drawTelegraph?: boolean;
  koProgress?: number; // 0..1 while playing meltdown execution animation after boss.alive === false
}

function drawCentered(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  anchorX = 0.5,
  anchorY = 0.5
): void {
  if (!img) return;
  ctx.drawImage(img, x - w * anchorX, y - h * anchorY, w, h);
}

/**
 * Draws a pulsing danger telegraph reticle on the battlefield for upcoming boss abilities.
 */
export function drawBossTelegraph(
  ctx: CanvasRenderingContext2D,
  telegraph: BossTelegraph,
  assets: AssetImageMap,
  timeSec: number
): void {
  const pulse = 0.88 + Math.sin(timeSec * 8.5) * 0.12;
  const diameter = Math.max(48, telegraph.radius * 2) * pulse;

  ctx.save();
  ctx.translate(telegraph.targetX, telegraph.targetY);

  // Outer warning ring pulse
  ctx.save();
  ctx.globalAlpha = 0.72 + Math.sin(timeSec * 10) * 0.22;
  ctx.rotate(timeSec * 0.85);
  drawCentered(ctx, assets['boss_telegraph'], 0, 0, diameter, diameter);
  ctx.restore();

  // Ability-specific tactical silhouette indicator
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (telegraph.kind === 'meteor_barrage') {
    const dropOffset = ((timeSec * 68) % 28) - 28;
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.9)';
    ctx.lineWidth = 2.6;
    for (let i = -1; i <= 1; i++) {
      const ax = i * 18;
      const ay = dropOffset - Math.abs(i) * 8;
      ctx.beginPath();
      ctx.moveTo(ax, ay - 20);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax - 5, ay - 6);
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + 5, ay - 6);
      ctx.stroke();
    }
  } else if (telegraph.kind === 'laser_sweep') {
    const sweepAlpha = 0.45 + Math.sin(timeSec * 14) * 0.25;
    ctx.strokeStyle = `rgba(244, 63, 94, ${sweepAlpha})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-telegraph.radius * 1.15, 0);
    ctx.lineTo(telegraph.radius * 1.15, 0);
    ctx.stroke();
  } else if (telegraph.kind === 'wind_storm') {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i++) {
      const a = timeSec * 4 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, telegraph.radius * 0.58, a, a + 1.2);
      ctx.stroke();
    }
  } else if (telegraph.kind === 'minion_summon') {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, telegraph.radius * 0.42 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Draws the Ironclad Dreadnought PvE Boss using chassis, destructible armor plates,
 * pulsing Phase 1/Phase 2 superheated core, and active danger telegraph.
 */
export function drawBossRig(
  ctx: CanvasRenderingContext2D,
  boss: UnitState,
  assets: AssetImageMap,
  timeSec: number,
  options: BossRigRenderOptions = {}
): void {
  const koProgress = options.koProgress ?? 0;
  const isDying = !boss.alive && koProgress > 0 && koProgress < 1;
  if (!boss.alive && !isDying) return;

  const { hitFlashSec = 0, drawTelegraph = true } = options;
  const isPhase2 = boss.bossPhase === 2 || isDying;
  const plates: BossArmorPlate[] = boss.armorPlates ?? [];
  const allPlatesBroken = plates.length > 0 && plates.every((p) => p.destroyed);

  // Principles #1, #8, #9, #11: Colossal 40-ton siege tank — treads LOCKED to ground (y=0), ZERO floating!
  // Hydraulic suspension breathes via volume-preserving squash/stretch + heavy hit recoil compression!
  const timing = WEIGHT_TIMING_PROFILES.colossal;
  const engineRate = isPhase2 ? timing.breathRateRad * 2.1 : timing.breathRateRad;
  const enginePulse = Math.sin(timeSec * engineRate);
  const hitRecoil = hitFlashSec > 0 ? Math.min(1, hitFlashSec / 0.07) * 0.085 : 0;
  const meltdownSquash = isDying ? Math.sin(koProgress * Math.PI * 5) * 0.08 + koProgress * 0.14 : 0;
  const chassisScale = volumePreservingScale(
    1 + enginePulse * timing.breathAmp - hitRecoil - meltdownSquash,
    0.78,
    1.12,
  );
  const phase2TremorX = isDying
    ? Math.sin(timeSec * 68) * (4.5 + koProgress * 7.5)
    : isPhase2
      ? Math.sin(timeSec * 38) * 1.4
      : 0;
  const meltdownTilt = isDying ? Math.sin(koProgress * 11) * 0.06 + koProgress * 0.16 : 0;
  const meltdownSinkY = isDying ? koProgress * koProgress * 18 : 0;

  // Draw active telegraph reticle first so boss hull stays clearly readable
  if (!isDying && drawTelegraph && boss.telegraph) {
    drawBossTelegraph(ctx, boss.telegraph, assets, timeSec);
  }

  ctx.save();
  if (isDying) {
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (koProgress - 0.62) / 0.38));
  }
  ctx.translate(boss.x + phase2TremorX, boss.y + meltdownSinkY);
  if (meltdownTilt !== 0) {
    ctx.rotate(meltdownTilt);
  }

  // Heavy grounded tread contact shadow (widens slightly during hydraulic compression!)
  const shadow = computeGroundedShadow(0, chassisScale.sx);
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 22, 0.54)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 58 * shadow.scaleX, 12 * shadow.scaleY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Phase 2 overheated volcanic danger aura
  if (isPhase2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const auraRadius = 74 + Math.sin(timeSec * 7.5) * 8;
    const grad = ctx.createRadialGradient(0, -52, 12, 0, -52, auraRadius);
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.35)');
    grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.28)');
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -52, auraRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Secondary Action (#8): Heavy furnace exhaust steam puffs rising from smokestacks!
  ctx.save();
  for (let s = 0; s < 3; s++) {
    const cycle = (timeSec * (isPhase2 ? 1.4 : 0.85) + s * 0.33) % 1;
    const sx = (s % 2 === 0 ? -34 : 34) + Math.sin(cycle * 6 + s) * 6;
    const sy = -96 - cycle * 32;
    const sr = 5 + cycle * 10;
    ctx.globalAlpha = (1 - cycle) * (isPhase2 ? 0.36 : 0.24);
    ctx.fillStyle = isPhase2 ? '#fb923c' : '#cbd5e1';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Anchor volume-preserving hydraulic squash/stretch strictly at treads (0, 0)!
  ctx.scale(chassisScale.sx, chassisScale.sy);

  // 1. Main armored chassis (treads resting solidly at y = 0)
  drawCentered(ctx, assets['boss_chassis'], 0, -47, 132, 115, 0.5, 0.58);

  // 2. Pulsing central reactor core (Overlapping Action #5: lags 0.45 rad behind chassis piston)
  const corePulseRate = isPhase2 || allPlatesBroken ? 9.5 : 4.2;
  const coreScale =
    (isPhase2 ? 1.12 : 1.0) + Math.sin(timeSec * corePulseRate - 0.45) * (isPhase2 ? 0.14 : 0.06);
  const coreY = -53 + Math.sin(timeSec * engineRate - 0.5) * 1.4;

  ctx.save();
  ctx.translate(0, coreY);
  ctx.scale(coreScale, coreScale);
  drawCentered(ctx, assets['boss_core'], 0, 0, 44, 44, 0.5, 0.5);

  if (isPhase2 || allPlatesBroken) {
    ctx.globalCompositeOperation = 'lighter';
    const glowGrad = ctx.createRadialGradient(0, 0, 3, 0, 0, 32);
    glowGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    glowGrad.addColorStop(0.45, 'rgba(251, 146, 60, 0.55)');
    glowGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Destructible Armor Plates (intact vs cracked; scorched sparks when destroyed)
  for (let i = 0; i < plates.length; i++) {
    const plate = plates[i];
    const px = plate.offsetX;
    const py = -34 + plate.offsetY;

    if (plate.destroyed) {
      // Exposed sparking armor socket
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      if (Math.sin(timeSec * 16 + i * 2.4) > 0.35) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(px - 6, py - 4);
        ctx.lineTo(px + 2, py + 1);
        ctx.lineTo(px + 7, py - 5);
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    const hpRatio = plate.maxHp > 0 ? plate.hp / plate.maxHp : 1;
    const imgKey = hpRatio <= 0.5 ? 'boss_plate_cracked' : 'boss_plate_intact';
    // Overlapping Action (#5): each armor plate has subtle staggered phase rattle
    const plateLagY = Math.sin(timeSec * engineRate - 0.65 - i * 0.4) * 1.3;
    const plateWobble = hpRatio <= 0.5 ? Math.sin(timeSec * 18 + i) * 0.05 : 0;

    ctx.save();
    ctx.translate(px, py + plateLagY);
    ctx.rotate(plateWobble);
    drawCentered(ctx, assets[imgKey], 0, 0, 40, 40, 0.5, 0.5);

    // Compact plate integrity bar directly beneath damaged plate
    if (hpRatio < 1) {
      const barW = 28;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(-barW / 2, 19, barW, 4);
      ctx.fillStyle = hpRatio > 0.5 ? '#38bdf8' : '#fb923c';
      ctx.fillRect(-barW / 2 + 1, 20, Math.max(0, (barW - 2) * hpRatio), 2);
    }
    ctx.restore();
  }

  // 4. Hit Flash & Reactor Overload Meltdown overlay
  if (hitFlashSec > 0 || isDying) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flashAlpha = isDying
      ? Math.min(0.92, 0.28 + koProgress * 0.65 + Math.abs(Math.sin(timeSec * 28)) * 0.22)
      : Math.min(0.78, (hitFlashSec / 0.07) * 0.78);
    ctx.globalAlpha = flashAlpha;
    if (isDying) {
      const overloadGrad = ctx.createRadialGradient(0, -52, 6, 0, -52, 74 + koProgress * 28);
      overloadGrad.addColorStop(0, '#ffffff');
      overloadGrad.addColorStop(0.45, 'rgba(254, 240, 138, 0.85)');
      overloadGrad.addColorStop(0.8, 'rgba(249, 115, 22, 0.5)');
      overloadGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = overloadGrad;
      ctx.beginPath();
      ctx.arc(0, -52, 74 + koProgress * 28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, -50, 62, 54, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws a Forge Drone PvE boss minion using the `boss_minion` sprite with hover bob & thruster glow.
 */
export function drawBossMinion(
  ctx: CanvasRenderingContext2D,
  minion: UnitState,
  assets: AssetImageMap,
  timeSec: number,
  hitFlashSec = 0,
  koProgress = 0
): void {
  const isDying = !minion.alive && koProgress > 0 && koProgress < 1;
  if (!minion.alive && !isDying) return;

  // True flying drone: curved figure-8 arc hover + height-coupled ground shadow!
  const hoverHeight = 14 + Math.sin(timeSec * 4.8 + minion.x * 0.05) * 5.2;
  const hoverArcX = Math.cos(timeSec * 2.4 + minion.x * 0.05) * 2.4;
  const tilt = isDying
    ? koProgress * 9.5 * -minion.facing
    : Math.max(-0.22, Math.min(0.22, minion.vx * 0.002 + hoverArcX * 0.025));
  const sh = computeGroundedShadow(hoverHeight, 1, 34);

  ctx.save();
  if (isDying) {
    const arcX = -minion.facing * koProgress * 42;
    const arcY = -Math.sin(koProgress * Math.PI) * 44 + koProgress * koProgress * 28;
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (koProgress - 0.55) / 0.45));
    ctx.translate(minion.x + arcX, minion.y + arcY);
  } else {
    ctx.translate(minion.x, minion.y);
  }

  // Height-coupled ground shadow directly below flying drone
  if (!isDying) {
    ctx.save();
    ctx.fillStyle = `rgba(10, 15, 28, ${(0.38 * sh.alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(hoverArcX * 0.5, 1, 14 * sh.scaleX, 4 * sh.scaleY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const hoverY = 14 - hoverHeight;
  ctx.translate(hoverArcX, -24 + hoverY);
  ctx.rotate(tilt);
  ctx.scale(minion.facing * (isDying ? 1 - koProgress * 0.22 : 1), isDying ? 1 - koProgress * 0.22 : 1);

  // Thruster glow behind drone
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const flameH = 8 + Math.sin(timeSec * 28) * 3;
  const grad = ctx.createRadialGradient(0, 14, 1, 0, 14 + flameH * 0.4, 12);
  grad.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
  grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.55)');
  grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 15, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawCentered(ctx, assets['boss_minion'], 0, 0, 44, 44, 0.5, 0.55);

  if (hitFlashSec > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.8, (hitFlashSec / 0.07) * 0.8);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, -2, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
