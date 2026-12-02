// Ironclad Dreadnought Boss Rig & Forge Drone Minion renderer.
// Uses boss_chassis, boss_plate_intact, boss_plate_cracked, boss_core, boss_telegraph, and boss_minion.

import type { BossArmorPlate, BossTelegraph, UnitState } from '@shared/types';
import type { AssetImageMap } from './rig';

export interface BossRigRenderOptions {
  hitFlashSec?: number;
  drawTelegraph?: boolean;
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
  if (!boss.alive) return;

  const { hitFlashSec = 0, drawTelegraph = true } = options;
  const isPhase2 = boss.bossPhase === 2;
  const plates: BossArmorPlate[] = boss.armorPlates ?? [];
  const allPlatesBroken = plates.length > 0 && plates.every((p) => p.destroyed);

  const bobSpeed = isPhase2 ? 5.2 : 2.4;
  const bobY = Math.sin(timeSec * bobSpeed) * (isPhase2 ? 3.2 : 2.2);
  const phase2TremorX = isPhase2 ? Math.sin(timeSec * 38) * 1.4 : 0;

  // Draw active telegraph reticle first so boss hull stays clearly readable
  if (drawTelegraph && boss.telegraph) {
    drawBossTelegraph(ctx, boss.telegraph, assets, timeSec);
  }

  ctx.save();
  ctx.translate(boss.x + phase2TremorX, boss.y);

  // Heavy ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 22, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 56, 12, 0, 0, Math.PI * 2);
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

  ctx.translate(0, bobY);

  // 1. Main armored chassis (treads resting at y = 0)
  drawCentered(ctx, assets['boss_chassis'], 0, -47, 132, 115, 0.5, 0.58);

  // 2. Pulsing central reactor core (superheated & exposed in Phase 2 or when plates break)
  const corePulseRate = isPhase2 || allPlatesBroken ? 9.5 : 4.2;
  const coreScale = (isPhase2 ? 1.12 : 1.0) + Math.sin(timeSec * corePulseRate) * (isPhase2 ? 0.14 : 0.06);
  const coreY = -53;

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
    const plateWobble = hpRatio <= 0.5 ? Math.sin(timeSec * 18 + i) * 0.05 : 0;

    ctx.save();
    ctx.translate(px, py);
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

  // 4. Hit Flash overlay
  if (hitFlashSec > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.78, (hitFlashSec / 0.07) * 0.78);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -50, 62, 54, 0, 0, Math.PI * 2);
    ctx.fill();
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
  hitFlashSec = 0
): void {
  if (!minion.alive) return;

  const hoverY = Math.sin(timeSec * 5.2 + minion.x * 0.05) * 4.5;
  const tilt = Math.max(-0.22, Math.min(0.22, minion.vx * 0.002));

  ctx.save();
  ctx.translate(minion.x, minion.y);

  // Soft hover shadow
  ctx.save();
  ctx.fillStyle = 'rgba(10, 15, 28, 0.32)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.translate(0, -24 + hoverY);
  ctx.rotate(tilt);
  ctx.scale(minion.facing, 1);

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
