import { describe, expect, it } from 'vitest';
import { GameEngine, getAllMaps, getWeaponConfig } from '@core/index';
import { createMemoryStorage, createProfileStore } from '@economy/index';
import { AudioEngine } from '@audio/index';
import {
  STORY_ACTS,
  STORY_MONSTERS,
  STORY_PERKS,
  STORY_QUESTS,
  STORY_SOUNDS,
  STORY_SOUND_LIST,
  createStoryStore,
  evaluateProObjective,
  formatPerkRemaining,
  getStoryStage,
} from '../src/story';

function createMockAudioContext() {
  const mkParam = () => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    cancelScheduledValues: () => {},
  });
  const mkNode = () => ({
    connect: () => {},
    disconnect: () => {},
  });
  return {
    state: 'running',
    currentTime: 0,
    sampleRate: 44100,
    destination: mkNode(),
    resume: async () => {},
    close: async () => {},
    createGain: () => ({ ...mkNode(), gain: mkParam() }),
    createDynamicsCompressor: () => ({
      ...mkNode(),
      threshold: mkParam(),
      knee: mkParam(),
      ratio: mkParam(),
      attack: mkParam(),
      release: mkParam(),
    }),
    createOscillator: () => ({
      ...mkNode(),
      type: 'sine',
      frequency: mkParam(),
      start: () => {},
      stop: () => {},
    }),
    createBiquadFilter: () => ({
      ...mkNode(),
      type: 'lowpass',
      frequency: mkParam(),
      Q: mkParam(),
    }),
    createBuffer: (_ch: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => ({
      ...mkNode(),
      buffer: null,
      start: () => {},
      stop: () => {},
    }),
  } as unknown as AudioContext;
}

describe('Single-Player Story Campaign — Road to the Sovereign Citadel', () => {
  it('defines 20 complete quests across 4 Acts with valid maps, monsters, weapons, road coords, and unique unlocks', () => {
    expect(STORY_ACTS).toHaveLength(4);
    expect(STORY_QUESTS).toHaveLength(20);

    const validMaps = new Set(getAllMaps().map((m) => m.id));
    const profileStore = createProfileStore(createMemoryStorage());

    const usedMonsters = new Set<string>();
    const usedNewStoryMaps = new Set<string>();
    const bossStages: number[] = [];

    STORY_QUESTS.forEach((stage, idx) => {
      expect(stage.stage).toBe(idx + 1);
      expect(stage.id).toBe(`story_${String(idx + 1).padStart(2, '0')}`);
      expect(validMaps.has(stage.mapId), `Invalid mapId ${stage.mapId} on stage ${stage.stage}`).toBe(true);
      expect(() => getWeaponConfig(stage.recommendedWeaponId)).not.toThrow();
      expect(stage.mapX).toBeGreaterThanOrEqual(5);
      expect(stage.mapX).toBeLessThanOrEqual(95);
      expect(stage.mapY).toBeGreaterThanOrEqual(10);
      expect(stage.mapY).toBeLessThanOrEqual(95);
      expect(stage.enemies.length).toBeGreaterThanOrEqual(1);
      expect(stage.proTips).toHaveLength(2);
      expect(STORY_PERKS[stage.reward.perkId]).toBeDefined();

      if (stage.isBossStage) bossStages.push(stage.stage);
      if (['bramble_hollow', 'whispering_mire', 'shadow_spire', 'sovereign_citadel'].includes(stage.mapId)) {
        usedNewStoryMaps.add(stage.mapId);
      }

      for (const e of stage.enemies) {
        expect(STORY_MONSTERS[e.monsterId]).toBeDefined();
        expect(() => getWeaponConfig(e.weaponId)).not.toThrow();
        usedMonsters.add(e.monsterId);
      }

      if (stage.reward.cosmeticItemId) {
        expect(
          profileStore.store.getItem(stage.reward.cosmeticItemId),
          `Cosmetic ${stage.reward.cosmeticItemId} on stage ${stage.stage} must exist in store.json`,
        ).toBeDefined();
      }
      if (stage.reward.soundId) {
        expect(STORY_SOUNDS[stage.reward.soundId]).toBeDefined();
      }

      // Every stage unlocks a limited-time perk AND at least one item/cosmetic/supply/sound or boss reward
      expect(stage.reward.perkId).toBeTruthy();
      expect(
        Boolean(stage.reward.cosmeticItemId || stage.reward.supplyGrant || stage.reward.soundId),
        `Stage ${stage.stage} must grant a cosmetic, supply, or sound in addition to its timed perk`,
      ).toBe(true);
    });

    expect(bossStages).toEqual([5, 10, 15, 20]);
    expect(usedMonsters.size).toBe(12);
    expect(usedNewStoryMaps.size).toBe(4);
    expect(STORY_SOUND_LIST).toHaveLength(7);
  });

  it('tracks progression, 1-3 star mastery, timed PvE perk activation/expiration, sound unlocks, and persistence', () => {
    const storage = createMemoryStorage();
    const profileStore = createProfileStore(storage);
    const storyStore = createStoryStore(storage);

    expect(storyStore.isStageUnlocked(1)).toBe(true);
    expect(storyStore.isStageUnlocked(2)).toBe(false);
    expect(storyStore.getTotalStars()).toBe(0);

    const t0 = 1_700_000_000_000;
    const goldBefore = profileStore.getBalance('gold');

    // Clear Stage 1 with 3 stars (Pro Objective 250+ damage + <= 8 turns)
    const res1 = storyStore.completeStage(
      1,
      {
        won: true,
        turns: 4,
        damageDealt: 580,
        shotsFired: 3,
        shotsHit: 3,
        pitfallKills: 0,
        elementalReactions: 0,
        highAngleHits: 0,
        usedItemCount: 0,
        usedModifierCount: 0,
        remainingHpPct: 88,
        bossDefeated: false,
      },
      profileStore,
      t0,
    );

    expect(res1.won).toBe(true);
    expect(res1.firstClear).toBe(true);
    expect(res1.starsEarned).toBe(3);
    expect(res1.nextStageUnlocked).toBe(2);
    expect(res1.activatedPerk?.id).toBe('wind_sight');
    expect(res1.grantedSupplyLabel).toContain('Shield');
    expect(profileStore.getBalance('gold')).toBeGreaterThan(goldBefore);
    expect(storyStore.isStageUnlocked(2)).toBe(true);
    expect(storyStore.hasActivePerk('wind_sight', t0 + 1000)).toBe(true);
    expect(storyStore.getAggregatePvEPerkEffects(t0 + 1000).extendedAimSight).toBe(true);
    expect(storyStore.getAggregatePvEPerkEffects(t0 + 1000).extraItemUses.shield).toBe(1);

    // After perk duration expires (2h + 1s), wind_sight is no longer active
    const afterExpiry = t0 + 121 * 60_000;
    expect(storyStore.hasActivePerk('wind_sight', afterExpiry)).toBe(false);
    expect(storyStore.getAggregatePvEPerkEffects(afterExpiry).extendedAimSight).toBe(false);

    // Clear Stage 2 (activates double_gold) and Stage 3 (unlocks horn_war_rally sound + applies 2x Gold!)
    storyStore.completeStage(
      2,
      {
        won: true,
        turns: 5,
        damageDealt: 700,
        shotsFired: 4,
        shotsHit: 3,
        pitfallKills: 0,
        elementalReactions: 0,
        highAngleHits: 0,
        usedItemCount: 0,
        usedModifierCount: 0,
        remainingHpPct: 80,
        bossDefeated: false,
      },
      profileStore,
      t0 + 10_000,
    );
    expect(storyStore.hasActivePerk('double_gold', t0 + 15_000)).toBe(true);

    const res3 = storyStore.completeStage(
      3,
      {
        won: true,
        turns: 6,
        damageDealt: 950,
        shotsFired: 5,
        shotsHit: 4,
        pitfallKills: 1,
        elementalReactions: 0,
        highAngleHits: 0,
        usedItemCount: 1,
        usedModifierCount: 0,
        remainingHpPct: 75,
        bossDefeated: false,
      },
      profileStore,
      t0 + 20_000,
    );

    expect(res3.goldMultiplierApplied).toBe(2);
    expect(res3.soundNewlyUnlocked).toBe(true);
    expect(res3.unlockedSound?.id).toBe('horn_war_rally');
    expect(storyStore.isSoundUnlocked('horn_war_rally')).toBe(true);
    expect(storyStore.getEquippedSoundId()).toBe('horn_war_rally');

    // Stage 4 unlocks trail_torch_embers cosmetic directly in ProfileStore!
    const res4 = storyStore.completeStage(
      4,
      {
        won: true,
        turns: 5,
        damageDealt: 780,
        shotsFired: 4,
        shotsHit: 3,
        pitfallKills: 0,
        elementalReactions: 0,
        highAngleHits: 0,
        usedItemCount: 1,
        usedModifierCount: 0,
        remainingHpPct: 70,
        bossDefeated: false,
      },
      profileStore,
      t0 + 30_000,
    );
    expect(res4.cosmeticNewlyUnlocked).toBe(true);
    expect(profileStore.ownsCosmetic('trail_torch_embers')).toBe(true);

    // Reloading StoryStore from storage preserves progress, stars, unlocked sounds & equipped sound
    const reloaded = createStoryStore(storage);
    expect(reloaded.isStageUnlocked(5)).toBe(true);
    expect(reloaded.getTotalStars()).toBe(12);
    expect(reloaded.isSoundUnlocked('horn_war_rally')).toBe(true);
    expect(reloaded.getEquippedSoundId()).toBe('horn_war_rally');
    expect(formatPerkRemaining(90 * 60_000)).toBe('1h 30m');
    expect(formatPerkRemaining(95_000)).toBe('01:35');
  });

  it('spawns Story monsters, PvE perk shields/AP/supplies, windScale, and Stage 20 Finale Boss cleanly in GameEngine', () => {
    const finale = getStoryStage(20)!;
    const engine = new GameEngine({
      seed: 202620,
      mapId: finale.mapId,
      mode: 'story',
      enableTurnTimer: false,
      windScale: finale.windScale,
      includeBossRaidUnit: finale.includeBossRaidUnit,
      units: [
        {
          id: 'player_1',
          name: 'Grandmaster',
          team: 'alpha',
          isAI: false,
          weaponId: finale.recommendedWeaponId,
          hp: finale.playerHp,
          startingShieldHp: 250,
          startingApBonus: 25,
          extraItemUses: { shield: 1, heal: 1 },
        },
        {
          id: 'story_enemy_1',
          name: 'The Crimson Sovereign',
          team: 'bravo',
          isAI: true,
          aiDifficulty: 'hard',
          aiArchetype: 'tactician',
          weaponId: 'air_strike',
          hp: 1480,
          monsterId: 'crimson_sovereign',
          monsterScale: 1.44,
        },
      ],
    });

    const player = engine.getUnit('player_1')!;
    const sovereign = engine.getUnit('story_enemy_1')!;
    const dreadnought = engine.state.units.find((u) => u.isBoss);

    expect(player.shieldHp).toBe(250);
    expect(player.maxAp).toBe(125);
    expect(player.ap).toBe(125);
    expect(player.itemUses.shield).toBe(3);
    expect(sovereign.monsterId).toBe('crimson_sovereign');
    expect(sovereign.monsterScale).toBe(1.44);
    expect(sovereign.grounded).toBe(true);
    expect(dreadnought).toBeDefined();
    expect(dreadnought?.alive).toBe(true);
  });

  it('evaluates live Pro Mastery objectives accurately and plays all 7 custom Story Sound Packs without throwing', () => {
    const stage6 = getStoryStage(6)!;
    expect(
      evaluateProObjective(stage6, {
        won: false,
        turns: 2,
        damageDealt: 300,
        shotsFired: 2,
        shotsHit: 2,
        pitfallKills: 0,
        elementalReactions: 1,
        highAngleHits: 0,
        usedItemCount: 0,
        usedModifierCount: 0,
        remainingHpPct: 90,
        bossDefeated: false,
      }),
    ).toBe(true);

    const audio = new AudioEngine({
      context: createMockAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    for (const snd of STORY_SOUND_LIST) {
      expect(() => audio.playStorySound(snd.id)).not.toThrow();
      audio.setActiveStorySoundPack(snd.id);
      expect(audio.getActiveStorySoundPack()).toBe(snd.id);
    }
    audio.dispose();
  });
});
