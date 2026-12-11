// Hierarchical 2D Skeletal Character Rig with spring-driven cape/hat, skin & weapon hot-swap,
// full animation state machine (Idle, Walk, Aim/Charge, Fire, Hit, Airborne, Statuses, LowHP, Victory, KO).

import type { HeroSkinTheme, StatusEffectType, UnitState, Vec2, WeaponAnimFamily } from '@shared/types';
import { getWeaponConfig } from '@core/configLoader';
import { getChristmasKingImage } from '@sprites/aaaArt';
import { livingKings, type LivingKingPart, type LivingKingSide } from '@sprites/livingKings';
import {
  computeGroundedShadow,
  evaluateAnticipationLeap,
  volumePreservingScale,
} from './principles';
import { SpringChain, SpringScalar } from './springPhysics';

export type AssetImageMap = Record<string, CanvasImageSource | undefined>;

export type CharacterSkinTheme = HeroSkinTheme;
export type FaceExpression = 'neutral' | 'aim' | 'shocked' | 'victory' | 'lowhp';
export type RigAnimState =
  | 'idle'
  | 'walk'
  | 'aim'
  | 'fire'
  | 'hit'
  | 'airborne'
  | 'victory'
  | 'ko';

const PREMIUM_WEAPON_SKINS = new Set([
  'wskin_neon_pulse',
  'wskin_molten_core',
  'wskin_glacial_prism',
  'wskin_gilded_royal',
  'wskin_damascus',
  'wskin_arcane_amethyst',
  'wskin_dragonbone',
  'wskin_imperial_crown',
  'wskin_candy_cane_royal',
]);

const WEAPON_SKIN_GLOW_COLOR: Record<string, string> = {
  wskin_neon_pulse: '#22d3ee',
  wskin_molten_core: '#f97316',
  wskin_glacial_prism: '#7dd3fc',
  wskin_gilded_royal: '#facc15',
  wskin_damascus: '#e2e8f0',
  wskin_arcane_amethyst: '#c084fc',
  wskin_dragonbone: '#fb923c',
  wskin_imperial_crown: '#fef08a',
  wskin_candy_cane_royal: '#ef4444',
};

const LIVING_KING_SKINS = new Set<CharacterSkinTheme>([
  'recruit',
  'frost_knight',
  'volcanic_raider',
  'cyber_vanguard',
  'santa_sovereign',
]);

export function resolveSkinTheme(characterSkinId?: string): CharacterSkinTheme {
  switch (characterSkinId) {
    case 'skin_cyber_vanguard':
    case 'cyber_vanguard':
      return 'cyber_vanguard';
    case 'skin_volcanic_raider':
    case 'volcanic_raider':
      return 'volcanic_raider';
    case 'skin_frost_knight':
    case 'frost_knight':
      return 'frost_knight';
    case 'hero_yeoman_archer':
    case 'skin_yeoman_archer':
    case 'yeoman_archer':
      return 'yeoman_archer';
    case 'hero_shieldmaiden':
    case 'skin_shieldmaiden':
    case 'shieldmaiden':
      return 'shieldmaiden';
    case 'hero_court_magician':
    case 'skin_court_magician':
    case 'court_magician':
      return 'court_magician';
    case 'hero_pyro_sorceress':
    case 'skin_pyro_sorceress':
    case 'pyro_sorceress':
      return 'pyro_sorceress';
    case 'hero_valkyrie_captain':
    case 'skin_valkyrie_captain':
    case 'valkyrie_captain':
      return 'valkyrie_captain';
    case 'hero_highland_maiden':
    case 'skin_highland_maiden':
    case 'highland_maiden':
      return 'highland_maiden';
    case 'hero_shadow_rogue':
    case 'skin_shadow_rogue':
    case 'shadow_rogue':
      return 'shadow_rogue';
    case 'hero_musketeer':
    case 'skin_musketeer':
    case 'musketeer':
      return 'musketeer';
    case 'hero_siege_engineer':
    case 'skin_siege_engineer':
    case 'siege_engineer':
      return 'siege_engineer';
    case 'hero_sovereign_queen':
    case 'skin_sovereign_queen':
    case 'sovereign_queen':
      return 'sovereign_queen';
    case 'hero_santa_sovereign':
    case 'skin_santa_sovereign':
    case 'santa_sovereign':
      return 'santa_sovereign';
    case 'skin_recruit':
    case 'recruit':
    default:
      return 'recruit';
  }
}

export interface CharacterRigState {
  animState: RigAnimState;
  walkCycleRad: number;
  walkBlend: number;
  blinkTimerSec: number;
  blinkDurationSec: number;
  isBlinking: boolean;
  hitFlashSec: number;
  hurtTimerSec: number;
  fireTimerSec: number;
  victoryActive: boolean;
  victoryPhaseRad: number;
  koProgress: number;
  koSpinRad: number;
  dustStepTriggered: boolean;
  lastX: number;
  lastY: number;
  visualX: number;
  visualY: number;
  visualSlopeRad: number;
  walkMomentumSec: number;
  wasGrounded: boolean;
  lastFacing: 1 | -1;
  peakFallSpeed: number;
  initialized: boolean;
  // Springs
  capeSpring: SpringChain;
  hatSpring: SpringScalar;
  recoilSpring: SpringScalar;
  torsoLeanSpring: SpringScalar;
  squashSpring: SpringScalar;
}

export function createCharacterRigState(initialX = 0, initialY = 0): CharacterRigState {
  return {
    animState: 'idle',
    walkCycleRad: 0,
    walkBlend: 0,
    blinkTimerSec: 2.2,
    blinkDurationSec: 0,
    isBlinking: false,
    hitFlashSec: 0,
    hurtTimerSec: 0,
    fireTimerSec: 0,
    victoryActive: false,
    victoryPhaseRad: 0,
    koProgress: 0,
    koSpinRad: 0,
    dustStepTriggered: false,
    lastX: initialX,
    lastY: initialY,
    visualX: initialX,
    visualY: initialY,
    visualSlopeRad: 0,
    walkMomentumSec: 0,
    wasGrounded: true,
    lastFacing: 1,
    peakFallSpeed: 0,
    initialized: false,
    capeSpring: new SpringChain({
      segmentCount: 3,
      segmentLength: 10,
      stiffness: 115,
      damping: 10.5,
      restAngle: 0.06,
      minAngle: -0.95,
      maxAngle: 1.05,
    }),
    hatSpring: new SpringScalar({
      initial: 0,
      target: 0,
      stiffness: 165,
      damping: 11,
      min: -0.45,
      max: 0.45,
    }),
    recoilSpring: new SpringScalar({
      initial: 0,
      target: 0,
      stiffness: 280,
      damping: 18,
      min: -2,
      max: 16,
    }),
    torsoLeanSpring: new SpringScalar({
      initial: 0,
      target: 0,
      stiffness: 140,
      damping: 14,
      min: -0.55,
      max: 0.55,
    }),
    squashSpring: new SpringScalar({
      initial: 1,
      target: 1,
      stiffness: 220,
      damping: 14,
      min: 0.72,
      max: 1.28,
    }),
  };
}

export class CharacterRig {
  public readonly state: CharacterRigState;
  private lastStepSign = 1;

  constructor(initialX = 0, initialY = 0) {
    this.state = createCharacterRigState(initialX, initialY);
  }

  public triggerFire(power: number, isUltimate = false): void {
    const scale = 0.65 + (Math.max(5, Math.min(100, power)) / 100) * 0.65;
    const mult = isUltimate ? 1.45 : 1.0;
    this.state.fireTimerSec = 0.36;
    // Principles #1, #5, #10: Explosive release stretch overshoot + heavy weapon recoil + follow-through!
    this.state.recoilSpring.impulse(132 * scale * mult);
    this.state.torsoLeanSpring.impulse(-3.6 * scale * mult);
    this.state.capeSpring.impulse(-6.0 * scale * mult);
    this.state.hatSpring.impulse(-3.4 * scale * mult);
    this.state.squashSpring.impulse(2.15 * scale * mult);
  }

  public triggerHit(damage: number): void {
    const severity = Math.min(1.5, Math.max(0.45, damage / 180));
    // Crisp 2-frame (~68ms) bright hit flash + heavy volume-preserving impact squash & knockback lean
    this.state.hitFlashSec = 0.068;
    this.state.hurtTimerSec = 0.5;
    this.state.torsoLeanSpring.impulse(-4.8 * severity);
    this.state.hatSpring.impulse(-4.0 * severity);
    this.state.capeSpring.impulse(-4.5 * severity);
    this.state.squashSpring.impulse(-2.8 * severity);
  }

  public triggerVictory(): void {
    this.state.victoryActive = true;
  }

  public clearVictory(): void {
    this.state.victoryActive = false;
  }

  /**
   * Advances skeletal springs, stride cycle, blink timers, and state transitions.
   * Returns true on the exact frame a walking footfall touches down (for dust step VFX).
   */
  public update(
    unit: UnitState,
    dtSec: number,
    wind: number,
    chargeRatio: number,
    isActive: boolean
  ): boolean {
    const s = this.state;
    s.dustStepTriggered = false;

    if (!s.initialized) {
      s.lastX = unit.x;
      s.lastY = unit.y;
      s.visualX = unit.x;
      s.visualY = unit.y;
      s.visualSlopeRad = unit.slopeAngleRad;
      s.wasGrounded = unit.grounded;
      s.lastFacing = unit.facing;
      s.peakFallSpeed = 0;
      s.initialized = true;
    }

    // Principle #2 & #5: Facing-flip turn weight squash & cape/hat follow-through (never a stiff mirror snap!)
    if (unit.alive && unit.facing !== s.lastFacing) {
      s.lastFacing = unit.facing;
      s.squashSpring.impulse(-1.45);
      s.capeSpring.impulse(-3.4);
      s.hatSpring.impulse(-2.1);
    }

    const dt = Math.min(Math.max(dtSec, 0), 0.1);
    const frameDx = unit.x - s.lastX;
    s.lastX = unit.x;
    s.lastY = unit.y;

    // Smooth visual glide over hills/steps while snapping cleanly on large teleports (e.g. Paper Plane)
    const prevVisualX = s.visualX;
    const prevVisualY = s.visualY;
    const jumpDist = Math.hypot(unit.x - s.visualX, unit.y - s.visualY);
    if (jumpDist > 75 || !unit.alive) {
      s.visualX = unit.x;
      s.visualY = unit.y;
      s.visualSlopeRad = unit.slopeAngleRad;
    } else {
      const posRate = unit.grounded ? 22 : 45;
      const posAlpha = 1 - Math.exp(-dt * posRate);
      const slopeAlpha = 1 - Math.exp(-dt * 14);
      s.visualX += (unit.x - s.visualX) * posAlpha;
      s.visualY += (unit.y - s.visualY) * posAlpha;
      s.visualSlopeRad += (unit.slopeAngleRad - s.visualSlopeRad) * slopeAlpha;
    }

    const smoothVx = dt > 1e-5 ? (s.visualX - prevVisualX) / dt : 0;
    const smoothVy = dt > 1e-5 ? (s.visualY - prevVisualY) / dt : 0;
    const effVx = clampNum(
      Math.abs(unit.vx) > Math.abs(smoothVx) ? unit.vx : smoothVx,
      -200,
      200,
    );
    const effVy = clampNum(
      Math.abs(unit.vy) > Math.abs(smoothVy) ? unit.vy : smoothVy,
      -360,
      360,
    );

    // Keep walk stride smoothly alive across consecutive step commands (zero walk/idle flicker!)
    if (
      unit.grounded &&
      (Math.abs(frameDx) > 0.35 || Math.abs(unit.x - s.visualX) > 1.25 || Math.abs(unit.vx) > 8)
    ) {
      s.walkMomentumSec = 0.17;
    } else if (s.walkMomentumSec > 0) {
      s.walkMomentumSec = Math.max(0, s.walkMomentumSec - dt);
    }

    // Track peak downward speed while airborne for impact-scaled landing squash (Principles #1 & #9)
    if (!unit.grounded && unit.alive) {
      s.peakFallSpeed = Math.max(s.peakFallSpeed, Math.max(0, effVy));
    }

    // Landing squash & follow-through scaled by fall velocity!
    if (!s.wasGrounded && unit.grounded && unit.alive) {
      const impactScale = clampNum(0.85 + s.peakFallSpeed / 260, 0.85, 1.85);
      s.squashSpring.impulse(-2.8 * impactScale);
      s.hatSpring.impulse(2.6 * impactScale);
      s.capeSpring.impulse(3.0 * impactScale);
      s.dustStepTriggered = true;
      s.peakFallSpeed = 0;
    } else if (unit.grounded) {
      s.peakFallSpeed = 0;
    }
    s.wasGrounded = unit.grounded;

    // Timers
    if (s.hitFlashSec > 0) s.hitFlashSec = Math.max(0, s.hitFlashSec - dt);
    if (s.hurtTimerSec > 0) s.hurtTimerSec = Math.max(0, s.hurtTimerSec - dt);
    if (s.fireTimerSec > 0) s.fireTimerSec = Math.max(0, s.fireTimerSec - dt);

    // Blink cycle
    if (s.blinkDurationSec > 0) {
      s.blinkDurationSec -= dt;
      s.isBlinking = s.blinkDurationSec > 0;
    } else {
      s.blinkTimerSec -= dt;
      if (s.blinkTimerSec <= 0) {
        s.blinkDurationSec = 0.12;
        s.isBlinking = true;
        // Deterministic pseudo-variation based on walkCycle/position
        s.blinkTimerSec = 2.9 + ((Math.abs(unit.x * 0.031 + s.walkCycleRad) % 1) * 1.8);
      }
    }

    // Knockout tumble — slower dramatic arc so players savor the lethal execution blow!
    if (!unit.alive) {
      s.animState = 'ko';
      s.koProgress = Math.min(1, s.koProgress + dt * 0.72);
      s.koSpinRad += dt * 5.8;
    } else {
      s.koProgress = 0;
      s.koSpinRad = 0;

      const isMoving = unit.grounded && (s.walkMomentumSec > 0 || Math.abs(effVx) > 10);
      const isFrozen = hasStatus(unit, 'frozen');

      if (s.victoryActive) {
        s.animState = 'victory';
        s.victoryPhaseRad += dt * 7.5;
      } else if (!unit.grounded) {
        s.animState = 'airborne';
      } else if (s.hurtTimerSec > 0) {
        s.animState = 'hit';
      } else if (s.fireTimerSec > 0) {
        s.animState = 'fire';
      } else if (isActive && chargeRatio > 0.01) {
        s.animState = 'aim';
      } else if (isMoving && !isFrozen) {
        s.animState = 'walk';
      } else {
        s.animState = 'idle';
      }

      // Smooth walk stride blend & rhythmic footstep cadence
      const targetWalkBlend = s.animState === 'walk' ? 1 : 0;
      s.walkBlend += (targetWalkBlend - s.walkBlend) * (1 - Math.exp(-dt * 14));
      if (s.walkBlend > 0.04) {
        const strideSpeed = 10.5 + Math.min(4.5, Math.abs(effVx) * 0.03);
        s.walkCycleRad += dt * strideSpeed * Math.max(0.35, s.walkBlend);
        if (s.animState === 'walk') {
          const stepSign = Math.sin(s.walkCycleRad) >= 0 ? 1 : -1;
          if (stepSign !== this.lastStepSign) {
            this.lastStepSign = stepSign;
            s.dustStepTriggered = true;
          }
        }
      }
    }

    // Spring targets
    const localWindX = wind * unit.facing;
    const localVelX = effVx * unit.facing;

    let leanTarget = 0;
    let squashTarget = 1;
    if (s.animState === 'aim') {
      // Principle #2 (Anticipation): Coil body downward & lean back slightly while charging power!
      leanTarget = -0.05 - chargeRatio * 0.14;
      squashTarget = 1 - chargeRatio * 0.135;
    } else if (s.animState === 'walk') {
      leanTarget = 0.12;
      squashTarget = 1;
    } else if (s.animState === 'hit') {
      leanTarget = -0.26;
      squashTarget = 0.91;
    } else if (s.animState === 'airborne') {
      leanTarget = clampNum(-effVy * 0.0005, -0.22, 0.18);
      // Principle #1 (Stretch along velocity while flying/falling!)
      squashTarget = 1 + clampNum(Math.abs(effVy) / 1450, 0, 0.14);
    }

    s.torsoLeanSpring.setTarget(leanTarget);
    s.hatSpring.setTarget(
      clampNum(-localVelX * 0.0012 + localWindX * 0.018 + (unit.grounded ? 0 : -0.16), -0.35, 0.35)
    );
    s.recoilSpring.setTarget(0);
    s.squashSpring.setTarget(squashTarget);

    // Step all springs
    s.capeSpring.step(dt, localWindX, localVelX, effVy);
    s.hatSpring.step(dt);
    s.recoilSpring.step(dt);
    s.torsoLeanSpring.step(dt);
    s.squashSpring.step(dt);

    return s.dustStepTriggered;
  }
}

export class CharacterRigManager {
  private rigs = new Map<string, CharacterRig>();

  public getOrCreate(unit: UnitState): CharacterRig {
    let rig = this.rigs.get(unit.id);
    if (!rig) {
      rig = new CharacterRig(unit.x, unit.y);
      this.rigs.set(unit.id, rig);
    }
    return rig;
  }

  public get(unitId: string): CharacterRig | undefined {
    return this.rigs.get(unitId);
  }

  public updateUnit(
    unit: UnitState,
    dtSec: number,
    wind: number,
    chargeRatio: number,
    isActive: boolean
  ): boolean {
    return this.getOrCreate(unit).update(unit, dtSec, wind, chargeRatio, isActive);
  }

  public triggerFire(unitId: string, power: number, isUltimate = false): void {
    this.rigs.get(unitId)?.triggerFire(power, isUltimate);
  }

  public triggerHit(unitId: string, damage: number): void {
    this.rigs.get(unitId)?.triggerHit(damage);
  }

  public triggerVictory(unitId: string): void {
    this.rigs.get(unitId)?.triggerVictory();
  }

  public clear(): void {
    this.rigs.clear();
  }
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hasStatus(unit: UnitState, type: StatusEffectType): boolean {
  return unit.statuses.some((st) => st.type === type && st.turnsRemaining > 0);
}

function pickFaceExpression(
  unit: UnitState,
  rigState: CharacterRigState,
  chargeRatio: number,
  isActive: boolean
): FaceExpression {
  if (!unit.alive || rigState.animState === 'airborne' || rigState.hurtTimerSec > 0) {
    return 'shocked';
  }
  if (rigState.victoryActive || rigState.animState === 'victory') {
    return 'victory';
  }
  if (hasStatus(unit, 'frozen') || hasStatus(unit, 'shocked')) {
    return 'shocked';
  }
  if ((isActive && chargeRatio > 0.02) || rigState.fireTimerSec > 0) {
    return 'aim';
  }
  if (unit.maxHp > 0 && unit.hp / unit.maxHp < 0.25) {
    return 'lowhp';
  }
  return 'neutral';
}

function drawPart(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource | undefined,
  drawW: number,
  drawH: number,
  anchorX: number,
  anchorY: number
): void {
  if (!img) return;
  ctx.drawImage(img, -drawW * anchorX, -drawH * anchorY, drawW, drawH);
}

/**
 * Computes approximate world muzzle coordinates matching the rig's shoulder & aim transform.
 */
export function getWeaponMuzzlePosition(unit: UnitState, rigState?: CharacterRigState): Vec2 {
  const localRad = (unit.aimAngleDeg * Math.PI) / 180;
  const worldAngleRad =
    unit.facing === 1 ? unit.slopeAngleRad - localRad : Math.PI + unit.slopeAngleRad + localRad;
  const recoil = rigState ? rigState.recoilSpring.value * 0.45 : 0;
  const reach = Math.max(12, 22 - recoil);
  const shoulderY = unit.y - 24;
  return {
    x: unit.x + Math.cos(worldAngleRad) * reach,
    y: shoulderY + Math.sin(worldAngleRad) * reach,
  };
}

/**
 * Draws the hierarchical 2D character rig onto a Canvas 2D context.
 * Transform hierarchy:
 *   root (unit.x, unit.y, slopeAngle, facing)
 *     -> backLeg / frontLeg
 *     -> torso (breathing, lean, squash-stretch)
 *       -> cape (spring chain)
 *       -> backArm
 *       -> head -> face (+ blink) + hat (spring)
 *       -> frontArm -> weapon (+ weapon skin overlay & charge glow)
 *     -> status overlays (oiled, burning, shocked, frozen, shielded)
 */
export function drawCharacterRig(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  rigState: CharacterRigState,
  assets: AssetImageMap,
  timeSec: number,
  wind: number,
  chargeRatio: number,
  isActive: boolean
): void {
  if (!unit.alive && rigState.koProgress >= 1) return;

  const skin = resolveSkinTheme(unit.cosmetics?.characterSkinId);
  const frozen = hasStatus(unit, 'frozen');
  const burning = hasStatus(unit, 'burning');
  const shocked = hasStatus(unit, 'shocked');
  const oiled = hasStatus(unit, 'oiled');
  const shielded = hasStatus(unit, 'shielded') || unit.shieldHp > 0;
  const lowHp = unit.alive && unit.maxHp > 0 && unit.hp / unit.maxHp < 0.25;

  const clampedCharge = clampNum(chargeRatio, 0, 1);
  const breathRate = lowHp ? 6.8 : 2.6;
  const breathAmp = lowHp ? 1.5 : 0.9;
  const breathY = frozen ? 0 : Math.sin(timeSec * breathRate) * breathAmp;

  // Shiver for frozen / high charge tremor / shocked jitter
  let jitterX = 0;
  let jitterY = 0;
  if (frozen) {
    jitterX = Math.sin(timeSec * 52) * 1.4;
  } else if (shocked) {
    jitterX = Math.sin(timeSec * 65) * 1.8;
    jitterY = Math.cos(timeSec * 58) * 1.2;
  } else if (isActive && clampedCharge > 0.15) {
    const amp = clampedCharge * 1.65;
    jitterX = Math.sin(timeSec * 54) * amp;
    jitterY = Math.cos(timeSec * 47) * amp * 0.65;
  }

  // Principles #1, #2, #7, #10: Full 5-stage Pose-to-Pose victory leap (Anticipation -> Arc -> Squash Land!)
  const victoryLeap =
    rigState.animState === 'victory'
      ? evaluateAnticipationLeap((rigState.victoryPhaseRad / (Math.PI * 2)) % 1, 14, 3.5)
      : null;
  const victoryBounce = victoryLeap ? -victoryLeap.offsetY : 0;
  const victoryArcX = victoryLeap ? victoryLeap.offsetX * unit.facing : 0;
  // Walk bob only occurs when stride is active (ZERO idle floating!)
  const walkBounce =
    rigState.walkBlend > 0.02
      ? Math.abs(Math.sin(rigState.walkCycleRad)) * 2.8 * rigState.walkBlend
      : 0;

  // Principle #1: Exact volume preservation (sx * sy === 1) combining spring physics + victory leap!
  const combinedSy = rigState.squashSpring.value * (victoryLeap ? victoryLeap.sy : 1);
  const { sx: squashX, sy: squashY } = volumePreservingScale(combinedSy, 0.74, 1.28);

  const faceExpr = pickFaceExpression(unit, rigState, clampedCharge, isActive);
  const weaponSkinId = unit.cosmetics?.weaponSkinId;
  const usePremiumWeaponSkin = Boolean(
    weaponSkinId && PREMIUM_WEAPON_SKINS.has(weaponSkinId) && assets[weaponSkinId]
  );
  const weaponAssetKey = usePremiumWeaponSkin ? weaponSkinId! : `weapon_${unit.weaponId}`;

  const renderX = rigState.initialized ? rigState.visualX : unit.x;
  const renderY = rigState.initialized ? rigState.visualY : unit.y;
  const renderSlope = rigState.initialized ? rigState.visualSlopeRad : unit.slopeAngleRad;

  ctx.save();

  // Root transform at smoothed ground foot contact (grounded shadow stays ON floor even during victory leap!)
  ctx.translate(renderX + jitterX, renderY + jitterY);

  // Soft physically-coupled ground contact shadow (Principle #8 & #11: NEVER looks floating!)
  if (unit.grounded && unit.alive) {
    const sh = computeGroundedShadow(victoryBounce, squashX, 36);
    ctx.save();
    ctx.rotate(renderSlope);
    ctx.fillStyle = `rgba(6, 12, 24, ${(0.44 * sh.alpha).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(victoryArcX * 0.4, 1, 15.5 * sh.scaleX, 4.6 * sh.scaleY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Active unit subtle tactical ground halo (anchored on ground plane)
  if (isActive && unit.alive) {
    const pulse = 0.55 + Math.sin(timeSec * 5) * 0.2;
    ctx.save();
    ctx.rotate(renderSlope);
    ctx.strokeStyle = unit.team === 'alpha' ? `rgba(56, 189, 248, ${pulse})` : `rgba(251, 113, 133, ${pulse})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 1, 19, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Apply victory arc displacement ONLY to the body (shadow stayed glued to the earth!)
  ctx.translate(victoryArcX, -victoryBounce);

  if (!unit.alive) {
    // Dramatic Execution Knockout Arc (Principles #1, #5, #7, #8, #10):
    // Parabolic knockback launch + spinning tumble + flying golden crown secondary arc!
    const p = rigState.koProgress;
    const launchDir = -unit.facing;
    const knockX = launchDir * p * 54;
    const knockArcY = -Math.sin(Math.min(1, p * 1.15) * Math.PI) * 58 + p * p * 26;

    // Secondary Action (#8): Golden Royal Crown pops off head on its own higher spinning arc!
    if (p > 0.02 && p < 0.96) {
      const crownX = launchDir * p * 26 - unit.facing * 6;
      const crownY = -56 - Math.sin(Math.min(1, p * 1.05) * Math.PI) * 74 + p * p * 42;
      const crownAlpha = Math.max(0, 1 - Math.max(0, (p - 0.65) / 0.35));
      ctx.save();
      ctx.globalAlpha = crownAlpha;
      ctx.translate(crownX, crownY);
      ctx.rotate(rigState.koSpinRad * 1.55 * launchDir);
      // Stylized gilded royal crown silhouette with ruby center gem
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-10, 5);
      ctx.lineTo(-11, -5);
      ctx.lineTo(-5, 0);
      ctx.lineTo(0, -8);
      ctx.lineTo(5, 0);
      ctx.lineTo(11, -5);
      ctx.lineTo(10, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, (p - 0.58) / 0.42));
    ctx.translate(knockX, -22 + knockArcY);
    ctx.rotate(rigState.koSpinRad * launchDir);
    ctx.translate(0, 22);
  } else {
    ctx.rotate(renderSlope + (victoryLeap ? victoryLeap.rotRad * unit.facing : 0));
  }

  // Flip X for facing direction (+1 right, -1 left)
  ctx.scale(unit.facing * squashX, squashY);

  // Weapon choreography family (bow, sling, thrown, musket, siege_engine, arcane_staff)
  const weaponCfg = getWeaponConfig(unit.weaponId);
  const animFamily: WeaponAnimFamily = weaponCfg.animFamily ?? 'siege_engine';

  // Ground-anchored companion mascot (behind Hero shoulder, zero hitbox impact!)
  if (unit.alive && unit.cosmetics?.companionId && unit.cosmetics.companionId !== 'pet_none') {
    drawCompanionMascot(ctx, assets, unit.cosmetics.companionId, timeSec, clampedCharge);
  }

  // Arcane rune summoning circle beneath Hero boots when charging arcane weapons
  if (unit.alive && animFamily === 'arcane_staff' && (clampedCharge > 0.04 || rigState.fireTimerSec > 0)) {
    drawArcaneGroundCircle(ctx, timeSec, weaponCfg.color, Math.max(clampedCharge, rigState.fireTimerSec * 2));
  }

  // Deployable miniature Catapulta / Counterweight Trabuco beside Hero for siege weapons!
  if (unit.alive && animFamily === 'siege_engine') {
    drawDeployableSiegeEngine(
      ctx,
      unit.weaponId,
      clampedCharge,
      rigState.fireTimerSec,
      weaponCfg.color,
    );
  }

  // Use the hand-painted Santa Sovereign King cutout when Season 3 Mythic Santa skin is equipped!
  const santaSprite = skin === 'santa_sovereign' ? getChristmasKingImage('left') : null;
  const kingVariant = resolveLivingKingVariant(skin, unit.team);
  if (santaSprite) {
    drawSantaSovereignRig(
      ctx,
      unit,
      rigState,
      assets,
      santaSprite,
      timeSec,
      clampedCharge,
      breathY,
      walkBounce,
      weaponAssetKey,
      usePremiumWeaponSkin,
      weaponSkinId,
    );
  } else if (LIVING_KING_SKINS.has(skin) && livingKings.get(kingVariant.side, 'body')) {
    drawLivingKingRig(
      ctx,
      unit,
      rigState,
      assets,
      kingVariant,
      timeSec,
      wind,
      clampedCharge,
      isActive,
      frozen,
      lowHp,
      breathY,
      walkBounce,
      weaponAssetKey,
      usePremiumWeaponSkin,
      weaponSkinId,
      animFamily,
    );
  } else {
    // Crisp 13-part articulated Medieval Hero Skeletal Rig (scaled to stand proud beside Living Kings!)
    ctx.save();
    ctx.scale(1.16, 1.16);
    drawFallbackSvgRig(
      ctx,
      unit,
      rigState,
      assets,
      skin,
      faceExpr,
      timeSec,
      wind,
      clampedCharge,
      isActive,
      frozen,
      lowHp,
      breathY,
      walkBounce,
      weaponAssetKey,
      usePremiumWeaponSkin,
      weaponSkinId,
      animFamily,
    );
    ctx.restore();
  }

  // Per-weapon dynamic charge & release flourishes (whirling Funda sling, bowstring pullback, musket smoke!)
  if (unit.alive && (clampedCharge > 0.04 || rigState.fireTimerSec > 0)) {
    drawWeaponAnimFlourish(
      ctx,
      unit,
      rigState,
      animFamily,
      weaponCfg.color,
      weaponCfg.trailColor,
      timeSec,
      clampedCharge,
    );
  }

  // 5. Hit Flash (crisp 2-frame bright flash overlay)
  if (rigState.hitFlashSec > 0 && unit.alive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.82, (rigState.hitFlashSec / 0.068) * 0.82);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -28, 20, 29, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 6. Status Overlays (rendered in character local space)
  if (unit.alive) {
    if (oiled) {
      drawOiledOverlay(ctx, timeSec);
    }
    if (burning) {
      drawBurningOverlay(ctx, timeSec);
    }
    if (shocked) {
      drawShockedOverlay(ctx, timeSec);
    }
    if (frozen) {
      drawFrozenOverlay(ctx, timeSec);
    }
    if (shielded) {
      drawShieldedOverlay(ctx, timeSec);
    }
    if (unit.ultimateArmed) {
      drawUltimateAura(ctx, timeSec);
    }
  }

  ctx.restore();
}

interface LivingKingVariant {
  side: LivingKingSide;
  filter: string;
}

function resolveLivingKingVariant(
  skin: CharacterSkinTheme,
  team: UnitState['team'],
): LivingKingVariant {
  switch (skin) {
    case 'frost_knight':
      return { side: 'right', filter: 'none' };
    case 'volcanic_raider':
      return { side: 'left', filter: 'hue-rotate(-145deg) saturate(1.18) brightness(0.92)' };
    case 'cyber_vanguard':
      return { side: 'right', filter: 'hue-rotate(42deg) saturate(1.22) brightness(1.03)' };
    case 'recruit':
    default:
      // Classic Ember King vs Ivory King rivalry when rivals share default skin
      return team === 'bravo'
        ? { side: 'right', filter: 'none' }
        : { side: 'left', filter: 'none' };
  }
}

function drawLivingKingPart(
  ctx: CanvasRenderingContext2D,
  side: LivingKingSide,
  part: LivingKingPart,
  dx = 0,
  dy = 0,
  rotRad = 0,
  sx = 1,
  sy = 1,
): void {
  const img = livingKings.get(side, part);
  const meta = livingKings.metadata(side, part);
  if (!img || !meta) return;
  ctx.save();
  ctx.translate(meta.anchor.x + dx, meta.anchor.y + dy);
  if (rotRad !== 0) ctx.rotate(rotRad);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  ctx.drawImage(img, -meta.pivot.x, -meta.pivot.y, meta.width, meta.height);
  ctx.restore();
}

function drawLivingKingRig(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  rigState: CharacterRigState,
  assets: AssetImageMap,
  variant: LivingKingVariant,
  timeSec: number,
  wind: number,
  clampedCharge: number,
  isActive: boolean,
  frozen: boolean,
  lowHp: boolean,
  breathY: number,
  walkBounce: number,
  weaponAssetKey: string,
  usePremiumWeaponSkin: boolean,
  weaponSkinId: string | undefined,
  animFamily: WeaponAnimFamily,
): void {
  const s = 72 / Math.max(1, livingKings.unitHeight);
  const side = variant.side;

  const strideSin = Math.sin(rigState.walkCycleRad) * rigState.walkBlend;
  const strideCos = Math.cos(rigState.walkCycleRad * 2) * rigState.walkBlend;
  const walkTilt = strideSin * 0.085;
  const walkLiftU = -walkBounce * (1 / s) * 1.05;
  const walkWeaponBobU = strideCos * 5.2;
  const walkHeadLagU = Math.sin(rigState.walkCycleRad * 2 - 0.6) * 4.5 * rigState.walkBlend;
  const breathU = breathY * (1 / s);
  const throwWindupLean = animFamily === 'thrown' ? -clampedCharge * 0.28 : 0;
  const torsoLean = rigState.torsoLeanSpring.value * 0.55 + walkTilt + throwWindupLean;

  const aimRad = -(unit.aimAngleDeg * Math.PI) / 180;
  const recoilPx = rigState.recoilSpring.value * (animFamily === 'musket' ? 0.95 : 0.55);
  const armSway = frozen ? 0 : Math.sin(timeSec * 2.4) * 0.03 + strideSin * 0.04;
  let weaponRot = aimRad + armSway;
  if (animFamily === 'thrown' && clampedCharge > 0.05) {
    weaponRot -= clampedCharge * 0.85;
  } else if (animFamily === 'sling' && clampedCharge > 0.05) {
    weaponRot = -1.35 + Math.sin(timeSec * (14 + clampedCharge * 34)) * 0.22;
  }
  if (rigState.animState === 'airborne') {
    weaponRot = -0.75 + Math.sin(timeSec * 16) * 0.35;
  } else if (rigState.animState === 'victory') {
    weaponRot = -1.05 + Math.sin(rigState.victoryPhaseRad) * 0.16;
  }

  const capeAngle =
    rigState.capeSpring.getCompositeAngle() * 0.72 +
    (frozen ? 0 : Math.sin(timeSec * 4.5 + wind * 0.3) * 0.06);

  ctx.save();
  ctx.scale(s, s);

  // Subtle variant tinting for cosmetic King regalia (Ember, Ivory, Obsidian Warlord, Royal Mechanist)
  const applySkinFilter = () => {
    if (variant.filter !== 'none' && 'filter' in ctx) {
      ctx.filter = variant.filter;
    }
  };
  const clearFilter = () => {
    if ('filter' in ctx) {
      ctx.filter = 'none';
    }
  };

  // Whole King body pivot from ground boots (0, 0)
  ctx.save();
  ctx.translate(0, walkLiftU);
  ctx.rotate(torsoLean);

  // 1. Flowing Royal Cape (behind body, driven by spring chain + wind)
  ctx.save();
  applySkinFilter();
  const capeScaleX = 1 + Math.min(0.18, Math.abs(rigState.capeSpring.getTipAngle()) * 0.14);
  drawLivingKingPart(ctx, side, 'cape', 0, breathU * 0.5, capeAngle, capeScaleX, 1);

  // 2. Royal Boots & Tunic Body (smooth march stride squash & subtle heel-toe rock)
  const strideSquash = 1 + strideCos * 0.045;
  const strideShiftX = strideSin * 4.5;
  drawLivingKingPart(ctx, side, 'body', strideShiftX * 0.35, 0, strideSin * 0.025, strideSquash, 2 - strideSquash);

  // 3. Breathing Chest Medallion & Collar
  const chestScale = 1 + (frozen ? 0 : Math.sin(timeSec * (lowHp ? 6.4 : 2.6)) * 0.025);
  drawLivingKingPart(ctx, side, 'chest', 0, breathU * 0.85 + walkWeaponBobU * 0.4, 0, chestScale, chestScale);

  // 4. Expressive Crowned King Head (blinks, winces on hit, tilts with aim & smooth walk follow-through)
  const eyesClosed =
    !unit.alive ||
    rigState.hurtTimerSec > 0 ||
    (rigState.isBlinking && !frozen && rigState.animState !== 'victory');
  const headPart: LivingKingPart = eyesClosed ? 'head_closed' : 'head_open';
  const headAimTilt = clampNum(aimRad * 0.2, -0.26, 0.22);
  const headHitTilt = rigState.hurtTimerSec > 0 ? -0.24 : 0;
  const headLowHpNod = lowHp ? Math.sin(timeSec * 6.4) * 0.06 : 0;
  const headVictoryBob =
    rigState.animState === 'victory' ? -Math.abs(Math.sin(rigState.victoryPhaseRad)) * 10 : 0;
  drawLivingKingPart(
    ctx,
    side,
    headPart,
    strideShiftX * 0.2,
    breathU + headVictoryBob + walkHeadLagU,
    headAimTilt + headHitTilt + headLowHpNod + rigState.hatSpring.value * 0.35 - strideSin * 0.035,
  );
  clearFilter();
  ctx.restore();

  // 5. Equipped Artillery Weapon held firmly across the King's chest & forward hand
  ctx.save();
  ctx.translate(16, -132 + breathU * 0.7 + walkWeaponBobU);
  ctx.rotate(weaponRot);
  ctx.translate(-recoilPx * 4.5, 0);

  drawPart(ctx, assets[weaponAssetKey] ?? assets['weapon_mortar'], 226, 126, 0.34, 0.54);

  // Subtle glow aura for premium weapon skins & charge buildup
  if (usePremiumWeaponSkin && weaponSkinId) {
    const glowColor = WEAPON_SKIN_GLOW_COLOR[weaponSkinId] ?? '#22d3ee';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.26 + Math.sin(timeSec * 6) * 0.1;
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.ellipse(68, -4, 48, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (isActive && clampedCharge > 0.05 && unit.alive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const chargeRadius = 14 + clampedCharge * 38;
    const grad = ctx.createRadialGradient(132, -4, 0, 132, -4, chargeRadius);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, unit.ultimateArmed ? '#f43f5e' : '#facc15');
    grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(132, -4, chargeRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore(); // end weapon

  // 6. Near Royal Arm swinging forward to grip the gun stock & absorb firing recoil
  ctx.save();
  applySkinFilter();
  const armAimRot =
    rigState.animState === 'victory'
      ? -Math.PI * 0.78 + Math.sin(rigState.victoryPhaseRad) * 0.22
      : clampNum(weaponRot - Math.PI * 0.43 + recoilPx * 0.04, -Math.PI * 0.88, -Math.PI * 0.14);
  drawLivingKingPart(ctx, side, 'arm', 0, breathU * 0.75, armAimRot);
  clearFilter();
  ctx.restore();

  ctx.restore(); // end body pivot
  ctx.restore(); // end Living King scale
}

function drawFallbackSvgRig(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  rigState: CharacterRigState,
  assets: AssetImageMap,
  skin: CharacterSkinTheme,
  faceExpr: FaceExpression,
  timeSec: number,
  wind: number,
  clampedCharge: number,
  isActive: boolean,
  frozen: boolean,
  lowHp: boolean,
  breathY: number,
  walkBounce: number,
  weaponAssetKey: string,
  usePremiumWeaponSkin: boolean,
  weaponSkinId: string | undefined,
  animFamily: WeaponAnimFamily,
): void {
  // Compute limb swing angles
  const strideSin = Math.sin(rigState.walkCycleRad) * rigState.walkBlend;
  let backLegAngle = -strideSin * 0.52;
  let frontLegAngle = strideSin * 0.52;
  if (rigState.animState === 'airborne') {
    backLegAngle = Math.sin(timeSec * 16) * 0.55 + 0.25;
    frontLegAngle = -Math.sin(timeSec * 16) * 0.55 - 0.2;
  } else if (rigState.animState === 'aim') {
    backLegAngle = -0.18;
    frontLegAngle = 0.22;
  } else if (rigState.animState === 'victory') {
    backLegAngle = -0.16;
    frontLegAngle = 0.16;
  }

  // 1. Cape (behind torso, spring-driven)
  const torsoY = -20 + breathY - walkBounce;
  const throwWindupLean = animFamily === 'thrown' ? -clampedCharge * 0.28 : 0;
  const torsoLean = rigState.torsoLeanSpring.value + throwWindupLean;
  const capeAngle =
    rigState.capeSpring.getCompositeAngle() +
    (frozen ? 0 : Math.sin(timeSec * 4.5 + wind * 0.3) * 0.05);

  ctx.save();
  ctx.translate(0, torsoY);
  ctx.rotate(torsoLean);

  ctx.save();
  ctx.translate(-6, -8);
  ctx.rotate(capeAngle);
  const capeStretch = 1 + Math.min(0.18, Math.abs(rigState.capeSpring.getTipAngle()) * 0.15);
  ctx.scale(capeStretch, 1);
  drawPart(ctx, assets[`char_${skin}_cape`], 25, 29, 0.72, 0.14);
  ctx.restore();

  // 2. Back Arm (supports weapon barrel)
  const aimRad = -(unit.aimAngleDeg * Math.PI) / 180;
  const recoilPx = rigState.recoilSpring.value * (animFamily === 'musket' ? 0.95 : 0.55);
  const armSway = frozen ? 0 : Math.sin(timeSec * 2.4) * 0.04;
  let weaponRot = aimRad + armSway;
  if (animFamily === 'thrown' && clampedCharge > 0.05) {
    weaponRot -= clampedCharge * 0.9;
  } else if (animFamily === 'sling' && clampedCharge > 0.05) {
    weaponRot = -1.35 + Math.sin(timeSec * (14 + clampedCharge * 34)) * 0.25;
  }
  if (rigState.animState === 'airborne') {
    weaponRot = -0.8 + Math.sin(timeSec * 18) * 0.45;
  } else if (rigState.animState === 'victory') {
    weaponRot = -1.15 + Math.sin(rigState.victoryPhaseRad) * 0.18;
  }

  ctx.save();
  ctx.translate(5, -6);
  ctx.rotate(weaponRot * 0.85);
  drawPart(ctx, assets[`char_${skin}_arm_back`], 16, 16, 0.35, 0.35);
  ctx.restore();

  ctx.restore(); // end pre-leg torso frame

  // 3. Back & Front Legs with curved elliptical stride Arcs (Principle #7: planted support foot stays on ground!)
  const backLegArcLift =
    rigState.walkBlend > 0.02 ? Math.max(0, -Math.cos(rigState.walkCycleRad)) * 3.8 * rigState.walkBlend : 0;
  const frontLegArcLift =
    rigState.walkBlend > 0.02 ? Math.max(0, Math.cos(rigState.walkCycleRad)) * 3.8 * rigState.walkBlend : 0;

  ctx.save();
  ctx.translate(-3.5, -11 - backLegArcLift);
  ctx.rotate(backLegAngle);
  drawPart(ctx, assets[`char_${skin}_leg_back`], 16, 16, 0.5, 0.25);
  ctx.restore();

  ctx.save();
  ctx.translate(3.5, -11 - frontLegArcLift);
  ctx.rotate(frontLegAngle);
  drawPart(ctx, assets[`char_${skin}_leg_front`], 16, 16, 0.5, 0.25);
  ctx.restore();

  // 4. Torso -> Head (Face + Hat) -> Front Arm -> Weapon
  ctx.save();
  ctx.translate(0, torsoY);
  ctx.rotate(torsoLean);

  // Torso
  drawPart(ctx, assets[`char_${skin}_torso`], 24, 24, 0.5, 0.55);

  // Head pivot
  const headAimTilt = clampNum(aimRad * 0.24, -0.3, 0.25);
  const headHitTilt = rigState.hurtTimerSec > 0 ? -0.22 : 0;
  const headLowHpNod = lowHp ? Math.sin(timeSec * 6.8) * 0.07 : 0;

  ctx.save();
  ctx.translate(1, -14);
  ctx.rotate(headAimTilt + headHitTilt + headLowHpNod);

  drawPart(ctx, assets[`char_${skin}_head`], 26, 26, 0.5, 0.58);

  // Face overlay (with eye blink squint when neutral)
  const faceImg = assets[`char_${skin}_face_${faceExpr}`];
  if (faceImg) {
    ctx.save();
    if (rigState.isBlinking && faceExpr === 'neutral' && !frozen) {
      ctx.translate(0, -1);
      ctx.scale(1, 0.72);
      ctx.translate(0, 1);
    }
    drawPart(ctx, faceImg, 26, 26, 0.5, 0.58);
    ctx.restore();
  }

  // Hat / Helmet accessory (driven by hat spring)
  ctx.save();
  ctx.translate(0, -9);
  ctx.rotate(rigState.hatSpring.value);
  drawPart(ctx, assets[`char_${skin}_hat`], 28, 21, 0.5, 0.72);
  ctx.restore();

  ctx.restore(); // end head

  // Front Arm + Weapon mount
  ctx.save();
  ctx.translate(-3, -5);
  ctx.rotate(weaponRot);

  // Weapon sprite with kickback recoil
  ctx.save();
  ctx.translate(5 - recoilPx, 1);
  drawPart(ctx, assets[weaponAssetKey] ?? assets['weapon_mortar'], 36, 20, 0.32, 0.54);

  if (usePremiumWeaponSkin && weaponSkinId) {
    const glowColor = WEAPON_SKIN_GLOW_COLOR[weaponSkinId] ?? '#22d3ee';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.26 + Math.sin(timeSec * 6) * 0.1;
    ctx.fillStyle = glowColor;
    ctx.beginPath();
    ctx.ellipse(14, -1, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (isActive && clampedCharge > 0.05 && unit.alive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const chargeRadius = 3 + clampedCharge * 8;
    const grad = ctx.createRadialGradient(23, -1, 0, 23, -1, chargeRadius);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, unit.ultimateArmed ? '#f43f5e' : '#facc15');
    grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(23, -1, chargeRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end weapon

  // Front arm overlays weapon grip
  drawPart(ctx, assets[`char_${skin}_arm_front`], 16, 16, 0.35, 0.35);
  ctx.restore(); // end frontArm

  ctx.restore(); // end torso
}

function drawFrozenOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  const grad = ctx.createLinearGradient(-18, -50, 18, 2);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0.62)');
  grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.45)');
  grad.addColorStop(1, 'rgba(2, 132, 199, 0.6)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.9)';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(-18, 2);
  ctx.lineTo(-20, -34);
  ctx.lineTo(-10, -52);
  ctx.lineTo(12, -50);
  ctx.lineTo(20, -32);
  ctx.lineTo(17, 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Diagonal crystal highlight
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + Math.sin(timeSec * 4) * 0.2})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, -40);
  ctx.lineTo(4, -22);
  ctx.moveTo(-6, -14);
  ctx.lineTo(10, -30);
  ctx.stroke();
  ctx.restore();
}

function drawBurningOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const phase = timeSec * 12 + i * 1.7;
    const fx = -10 + i * 7 + Math.sin(phase) * 2.5;
    const fy = -8 - ((phase * 9) % 30);
    const r = 4.5 + Math.sin(phase * 1.3) * 1.8;
    const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, r * 1.6);
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.92)');
    grad.addColorStop(0.45, 'rgba(249, 115, 22, 0.78)');
    grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy, r * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawShockedOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  const seed = Math.floor(timeSec * 20);
  for (let b = 0; b < 2; b++) {
    ctx.beginPath();
    let x = -14 + b * 22;
    let y = -42 + b * 6;
    ctx.moveTo(x, y);
    for (let s = 1; s <= 4; s++) {
      x += Math.sin(seed * 3.1 + b * 7 + s * 4.3) * 8;
      y += 9;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawShieldedOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  const pulse = 0.25 + Math.sin(timeSec * 4.5) * 0.08;
  const grad = ctx.createRadialGradient(-4, -30, 4, 0, -24, 29);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0.08)');
  grad.addColorStop(0.75, `rgba(56, 189, 248, ${pulse})`);
  grad.addColorStop(1, 'rgba(125, 211, 252, 0.72)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -24, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawOiledOverlay(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  for (let i = 0; i < 3; i++) {
    const dripY = -28 + ((timeSec * 16 + i * 11) % 28);
    const dripX = -8 + i * 8;
    ctx.beginPath();
    ctx.ellipse(dripX, dripY, 2.2, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawUltimateAura(ctx: CanvasRenderingContext2D, timeSec: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = 24 + Math.sin(timeSec * 9) * 3.5;
  const grad = ctx.createRadialGradient(0, -24, 6, 0, -24, r);
  grad.addColorStop(0, 'rgba(254, 240, 138, 0.12)');
  grad.addColorStop(0.65, 'rgba(249, 115, 22, 0.35)');
  grad.addColorStop(1, 'rgba(244, 63, 94, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, -24, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Companion Mascot hovering/perched cheerfully behind the Hero (+0 gameplay impact). */
function drawCompanionMascot(
  ctx: CanvasRenderingContext2D,
  assets: AssetImageMap,
  companionId: string,
  timeSec: number,
  chargeRatio: number,
): void {
  const fade = Math.max(0.28, 1 - chargeRatio * 0.68);
  if (companionId === 'pet_reindeer_stag') {
    const bob = Math.sin(timeSec * 3.8) * 5.0;
    const px = -26 + Math.cos(timeSec * 2.2) * 2.4;
    const py = -50 - bob;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(px, py);
    ctx.rotate(Math.sin(timeSec * 4.5) * 0.08);
    // Sparkling golden holiday aura behind reindeer
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 15);
    aura.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    aura.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Golden branching antlers
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3, -7);
    ctx.lineTo(-7, -14);
    ctx.moveTo(-5, -11);
    ctx.lineTo(-9, -11);
    ctx.moveTo(3, -7);
    ctx.lineTo(7, -14);
    ctx.moveTo(5, -11);
    ctx.lineTo(9, -11);
    ctx.stroke();
    // Warm reindeer body + crimson holiday scarf
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#291509';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(-1, 3, 8.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Crimson festive scarf ribbon fluttering
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(-8, -1, 13, 3.5, 1.5);
    ctx.fill();
    // Reindeer head + bright glowing ruby nose
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.ellipse(2, -4, 6.2, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Eye
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(4, -5, 1.1, 0, Math.PI * 2);
    ctx.fill();
    // Glowing red sleigh-leader nose!
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(8.2, -3.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecaca';
    ctx.beginPath();
    ctx.arc(7.6, -4.1, 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  const sprite = assets[companionId];
  if (!sprite) return;
  const isGroundPet = companionId === 'pet_siege_hound';
  const bob = isGroundPet
    ? Math.abs(Math.sin(timeSec * 4.8)) * 3.5
    : Math.sin(timeSec * 3.4) * 5.2;
  const px = isGroundPet ? -27 : -25 + Math.cos(timeSec * 2.1) * 2.5;
  const py = isGroundPet ? -13 - bob : -49 - bob;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(px, py);
  if (!isGroundPet) {
    ctx.rotate(Math.sin(timeSec * 5.2) * 0.08);
  }
  ctx.drawImage(sprite, -13, -13, 26, 26);
  ctx.restore();
}

/** Season 3 Mythic Santa Sovereign King — Grounded 3-Zone 12-Principles Articulation (ZERO idle floating!) */
function drawSantaSovereignRig(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  rigState: CharacterRigState,
  assets: AssetImageMap,
  santaSprite: HTMLImageElement,
  timeSec: number,
  chargeRatio: number,
  breathY: number,
  walkBounce: number,
  weaponAssetKey: string,
  usePremiumWeaponSkin: boolean,
  weaponSkinId?: string,
): void {
  const aspect = santaSprite.naturalWidth / Math.max(1, santaSprite.naturalHeight);
  const drawH = 66;
  const drawW = drawH * aspect;
  const srcW = santaSprite.naturalWidth;
  const srcH = santaSprite.naturalHeight;
  const lean = rigState.torsoLeanSpring.value * 0.45 + Math.sin(rigState.walkCycleRad) * rigState.walkBlend * 0.055;
  // Volume-preserving chest breathing anchored at ankle line (boots stay 100% planted on ground!)
  const breathScale = volumePreservingScale(1 + breathY * 0.022);
  const headLagRot = Math.sin(timeSec * 2.6 - 0.55) * 0.038 + rigState.hatSpring.value * 0.35;

  ctx.save();
  // Translate vertically ONLY on real stride bounce — ZERO vertical float during idle!
  ctx.translate(0, -walkBounce);
  ctx.rotate(lean);

  // Subtle festive golden-red aura beneath boots
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(0, -24, 4, 0, -24, 34);
  halo.addColorStop(0, 'rgba(254, 240, 138, 0.24)');
  halo.addColorStop(0.6, 'rgba(239, 68, 68, 0.12)');
  halo.addColorStop(1, 'rgba(239, 68, 68, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -24, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3-zone grounded draw (planted boots + breathing torso + overlapping-action crown/head)
  const bootFrac = 0.22;
  const headFrac = 0.38;
  const midFrac = 1 - bootFrac - headFrac;
  const bootH = drawH * bootFrac;
  const midH = drawH * midFrac;
  const headH = drawH * headFrac;
  const srcBootY = Math.round(srcH * (1 - bootFrac));
  const srcMidY = Math.round(srcH * headFrac);

  // Boots locked firmly to y = 2
  ctx.drawImage(
    santaSprite,
    0,
    srcBootY - 2,
    srcW,
    srcH - srcBootY + 2,
    -drawW * 0.5,
    -bootH + 1,
    drawW,
    bootH + 1,
  );
  // Elastic breathing torso pivoting at ankle line
  ctx.save();
  ctx.translate(0, -bootH + 2);
  ctx.scale(breathScale.sx, breathScale.sy);
  ctx.drawImage(
    santaSprite,
    0,
    srcMidY - 2,
    srcW,
    srcBootY - srcMidY + 4,
    -drawW * 0.5,
    -midH - 1,
    drawW,
    midH + 3,
  );
  // Phase-lagged head & crown
  ctx.save();
  ctx.translate(0, -midH + 1);
  ctx.rotate(headLagRot);
  ctx.drawImage(
    santaSprite,
    0,
    0,
    srcW,
    srcMidY + 3,
    -drawW * 0.5,
    -headH - 1,
    drawW,
    headH + 2,
  );
  ctx.restore();
  ctx.restore();

  // Articulated aimed weapon held at royal crimson glove height
  const weaponSprite = assets[weaponAssetKey] ?? assets[`weapon_${unit.weaponId}`];
  if (weaponSprite) {
    const aimRad = -(unit.aimAngleDeg * Math.PI) / 180;
    const recoil = rigState.recoilSpring.value * 0.55;
    ctx.save();
    ctx.translate(8, -28 + breathY * 0.5);
    ctx.rotate(aimRad);
    ctx.translate(-recoil - chargeRatio * 2.5, 0);
    if (usePremiumWeaponSkin && weaponSkinId && WEAPON_SKIN_GLOW_COLOR[weaponSkinId]) {
      ctx.shadowColor = WEAPON_SKIN_GLOW_COLOR[weaponSkinId]!;
      ctx.shadowBlur = 10;
    }
    ctx.drawImage(weaponSprite, -8, -12, 34, 24);
    ctx.restore();
  }

  // Orbiting holiday snow-star twinkles around Santa Sovereign
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const a = timeSec * 2.2 + i * 2.1;
    const sx = Math.cos(a) * 20;
    const sy = -36 + Math.sin(a * 1.4) * 16;
    ctx.fillStyle = i === 0 ? '#fef08a' : i === 1 ? '#ffffff' : '#4ade80';
    ctx.globalAlpha = 0.5 + Math.sin(timeSec * 5 + i) * 0.35;
    ctx.beginPath();
    ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/** Rotating arcane summoning sigil beneath Hero boots during magical spell casts. */
function drawArcaneGroundCircle(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  color: string,
  intensity: number,
): void {
  const alpha = Math.min(0.85, intensity * 0.9);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 1, 24 + intensity * 7, 7.5 + intensity * 2.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Orbiting rune pips
  for (let i = 0; i < 4; i++) {
    const a = timeSec * 4.2 + (i * Math.PI) / 2;
    const rx = Math.cos(a) * (23 + intensity * 6);
    const ry = 1 + Math.sin(a) * (7 + intensity * 2);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Miniature wooden Onager Catapult / Counterweight Trabuco deployed beside Hero for siege weapons! */
function drawDeployableSiegeEngine(
  ctx: CanvasRenderingContext2D,
  weaponId: UnitState['weaponId'],
  chargeRatio: number,
  fireTimerSec: number,
  accentColor: string,
): void {
  const isTrebuchet = weaponId === 'gravity_mortar';
  const snapped = fireTimerSec > 0.14;
  // Arm cranks downward as chargeRatio rises 0 -> 1, then snaps high on fire!
  const armAngle = snapped ? -1.35 : -0.42 + chargeRatio * 0.82;

  ctx.save();
  ctx.translate(22, 0);

  // Heavy timber chassis + spoked wheels
  ctx.fillStyle = '#78350f';
  ctx.strokeStyle = '#121826';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-14, -7, 28, 5.5, 2);
  ctx.fill();
  ctx.stroke();

  // A-frame wooden upright supports
  ctx.beginPath();
  ctx.moveTo(-8, -7);
  ctx.lineTo(0, isTrebuchet ? -24 : -17);
  ctx.lineTo(8, -7);
  ctx.closePath();
  ctx.fillStyle = '#92400e';
  ctx.fill();
  ctx.stroke();

  // Articulated swinging siege arm + boulder/counterweight
  ctx.save();
  ctx.translate(0, isTrebuchet ? -21 : -13);
  ctx.rotate(armAngle);
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(isTrebuchet ? -11 : -4, 0);
  ctx.lineTo(17, 0);
  ctx.stroke();

  if (isTrebuchet) {
    // Swinging iron counterweight box
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#121826';
    ctx.lineWidth = 1.3;
    ctx.fillRect(-14, -2, 6, 8);
    ctx.strokeRect(-14, -2, 6, 8);
  }
  if (!snapped) {
    // Loaded flaming boulder / Greek-fire pot in throwing cup
    ctx.fillStyle = accentColor;
    ctx.strokeStyle = '#121826';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(17, -2, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Two brass-hub wooden siege wheels
  for (const wx of [-9, 9]) {
    ctx.fillStyle = '#713f12';
    ctx.strokeStyle = '#121826';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(wx, -2.2, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(wx, -2.2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Per-weapon dynamic visual choreography overlays (Bow draw, Funda whirl, Musket smoke, Arcane orb). */
function drawWeaponAnimFlourish(
  ctx: CanvasRenderingContext2D,
  unit: UnitState,
  rigState: CharacterRigState,
  animFamily: WeaponAnimFamily,
  weaponColor: string,
  trailColor: string,
  timeSec: number,
  chargeRatio: number,
): void {
  const aimRad = -(unit.aimAngleDeg * Math.PI) / 180;

  if (animFamily === 'sling' && chargeRatio > 0.04) {
    // Accelerating overhead whirling Funda sling circle!
    const speed = 15 + chargeRatio * 42;
    const angle = timeSec * speed;
    const rx = 15 + chargeRatio * 5;
    const ry = 6 + chargeRatio * 2;
    const cx = 3;
    const cy = -54;
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.28 + chargeRatio * 0.55})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.15, 0, Math.PI * 2);
    ctx.stroke();
    const sx = cx + Math.cos(angle) * rx;
    const sy = cy + Math.sin(angle) * ry;
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -34);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#121826';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (animFamily === 'bow' && chargeRatio > 0.05) {
    // Dynamic drawn bowstring tension & glowing arrow tip pulling back!
    ctx.save();
    ctx.translate(6, -32);
    ctx.rotate(aimRad);
    const pullBack = chargeRatio * 14;
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(14, -13);
    ctx.lineTo(10 - pullBack, 0);
    ctx.lineTo(14, 13);
    ctx.stroke();
    // Glowing broadhead arrow tip
    ctx.fillStyle = trailColor;
    ctx.beginPath();
    ctx.arc(24 - pullBack * 0.35, 0, 2.5 + chargeRatio * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (animFamily === 'musket' && rigState.fireTimerSec > 0.02) {
    // Billowing white-gray medieval black-powder smoke plume on Flintlock / Blunderbuss discharge!
    const t = 1 - rigState.fireTimerSec / 0.34;
    ctx.save();
    ctx.translate(8, -32);
    ctx.rotate(aimRad);
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.78);
    ctx.fillStyle = '#e2e8f0';
    for (let i = 0; i < 3; i++) {
      const puffX = 28 + t * (22 + i * 11);
      const puffY = (i - 1) * (4 + t * 9);
      const puffR = 4.5 + t * 8.5 - i * 0.8;
      ctx.beginPath();
      ctx.arc(puffX, puffY, Math.max(2, puffR), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (animFamily === 'arcane_staff' && chargeRatio > 0.05) {
    // Expanding glowing elemental crystal orb above wizard staff tip!
    ctx.save();
    ctx.translate(6, -32);
    ctx.rotate(aimRad);
    ctx.globalCompositeOperation = 'lighter';
    const orbR = 4 + chargeRatio * 9;
    const grad = ctx.createRadialGradient(28, 0, 0, 28, 0, orbR);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, trailColor);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(28, 0, orbR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (animFamily === 'thrown' && rigState.fireTimerSec > 0.1) {
    // Sweeping steel blade follow-through arc!
    const alpha = (rigState.fireTimerSec / 0.34) * 0.75;
    ctx.save();
    ctx.translate(6, -32);
    ctx.rotate(aimRad);
    ctx.strokeStyle = weaponColor;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(4, 0, 24, -0.9, 0.7);
    ctx.stroke();
    ctx.restore();
  }
}
