import { describe, expect, it } from 'vitest';
import { GameEngine } from '@core/index';
import { createMemoryStorage, createProfileStore } from '@economy/index';
import {
  computeWindExperienceProfile,
  describeWindTactics,
  resolveStoryStageWindScale,
} from '@gameplay/index';
import { STORY_QUESTS } from '../src/story';

describe('Experience-Driven Wind Progression, Deterministic Scaling & Tactical Readouts', () => {
  it('starts brand-new beginners in Calm Training Breeze and ramps wind smoothly with experience', () => {
    const tier0 = computeWindExperienceProfile({});
    const tier1 = computeWindExperienceProfile({ localMatchesPlayed: 3 });
    const tier2 = computeWindExperienceProfile({ localMatchesPlayed: 5, storyStagesCompleted: 2 });
    const tier3 = computeWindExperienceProfile({ localMatchesPlayed: 11 });
    const tier4 = computeWindExperienceProfile({ localMatchesPlayed: 16 });

    expect(tier0.tierId).toBe('calm_breeze');
    expect(tier0.windScale).toBeCloseTo(0.16, 2);
    expect(tier0.maxWindCap).toBeLessThanOrEqual(1.6);
    expect(tier0.aimSightSteps).toBe(38);
    expect(tier0.showCoachingTips).toBe(true);

    expect(tier1.tierId).toBe('light_breeze');
    expect(tier2.tierId).toBe('steady_wind');
    expect(tier3.tierId).toBe('rising_gale');
    expect(tier4.tierId).toBe('sovereign_gale');
    expect(tier4.windScale).toBe(1);
    expect(tier4.maxWindCap).toBe(10);
    expect(tier4.aimSightSteps).toBe(22);

    // Strictly monotonic ramp across tiers
    expect(tier0.windScale).toBeLessThan(tier1.windScale);
    expect(tier1.windScale).toBeLessThan(tier2.windScale);
    expect(tier2.windScale).toBeLessThan(tier3.windScale);
    expect(tier3.windScale).toBeLessThan(tier4.windScale);

    // Pre-existing profiles with Battle Pass XP also receive accurate experience credit
    const legacyXpProfile = computeWindExperienceProfile({ battlePassXp: 2400 });
    expect(legacyXpProfile.tierId).toBe('sovereign_gale');
    expect(legacyXpProfile.windScale).toBe(1);
  });

  it('caps Turn 1 and multi-turn wind strictly to windScale ceiling, syncs events, and round-trips snapshots', () => {
    const beginnerProfile = computeWindExperienceProfile({ localMatchesPlayed: 0 });
    const serverEngine = new GameEngine({
      seed: 778899,
      mapId: 'shadow_spire',
      mode: 'multiplayer_pvp',
      enableTurnTimer: false,
      windScale: beginnerProfile.windScale,
      units: [
        { id: 'p1', name: 'Rookie1', team: 'alpha', isAI: false, weaponId: 'mortar' },
        { id: 'p2', name: 'Rookie2', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });

    // Client engine initialized without windScale in constructor must inherit windScale from loadSnapshot!
    const clientEngine = new GameEngine({
      seed: 778899,
      mapId: 'shadow_spire',
      mode: 'multiplayer_pvp',
      enableTurnTimer: false,
      units: [],
    });
    clientEngine.loadSnapshot(serverEngine.serializeSnapshot());
    expect(clientEngine.state.windScale).toBe(beginnerProfile.windScale);
    expect(clientEngine.getStateHash()).toBe(serverEngine.getStateHash());
    expect(Math.abs(serverEngine.state.wind)).toBeLessThanOrEqual(beginnerProfile.maxWindCap);

    let turnStartedMismatches = 0;
    let windChangedMismatches = 0;
    serverEngine.events.on('TURN_STARTED', (ev) => {
      if (ev.wind !== serverEngine.state.wind) turnStartedMismatches++;
    });
    serverEngine.events.on('WIND_CHANGED', (ev) => {
      if (ev.wind !== serverEngine.state.wind) windChangedMismatches++;
    });

    for (let turn = 0; turn < 30; turn++) {
      const activeId = serverEngine.state.activeUnitId;
      serverEngine.executeCommand({ type: 'SKIP_TURN', unitId: activeId });
      clientEngine.executeCommand({ type: 'SKIP_TURN', unitId: activeId });

      expect(Math.abs(serverEngine.state.wind)).toBeLessThanOrEqual(beginnerProfile.maxWindCap);
      expect(clientEngine.state.wind).toBe(serverEngine.state.wind);
      expect(clientEngine.getStateHash()).toBe(serverEngine.getStateHash());
    }

    expect(turnStartedMismatches).toBe(0);
    expect(windChangedMismatches).toBe(0);
  });

  it('tracks matchesPlayed in ProfileStore across match settlements and reloads', () => {
    const storage = createMemoryStorage();
    const store = createProfileStore(storage);
    expect(store.getMatchesPlayed()).toBe(0);
    expect(store.getSnapshot().matchesPlayed).toBe(0);

    store.settleMatchRewards(
      {
        won: true,
        damageDealt: 620,
        pitfallKills: 0,
        elementalReactions: 0,
        highAngleHits: 1,
        bossDefeated: false,
      },
      { matchId: 'm_wind_1' },
    );
    // Duplicate settlement with same matchId must not double-count
    store.settleMatchRewards(
      {
        won: true,
        damageDealt: 620,
        pitfallKills: 0,
        elementalReactions: 0,
        highAngleHits: 1,
        bossDefeated: false,
      },
      { matchId: 'm_wind_1' },
    );
    expect(store.getMatchesPlayed()).toBe(1);
    expect(store.getSnapshot().matchesPlayed).toBe(1);

    const reloaded = createProfileStore(storage);
    expect(reloaded.getMatchesPlayed()).toBe(1);
  });

  it('smooths Act I Story Campaign wind progression and classifies Headwind vs Tailwind accurately', () => {
    const act1Scales = STORY_QUESTS.slice(0, 5).map((s) => s.windScale);
    expect(act1Scales[0]).toBeLessThanOrEqual(0.2);
    expect(act1Scales[1]).toBeLessThanOrEqual(0.4);
    for (let i = 1; i < act1Scales.length; i++) {
      expect(act1Scales[i]!).toBeGreaterThan(act1Scales[i - 1]!);
    }

    const rookie = computeWindExperienceProfile({ localMatchesPlayed: 0 });
    expect(resolveStoryStageWindScale(1, act1Scales[0]!, rookie)).toBeLessThanOrEqual(0.2);
    expect(resolveStoryStageWindScale(2, act1Scales[1]!, rookie)).toBeCloseTo(0.28, 2);

    // Facing right (+1) into left-blowing wind (-5.8) => Strong Headwind (4/5 bars)
    const head = describeWindTactics(-5.8, 1);
    expect(head.severity).toBe('strong');
    expect(head.meterBars).toBe(4);
    expect(head.relation).toBe('headwind');
    expect(head.coachingTip).toMatch(/Headwind/i);

    // Facing left (-1) with left-blowing wind (-8.2) => Gale Tailwind (5/5 bars)
    const tail = describeWindTactics(-8.2, -1);
    expect(tail.severity).toBe('gale');
    expect(tail.meterBars).toBe(5);
    expect(tail.relation).toBe('tailwind');
    expect(tail.coachingTip).toMatch(/Tailwind/i);

    // Calm wind (0.2) => 0 bars, no unnecessary coaching popup
    const calm = describeWindTactics(0.2, 1);
    expect(calm.severity).toBe('calm');
    expect(calm.meterBars).toBe(0);
    expect(calm.relation).toBe('calm');
    expect(calm.coachingTip).toBeNull();
  });
});
