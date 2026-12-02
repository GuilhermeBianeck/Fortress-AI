import { describe, it, expect } from 'vitest';
import { GameEngine } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';

describe('Phase 2 — Multi-Phase PvE Boss Raid (Ironclad Dreadnought)', () => {
  it('progresses from Phase 1 to Phase 2, destroys armor plates, summons minions, telegraphs attacks, and allows full Boss defeat', () => {
    const engine = new GameEngine({
      seed: 9999,
      mapId: 'multi_tier_fortress',
      mode: 'boss_raid',
      enableTurnTimer: false,
      units: [
        { id: 'hero_1', name: 'Commander', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'bunker_buster', hp: 1400 },
        { id: 'hero_2', name: 'Wingman', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'mortar', hp: 1400 },
      ],
    });

    const boss = engine.state.units.find((u) => u.isBoss)!;
    expect(boss).toBeDefined();
    expect(boss.bossPhase).toBe(1);
    expect(boss.armorPlates).toHaveLength(3);

    let phase2Triggered = false;
    let sawTelegraph = false;
    let sawMinion = false;

    engine.events.on('BOSS_PHASE_CHANGED', (ev) => {
      if (ev.phase === 2) phase2Triggered = true;
    });

    let guard = 0;
    while (engine.state.phase !== 'match_over' && guard < 18000) {
      if (boss.telegraph) sawTelegraph = true;
      if (engine.state.units.some((u) => u.isMinion)) sawMinion = true;

      if (engine.state.phase === 'aiming') {
        const active = engine.getActiveUnit();
        if (active && !active.isBoss) {
          const snap = buildAIWorldSnapshot(engine);
          const { commands } = decideAITurnCommands(snap, 9999 + engine.state.turnNumber);
          for (const cmd of commands) {
            engine.executeCommand(cmd);
          }
          if (engine.state.phase === 'aiming') {
            engine.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
          }
        }
      }
      engine.stepTick();
      guard++;
    }

    expect(engine.state.phase).toBe('match_over');
    expect(phase2Triggered).toBe(true);
    expect(sawTelegraph).toBe(true);
    expect(sawMinion).toBe(true);
    const brokenPlates = (boss.armorPlates ?? []).filter((p) => p.destroyed).length;
    expect(brokenPlates).toBeGreaterThanOrEqual(1);
    expect(engine.state.stats.bossDefeated).toBe(true);
    expect(engine.state.winnerTeam).toBe('alpha');
  }, 20000);
});
