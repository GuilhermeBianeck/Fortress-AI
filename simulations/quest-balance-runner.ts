// Fortress Battle — 2,100-Match Headless Story Campaign Quest Simulator (`npm run sim:quests`).
// Simulates all 20 Story Quests across 3 human skill profiles (Casual Beginner, Progressive Player,
// and Skilled 3-Star Hunter), feeds runs through PlatformDatabase.getAdminQuestBalanceReport,
// and prints detailed per-quest win rates, 0-shot deaths, pitfall deaths, turns, HP left, and stars.

import { performance } from 'node:perf_hooks';
import type { GameCommand, ItemId, WeaponId } from '@shared/types';
import {
  clamp,
  GameEngine,
  getWeaponConfig,
  Mulberry32,
  TerrainBitmask,
  type MatchInitOptions,
} from '@core/index';
import {
  computeWindExperienceProfile,
  resolveStoryStageWindScale,
} from '@gameplay/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';
import { solveBallisticShot } from '../src/ai/ballisticsSolver';
import {
  evaluateProObjective,
  STORY_MONSTERS,
  STORY_QUESTS,
  type StoryBattleMetrics,
  type StoryStageDef,
} from '../src/story';
import { PlatformDatabase } from '../server/db';

type PlayerPersona = 'casual' | 'progressive' | 'skilled';

interface SingleQuestRunResult {
  stage: number;
  persona: PlayerPersona;
  won: boolean;
  turns: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  remainingHpPct: number;
  diedBeforeShooting: boolean;
  koReason: string;
  starsEarned: 0 | 1 | 2 | 3;
  objectiveCompleted: boolean;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
}

const SEEDS_PER_PERSONA = 35; // 35 x 3 personas x 20 quests = 2,100 full simulated battles!

function buildHumanPersonaCommands(
  engine: GameEngine,
  stage: StoryStageDef,
  persona: PlayerPersona,
  rng: Mulberry32,
  shotsAlreadyFired: number,
  usedItemSoFar: number,
  usedModSoFar: number,
): { commands: GameCommand[]; usedItem: boolean; usedMod: boolean } {
  const snap = buildAIWorldSnapshot(engine);
  const unit = snap.activeUnit;
  const commands: GameCommand[] = [];
  let apBudget = unit.ap;
  let usedItem = false;
  let usedMod = false;

  const enemies = snap.units.filter((u) => u.alive && u.team !== unit.team);
  if (enemies.length === 0) {
    return { commands: [{ type: 'SKIP_TURN', unitId: unit.id }], usedItem: false, usedMod: false };
  }

  // Skilled & Progressive (after Stage 6 briefing) know how to switch oil_canister -> mortar after oiling enemy!
  let activeWeaponId: WeaponId = unit.weaponId;
  const anyEnemyOiled = enemies.some((e) => e.statuses.some((s) => s.type === 'oiled'));
  if (
    stage.objective.type === 'elemental_reaction' &&
    unit.weaponId === 'oil_canister' &&
    anyEnemyOiled &&
    (persona === 'skilled' || (persona === 'progressive' && rng.next() < 0.7))
  ) {
    commands.push({ type: 'SELECT_WEAPON', unitId: unit.id, weaponId: 'mortar' });
    activeWeaponId = 'mortar';
  }

  const weapon = getWeaponConfig(activeWeaponId);
  const hpRatio = unit.hp / Math.max(1, unit.maxHp);

  // Target lowest-HP threat (human focus-fire instinct; prioritize Dreadnought Boss after minions/sovereign or closest threat)
  const sortedEnemies = [...enemies].sort((a, b) => {
    const aScore = (a.isBoss ? 1.35 : 1.0) * a.hp;
    const bScore = (b.isBoss ? 1.35 : 1.0) * b.hp;
    return aScore - bScore;
  });
  const target = sortedEnemies[0]!;

  // 1. Defensive Survival (Heal / Shield)
  const healThresh = persona === 'casual' ? 0.34 : persona === 'progressive' ? 0.48 : 0.56;
  if (hpRatio < healThresh && unit.itemUses.heal > 0 && apBudget >= 40 + weapon.apCost) {
    commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'heal' });
    apBudget -= 40;
    usedItem = true;
  } else if (
    persona !== 'casual' &&
    hpRatio < 0.72 &&
    unit.shieldHp < 40 &&
    unit.itemUses.shield > 0 &&
    apBudget >= 35 + weapon.apCost &&
    rng.next() < (persona === 'skilled' ? 0.85 : 0.45)
  ) {
    commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: 'shield' });
    apBudget -= 35;
    usedItem = true;
  }

  // 2. Lesson / Objective item & modifier usage
  const wantsItemObjective =
    stage.objective.type === 'use_item' ||
    stage.objective.type === 'use_item_or_pitfall' ||
    stage.objective.type === 'use_item_or_modifier';
  const wantsModObjective =
    stage.objective.type === 'use_modifier' || stage.objective.type === 'use_item_or_modifier';

  if (!usedItem && wantsItemObjective && usedItemSoFar === 0) {
    const tryUse =
      persona === 'skilled' ? true : persona === 'progressive' ? rng.next() < 0.75 : rng.next() < 0.35;
    if (tryUse) {
      const candidateItems: Array<[ItemId, number]> =
        stage.objective.type === 'use_item_or_pitfall'
          ? [
              ['digging_charge', 35],
              ['power_boost', 40],
              ['shield', 35],
            ]
          : [
              ['power_boost', 40],
              ['shield', 35],
              ['digging_charge', 35],
            ];
      for (const [it, cost] of candidateItems) {
        if (unit.itemUses[it] > 0 && apBudget >= cost + weapon.apCost) {
          commands.push({ type: 'USE_ITEM', unitId: unit.id, itemId: it });
          apBudget -= cost;
          usedItem = true;
          break;
        }
      }
    }
  }

  // Face target if needed
  const dirToTarget: 1 | -1 = target.x >= unit.x ? 1 : -1;
  let workingUnit = { ...unit, weaponId: activeWeaponId };
  if (dirToTarget !== unit.facing && apBudget >= 2 + weapon.apCost) {
    commands.push({ type: 'MOVE', unitId: unit.id, direction: dirToTarget, steps: 1 });
    apBudget -= 2;
    workingUnit = { ...workingUnit, facing: dirToTarget };
  }

  // Escape thin crumbling ground or Boss laser/meteor telegraph if skilled/progressive
  const bossUnit = snap.units.find((u) => u.alive && u.isBoss);
  const inBossDanger =
    bossUnit?.telegraph &&
    Math.abs(bossUnit.telegraph.targetX - unit.x) < bossUnit.telegraph.radius * 0.85;
  if (inBossDanger && persona !== 'casual' && apBudget >= 14 + weapon.apCost) {
    const stepDir: 1 | -1 = unit.x > 420 ? -1 : 1;
    commands.push({ type: 'MOVE', unitId: unit.id, direction: stepDir, steps: 3 });
    apBudget -= 6;
  }

  // 3. Offensive Combo Modifier / Rage Ultimate
  if (unit.rage >= unit.maxRage && (persona !== 'casual' || rng.next() < 0.6)) {
    commands.push({ type: 'ARM_ULTIMATE', unitId: unit.id, armed: true });
  } else if (persona !== 'casual') {
    const shouldCombo =
      (wantsModObjective && usedModSoFar === 0) ||
      (persona === 'skilled' && apBudget >= 35 + weapon.apCost) ||
      (persona === 'progressive' && stage.stage >= 5 && rng.next() < 0.5 && apBudget >= 35 + weapon.apCost);
    if (shouldCombo && apBudget >= 35 + weapon.apCost) {
      commands.push({ type: 'TOGGLE_MODIFIER', unitId: unit.id, modifierId: 'damage_50' });
      apBudget -= 35;
      usedMod = true;
    }
  }

  // 4. Human Aiming with realistic error + shot-to-shot bracketing memory!
  const wantsHighAngle =
    (stage.objective.type === 'high_angle_hit' ||
      stage.objective.type === 'high_angle_or_reaction' ||
      stage.objective.type === 'pitfall_or_high_angle') &&
    persona !== 'casual';

  const terrain = new TerrainBitmask(snap.terrainWidth, snap.terrainHeight, snap.terrainData);
  const solverSamples = persona === 'skilled' ? 36 : persona === 'progressive' ? 22 : 14;
  const sol = solveBallisticShot(
    snap,
    terrain,
    workingUnit,
    target.x,
    target.isBoss ? target.y - 34 : target.y,
    weapon,
    {
      preferHighAngle: wantsHighAngle,
      solverSamples,
      aimUnderFeet: stage.objective.type === 'use_item_or_pitfall' && persona === 'skilled',
    },
  );

  // Base human error (shrinks by ~32% after shot 1 because human sees the previous-shot golden tick mark!)
  const bracketFactor = shotsAlreadyFired === 0 ? 1.0 : 0.68;
  let baseAngleErr: number;
  let basePowerErr: number;

  if (persona === 'casual') {
    baseAngleErr = 5.8;
    basePowerErr = 8.4;
  } else if (persona === 'progressive') {
    // Player naturally improves from Act I beginner to Act IV veteran!
    baseAngleErr = stage.act === 1 ? 4.8 : stage.act === 2 ? 3.6 : stage.act === 3 ? 2.7 : 2.1;
    basePowerErr = stage.act === 1 ? 6.8 : stage.act === 2 ? 5.2 : stage.act === 3 ? 3.9 : 3.0;
  } else {
    baseAngleErr = 1.5;
    basePowerErr = 2.2;
  }

  const aErr = rng.nextFloat(-baseAngleErr, baseAngleErr) * bracketFactor;
  const pErr = rng.nextFloat(-basePowerErr, basePowerErr) * bracketFactor;

  const finalAngle =
    Math.round(clamp(sol.angleDeg + aErr, weapon.minAngleDeg, weapon.maxAngleDeg) * 10) / 10;
  const finalPower = Math.round(clamp(sol.power + pErr, 5, 100) * 10) / 10;

  commands.push({
    type: 'FIRE',
    unitId: unit.id,
    angleDeg: finalAngle,
    power: finalPower,
  });

  return { commands, usedItem, usedMod };
}

function simulateSingleQuestRun(
  stage: StoryStageDef,
  persona: PlayerPersona,
  seed: number,
  withCampaignPerks: boolean,
): SingleQuestRunResult {
  const rng = new Mulberry32(seed ^ (stage.stage * 2654435761));
  const windProfile = computeWindExperienceProfile({
    storyStagesCompleted: Math.max(0, stage.stage - 1),
    localMatchesPlayed: persona === 'casual' ? 0 : Math.floor((stage.stage - 1) * 0.4),
  });
  const effectiveWindScale = resolveStoryStageWindScale(stage.stage, stage.windScale, windProfile);

  const actEnemyDmgScale =
    stage.act === 1 ? 0.56 : stage.act === 2 ? 0.7 : stage.act === 3 ? 0.82 : 0.9;
  const actEnemyCarveScale =
    stage.act === 1 ? 0.6 : stage.act === 2 ? 0.76 : stage.act === 3 ? 0.88 : 0.94;

  // Players progressing sequentially through Acts II-IV naturally unlock timed shields/AP & permanent supply grants
  const openingShield =
    withCampaignPerks && stage.stage >= 4 ? (stage.stage >= 8 ? 180 : 120) : 0;
  const apBonus = withCampaignPerks && stage.stage >= 6 ? 25 : 0;
  const extraItems: Partial<Record<ItemId, number>> =
    withCampaignPerks && stage.stage >= 3
      ? { shield: 1, wind_reversal: 1, power_boost: stage.stage >= 7 ? 1 : 0 }
      : {};

  const units: MatchInitOptions['units'] = [
    {
      id: 'player_1',
      name: `Sim_${persona}`,
      team: 'alpha',
      isAI: false,
      weaponId: stage.recommendedWeaponId,
      hp: stage.playerHp,
      startingShieldHp: openingShield,
      startingApBonus: apBonus,
      extraItemUses: extraItems,
    },
  ];

  if (stage.ally) {
    units.push({
      id: 'story_ally_1',
      name: stage.ally.name,
      team: 'alpha',
      isAI: true,
      aiDifficulty: stage.ally.aiDifficulty,
      aiArchetype: stage.ally.aiArchetype,
      weaponId: stage.ally.weaponId,
      hp: stage.ally.hp,
    });
  }

  stage.enemies.forEach((enemy, idx) => {
    const profile = STORY_MONSTERS[enemy.monsterId];
    units.push({
      id: `story_enemy_${idx + 1}`,
      name: enemy.name ?? profile.name,
      team: 'bravo',
      isAI: true,
      aiDifficulty: enemy.aiDifficulty,
      aiArchetype: enemy.aiArchetype,
      weaponId: enemy.weaponId,
      hp: enemy.hp,
      monsterId: enemy.monsterId,
      monsterScale: enemy.scale ?? profile.defaultScale,
      storyDamageScale: actEnemyDmgScale,
      storyCarveScale: actEnemyCarveScale,
    });
  });

  const engine = new GameEngine({
    seed,
    mapId: stage.mapId,
    mode: 'story',
    enableTurnTimer: false,
    windScale: effectiveWindScale,
    includeBossRaidUnit: stage.includeBossRaidUnit,
    units,
  });

  let usedItemCount = 0;
  let usedModCount = 0;
  let guard = 0;

  while (engine.getPhase() !== 'match_over' && guard < 24000) {
    if (engine.getPhase() === 'aiming') {
      const active = engine.getActiveUnit();
      if (active && !active.isBoss) {
        if (active.id === 'player_1') {
          const shotsSoFar = engine.state.stats.shotsFired['player_1'] ?? 0;
          const decision = buildHumanPersonaCommands(
            engine,
            stage,
            persona,
            rng,
            shotsSoFar,
            usedItemCount,
            usedModCount,
          );
          if (decision.usedItem) usedItemCount++;
          if (decision.usedMod) usedModCount++;
          for (const cmd of decision.commands) {
            engine.executeCommand(cmd);
          }
          if (engine.getPhase() === 'aiming') {
            engine.executeCommand({ type: 'SKIP_TURN', unitId: 'player_1' });
          }
        } else {
          // Allied AI or Story Enemy AI
          const snap = buildAIWorldSnapshot(engine);
          const aiDec = decideAITurnCommands(snap, seed + engine.state.turnNumber * 19);
          for (const cmd of aiDec.commands) {
            engine.executeCommand(cmd);
          }
          if (engine.getPhase() === 'aiming') {
            engine.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
          }
        }
      }
    }
    engine.stepTick();
    guard++;
  }

  const player = engine.getUnit('player_1')!;
  const won = engine.state.winnerTeam === 'alpha';
  const shotsFired = engine.state.stats.shotsFired['player_1'] ?? 0;
  const shotsHit = engine.state.stats.shotsHit['player_1'] ?? 0;
  const damageDealt = engine.state.stats.damageDealt['player_1'] ?? 0;
  const pitfallKills = engine.state.stats.pitfallKills['player_1'] ?? 0;
  const elementalReactions = engine.state.stats.elementalReactions['player_1'] ?? 0;
  const highAngleHits = engine.state.stats.highAngleHits['player_1'] ?? 0;
  const remainingHpPct =
    won && player.maxHp > 0 ? Math.round((Math.max(0, player.hp) / player.maxHp) * 100) : 0;

  const metrics: StoryBattleMetrics = {
    won,
    turns: engine.state.turnNumber,
    damageDealt,
    shotsFired,
    shotsHit,
    pitfallKills,
    elementalReactions,
    highAngleHits,
    usedItemCount,
    usedModifierCount: usedModCount,
    remainingHpPct,
    bossDefeated: engine.state.stats.bossDefeated,
  };

  const objectiveCompleted = won && evaluateProObjective(stage, metrics);
  const speedBonus = won && engine.state.turnNumber <= stage.twoStarTurnLimit;
  const starsEarned: 0 | 1 | 2 | 3 = !won
    ? 0
    : (1 + (objectiveCompleted ? 1 : 0) + (speedBonus ? 1 : 0)) as 1 | 2 | 3;

  return {
    stage: stage.stage,
    persona,
    won,
    turns: engine.state.turnNumber,
    shotsFired,
    shotsHit,
    damageDealt,
    remainingHpPct,
    diedBeforeShooting: !won && shotsFired === 0,
    koReason: won ? 'none' : (player.koReason ?? 'damage'),
    starsEarned,
    objectiveCompleted,
    pitfallKills,
    elementalReactions,
    highAngleHits,
  };
}

function main() {
  const t0 = performance.now();
  const db = new PlatformDatabase(':memory:');
  const personas: PlayerPersona[] = ['casual', 'progressive', 'skilled'];

  // Create virtual player accounts in :memory: DB to test real Admin Quest Balance Report aggregation
  const personaAccounts: Record<PlayerPersona, string[]> = {
    casual: [],
    progressive: [],
    skilled: [],
  };
  for (const p of personas) {
    for (let k = 0; k < 10; k++) {
      const g = db.createGuestAccount({ displayName: `${p}_${k + 1}` });
      personaAccounts[p].push(g.account.accountId);
    }
  }

  const byStagePersona = new Map<string, SingleQuestRunResult[]>();
  let totalRuns = 0;

  for (const stage of STORY_QUESTS) {
    for (const persona of personas) {
      const runs: SingleQuestRunResult[] = [];
      for (let s = 0; s < SEEDS_PER_PERSONA; s++) {
        const seed = 100_000 + stage.stage * 1009 + s * 7919 + (persona === 'casual' ? 1 : persona === 'progressive' ? 2 : 3);
        const withPerks = persona === 'skilled' ? true : persona === 'progressive' ? s % 2 === 0 : false;
        const res = simulateSingleQuestRun(stage, persona, seed, withPerks);
        runs.push(res);
        totalRuns++;

        // Feed realistic population weighting into Admin DB (Casual 30%, Progressive 50%, Skilled 20%)
        const includeInMixedPopulation =
          (persona === 'casual' && s < 12) ||
          (persona === 'progressive' && s < 20) ||
          (persona === 'skilled' && s < 8);
        if (includeInMixedPopulation) {
          const accPool = personaAccounts[persona];
          const accId = accPool[s % accPool.length]!;
          db.recordQuestAttempt(accId, {
            attemptId: `sim_s${stage.stage}_${persona}_${s}`,
            stage: stage.stage,
            act: stage.act,
            stageTitle: stage.title,
            mapId: stage.mapId,
            weaponId: stage.recommendedWeaponId,
            status: res.won ? 'won' : 'lost',
            starsEarned: res.starsEarned,
            objectiveCompleted: res.objectiveCompleted,
            turns: res.turns,
            shotsFired: res.shotsFired,
            shotsHit: res.shotsHit,
            damageDealt: res.damageDealt,
            remainingHpPct: res.remainingHpPct,
            diedBeforeShooting: res.diedBeforeShooting,
            koReason: res.koReason,
            durationSec: res.turns * 11,
            windScale: stage.windScale,
          });
        }
      }
      byStagePersona.set(`${stage.stage}:${persona}`, runs);
    }
  }

  const adminReport = db.getAdminQuestBalanceReport(30);
  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);

  console.log(`\n═══════════════════════════════════════════════════════════════════════════════════════════════════════════`);
  console.log(`  FORTRESS BATTLE — 20-QUEST CAMPAIGN SIMULATION (${totalRuns} matches in ${elapsedSec}s)`);
  console.log(`═══════════════════════════════════════════════════════════════════════════════════════════════════════════`);
  console.log(
    `Stage | Act | Title                          | Casual% | Prog%  | Skill% | MixWin% (Target) | 0-Shot | PitKO | AvgT | HP%  | Obj%  | Admin Status`,
  );
  console.log(
    `------+-----+--------------------------------+---------+--------+--------+------------------+--------+-------+------+------+-------+---------------`,
  );

  for (const q of adminReport.quests) {
    const pctWins = (p: PlayerPersona) => {
      const arr = byStagePersona.get(`${q.stage}:${p}`) ?? [];
      const w = arr.filter((x) => x.won).length;
      return `${Math.round((w / Math.max(1, arr.length)) * 100)}%`;
    };
    const allStageRuns = [
      ...(byStagePersona.get(`${q.stage}:casual`) ?? []),
      ...(byStagePersona.get(`${q.stage}:progressive`) ?? []),
      ...(byStagePersona.get(`${q.stage}:skilled`) ?? []),
    ];
    const zeroShotsAll = allStageRuns.filter((x) => x.diedBeforeShooting).length;
    const pitDeathsAll = allStageRuns.filter((x) => !x.won && (x.koReason === 'pitfall' || x.koReason === 'hazard')).length;

    const stPad = `#${String(q.stage).padStart(2, '0')}${q.isBossStage ? '*' : ' '}`;
    const titlePad = q.title.slice(0, 30).padEnd(30, ' ');
    const casPad = pctWins('casual').padStart(7, ' ');
    const prgPad = pctWins('progressive').padStart(6, ' ');
    const sklPad = pctWins('skilled').padStart(6, ' ');
    const mixStr = `${(q.winRatePct ?? 0).toFixed(1)}% (${q.targetWinRateMinPct}-${q.targetWinRateMaxPct}%)`.padStart(16, ' ');
    const zsPad = String(zeroShotsAll).padStart(6, ' ');
    const pitPad = String(pitDeathsAll).padStart(5, ' ');
    const trnPad = (q.avgTurns ?? 0).toFixed(1).padStart(4, ' ');
    const hpPad = `${Math.round(q.avgRemainingHpPct ?? 0)}%`.padStart(4, ' ');
    const objPad = `${Math.round(q.objectiveRatePct ?? 0)}%`.padStart(5, ' ');

    console.log(
      ` ${stPad} |  ${q.act}  | ${titlePad} | ${casPad} | ${prgPad} | ${sklPad} | ${mixStr} | ${zsPad} | ${pitPad} | ${trnPad} | ${hpPad} | ${objPad} | ${q.balanceStatus.toUpperCase()}`,
    );
  }

  console.log(`═══════════════════════════════════════════════════════════════════════════════════════════════════════════`);
  console.log(
    `Admin Summary (Mixed Population: ${adminReport.overview.settledAttempts} runs): ` +
      `Overall Win Rate = ${adminReport.overview.overallWinRatePct}% | ` +
      `0-Shot Deaths = ${adminReport.overview.diedBeforeShootingCount} | ` +
      `Balanced = ${adminReport.overview.balancedQuestsCount}/20 | ` +
      `Too Hard = ${adminReport.overview.tooHardQuestsCount} | ` +
      `Too Easy = ${adminReport.overview.tooEasyQuestsCount}`,
  );
  if (adminReport.flaggedQuests.length > 0) {
    console.log(`\nFlagged Quests by Admin Classifier:`);
    for (const fq of adminReport.flaggedQuests) {
      console.log(`  - Quest #${fq.stage} (${fq.title}): [${fq.balanceStatus}] ${fq.balanceDiagnosis}`);
    }
  }

  db.close();
}

main();
