import { describe, it, expect } from 'vitest';
import type { AIArchetype, MapId, WeaponId } from '@shared/types';
import { GameEngine, Mulberry32 } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';

function runSingleAIMatch(
  seed: number,
  mapId: MapId,
  w1: WeaponId,
  w2: WeaponId,
  arch1: AIArchetype = 'sniper',
  arch2: AIArchetype = 'demolitionist',
): { turns: number; winner: string | null; crashed: boolean; pitfallKills: number } {
  const engine = new GameEngine({
    seed,
    mapId,
    mode: 'skirmish_1v1',
    enableTurnTimer: false,
    units: [
      { id: 'ai_a', name: 'Alpha AI', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: arch1, weaponId: w1 },
      { id: 'ai_b', name: 'Bravo AI', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: arch2, weaponId: w2 },
    ],
  });

  let guard = 0;
  while (engine.state.phase !== 'match_over' && guard < 16000) {
    if (engine.state.phase === 'aiming') {
      const snapshot = buildAIWorldSnapshot(engine);
      const decision = decideAITurnCommands(snapshot, seed + engine.state.turnNumber);
      for (const cmd of decision.commands) {
        engine.executeCommand(cmd);
      }
      // Safety fallback if somehow didn't fire
      if (engine.state.phase === 'aiming') {
        engine.executeCommand({ type: 'SKIP_TURN', unitId: engine.state.activeUnitId });
      }
    }
    engine.stepTick();
    guard++;
  }

  const pitfallKills = Object.values(engine.state.stats.pitfallKills).reduce((a, b) => a + b, 0);
  return {
    turns: engine.state.turnNumber,
    winner: engine.state.winnerTeam,
    crashed: engine.state.phase !== 'match_over',
    pitfallKills,
  };
}

describe('Phase 2 — Fair Ballistic AI Accuracy, Tactics, Archetypes & 60-Match Stability', () => {
  it('achieves >= 75% Hard AI hit accuracy across 24 randomized wind & elevation trials using ONLY AIWorldSnapshot -> GameCommand', () => {
    const rng = new Mulberry32(8888);
    const maps: MapId[] = ['floating_islands', 'twin_towers', 'narrow_bridge', 'multi_tier_fortress'];
    let hits = 0;
    const trials = 24;

    for (let i = 0; i < trials; i++) {
      const mapId = maps[i % maps.length]!;
      const engine = new GameEngine({
        seed: 3000 + i * 37,
        mapId,
        mode: 'skirmish_1v1',
        enableTurnTimer: false,
        units: [
          { id: 'shooter', name: 'Hard Sniper', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'mortar' },
          { id: 'target', name: 'Target', team: 'bravo', isAI: true, aiDifficulty: 'easy', aiArchetype: 'sniper', weaponId: 'mortar' },
        ],
      });

      // Randomize wind in [-9, +9] and verify Hard AI solves it cleanly
      engine.state.wind = Math.round(rng.nextFloat(-9, 9) * 10) / 10;
      const targetBeforeHp = engine.getUnit('target')!.hp;
      const targetBeforeAlive = engine.getUnit('target')!.alive;

      const snapshot = buildAIWorldSnapshot(engine);
      // Confirm snapshot exposes ZERO rngState
      expect(snapshot).not.toHaveProperty('rngState');

      const { commands } = decideAITurnCommands(snapshot, 700 + i);
      for (const cmd of commands) {
        engine.executeCommand(cmd);
      }
      for (let t = 0; t < 420 && engine.state.phase === 'resolving'; t++) {
        engine.stepTick();
      }

      const targetAfter = engine.getUnit('target')!;
      if (targetAfter.hp < targetBeforeHp || (targetBeforeAlive && !targetAfter.alive)) {
        hits++;
      }
    }

    const accuracy = hits / trials;
    expect(accuracy).toBeGreaterThanOrEqual(0.75);
  });

  it('exhibits smart healing (<50% HP), digging kill hunting (<40px ground), Paper Plane pit escape, and archetype divergence', () => {
    // 1. Smart Heal when HP < 50%
    const healEngine = new GameEngine({
      seed: 1212,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'ai', name: 'Tactician', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'tactician', weaponId: 'mortar' },
        { id: 'foe', name: 'Enemy', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'sniper', weaponId: 'mortar' },
      ],
    });
    healEngine.getUnit('ai')!.hp = 380; // 38% HP
    const healDecision = decideAITurnCommands(buildAIWorldSnapshot(healEngine), 11);
    expect(healDecision.commands.some((c) => c.type === 'USE_ITEM' && c.itemId === 'heal')).toBe(true);

    // 2. Paper Plane pit escape when standing on dangerously thin <35px crust over abyss
    const escEngine = new GameEngine({
      seed: 1313,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'ai', name: 'EscapeAI', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'tactician', weaponId: 'mortar' },
        { id: 'foe', name: 'Enemy', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'sniper', weaponId: 'mortar' },
      ],
    });
    const escUnit = escEngine.getUnit('ai')!;
    // Carve underneath leaving only ~20px crust above the abyss
    escEngine.terrain.carveCircle(escUnit.x, escUnit.y + 90, 72, true);
    escEngine.terrain.carveCircle(escUnit.x, escUnit.y + 175, 72, true);
    expect(escEngine.terrain.getGroundThickness(escUnit.x, escUnit.y)).toBeLessThan(35);
    const escDecision = decideAITurnCommands(buildAIWorldSnapshot(escEngine), 22);
    expect(escDecision.intent).toBe('teleport_pit_escape');
    expect(escDecision.commands.some((c) => c.type === 'USE_ITEM' && c.itemId === 'paper_plane')).toBe(true);

    // 3. Digging kill hunt when enemy sits on thin <40px ground
    const digEngine = new GameEngine({
      seed: 1414,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'ai', name: 'DemoAI', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'bunker_buster' },
        { id: 'foe', name: 'Enemy', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'sniper', weaponId: 'mortar' },
      ],
    });
    const foe = digEngine.getUnit('foe')!;
    digEngine.terrain.carveCircle(foe.x, foe.y + 96, 74, true);
    digEngine.terrain.carveCircle(foe.x, foe.y + 178, 74, true);
    expect(digEngine.terrain.getGroundThickness(foe.x, foe.y)).toBeLessThan(40);
    const digDecision = decideAITurnCommands(buildAIWorldSnapshot(digEngine), 33);
    expect(digDecision.intent).toBe('digging_pitfall_kill');
    expect(digDecision.commands.some((c) => c.type === 'USE_ITEM' && c.itemId === 'digging_charge')).toBe(true);

    // 4. Archetype behavioral divergence (Sniper vs Demolitionist vs Tactician on identical board)
    const mkBoard = (arch: AIArchetype) => {
      const e = new GameEngine({
        seed: 1515,
        mapId: 'narrow_bridge',
        mode: 'skirmish_1v1',
        enableTurnTimer: false,
        units: [
          { id: 'ai', name: arch, team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: arch, weaponId: 'mortar' },
          { id: 'foe', name: 'Foe', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'mortar' },
        ],
      });
      e.state.wind = -7.0; // Strong headwind
      return decideAITurnCommands(buildAIWorldSnapshot(e), 44);
    };
    const sniperCmds = mkBoard('sniper').commands;
    const demoCmds = mkBoard('demolitionist').commands;
    const tactCmds = mkBoard('tactician').commands;

    expect(sniperCmds.some((c) => c.type === 'TOGGLE_MODIFIER' && c.modifierId === 'damage_50')).toBe(true);
    expect(demoCmds.some((c) => c.type === 'TOGGLE_MODIFIER' && c.modifierId === 'triple_shot')).toBe(true);
    expect(tactCmds.some((c) => c.type === 'USE_ITEM' && c.itemId === 'wind_reversal')).toBe(true);
  });

  it('completes 60 headless AI-vs-AI matches with 0 crashes, 0 infinite loops, and well-paced turn counts', () => {
    const maps: MapId[] = [
      'floating_islands',
      'twin_towers',
      'destructible_cavern',
      'narrow_bridge',
      'multi_tier_fortress',
      'emerald_valley',
      'frostpeak_glacier',
      'sunken_colosseum',
      'obsidian_crater',
      'bramble_hollow',
      'whispering_mire',
      'shadow_spire',
      'sovereign_citadel',
      'north_pole_citadel',
    ];
    const weapons: WeaponId[] = [
      'mortar',
      'cluster_bomb',
      'bunker_buster',
      'boomerang',
      'freeze_ray',
      'gravity_well',
      'air_strike',
      'oil_canister',
      'tesla_coil',
      'scatter_cannon',
      'ricochet_disc',
      'gravity_mortar',
    ];
    const archetypes: AIArchetype[] = ['sniper', 'demolitionist', 'tactician'];

    let totalTurns = 0;
    let totalPitfalls = 0;
    const matchCount = 60;

    for (let i = 0; i < matchCount; i++) {
      const mapId = maps[i % maps.length]!;
      const w1 = weapons[i % weapons.length]!;
      const w2 = weapons[(i + 5) % weapons.length]!;
      const res = runSingleAIMatch(
        5000 + i * 19,
        mapId,
        w1,
        w2,
        archetypes[i % 3]!,
        archetypes[(i + 1) % 3]!,
      );
      expect(res.crashed, `Match #${i} on ${mapId} must terminate cleanly`).toBe(false);
      expect(res.winner).not.toBeNull();
      totalTurns += res.turns;
      totalPitfalls += res.pitfallKills;
    }

    const avgTurns = totalTurns / matchCount;
    expect(avgTurns).toBeGreaterThanOrEqual(4);
    expect(avgTurns).toBeLessThanOrEqual(24);
    expect(totalPitfalls).toBeGreaterThanOrEqual(3);
  }, 25000);
});
