// Fair 3-Tier (Easy / Medium / Hard) × 3-Archetype (Sniper / Demolitionist / Tactician) Tactical AI.
// Receives ONLY read-only AIWorldSnapshot, returns ONLY standard GameCommand[].

import { MAX_POWER, MIN_POWER, TERRAIN_MAT } from '@shared/constants';
import type { AIWorldSnapshot, GameCommand, UnitState } from '@shared/types';
import {
  clamp,
  getAIConfig,
  getWeaponConfig,
  Mulberry32,
  TerrainBitmask,
} from '@core/index';
import { solveBallisticShot, solveTeleportEscape } from './ballisticsSolver';

export interface AIDecision {
  commands: GameCommand[];
  intent: string;
}

export function decideAITurnCommands(
  snapshot: AIWorldSnapshot,
  localJitterSeed = 1337,
): AIDecision {
  const unit = snapshot.activeUnit;
  const aiCfg = getAIConfig();
  const difficulty = unit.aiDifficulty ?? 'medium';
  const archetype = unit.aiArchetype ?? 'sniper';
  const baseDiffProf = aiCfg.difficulties[difficulty];
  const archProf = aiCfg.archetypes[archetype];
  const isStoryEnemy = snapshot.mode === 'story' && unit.team === 'bravo';
  const diffProf = isStoryEnemy
    ? {
        ...baseDiffProf,
        angleJitterDeg:
          difficulty === 'easy' ? 9.2 : difficulty === 'medium' ? 4.6 : 1.9,
        powerJitter:
          difficulty === 'easy' ? 13.8 : difficulty === 'medium' ? 7.2 : 3.1,
        // Never deliberately hunt pitfall KOs under the player's feet in early/mid Story quests!
        huntsPitfalls: difficulty === 'hard' && baseDiffProf.huntsPitfalls,
        // Keep Story enemies fair: no offensive combo spam on Easy/Medium!
        usesCombos: difficulty === 'hard',
      }
    : baseDiffProf;

  // Purely local PRNG for human-like difficulty jitter (NEVER reads engine RNG!)
  const localRng = new Mulberry32(
    (localJitterSeed ^ (snapshot.turnNumber * 2654435761) ^ (snapshot.tick * 40503)) >>> 0,
  );

  const terrain = new TerrainBitmask(
    snapshot.terrainWidth,
    snapshot.terrainHeight,
    snapshot.terrainData,
  );
  const weapon = getWeaponConfig(unit.weaponId);
  const commands: GameCommand[] = [];
  let apBudget = unit.ap;

  const enemies = snapshot.units.filter((u) => u.alive && u.team !== unit.team);
  if (enemies.length === 0) {
    return { commands: [{ type: 'SKIP_TURN', unitId: unit.id }], intent: 'no_enemies' };
  }

  // ---------------------------------------------------------------------------
  // 1. SURVIVAL: Paper Plane Teleport escape when own ground is dangerously thin (< escapeThinGroundPx)
  // ---------------------------------------------------------------------------
  const ownGroundThickness = terrain.getGroundThickness(unit.x, unit.y, 120);
  const nearRisingHazard = unit.y >= snapshot.suddenDeathWaterY - 58;
  const voidOrHazardBelow =
    ownGroundThickness > 0 &&
    ownGroundThickness < archProf.escapeThinGroundPx &&
    !terrain.isSolid(unit.x, unit.y + ownGroundThickness + 28);

  if (
    diffProf.usesItems &&
    unit.itemUses.paper_plane > 0 &&
    apBudget >= 30 &&
    (voidOrHazardBelow || nearRisingHazard)
  ) {
    const escapeSol = solveTeleportEscape(snapshot, terrain, unit, weapon);
    if (escapeSol) {
      if (escapeSol.facing !== unit.facing) {
        commands.push({ type: 'MOVE', unitId: unit.id, direction: escapeSol.facing, steps: 1 });
      }
      commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'paper_plane' });
      commands.push({
        type: 'FIRE',
        unitId: unit.id,
        angleDeg: escapeSol.angleDeg,
        power: escapeSol.power,
      });
      return { commands, intent: 'teleport_pit_escape' };
    }
  }

  // ---------------------------------------------------------------------------
  // 2. SURVIVAL: Smart Heal (< healThreshold HP) or Shield
  // ---------------------------------------------------------------------------
  const hpRatio = unit.hp / Math.max(1, unit.maxHp);
  if (diffProf.usesItems && hpRatio < archProf.healThreshold) {
    if (unit.itemUses.heal > 0 && apBudget >= 40) {
      commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'heal' });
      apBudget -= 40;
    } else if (unit.itemUses.shield > 0 && apBudget >= 35 && unit.shieldHp < 60) {
      commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'shield' });
      apBudget -= 35;
    }
  }

  // ---------------------------------------------------------------------------
  // 3. TARGET SELECTION: Score enemies by HP, pitfall vulnerability (<40px), and elemental triggers
  // ---------------------------------------------------------------------------
  interface TargetEval {
    enemy: Readonly<UnitState>;
    score: number;
    pitfallOpportunity: boolean;
    reactionOpportunity: boolean;
    enemyGroundThickness: number;
  }

  const evals: TargetEval[] = enemies.map((enemy) => {
    const groundThick = terrain.getGroundThickness(enemy.x, enemy.y, 120);
    const dropBelow =
      groundThick > 0 &&
      groundThick < (archetype === 'demolitionist' ? 56 : 42) &&
      !terrain.isSolid(enemy.x, enemy.y + groundThick + 25);

    const onOil =
      enemy.statuses.some((s) => s.type === 'oiled') ||
      terrain.hasMaterialNear(enemy.x, enemy.y, 44, TERRAIN_MAT.OIL_SURFACE);
    const nearWater =
      enemy.y >= snapshot.suddenDeathWaterY - 65 ||
      terrain.hasMaterialNear(enemy.x, enemy.y, 68, TERRAIN_MAT.WATER_HAZARD);

    const reactionOpportunity =
      (weapon.element === 'fire' && onOil) ||
      (weapon.element === 'lightning' && nearWater) ||
      weapon.element === 'ice';

    let score = 100;
    // Prefer low HP enemies for eliminations
    score += (1 - enemy.hp / Math.max(1, enemy.maxHp)) * 65;
    // Slight preference for mid-range unobstructed shots
    const dist = Math.hypot(enemy.x - unit.x, enemy.y - unit.y);
    score -= dist * 0.025;

    if (diffProf.huntsPitfalls && dropBelow) {
      score += 75 * archProf.pitfallWeight;
    }
    if (diffProf.usesReactions && reactionOpportunity) {
      score += 55 * archProf.reactionWeight;
    }

    return {
      enemy,
      score,
      pitfallOpportunity: diffProf.huntsPitfalls && dropBelow,
      reactionOpportunity: diffProf.usesReactions && reactionOpportunity,
      enemyGroundThickness: groundThick,
    };
  });

  evals.sort((a, b) => b.score - a.score);
  const chosen = evals[0]!;
  const target = chosen.enemy;

  // ---------------------------------------------------------------------------
  // 4. WIND REVERSAL TACTIC (Tactician / strong opposing headwind)
  // ---------------------------------------------------------------------------
  const dirToTarget: 1 | -1 = target.x >= unit.x ? 1 : -1;
  const strongHeadwind = snapshot.wind * dirToTarget <= -5.5;
  let effectiveSnapshot = snapshot;
  if (
    diffProf.usesItems &&
    strongHeadwind &&
    unit.itemUses.wind_reversal > 0 &&
    apBudget >= 25 &&
    (archetype === 'tactician' || difficulty === 'hard')
  ) {
    commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'wind_reversal' });
    apBudget -= 25;
    effectiveSnapshot = { ...snapshot, wind: -snapshot.wind };
  }

  // ---------------------------------------------------------------------------
  // 5. DIGGING / ELEMENTAL / COMBO / ULTIMATE DECISIONS
  // ---------------------------------------------------------------------------
  let intent = 'standard_shot';
  let aimUnderFeet = false;

  if (chosen.pitfallOpportunity) {
    intent = 'digging_pitfall_kill';
    aimUnderFeet = true;
    if (diffProf.usesItems && unit.itemUses.digging_charge > 0 && apBudget >= 35) {
      commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'digging_charge' });
      apBudget -= 35;
    }
  } else if (chosen.reactionOpportunity) {
    intent = 'elemental_reaction';
  }

  // Face target if needed before solving & firing (only costs 2 AP)
  let workingUnit = unit;
  if (dirToTarget !== unit.facing && apBudget >= 2) {
    commands.push({ type: 'MOVE', unitId: unit.id, direction: dirToTarget, steps: 1 });
    apBudget -= 2;
    workingUnit = { ...unit, facing: dirToTarget };
  }

  // Solve ballistic trajectory strictly from public snapshot
  const solution = solveBallisticShot(
    effectiveSnapshot,
    terrain,
    workingUnit,
    target.x,
    target.y,
    weapon,
    {
      preferHighAngle: archProf.preferHighAngle && !aimUnderFeet,
      solverSamples: diffProf.solverSamples,
      aimUnderFeet,
    },
  );

  // Arm Rage Ultimate whenever full and shot looks accurate & safe!
  if (unit.rage >= unit.maxRage && solution.selfSafe && solution.missDistance < 75 && !isStoryEnemy) {
    commands.push({ type: 'ARM_ULTIMATE', unitId: unit.id, armed: true });
    intent = 'ultimate_pow';
  } else if (diffProf.usesCombos && solution.selfSafe && solution.missDistance < 65) {
    // In Story Mode, even Hard enemies stick to a fair single +50% DMG boost rather than Triple Shot / Double Turn spam
    if (isStoryEnemy) {
      if (apBudget >= 35 && snapshot.turnNumber >= 4) {
        commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'damage_50' });
        apBudget -= 35;
      }
    } else if (archetype === 'demolitionist') {
      if (apBudget >= 50 && (chosen.pitfallOpportunity || weapon.carveRadius >= 42)) {
        commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'triple_shot' });
        apBudget -= 50;
      } else if (diffProf.usesItems && unit.itemUses.digging_charge > 0 && apBudget >= 35) {
        commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'digging_charge' });
        apBudget -= 35;
      }
    } else if (archetype === 'sniper') {
      if (apBudget >= 35) {
        commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'damage_50' });
        apBudget -= 35;
      }
      if (diffProf.usesItems && unit.itemUses.power_boost > 0 && apBudget >= 40) {
        commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'power_boost' });
        apBudget -= 40;
      }
    } else {
      // Tactician: uses Double Turn for two-step Oil+Fire or burst plays, or +50% DMG
      if (apBudget >= 55 && target.hp > 220) {
        commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'double_turn' });
        apBudget -= 55;
      } else if (apBudget >= 35) {
        commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'damage_50' });
        apBudget -= 35;
      }
    }
  }

  // Apply difficulty-scaled human-like execution jitter
  const angleNoise = localRng.nextFloat(-diffProf.angleJitterDeg, diffProf.angleJitterDeg);
  const powerNoise = localRng.nextFloat(-diffProf.powerJitter, diffProf.powerJitter);

  const finalAngle = clamp(
    Math.round((solution.angleDeg + angleNoise) * 10) / 10,
    weapon.minAngleDeg,
    weapon.maxAngleDeg,
  );
  const finalPower = clamp(
    Math.round((solution.power + powerNoise) * 10) / 10,
    MIN_POWER,
    MAX_POWER,
  );

  commands.push({
    type: 'FIRE',
    unitId: unit.id,
    angleDeg: finalAngle,
    power: finalPower,
  });

  return { commands, intent };
}
