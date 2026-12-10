import { describe, it, expect } from 'vitest';
import { TERRAIN_MAT, WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import { DEFAULT_COSMETIC_LOADOUT, type CosmeticLoadout, type MapId } from '@shared/types';
import { GameEngine, TerrainBitmask } from '@core/index';
import { buildAIWorldSnapshot, decideAITurnCommands } from '@ai/index';
import { createMemoryStorage, createProfileStore } from '@economy/index';

const FULL_PREMIUM_COSMETICS: CosmeticLoadout = {
  characterSkinId: 'skin_volcanic_raider',
  weaponSkinId: 'wskin_molten_core',
  trailId: 'trail_aurora_prism',
  explosionId: 'exp_supernova_gold',
  emoteIds: ['gg', 'boom', 'sweat', 'taunt', 'crown', 'freeze'],
  killBannerId: 'banner_celestial',
};

describe('Phase 5 — Zero-P2W Paired-Seed Audit & Stress Edge-Case Hardening', () => {
  it('PROVES Zero-P2W invariant: paired identical-seed matches with stock vs full premium cosmetics yield 0% variance (byte-for-byte identical stateHash, damage, HP, outcomes)', () => {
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

    for (let i = 0; i < 14; i++) {
      const seed = 77700 + i * 131;
      const mapId = maps[i % maps.length]!;

      const runWithCosmetics = (cosmetics: CosmeticLoadout) => {
        const engine = new GameEngine({
          seed,
          mapId,
          mode: 'skirmish_1v1',
          enableTurnTimer: false,
          units: [
            {
              id: 'a1',
              name: 'Alpha',
              team: 'alpha',
              isAI: true,
              aiDifficulty: 'hard',
              aiArchetype: 'sniper',
              weaponId: 'mortar',
              cosmetics,
            },
            {
              id: 'b1',
              name: 'Bravo',
              team: 'bravo',
              isAI: true,
              aiDifficulty: 'hard',
              aiArchetype: 'demolitionist',
              weaponId: 'bunker_buster',
              cosmetics: DEFAULT_COSMETIC_LOADOUT,
            },
          ],
        });

        let guard = 0;
        while (engine.getPhase() !== 'match_over' && guard < 12000) {
          if (engine.getPhase() === 'aiming') {
            const snap = buildAIWorldSnapshot(engine);
            const { commands } = decideAITurnCommands(snap, seed + engine.state.turnNumber);
            for (const cmd of commands) engine.executeCommand(cmd);
            if (engine.getPhase() === 'aiming') {
              engine.executeCommand({ type: 'SKIP_TURN', unitId: engine.state.activeUnitId });
            }
          }
          engine.stepTick();
          guard++;
        }

        return {
          hash: engine.getStateHash(),
          winner: engine.state.winnerTeam,
          turns: engine.state.turnNumber,
          damageDealt: engine.state.stats.damageDealt,
          hps: engine.state.units.map((u) => ({ id: u.id, hp: u.hp, alive: u.alive })),
        };
      };

      const stockResult = runWithCosmetics(DEFAULT_COSMETIC_LOADOUT);
      const premiumResult = runWithCosmetics(FULL_PREMIUM_COSMETICS);

      expect(premiumResult.hash, `Match #${i} stateHash must be byte-for-byte identical`).toBe(
        stockResult.hash,
      );
      expect(premiumResult.winner).toBe(stockResult.winner);
      expect(premiumResult.turns).toBe(stockResult.turns);
      expect(premiumResult.damageDealt).toEqual(stockResult.damageDealt);
      expect(premiumResult.hps).toEqual(stockResult.hps);
    }
  });

  it('survives extreme 0°/90° shots, power clamping, map-edge blasts, and 1px overhang cleanup cleanly', () => {
    const engine = new GameEngine({
      seed: 31415,
      mapId: 'narrow_bridge',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'u1', name: 'EdgeA', team: 'alpha', isAI: false, weaponId: 'mortar' },
        { id: 'u2', name: 'EdgeB', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });

    // Map-edge carves at all 4 corners must not throw or produce invalid dirtyRect
    for (const [cx, cy] of [
      [0, 0],
      [WORLD_WIDTH - 1, 0],
      [0, WORLD_HEIGHT - 1],
      [WORLD_WIDTH - 1, WORLD_HEIGHT - 1],
    ]) {
      const res = engine.terrain.carveCircle(cx!, cy!, 60, true);
      expect(res.dirtyRect.x).toBeGreaterThanOrEqual(0);
      expect(res.dirtyRect.y).toBeGreaterThanOrEqual(0);
    }

    // 1px isolated floating speck gets cleaned cleanly
    const t = new TerrainBitmask(64, 64);
    t.set(30, 30, TERRAIN_MAT.SOIL);
    const cleaned = t.clearFragileOverhangs({ x: 20, y: 20, width: 20, height: 20 });
    expect(cleaned).toBe(1);
    expect(t.get(30, 30)).toBe(TERRAIN_MAT.AIR);

    // Extreme angle (0° & 90°) and out-of-range power (-50, 999) clamp cleanly
    const r1 = engine.executeCommand({ type: 'FIRE', unitId: 'u1', angleDeg: 90, power: 999 });
    expect(r1.accepted).toBe(true);
    expect(engine.getUnit('u1')!.lastPower).toBe(100);
    expect(engine.getUnit('u1')!.lastAngleDeg).toBeLessThanOrEqual(82);

    // Spam 80 illegal commands while resolving -> ALL cleanly rejected without state corruption
    const hashBeforeSpam = engine.getStateHash();
    for (let s = 0; s < 80; s++) {
      const spamRes = engine.executeCommand({ type: 'FIRE', unitId: 'u1', angleDeg: 0, power: -50 });
      expect(spamRes.accepted).toBe(false);
    }
    expect(engine.getStateHash()).toBe(hashBeforeSpam);

    // Step through extreme 90° vertical shot cleanly
    for (let tick = 0; tick < 450 && engine.getPhase() === 'resolving'; tick++) {
      engine.stepTick();
    }
    expect(['aiming', 'match_over']).toContain(engine.getPhase());
  });

  it('resolves simultaneous mutual kill cleanly as a draw', () => {
    const engine = new GameEngine({
      seed: 27182,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'u1', name: 'A', team: 'alpha', isAI: false, weaponId: 'mortar', hp: 50 },
        { id: 'u2', name: 'B', team: 'bravo', isAI: false, weaponId: 'mortar', hp: 50 },
      ],
    });
    const u1 = engine.getUnit('u1')!;
    const u2 = engine.getUnit('u2')!;
    // Stand nose-to-nose with 50 HP each and fire point-blank
    u2.x = u1.x + 18;
    u2.y = u1.y;
    engine.executeCommand({ type: 'FIRE', unitId: 'u1', angleDeg: 15, power: 5 });
    for (let t = 0; t < 200 && engine.getPhase() !== 'match_over'; t++) {
      engine.stepTick();
    }
    expect(engine.getPhase()).toBe('match_over');
    expect(engine.state.winnerTeam).toBe('draw');
  });

  it('rejects duplicate checkout confirmations and insufficient-currency purchases with zero ledger corruption', async () => {
    const store = createProfileStore(createMemoryStorage());
    const startGems = store.getBalances().gems;
    const bundle = store.store.getGemBundles()[0]!;

    // Duplicate confirm clicks with same sessionId NEVER double-credit
    const session = await store.paymentProvider.startCheckout(bundle, 'dup-stress-key');
    const c1 = await store.paymentProvider.completeCheckout(session.sessionId, 'confirm');
    const c2 = await store.paymentProvider.completeCheckout(session.sessionId, 'confirm');
    expect(c1.status).toBe('confirmed');
    expect(c1.grantedGems).toBe(bundle.gems + bundle.bonusGems);
    expect(c2.duplicate).toBe(true);
    expect(c2.grantedGems).toBe(0);
    expect(store.getBalances().gems).toBe(startGems + bundle.gems + bundle.bonusGems);

    // Insufficient funds purchase fails cleanly without negative balance
    const expensive = store.store
      .getAllItems()
      .find((i) => i.currency === 'gold' && i.price > store.getBalances().gold);
    if (expensive) {
      const txCountBefore = store.ledger.getTransactions().length;
      const buyRes = store.store.purchaseItem(expensive.id);
      expect(buyRes.success).toBe(false);
      expect(buyRes.error).toBe('INSUFFICIENT_FUNDS');
      expect(store.ledger.getTransactions().length).toBe(txCountBefore);
      expect(store.getBalances().gold).toBeGreaterThanOrEqual(0);
    }
  });
});
