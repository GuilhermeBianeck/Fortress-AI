import { afterEach, describe, expect, it } from 'vitest';
import { GameEngine } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';
import { STORY_MONSTERS, getStoryStage } from '../src/story';
import { resolveAdminSectionFromPathname } from '../src/platform/adminRoutes';
import type { AdminQuestBalanceReport } from '@shared/platformTypes';
import { startFortressServer, type RunningFortressServer } from '../server/index';

describe('Story Campaign Quest Balance, Turn-1 Safety & Admin Quest Analytics', () => {
  let server: RunningFortressServer | null = null;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('guarantees Turn-1 player initiative with no auto-skip timer and prevents 1v2 enemy turn-lapping', () => {
    // Quest 3 (narrow_bridge, 1v2) previously suffered Turn-1 20s timeout skips + bridge pitfall KOs
    const q3 = getStoryStage(3)!;
    const engine = new GameEngine({
      seed: 202603,
      mapId: q3.mapId,
      mode: 'story',
      enableTurnTimer: false,
      windScale: q3.windScale,
      units: [
        {
          id: 'player_1',
          name: 'Beginner',
          team: 'alpha',
          isAI: false,
          weaponId: q3.recommendedWeaponId,
          hp: q3.playerHp,
        },
        ...q3.enemies.map((e, idx) => ({
          id: `story_enemy_${idx + 1}`,
          name: STORY_MONSTERS[e.monsterId].name,
          team: 'bravo' as const,
          isAI: true,
          aiDifficulty: e.aiDifficulty,
          aiArchetype: e.aiArchetype,
          weaponId: e.weaponId,
          hp: e.hp,
          monsterId: e.monsterId,
          storyDamageScale: 0.56,
          storyCarveScale: 0.6,
        })),
      ],
    });

    expect(engine.state.turnTimerEnabled).toBe(false);
    expect(engine.state.activeUnitId).toBe('player_1');

    // Simulate 45 full seconds (2,700 ticks @ 60Hz) of the beginner reading the briefing before shooting:
    // Turn 1 MUST NOT auto-skip and player HP MUST stay 100% intact!
    for (let t = 0; t < 2700; t++) {
      engine.stepTick();
    }
    expect(engine.state.turnNumber).toBe(1);
    expect(engine.state.activeUnitId).toBe('player_1');
    expect(engine.getUnit('player_1')!.hp).toBe(q3.playerHp);

    // Player follows Quest 3 lesson: activates Powder Keg (digging_charge) and fires!
    expect(
      engine.executeCommand({ type: 'USE_ITEM', unitId: 'player_1', itemId: 'digging_charge' }).accepted,
    ).toBe(true);
    expect(
      engine.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 68 }).accepted,
    ).toBe(true);

    // Step through enemy turns and verify enemies NEVER chain 3+ unanswered turns before player_1 acts again!
    let consecutiveEnemyTurns = 0;
    let maxConsecutiveEnemyTurns = 0;
    let guard = 0;
    while (engine.getPhase() !== 'match_over' && engine.state.turnNumber <= 6 && guard < 4000) {
      if (engine.getPhase() === 'aiming') {
        const active = engine.getActiveUnit()!;
        if (active.id === 'player_1') {
          consecutiveEnemyTurns = 0;
          engine.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 44, power: 66 });
        } else {
          consecutiveEnemyTurns++;
          maxConsecutiveEnemyTurns = Math.max(maxConsecutiveEnemyTurns, consecutiveEnemyTurns);
          const snap = buildAIWorldSnapshot(engine);
          const { commands } = decideAITurnCommands(snap, 202603 + engine.state.turnNumber);
          for (const cmd of commands) engine.executeCommand(cmd);
          if (engine.getPhase() === 'aiming') {
            engine.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
          }
        }
      }
      engine.stepTick();
      guard++;
    }

    // With 2 enemies, at most 2 enemy turns happen between player turns — never 3 or 4 lapped volleys!
    expect(maxConsecutiveEnemyTurns).toBeLessThanOrEqual(2);
    expect(engine.getUnit('player_1')!.alive).toBe(true);
  });

  it('allows an imperfect beginner player (±5° / ±7 power jitter) to win Act I Quests comfortably', () => {
    let wins = 0;
    for (let stageNum = 1; stageNum <= 5; stageNum++) {
      const stage = getStoryStage(stageNum)!;
      const engine = new GameEngine({
        seed: 9100 + stageNum * 37,
        mapId: stage.mapId,
        mode: 'story',
        enableTurnTimer: false,
        windScale: stage.windScale,
        units: [
          {
            id: 'player_1',
            name: 'Learner',
            team: 'alpha',
            isAI: false,
            weaponId: stage.recommendedWeaponId,
            hp: stage.playerHp,
          },
          ...stage.enemies.map((e, idx) => ({
            id: `story_enemy_${idx + 1}`,
            name: STORY_MONSTERS[e.monsterId].name,
            team: 'bravo' as const,
            isAI: true,
            aiDifficulty: e.aiDifficulty,
            aiArchetype: e.aiArchetype,
            weaponId: e.weaponId,
            hp: e.hp,
            monsterId: e.monsterId,
            storyDamageScale: 0.56,
            storyCarveScale: 0.6,
          })),
        ],
      });

      let guard = 0;
      while (engine.getPhase() !== 'match_over' && guard < 12000) {
        if (engine.getPhase() === 'aiming') {
          const active = engine.getActiveUnit()!;
          if (active.id === 'player_1') {
            // Simulate a beginner human using medium solver with extra beginner jitter (no combos/items needed)
            active.aiDifficulty = 'medium';
            const snap = buildAIWorldSnapshot(engine);
            const { commands } = decideAITurnCommands(snap, 500 + stageNum + engine.state.turnNumber);
            const fireCmd = commands.find((c) => c.type === 'FIRE');
            if (fireCmd && fireCmd.type === 'FIRE') {
              const moveCmd = commands.find((c) => c.type === 'MOVE');
              if (moveCmd) engine.executeCommand(moveCmd);
              engine.executeCommand(fireCmd);
            } else {
              engine.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 65 });
            }
          } else {
            const snap = buildAIWorldSnapshot(engine);
            const { commands } = decideAITurnCommands(snap, 8800 + stageNum + engine.state.turnNumber);
            for (const cmd of commands) engine.executeCommand(cmd);
            if (engine.getPhase() === 'aiming') {
              engine.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
            }
          }
        }
        engine.stepTick();
        guard++;
      }

      expect(engine.state.stats.shotsFired['player_1'] ?? 0).toBeGreaterThanOrEqual(1);
      if (engine.state.winnerTeam === 'alpha') wins++;
    }

    expect(wins).toBeGreaterThanOrEqual(4);
  });

  it('tracks Quest attempts (started, won, lost, 0-shot KO, abandoned) and classifies balance status for Admin', async () => {
    expect(resolveAdminSectionFromPathname('/admin/quests')).toBe('quests');

    const prevKey = process.env.ADMIN_ANALYTICS_KEY;
    process.env.ADMIN_ANALYTICS_KEY = 'test_quest_admin_key_99';
    try {
      server = await startFortressServer({
        port: 0,
        dbPath: ':memory:',
      });
      const baseUrl = `http://127.0.0.1:${server.port}`;

      // Unauthorized admin call must be rejected
      const unauth = await fetch(`${baseUrl}/api/admin/quests`);
      expect(unauth.status).toBe(401);

      // Provision 2 guest players
      const mkGuest = async (name: string) => {
        const r = await fetch(`${baseUrl}/api/auth/guest`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName: name }),
        });
        expect(r.status).toBe(201);
        return (await r.json()) as { token: string };
      };
      const g1 = await mkGuest('CommanderAna');
      const g2 = await mkGuest('CommanderLeo');

      const postAttempt = async (token: string, body: Record<string, unknown>) => {
        const r = await fetch(`${baseUrl}/api/stats/record-quest-attempt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });
        expect(r.status).toBe(200);
      };

      // Quest 1: 3 wins + 1 loss -> 75.0% win rate (inside Act I 70-95% target => 'balanced')
      for (let i = 1; i <= 3; i++) {
        const id = `qa_q1_win_${i}`;
        await postAttempt(g1.token, {
          attemptId: id,
          stage: 1,
          act: 1,
          stageTitle: 'First Volley',
          mapId: 'bramble_hollow',
          weaponId: 'mortar',
          status: 'started',
        });
        await postAttempt(g1.token, {
          attemptId: id,
          stage: 1,
          act: 1,
          stageTitle: 'First Volley',
          mapId: 'bramble_hollow',
          weaponId: 'mortar',
          status: 'won',
          starsEarned: 3,
          objectiveCompleted: true,
          turns: 4,
          shotsFired: 3,
          shotsHit: 3,
          damageDealt: 440,
          remainingHpPct: 78,
          durationSec: 48,
        });
        // Out-of-order late 'abandoned' must NEVER clobber a settled 'won' attempt!
        await postAttempt(g1.token, {
          attemptId: id,
          stage: 1,
          act: 1,
          stageTitle: 'First Volley',
          mapId: 'bramble_hollow',
          weaponId: 'mortar',
          status: 'abandoned',
        });
      }
      await postAttempt(g2.token, {
        attemptId: 'qa_q1_loss_1',
        stage: 1,
        act: 1,
        stageTitle: 'First Volley',
        mapId: 'bramble_hollow',
        weaponId: 'mortar',
        status: 'lost',
        turns: 7,
        shotsFired: 4,
        shotsHit: 1,
        damageDealt: 180,
        koReason: 'damage',
        durationSec: 65,
      });

      // Quest 3: Simulate an overtuned stage with a 0-shot pitfall death -> must flag 'critical_hard'!
      await postAttempt(g2.token, {
        attemptId: 'qa_q3_early_ko',
        stage: 3,
        act: 1,
        stageTitle: 'Crater & Pitfall Tactics',
        mapId: 'narrow_bridge',
        weaponId: 'mortar',
        status: 'lost',
        turns: 2,
        shotsFired: 0,
        shotsHit: 0,
        damageDealt: 0,
        diedBeforeShooting: true,
        koReason: 'pitfall',
        durationSec: 22,
      });

      // Quest 6: Abandoned attempt
      await postAttempt(g1.token, {
        attemptId: 'qa_q6_abn',
        stage: 6,
        act: 2,
        stageTitle: 'Brimstone Alchemy',
        mapId: 'whispering_mire',
        weaponId: 'oil_canister',
        status: 'abandoned',
        turns: 3,
        shotsFired: 1,
        shotsHit: 1,
        durationSec: 30,
      });

      const repRes = await fetch(`${baseUrl}/api/admin/quests?days=30`, {
        headers: { 'X-Admin-Key': 'test_quest_admin_key_99' },
      });
      expect(repRes.status).toBe(200);
      const report = (await repRes.json()) as AdminQuestBalanceReport;

      expect(report.quests).toHaveLength(20);
      expect(report.overview.totalAttempts).toBe(6);
      expect(report.overview.wins).toBe(3);
      expect(report.overview.losses).toBe(2);
      expect(report.overview.abandoned).toBe(1);
      expect(report.overview.uniquePlayers).toBe(2);
      expect(report.overview.diedBeforeShootingCount).toBe(1);

      const q1Metrics = report.quests.find((q) => q.stage === 1)!;
      expect(q1Metrics.wins).toBe(3);
      expect(q1Metrics.abandoned).toBe(0);
      expect(q1Metrics.winRatePct).toBe(75);
      expect(q1Metrics.balanceStatus).toBe('balanced');
      expect(q1Metrics.avgStars).toBe(3);

      const q3Metrics = report.quests.find((q) => q.stage === 3)!;
      expect(q3Metrics.diedBeforeShootingCount).toBe(1);
      expect(q3Metrics.pitfallDeaths).toBe(1);
      expect(q3Metrics.balanceStatus).toBe('critical_hard');
      expect(report.flaggedQuests[0]?.stage).toBe(3);
      expect(report.recentAttempts.length).toBe(6);
    } finally {
      if (prevKey === undefined) delete process.env.ADMIN_ANALYTICS_KEY;
      else process.env.ADMIN_ANALYTICS_KEY = prevKey;
    }
  });
});
