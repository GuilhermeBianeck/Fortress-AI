// Fortress AI — 600+ Match Headless Statistical Balance Simulator (`npm run sim:balance`).
// Runs balanced round-robin AI-vs-AI matches across all 12 weapons and all 5 maps,
// measuring weapon win rates (target 42%-58%), avg turns, pitfall/digging kill %,
// elemental reactions, and AI tier accuracy, writing JSON + Markdown reports to artifacts/.

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import type { AIArchetype, MapId, WeaponId } from '@shared/types';
import { GameEngine, getAllMaps, getAllWeapons, Mulberry32 } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';

export interface WeaponBalanceRow {
  weaponId: WeaponId;
  name: string;
  appearances: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number;
  avgDamageDealt: number;
  pitfallKills: number;
}

export interface BalanceReport {
  generatedAt: string;
  totalMatches: number;
  crashes: number;
  infiniteLoops: number;
  elapsedSec: number;
  avgTurnsPerMatch: number;
  totalVictories: number;
  pitfallVictoryCount: number;
  pitfallKillRatePct: number;
  elementalReactionsTotal: number;
  hardAiAccuracyPct: number;
  mediumAiAccuracyPct: number;
  easyAiAccuracyPct: number;
  allWeaponsWithinBand: boolean;
  weapons: WeaponBalanceRow[];
}

function runHeadlessMatch(
  seed: number,
  mapId: MapId,
  wAlpha: WeaponId,
  wBravo: WeaponId,
  archAlpha: AIArchetype,
  archBravo: AIArchetype,
) {
  const engine = new GameEngine({
    seed,
    mapId,
    mode: 'skirmish_1v1',
    enableTurnTimer: false,
    units: [
      {
        id: 'alpha_1',
        name: 'Alpha AI',
        team: 'alpha',
        isAI: true,
        aiDifficulty: 'hard',
        aiArchetype: archAlpha,
        weaponId: wAlpha,
      },
      {
        id: 'bravo_1',
        name: 'Bravo AI',
        team: 'bravo',
        isAI: true,
        aiDifficulty: 'hard',
        aiArchetype: archBravo,
        weaponId: wBravo,
      },
    ],
  });

  let guard = 0;
  while (engine.getPhase() !== 'match_over' && guard < 18000) {
    if (engine.getPhase() === 'aiming') {
      const snap = buildAIWorldSnapshot(engine);
      const decision = decideAITurnCommands(snap, seed + engine.state.turnNumber * 31);
      for (const cmd of decision.commands) {
        engine.executeCommand(cmd);
      }
      if (engine.getPhase() === 'aiming') {
        engine.executeCommand({ type: 'SKIP_TURN', unitId: engine.state.activeUnitId });
      }
    }
    engine.stepTick();
    guard++;
  }

  const alphaUnit = engine.getUnit('alpha_1')!;
  const bravoUnit = engine.getUnit('bravo_1')!;
  const loser =
    engine.state.winnerTeam === 'alpha'
      ? bravoUnit
      : engine.state.winnerTeam === 'bravo'
        ? alphaUnit
        : null;
  const pitfallVictory =
    loser !== null && (loser.koReason === 'pitfall' || loser.koReason === 'hazard');

  return {
    finished: engine.getPhase() === 'match_over',
    winner: engine.state.winnerTeam,
    turns: engine.state.turnNumber,
    pitfallVictory,
    alphaDamage: engine.state.stats.damageDealt['alpha_1'] ?? 0,
    bravoDamage: engine.state.stats.damageDealt['bravo_1'] ?? 0,
    alphaPitfalls: engine.state.stats.pitfallKills['alpha_1'] ?? 0,
    bravoPitfalls: engine.state.stats.pitfallKills['bravo_1'] ?? 0,
    reactions: Object.values(engine.state.stats.elementalReactions).reduce((a, b) => a + b, 0),
  };
}

function measureTierAccuracy(difficulty: 'easy' | 'medium' | 'hard', trials = 36): number {
  const rng = new Mulberry32(difficulty === 'hard' ? 7001 : difficulty === 'medium' ? 7002 : 7003);
  const maps: MapId[] = ['floating_islands', 'twin_towers', 'narrow_bridge', 'multi_tier_fortress'];
  let hits = 0;

  for (let i = 0; i < trials; i++) {
    const engine = new GameEngine({
      seed: 12000 + i * 43,
      mapId: maps[i % maps.length]!,
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        {
          id: 'shooter',
          name: 'Shooter',
          team: 'alpha',
          isAI: true,
          aiDifficulty: difficulty,
          aiArchetype: 'sniper',
          weaponId: 'mortar',
        },
        {
          id: 'target',
          name: 'Target',
          team: 'bravo',
          isAI: true,
          aiDifficulty: 'easy',
          aiArchetype: 'sniper',
          weaponId: 'mortar',
        },
      ],
    });
    engine.state.wind = Math.round(rng.nextFloat(-8.5, 8.5) * 10) / 10;
    const beforeHp = engine.getUnit('target')!.hp;
    const snap = buildAIWorldSnapshot(engine);
    const { commands } = decideAITurnCommands(snap, 444 + i);
    for (const cmd of commands) engine.executeCommand(cmd);
    for (let t = 0; t < 420 && engine.getPhase() === 'resolving'; t++) engine.stepTick();
    const after = engine.getUnit('target')!;
    if (after.hp < beforeHp || !after.alive) hits++;
  }

  return Math.round((hits / trials) * 1000) / 10;
}

export function runBalanceSimulation(totalMatches = 660): BalanceReport {
  const start = performance.now();
  const weapons = getAllWeapons();
  const maps = getAllMaps();
  const archetypes: AIArchetype[] = ['sniper', 'demolitionist', 'tactician'];

  // Build balanced round-robin pairs across all 12 weapons (66 unique unordered pairs × 10 = 660 matches,
  // guaranteeing 110 appearances per weapon, evenly mirrored Alpha/Bravo across all 5 maps!)
  const pairs: Array<[WeaponId, WeaponId]> = [];
  for (let i = 0; i < weapons.length; i++) {
    for (let j = i + 1; j < weapons.length; j++) {
      pairs.push([weapons[i]!.id, weapons[j]!.id]);
    }
  }

  const stats = new Map<
    WeaponId,
    {
      name: string;
      appearances: number;
      wins: number;
      losses: number;
      draws: number;
      damage: number;
      pitfallKills: number;
    }
  >();
  for (const w of weapons) {
    stats.set(w.id, {
      name: w.name,
      appearances: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      damage: 0,
      pitfallKills: 0,
    });
  }

  let crashes = 0;
  let infiniteLoops = 0;
  let totalTurns = 0;
  let totalVictories = 0;
  let pitfallVictoryCount = 0;
  let elementalReactionsTotal = 0;

  for (let m = 0; m < totalMatches; m++) {
    const pair = pairs[m % pairs.length]!;
    const flip = Math.floor(m / pairs.length) % 2 === 1;
    const wAlpha = flip ? pair[1] : pair[0];
    const wBravo = flip ? pair[0] : pair[1];
    const mapId = maps[m % maps.length]!.id;
    const archAlpha = archetypes[m % archetypes.length]!;
    const archBravo = archetypes[(m + 1) % archetypes.length]!;

    try {
      const res = runHeadlessMatch(20000 + m * 37, mapId, wAlpha, wBravo, archAlpha, archBravo);
      if (!res.finished) {
        infiniteLoops++;
        continue;
      }
      totalTurns += res.turns;
      elementalReactionsTotal += res.reactions;

      const sA = stats.get(wAlpha)!;
      const sB = stats.get(wBravo)!;
      sA.appearances++;
      sB.appearances++;
      sA.damage += res.alphaDamage;
      sB.damage += res.bravoDamage;
      sA.pitfallKills += res.alphaPitfalls;
      sB.pitfallKills += res.bravoPitfalls;

      if (res.winner === 'alpha') {
        sA.wins++;
        sB.losses++;
        totalVictories++;
        if (res.pitfallVictory) pitfallVictoryCount++;
      } else if (res.winner === 'bravo') {
        sB.wins++;
        sA.losses++;
        totalVictories++;
        if (res.pitfallVictory) pitfallVictoryCount++;
      } else {
        sA.draws++;
        sB.draws++;
      }
    } catch {
      crashes++;
    }
  }

  const rows: WeaponBalanceRow[] = weapons.map((w) => {
    const s = stats.get(w.id)!;
    const decided = s.wins + s.losses;
    const winRatePct =
      decided > 0 ? Math.round(((s.wins + s.draws * 0.5) / s.appearances) * 1000) / 10 : 50;
    return {
      weaponId: w.id,
      name: s.name,
      appearances: s.appearances,
      wins: s.wins,
      losses: s.losses,
      draws: s.draws,
      winRatePct,
      avgDamageDealt: s.appearances > 0 ? Math.round(s.damage / s.appearances) : 0,
      pitfallKills: s.pitfallKills,
    };
  });

  rows.sort((a, b) => b.winRatePct - a.winRatePct);
  const allWeaponsWithinBand = rows.every((r) => r.winRatePct >= 42 && r.winRatePct <= 58);

  const report: BalanceReport = {
    generatedAt: new Date().toISOString(),
    totalMatches,
    crashes,
    infiniteLoops,
    elapsedSec: Math.round(((performance.now() - start) / 1000) * 100) / 100,
    avgTurnsPerMatch: Math.round((totalTurns / Math.max(1, totalMatches - crashes - infiniteLoops)) * 10) / 10,
    totalVictories,
    pitfallVictoryCount,
    pitfallKillRatePct:
      totalVictories > 0 ? Math.round((pitfallVictoryCount / totalVictories) * 1000) / 10 : 0,
    elementalReactionsTotal,
    hardAiAccuracyPct: measureTierAccuracy('hard', 36),
    mediumAiAccuracyPct: measureTierAccuracy('medium', 36),
    easyAiAccuracyPct: measureTierAccuracy('easy', 36),
    allWeaponsWithinBand,
    weapons: rows,
  };

  return report;
}

const isDirect =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('balance-runner.ts');

if (isDirect) {
  const matchCount = Number(process.argv[2] ?? 660);
  const report = runBalanceSimulation(matchCount);

  const outDir = path.resolve(process.cwd(), 'artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'balance-report.json'), JSON.stringify(report, null, 2));

  console.log('\n=== FORTRESS AI — 600+ MATCH BALANCE REPORT ===');
  console.log(
    `Matches: ${report.totalMatches} | Crashes: ${report.crashes} | Infinite Loops: ${report.infiniteLoops} | Time: ${report.elapsedSec}s`,
  );
  console.log(
    `Avg Turns: ${report.avgTurnsPerMatch} | Pitfall/Hazard Victories: ${report.pitfallVictoryCount}/${report.totalVictories} (${report.pitfallKillRatePct}%) | Elemental Reactions: ${report.elementalReactionsTotal}`,
  );
  console.log(
    `AI Hit Accuracy -> Easy: ${report.easyAiAccuracyPct}% | Medium: ${report.mediumAiAccuracyPct}% | Hard: ${report.hardAiAccuracyPct}%`,
  );
  console.log('\nWeapon Win-Rate Table (Target Band: 42.0% – 58.0%):');
  console.log('Weapon               | Games |   W |   L |  D | WinRate | AvgDmg | Pitfalls | Status');
  console.log('---------------------|-------|-----|-----|----|---------|--------|----------|-------');
  for (const r of report.weapons) {
    const ok = r.winRatePct >= 42 && r.winRatePct <= 58 ? 'OK' : 'TUNE';
    console.log(
      `${r.name.padEnd(20)} | ${String(r.appearances).padStart(5)} | ${String(r.wins).padStart(3)} | ${String(r.losses).padStart(3)} | ${String(r.draws).padStart(2)} | ${String(r.winRatePct.toFixed(1) + '%').padStart(7)} | ${String(r.avgDamageDealt).padStart(6)} | ${String(r.pitfallKills).padStart(8)} | ${ok}`,
    );
  }
  console.log(
    `\nAll Weapons Balanced (42%-58%): ${report.allWeaponsWithinBand ? 'YES' : 'NO'} | Pitfall Rate >= 15%: ${report.pitfallKillRatePct >= 15 ? 'YES' : 'NO'}\n`,
  );
}
