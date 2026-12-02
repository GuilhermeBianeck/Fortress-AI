// Fair headless ballistic solver that searches (facing, angleDeg, power) strictly via AIWorldSnapshot.
// Uses the exact same deterministic simulateBallisticShot integrator as the physics engine.

import { MAX_POWER, MIN_POWER, TERRAIN_MAT } from '@shared/constants';
import type { AIWorldSnapshot, UnitState, Vec2, WeaponConfig } from '@shared/types';
import {
  clamp,
  computeWorldAngleRad,
  getMuzzlePosition,
  getPhysicsConfig,
  simulateBallisticShot,
  TerrainBitmask,
} from '@core/index';

export interface BallisticSolution {
  facing: 1 | -1;
  angleDeg: number;
  power: number;
  predictedImpact: Vec2;
  missDistance: number;
  directHit: boolean;
  selfSafe: boolean;
}

export interface SolveOptions {
  preferHighAngle: boolean;
  solverSamples: number;
  aimUnderFeet?: boolean;
  avoidSelfRadius?: number;
}

export function solveBallisticShot(
  snapshot: AIWorldSnapshot,
  terrain: TerrainBitmask,
  shooter: Readonly<UnitState>,
  targetX: number,
  targetY: number,
  weapon: WeaponConfig,
  options: SolveOptions,
): BallisticSolution {
  const physics = getPhysicsConfig();
  const facing: 1 | -1 = targetX >= shooter.x ? 1 : -1;
  const aimY = options.aimUnderFeet ? targetY + 4 : targetY - 22;
  const selfSafeDist = options.avoidSelfRadius ?? Math.max(44, weapon.blastRadius * 0.72);

  // Build candidate angles respecting weapon's angle envelope
  const minA = weapon.minAngleDeg;
  const maxA = weapon.maxAngleDeg;
  const rawAngles = options.preferHighAngle
    ? [72, 66, 60, 52, 44, 34, 24]
    : [46, 38, 56, 30, 64, 22, 72];

  const candidateAngles: number[] = [];
  for (const a of rawAngles) {
    const ca = clamp(a, minA, maxA);
    if (!candidateAngles.some((x) => Math.abs(x - ca) < 2)) {
      candidateAngles.push(ca);
    }
  }
  if (candidateAngles.length === 0) {
    candidateAngles.push((minA + maxA) * 0.5);
  }

  // Number of power grid points scales with difficulty solverSamples
  const gridSteps = Math.max(6, Math.min(18, Math.round(options.solverSamples / 3.5)));
  const powerStep = (MAX_POWER - MIN_POWER) / gridSteps;

  const evalShot = (angleDeg: number, power: number): BallisticSolution => {
    const p = clamp(power, MIN_POWER, MAX_POWER);
    const a = clamp(angleDeg, minA, maxA);
    const worldRad = computeWorldAngleRad(facing, shooter.slopeAngleRad, a);
    const muzzle = getMuzzlePosition(shooter, worldRad);
    const sim = simulateBallisticShot(
      muzzle.x,
      muzzle.y,
      worldRad,
      p,
      weapon,
      snapshot.wind,
      physics,
      terrain,
      snapshot.units,
      shooter.id,
      snapshot.suddenDeathWaterY,
      false,
    );

    const selfDist = Math.hypot(sim.impactX - shooter.x, sim.impactY - (shooter.y - 22));
    const selfSafe = selfDist >= selfSafeDist;

    // For cluster bombs, account for forward spread after apex; for air strike, horizontal accuracy matters most
    let missDist: number;
    if (weapon.airStrikeMissiles > 0) {
      missDist = Math.abs(sim.impactX - targetX) + Math.abs(sim.impactY - aimY) * 0.25;
    } else {
      missDist = Math.hypot(sim.impactX - targetX, sim.impactY - aimY);
    }

    if (sim.outOfBounds) {
      missDist += 900;
    }
    const directHit =
      sim.hitUnitId !== undefined &&
      sim.hitUnitId !== shooter.id &&
      snapshot.units.some((u) => u.id === sim.hitUnitId && u.team !== shooter.team);

    if (directHit) {
      missDist = Math.min(missDist, 4);
    }

    // Penalize friendly fire or self-blasts heavily
    if (!selfSafe) {
      missDist += 600;
    }
    for (const ally of snapshot.units) {
      if (!ally.alive || ally.team !== shooter.team || ally.id === shooter.id) continue;
      if (Math.hypot(sim.impactX - ally.x, sim.impactY - (ally.y - 22)) < weapon.blastRadius * 0.85) {
        missDist += 450;
      }
    }

    return {
      facing,
      angleDeg: a,
      power: p,
      predictedImpact: { x: sim.impactX, y: sim.impactY },
      missDistance: missDist,
      directHit,
      selfSafe,
    };
  };

  let best: BallisticSolution | null = null;
  const topCandidates: BallisticSolution[] = [];

  // Stage 1: Coarse grid across candidate angles & power sweep
  for (const angle of candidateAngles) {
    let bestForAngle: BallisticSolution | null = null;
    for (let i = 0; i <= gridSteps; i++) {
      const power = MIN_POWER + i * powerStep;
      const sol = evalShot(angle, power);
      if (!bestForAngle || sol.missDistance < bestForAngle.missDistance) {
        bestForAngle = sol;
      }
      if (!best || sol.missDistance < best.missDistance) {
        best = sol;
      }
    }
    if (bestForAngle) {
      topCandidates.push(bestForAngle);
    }
  }

  // Stage 2: Fine refinement around top 2 angle-power neighborhoods (pinpoint accuracy for Medium/Hard!)
  topCandidates.sort((a, b) => a.missDistance - b.missDistance);
  const refineCount = options.solverSamples >= 30 ? 2 : 1;
  const refineIters = options.solverSamples >= 50 ? 6 : 4;

  for (let c = 0; c < Math.min(refineCount, topCandidates.length); c++) {
    let cur = topCandidates[c]!;
    let pStep = powerStep * 0.55;
    let aStep = 3.0;

    for (let iter = 0; iter < refineIters; iter++) {
      const neighbors: Array<[number, number]> = [
        [cur.angleDeg, cur.power - pStep],
        [cur.angleDeg, cur.power + pStep],
        [cur.angleDeg - aStep, cur.power],
        [cur.angleDeg + aStep, cur.power],
      ];
      let improved = false;
      for (const [na, np] of neighbors) {
        const s = evalShot(na, np);
        if (s.missDistance < cur.missDistance) {
          cur = s;
          improved = true;
        }
      }
      if (!improved) {
        pStep *= 0.5;
        aStep *= 0.5;
      } else {
        pStep *= 0.65;
        aStep *= 0.65;
      }
      if (cur.missDistance < 5 && cur.selfSafe) break;
    }

    if (!best || cur.missDistance < best.missDistance) {
      best = cur;
    }
  }

  return (
    best ?? {
      facing,
      angleDeg: clamp(45, minA, maxA),
      power: 55,
      predictedImpact: { x: targetX, y: targetY },
      missDistance: 999,
      directHit: false,
      selfSafe: true,
    }
  );
}

/** Finds a safe thick-ground destination for Paper Plane Teleport pit-escape. */
export function solveTeleportEscape(
  snapshot: AIWorldSnapshot,
  terrain: TerrainBitmask,
  shooter: Readonly<UnitState>,
  weapon: WeaponConfig,
): BallisticSolution | null {
  let bestSpot: { x: number; y: number; score: number } | null = null;

  for (let x = 160; x <= terrain.width - 160; x += 65) {
    if (Math.abs(x - shooter.x) < 110) continue;
    const surfY = terrain.findSurfaceY(x, 60);
    if (surfY === null || surfY >= snapshot.suddenDeathWaterY - 50) continue;
    const thickness = terrain.getGroundThickness(x, surfY, 120);
    if (thickness < 45) continue;
    const mat = terrain.get(x, surfY);
    if (mat === TERRAIN_MAT.OIL_SURFACE) continue;

    // Prefer thicker, higher ground closer to mid-field
    const score = thickness * 1.4 - surfY * 0.25 - Math.abs(x - shooter.x) * 0.12;
    if (!bestSpot || score > bestSpot.score) {
      bestSpot = { x, y: surfY, score };
    }
  }

  if (!bestSpot) return null;

  const sol = solveBallisticShot(snapshot, terrain, shooter, bestSpot.x, bestSpot.y, weapon, {
    preferHighAngle: true,
    solverSamples: 32,
    aimUnderFeet: true,
    avoidSelfRadius: 0,
  });

  if (sol.missDistance > 130) return null;
  return sol;
}
