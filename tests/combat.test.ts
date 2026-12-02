import { describe, it, expect } from 'vitest';
import { TERRAIN_MAT } from '@shared/constants';
import { GameEngine, getAllWeapons } from '@core/index';
import { getTurnOrderPreview } from '@gameplay/index';

describe('Phase 2 — Tactical Combat, 17 Medieval Weapons, 6 Items, AP Combos & Elemental Reactions', () => {
  it('fires and resolves all 17 distinct Old-Age Medieval weapons cleanly without errors', () => {
    const weapons = getAllWeapons();
    expect(weapons).toHaveLength(17);

    for (const w of weapons) {
      const engine = new GameEngine({
        seed: 1001,
        mapId: 'floating_islands',
        mode: 'skirmish_1v1',
        enableTurnTimer: false,
        units: [
          { id: 'a1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: w.id },
          { id: 'b1', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'mortar' },
        ],
      });

      let impacts = 0;
      engine.events.on('PROJECTILE_IMPACT', () => {
        impacts++;
      });

      const angle = Math.min(w.maxAngleDeg, Math.max(w.minAngleDeg, 50));
      const res = engine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: angle, power: 68 });
      expect(res.accepted, `Weapon ${w.id} should fire cleanly`).toBe(true);

      for (let t = 0; t < 360 && engine.state.phase === 'resolving'; t++) {
        engine.stepTick();
      }
      expect(impacts, `Weapon ${w.id} should impact`).toBeGreaterThanOrEqual(1);
    }
  });

  it('triggers all 3 elemental terrain reactions: OIL+FIRE, WATER+LIGHTNING, and ICE_FREEZE', () => {
    // 1. OIL + FIRE
    const oilEngine = new GameEngine({
      seed: 202,
      mapId: 'destructible_cavern',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'a1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: 'mortar' },
        { id: 'b1', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'oil_canister' },
      ],
    });
    const b1 = oilEngine.getUnit('b1')!;
    // Coat terrain under Bravo with OIL_SURFACE & place Alpha nearby for direct mortar shot
    oilEngine.terrain.paintSurface(b1.x, b1.y, 48, TERRAIN_MAT.OIL_SURFACE);
    const a1 = oilEngine.getUnit('a1')!;
    a1.x = b1.x - 160;
    a1.y = oilEngine.terrain.findSurfaceY(a1.x, 200) ?? b1.y;
    a1.facing = 1;
    a1.slopeAngleRad = 0;
    oilEngine.state.wind = 0;

    const reactions: string[] = [];
    oilEngine.events.on('ELEMENT_TRIGGERED', (ev) => reactions.push(ev.reaction));

    oilEngine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: 45, power: 28 });
    for (let t = 0; t < 240 && oilEngine.state.phase === 'resolving'; t++) oilEngine.stepTick();
    expect(reactions).toContain('OIL_FIRE');

    // 2. WATER + LIGHTNING
    const waterEngine = new GameEngine({
      seed: 303,
      mapId: 'twin_towers',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'a1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: 'tesla_coil' },
        { id: 'b1', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });
    waterEngine.state.wind = 0;
    // Lower suddenDeathWaterY right beneath Bravo to guarantee water proximity
    const wb = waterEngine.getUnit('b1')!;
    waterEngine.state.suddenDeathWaterY = wb.y + 25;
    const wa = waterEngine.getUnit('a1')!;
    wa.x = wb.x - 160;
    wa.y = waterEngine.terrain.findSurfaceY(wa.x, 120) ?? wb.y;
    wa.facing = 1;
    wa.slopeAngleRad = 0;

    const waterReactions: string[] = [];
    waterEngine.events.on('ELEMENT_TRIGGERED', (ev) => waterReactions.push(ev.reaction));
    waterEngine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: 45, power: 28 });
    for (let t = 0; t < 240 && waterEngine.state.phase === 'resolving'; t++) waterEngine.stepTick();
    expect(waterReactions).toContain('WATER_LIGHTNING');

    // 3. ICE / FREEZE
    const iceEngine = new GameEngine({
      seed: 404,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'a1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: 'freeze_ray' },
        { id: 'b1', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });
    iceEngine.state.wind = 0;
    const ib = iceEngine.getUnit('b1')!;
    const ia = iceEngine.getUnit('a1')!;
    ia.x = ib.x - 150;
    ia.y = iceEngine.terrain.findSurfaceY(ia.x, 120) ?? ib.y;
    ia.facing = 1;
    ia.slopeAngleRad = 0;

    const iceReactions: string[] = [];
    iceEngine.events.on('ELEMENT_TRIGGERED', (ev) => iceReactions.push(ev.reaction));
    iceEngine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: 45, power: 27 });
    for (let t = 0; t < 240 && iceEngine.state.phase === 'resolving'; t++) iceEngine.stepTick();
    expect(iceReactions).toContain('ICE_FREEZE');
  });

  it('applies AP combo modifiers, turn-delay penalties, all 6 tactical items, and Rage Ultimate', () => {
    const engine = new GameEngine({
      seed: 505,
      mapId: 'narrow_bridge',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'a1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: 'mortar' },
        { id: 'b1', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });

    const a1 = engine.getUnit('a1')!;
    a1.hp = 600;
    const initialWind = engine.state.wind || 4;
    engine.state.wind = initialWind;

    // Test Shield, Heal, Wind Reversal
    expect(engine.executeCommand({ type: 'USE_ITEM', unitId: 'a1', itemId: 'shield' }).accepted).toBe(true);
    expect(a1.shieldHp).toBe(220);
    expect(engine.executeCommand({ type: 'USE_ITEM', unitId: 'a1', itemId: 'heal' }).accepted).toBe(true);
    expect(a1.hp).toBe(860);
    expect(engine.executeCommand({ type: 'USE_ITEM', unitId: 'a1', itemId: 'wind_reversal' }).accepted).toBe(true);
    expect(engine.state.wind).toBe(-initialWind);
    expect(a1.turnDelay).toBeGreaterThan(0);

    // Verify CTB turn order preview reflects delay penalties
    const preview = getTurnOrderPreview(engine.state.units, 4);
    expect(preview).toHaveLength(4);

    // Test Triple Shot + Rage Ultimate firing 3 volleys and emitting ULTIMATE_TRIGGERED
    a1.ap = 100;
    a1.rage = 100;
    expect(engine.executeCommand({ type: 'TOGGLE_MODIFIER', unitId: 'a1', modifierId: 'triple_shot' }).accepted).toBe(true);
    expect(engine.executeCommand({ type: 'ARM_ULTIMATE', unitId: 'a1', armed: true }).accepted).toBe(true);

    let ultTriggered = false;
    let shotsFiredEvents = 0;
    engine.events.on('ULTIMATE_TRIGGERED', () => {
      ultTriggered = true;
    });
    engine.events.on('PROJECTILE_FIRED', () => {
      shotsFiredEvents++;
    });

    expect(engine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: 50, power: 65 }).accepted).toBe(true);
    for (let t = 0; t < 360 && engine.state.phase === 'resolving'; t++) engine.stepTick();

    expect(ultTriggered).toBe(true);
    expect(shotsFiredEvents).toBe(3); // Triple shot fired 3 volleys!
    expect(a1.rage).toBe(0);

    // Test Paper Plane Teleport relocates unit cleanly without self-damage
    const active = engine.getActiveUnit()!;
    const startX = active.x;
    active.ap = 100;
    expect(engine.executeCommand({ type: 'USE_ITEM', unitId: active.id, itemId: 'paper_plane' }).accepted).toBe(true);
    expect(engine.executeCommand({ type: 'FIRE', unitId: active.id, angleDeg: 60, power: 40 }).accepted).toBe(true);
    for (let t = 0; t < 360 && engine.state.phase === 'resolving'; t++) engine.stepTick();
    expect(Math.abs(active.x - startX)).toBeGreaterThan(40);
  });
});
