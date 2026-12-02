// Pure deterministic 60 Hz physics for projectiles, unit grounding, slope climbing, fall damage, and trajectory prediction.
// ZERO DOM, Canvas, React, or WebAudio imports.

import {
  FIXED_DT,
  TERRAIN_MAT,
  UNIT_MAX_CLIMB_PX,
  UNIT_MOVE_SPEED,
  UNIT_RADIUS,
} from '@shared/constants';
import type { ProjectileState, UnitState, Vec2, WeaponConfig } from '@shared/types';
import type { PhysicsConfig } from './configLoader';
import { TerrainBitmask, isSolidMaterial } from './terrain';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Converts a unit's local elevation angle (degrees above forward slope tangent) into world velocity radians.
 * Canvas coordinates: +X right, +Y down. 0 rad = right, -PI/2 = straight up.
 */
export function computeWorldAngleRad(
  facing: 1 | -1,
  slopeAngleRad: number,
  localAngleDeg: number,
): number {
  const localRad = (localAngleDeg * Math.PI) / 180;
  if (facing === 1) {
    return slopeAngleRad - localRad;
  }
  return Math.PI + slopeAngleRad + localRad;
}

export function getMuzzlePosition(unit: Pick<UnitState, 'x' | 'y'>, worldAngleRad: number): Vec2 {
  const shoulderY = unit.y - 24;
  return {
    x: unit.x + Math.cos(worldAngleRad) * 20,
    y: shoulderY + Math.sin(worldAngleRad) * 20,
  };
}

export function computeLaunchVelocity(
  worldAngleRad: number,
  power: number,
  weapon: WeaponConfig,
  physics: PhysicsConfig,
): Vec2 {
  const speed = power * physics.powerToSpeedScale * weapon.speedMultiplier;
  return {
    x: Math.cos(worldAngleRad) * speed,
    y: Math.sin(worldAngleRad) * speed,
  };
}

export interface ProjectileStepOutcome {
  hit: boolean;
  outOfBounds: boolean;
  splitTriggered: boolean;
  hitX: number;
  hitY: number;
  hitMaterial: number;
  directHitUnitId?: string;
  bounced: boolean;
}

/**
 * Advances one projectile by a single deterministic 60 Hz tick with sub-step collision checks.
 */
export function stepProjectile(
  proj: ProjectileState,
  weapon: WeaponConfig,
  wind: number,
  physics: PhysicsConfig,
  terrain: TerrainBitmask,
  units: readonly UnitState[],
  suddenDeathWaterY: number,
): ProjectileStepOutcome {
  const dt = FIXED_DT;
  const prevX = proj.x;
  const prevY = proj.y;
  const prevVy = proj.vy;

  // Apply wind, gravity, air drag, and weapon-specific forces (boomerang hook)
  const windAx = wind * physics.windAccelScale * weapon.windFactor;
  const gravAy = physics.gravity * weapon.gravityFactor;
  const drag = Math.max(0, 1 - physics.airDrag * dt);

  let vx = (proj.vx + windAx * dt) * drag;
  let vy = (proj.vy + gravAy * dt) * drag;

  if (weapon.boomerangAccel > 0 && proj.ageTicks > 18 && !proj.isTeleport) {
    // Boomerang hooks back opposite its initial horizontal launch sign
    vx -= proj.boomerangSign * weapon.boomerangAccel * dt;
  }

  const nextX = prevX + vx * dt;
  const nextY = prevY + vy * dt;
  proj.vx = vx;
  proj.vy = vy;
  proj.ageTicks++;

  // Apex split detection for Cluster Bomb (transitions from rising to falling)
  let splitTriggered = false;
  if (
    weapon.splitAtApex &&
    !proj.hasSplit &&
    !proj.isSubmunition &&
    !proj.isTeleport &&
    prevVy < 0 &&
    vy >= 0 &&
    proj.ageTicks >= 10
  ) {
    proj.hasSplit = true;
    splitTriggered = true;
  }

  // Out of bounds / timeout check
  if (
    proj.ageTicks >= proj.maxTicks ||
    nextX < -120 ||
    nextX > terrain.width + 120 ||
    nextY > terrain.height + 60
  ) {
    proj.x = nextX;
    proj.y = nextY;
    proj.active = false;
    return {
      hit: false,
      outOfBounds: true,
      splitTriggered: false,
      hitX: nextX,
      hitY: nextY,
      hitMaterial: TERRAIN_MAT.AIR,
      bounced: false,
    };
  }

  // Sub-step along segment (prev -> next) in ~4px increments to eliminate tunneling
  const dx = nextX - prevX;
  const dy = nextY - prevY;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.min(8, Math.ceil(dist / 4)));

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const sx = prevX + dx * t;
    const sy = prevY + dy * t;

    // Sudden Death rising hazard / map water-lava collision
    if (sy >= suddenDeathWaterY) {
      proj.x = sx;
      proj.y = sy;
      proj.active = false;
      return {
        hit: true,
        outOfBounds: false,
        splitTriggered: false,
        hitX: sx,
        hitY: sy,
        hitMaterial: TERRAIN_MAT.WATER_HAZARD,
        bounced: false,
      };
    }

    // Check direct unit collision (skip owner for initial 10 ticks so cannon clears barrel)
    for (const u of units) {
      if (!u.alive) continue;
      if (u.id === proj.ownerId && proj.ageTicks < 10) continue;
      const bodyRadius = u.isBoss ? 48 : UNIT_RADIUS + 3;
      const centerY = u.isBoss ? u.y - 44 : u.y - 22;
      const udx = sx - u.x;
      const udy = sy - centerY;
      if (udx * udx + udy * udy <= bodyRadius * bodyRadius) {
        proj.x = sx;
        proj.y = sy;
        proj.active = false;
        return {
          hit: true,
          outOfBounds: false,
          splitTriggered: false,
          hitX: sx,
          hitY: sy,
          hitMaterial: TERRAIN_MAT.STONE,
          directHitUnitId: u.id,
          bounced: false,
        };
      }
    }

    // Check terrain bitmask pixel
    if (sx >= 0 && sx < terrain.width && sy >= 0 && sy < terrain.height) {
      const mat = terrain.get(sx, sy);
      if (mat === TERRAIN_MAT.WATER_HAZARD || mat === TERRAIN_MAT.LAVA_HAZARD) {
        proj.x = sx;
        proj.y = sy;
        proj.active = false;
        return {
          hit: true,
          outOfBounds: false,
          splitTriggered: false,
          hitX: sx,
          hitY: sy,
          hitMaterial: mat,
          bounced: false,
        };
      }

      if (isSolidMaterial(mat)) {
        // Bunker Buster burrowing behavior (cannot burrow through BEDROCK)
        if (proj.burrowTicksLeft > 0 && mat !== TERRAIN_MAT.BEDROCK && !proj.isTeleport) {
          proj.burrowTicksLeft--;
          proj.vx *= 0.88;
          proj.vy *= 0.88;
          proj.x = sx;
          proj.y = sy;
          return {
            hit: false,
            outOfBounds: false,
            splitTriggered: false,
            hitX: sx,
            hitY: sy,
            hitMaterial: mat,
            bounced: false,
          };
        }

        // Ricochet Disc bouncing behavior (proximity-detonates if enemy is right next to bounce!)
        if (proj.bouncesLeft > 0 && !proj.isTeleport) {
          const nearEnemy = units.some(
            (u) =>
              u.alive &&
              u.team !== proj.team &&
              Math.hypot(u.x - sx, u.y - 22 - sy) <= weapon.blastRadius * 1.15,
          );
          if (!nearEnemy) {
            proj.bouncesLeft--;
            const normal = estimateSurfaceNormal(terrain, sx, sy);
            const dot = proj.vx * normal.x + proj.vy * normal.y;
            proj.vx = (proj.vx - 2 * dot * normal.x) * 0.78;
            proj.vy = (proj.vy - 2 * dot * normal.y) * 0.78;
            // Push out slightly along normal to avoid sticking
            proj.x = prevX + normal.x * 3;
            proj.y = prevY + normal.y * 3;
            return {
              hit: false,
              outOfBounds: false,
              splitTriggered: false,
              hitX: sx,
              hitY: sy,
              hitMaterial: mat,
              bounced: true,
            };
          }
        }

        proj.x = sx;
        proj.y = sy;
        proj.active = false;
        return {
          hit: true,
          outOfBounds: false,
          splitTriggered: false,
          hitX: sx,
          hitY: sy,
          hitMaterial: mat,
          bounced: false,
        };
      }
    }
  }

  proj.x = nextX;
  proj.y = nextY;
  return {
    hit: false,
    outOfBounds: false,
    splitTriggered,
    hitX: nextX,
    hitY: nextY,
    hitMaterial: TERRAIN_MAT.AIR,
    bounced: false,
  };
}

function estimateSurfaceNormal(terrain: TerrainBitmask, x: number, y: number): Vec2 {
  let nx = 0;
  let ny = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (terrain.isSolid(x + dx, y + dy)) {
        nx -= dx;
        ny -= dy;
      }
    }
  }
  const len = Math.hypot(nx, ny);
  if (len < 0.001) return { x: 0, y: -1 };
  return { x: nx / len, y: ny / len };
}

export interface UnitMoveResult {
  movedPx: number;
  apSpent: number;
}

/**
 * Moves a grounded unit horizontally along slopes (up to UNIT_MAX_CLIMB_PX per step).
 * Ice surface slides slightly farther! Frozen units cannot move.
 */
export function moveUnitOnTerrain(
  unit: UnitState,
  direction: -1 | 1,
  steps: number,
  terrain: TerrainBitmask,
): UnitMoveResult {
  if (!unit.alive || unit.isBoss) return { movedPx: 0, apSpent: 0 };
  if (unit.statuses.some((s) => s.type === 'frozen')) {
    return { movedPx: 0, apSpent: 0 };
  }

  unit.facing = direction;
  // steps === 0 turns facing cleanly in place without spending AP or stepping off ledges
  if (steps <= 0) {
    return { movedPx: 0, apSpent: 0 };
  }
  const clampedSteps = Math.max(1, Math.min(20, Math.round(steps)));
  const stepPx = UNIT_MOVE_SPEED * FIXED_DT * 2.2; // ~4.2px per command step
  let movedPx = 0;
  let apSpent = 0;

  for (let i = 0; i < clampedSteps; i++) {
    if (unit.ap < 2) break;
    const onIce = terrain.get(unit.x, unit.y + 1) === TERRAIN_MAT.ICE_SURFACE;
    const stride = onIce ? stepPx * 1.35 : stepPx;
    const targetX = clamp(unit.x + direction * stride, 24, terrain.width - 24);

    if (!unit.grounded) break;

    // Look for walkable surface within [-UNIT_MAX_CLIMB_PX, +UNIT_MAX_CLIMB_PX * 1.5]
    let foundY: number | null = null;
    const baseY = Math.round(unit.y);
    for (let dy = -UNIT_MAX_CLIMB_PX; dy <= UNIT_MAX_CLIMB_PX + 8; dy++) {
      const probeY = baseY + dy;
      if (probeY <= 4 || probeY >= terrain.height - 2) continue;
      if (terrain.isSolid(targetX, probeY) && !terrain.isSolid(targetX, probeY - 1)) {
        // Also ensure headroom isn't blocked
        if (!terrain.isSolid(targetX, probeY - 14)) {
          foundY = probeY;
          break;
        }
      }
    }

    if (foundY !== null) {
      movedPx += Math.abs(targetX - unit.x);
      unit.x = targetX;
      unit.y = foundY;
      unit.slopeAngleRad = terrain.getSlopeAngleRad(unit.x, unit.y);
      unit.ap = Math.max(0, unit.ap - 2);
      apSpent += 2;
    } else if (!terrain.isSolid(targetX, baseY + 2) && !terrain.isSolid(targetX, baseY - 10)) {
      // Stepping off a ledge into air
      movedPx += Math.abs(targetX - unit.x);
      unit.x = targetX;
      unit.grounded = false;
      unit.fallStartY = unit.y;
      unit.ap = Math.max(0, unit.ap - 2);
      apSpent += 2;
      break;
    } else {
      // Blocked by steep wall
      break;
    }
  }

  return { movedPx, apSpent };
}

export interface UnitPhysicsOutcome {
  fellReason?: 'pitfall' | 'water' | 'lava' | 'fall_damage';
  fallDamage: number;
  ko: boolean;
}

function hasFooting(terrain: TerrainBitmask, x: number, footY: number): boolean {
  const iy = Math.floor(footY);
  return (
    terrain.isSolid(x, iy) ||
    terrain.isSolid(x - 5, iy) ||
    terrain.isSolid(x + 5, iy)
  );
}

/**
 * Advances unit gravity, grounding, knockback velocity, fall damage, and pitfall/hazard KO.
 */
export function stepUnitPhysics(
  unit: UnitState,
  physics: PhysicsConfig,
  terrain: TerrainBitmask,
  suddenDeathWaterY: number,
  mapHazardType: 'water' | 'lava' | 'void',
): UnitPhysicsOutcome {
  if (!unit.alive) return { fallDamage: 0, ko: false };

  // Boss hovers/anchors heavily in place (never pitfall-killed by tiny holes unless HP hits 0)
  if (unit.isBoss) {
    unit.vx = 0;
    unit.vy = 0;
    unit.grounded = true;
    return { fallDamage: 0, ko: false };
  }

  const dt = FIXED_DT;

  // Check if previously grounded unit lost footing (terrain carved beneath it!)
  if (unit.grounded && Math.abs(unit.vx) < 2 && Math.abs(unit.vy) < 2) {
    if (!hasFooting(terrain, unit.x, unit.y)) {
      unit.grounded = false;
      unit.fallStartY = unit.y;
      unit.airborneTime = 0;
    } else {
      unit.slopeAngleRad = terrain.getSlopeAngleRad(unit.x, unit.y);
      // Still check rising sudden death water / hazard
      if (unit.y >= suddenDeathWaterY) {
        return killByHazard(unit, mapHazardType === 'lava' ? 'lava' : 'water');
      }
      return { fallDamage: 0, ko: false };
    }
  }

  // Airborne or knocked-back motion
  unit.vy += physics.unitGravity * dt;
  unit.vx *= 0.96;
  const nextX = clamp(unit.x + unit.vx * dt, 14, terrain.width - 14);
  const nextY = unit.y + unit.vy * dt;

  // Horizontal wall check
  if (!terrain.isSolid(nextX, unit.y - 12)) {
    unit.x = nextX;
  } else {
    unit.vx *= -0.35;
  }

  // Vertical sub-step down/up
  const dy = nextY - unit.y;
  const vSteps = Math.max(1, Math.min(8, Math.ceil(Math.abs(dy) / 3)));
  const stepDy = dy / vSteps;

  for (let i = 0; i < vSteps; i++) {
    const probeY = unit.y + stepDy;

    // Pitfall below map bottom
    if (probeY >= terrain.height - 6) {
      unit.y = terrain.height - 2;
      unit.alive = false;
      unit.hp = 0;
      unit.koReason = 'pitfall';
      return { fellReason: 'pitfall', fallDamage: 9999, ko: true };
    }

    // Sudden death water or terrain hazard
    if (probeY >= suddenDeathWaterY) {
      unit.y = probeY;
      return killByHazard(unit, mapHazardType === 'lava' ? 'lava' : 'water');
    }
    const haz = terrain.isHazard(unit.x, probeY - 4);
    if (haz) {
      unit.y = probeY;
      return killByHazard(unit, haz);
    }

    // Landing on solid pixel while falling
    if (stepDy >= 0 && hasFooting(terrain, unit.x, probeY)) {
      unit.y = Math.floor(probeY);
      // Lift out if slightly embedded
      let lift = 0;
      while (lift < 10 && terrain.isSolid(unit.x, unit.y - 1)) {
        unit.y--;
        lift++;
      }
      unit.vx = 0;
      unit.vy = 0;
      unit.grounded = true;
      unit.slopeAngleRad = terrain.getSlopeAngleRad(unit.x, unit.y);
      const fallDist = unit.y - unit.fallStartY;
      unit.airborneTime = 0;
      unit.fallStartY = unit.y;

      if (fallDist > physics.fallDamageThresholdPx) {
        const dmg = Math.round((fallDist - physics.fallDamageThresholdPx) * physics.fallDamagePerPx);
        applyDirectFallDamage(unit, dmg);
        const ko = !unit.alive;
        if (ko) unit.koReason = 'pitfall';
        return { fellReason: 'fall_damage', fallDamage: dmg, ko };
      }
      return { fallDamage: 0, ko: false };
    }

    // Ceiling bump while flying upward
    if (stepDy < 0 && terrain.isSolid(unit.x, probeY - 34)) {
      unit.vy = 0;
      break;
    }

    unit.y = probeY;
  }

  unit.grounded = false;
  unit.airborneTime += dt;
  return { fallDamage: 0, ko: false };
}

function killByHazard(unit: UnitState, reason: 'water' | 'lava'): UnitPhysicsOutcome {
  unit.alive = false;
  unit.hp = 0;
  unit.koReason = 'hazard';
  return { fellReason: reason, fallDamage: 9999, ko: true };
}

function applyDirectFallDamage(unit: UnitState, amount: number): void {
  let remaining = amount;
  if (unit.shieldHp > 0) {
    const absorbed = Math.min(unit.shieldHp, remaining);
    unit.shieldHp -= absorbed;
    remaining -= absorbed;
  }
  unit.hp = Math.max(0, unit.hp - remaining);
  if (unit.hp <= 0) {
    unit.alive = false;
  }
}

export interface SimulatedShotResult {
  impactX: number;
  impactY: number;
  hitUnitId?: string;
  outOfBounds: boolean;
  flightTicks: number;
  points: Vec2[];
}

/**
 * Pure read-only ballistic simulator used by AI ballisticsSolver (and trajectory preview helper).
 * Runs the EXACT same Euler/wind/gravity/boomerang integration as stepProjectile without mutating state!
 */
export function simulateBallisticShot(
  originX: number,
  originY: number,
  worldAngleRad: number,
  power: number,
  weapon: WeaponConfig,
  wind: number,
  physics: PhysicsConfig,
  terrain: TerrainBitmask,
  units: readonly UnitState[],
  shooterId: string,
  suddenDeathWaterY: number,
  recordTrail = false,
): SimulatedShotResult {
  const vel = computeLaunchVelocity(worldAngleRad, power, weapon, physics);
  const proj: ProjectileState = {
    id: -1,
    ownerId: shooterId,
    team: 'alpha',
    weaponId: weapon.id,
    element: weapon.element,
    x: originX,
    y: originY,
    vx: vel.x,
    vy: vel.y,
    ageTicks: 0,
    maxTicks: physics.maxProjectileTicks,
    damageMultiplier: 1,
    carveMultiplier: 1,
    bouncesLeft: weapon.bounces,
    burrowTicksLeft: weapon.burrowTicks,
    hasSplit: false,
    isSubmunition: false,
    isUltimate: false,
    isTeleport: false,
    isAirStrikeBeacon: false,
    boomerangSign: vel.x >= 0 ? 1 : -1,
    active: true,
  };

  const points: Vec2[] = recordTrail ? [{ x: originX, y: originY }] : [];

  for (let t = 0; t < physics.maxProjectileTicks; t++) {
    const res = stepProjectile(proj, weapon, wind, physics, terrain, units, suddenDeathWaterY);
    if (recordTrail && (t % 2 === 0 || res.hit)) {
      points.push({ x: proj.x, y: proj.y });
    }
    if (res.hit || res.outOfBounds) {
      return {
        impactX: res.hitX,
        impactY: res.hitY,
        hitUnitId: res.directHitUnitId,
        outOfBounds: res.outOfBounds,
        flightTicks: t + 1,
        points,
      };
    }
  }

  return {
    impactX: proj.x,
    impactY: proj.y,
    outOfBounds: true,
    flightTicks: physics.maxProjectileTicks,
    points,
  };
}
