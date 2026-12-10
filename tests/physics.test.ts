import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { TERRAIN_MAT, WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import { GameEngine, TerrainBitmask, getAllMaps, getPhysicsConfig, getWeaponConfig, simulateBallisticShot, computeWorldAngleRad } from '@core/index';

describe('Phase 1 — Deterministic Physics, Pixel Terrain & Core Integrity', () => {
  it('enforces pure headless core with ZERO DOM/Canvas/React/WebAudio imports in src/core/', () => {
    const coreDir = path.resolve(process.cwd(), 'src/core');
    const files = fs.readdirSync(coreDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbidden = [/\bwindow\b/, /\bdocument\b/, /HTMLCanvasElement/, /from ['"]react['"]/, /AudioContext/];
    for (const file of files) {
      const content = fs.readFileSync(path.join(coreDir, file), 'utf-8');
      // Strip comments before checking
      const stripped = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const re of forbidden) {
        expect(stripped, `${file} must not reference ${re}`).not.toMatch(re);
      }
    }
  });

  it('produces significantly greater wind drift on high-angle (70°) shots than low-angle (22°) shots', () => {
    const emptyTerrain = new TerrainBitmask(WORLD_WIDTH, WORLD_HEIGHT);
    // Flat floor at y = 780
    for (let y = 780; y < WORLD_HEIGHT; y++) {
      emptyTerrain.data.fill(TERRAIN_MAT.SOIL, y * WORLD_WIDTH, (y + 1) * WORLD_WIDTH);
    }
    const weapon = getWeaponConfig('mortar');
    const physics = getPhysicsConfig();

    const highNoWind = simulateBallisticShot(300, 750, computeWorldAngleRad(1, 0, 70), 75, weapon, 0, physics, emptyTerrain, [], 'u1', 950);
    const highWithWind = simulateBallisticShot(300, 750, computeWorldAngleRad(1, 0, 70), 75, weapon, 8, physics, emptyTerrain, [], 'u1', 950);
    const highDrift = Math.abs(highWithWind.impactX - highNoWind.impactX);

    const lowNoWind = simulateBallisticShot(300, 750, computeWorldAngleRad(1, 0, 22), 75, weapon, 0, physics, emptyTerrain, [], 'u1', 950);
    const lowWithWind = simulateBallisticShot(300, 750, computeWorldAngleRad(1, 0, 22), 75, weapon, 8, physics, emptyTerrain, [], 'u1', 950);
    const lowDrift = Math.abs(lowWithWind.impactX - lowNoWind.impactX);

    expect(highDrift).toBeGreaterThan(200);
    expect(highDrift).toBeGreaterThan(lowDrift * 2.5);
  });

  it('carves exact circular pixel counts in Uint8Array terrain while BEDROCK remains 100% indestructible', () => {
    const terrain = new TerrainBitmask(400, 400);
    // Top half SOIL, bottom half BEDROCK
    for (let y = 100; y < 200; y++) {
      terrain.data.fill(TERRAIN_MAT.SOIL, y * 400, (y + 1) * 400);
    }
    for (let y = 200; y < 300; y++) {
      terrain.data.fill(TERRAIN_MAT.BEDROCK, y * 400, (y + 1) * 400);
    }

    const beforeBedrock = terrain.data.filter((v) => v === TERRAIN_MAT.BEDROCK).length;
    const beforeSoil = terrain.data.filter((v) => v === TERRAIN_MAT.SOIL).length;

    // Blast right across the soil/bedrock boundary with pierceStone=true
    const res = terrain.carveCircle(200, 200, 40, true);
    const afterBedrock = terrain.data.filter((v) => v === TERRAIN_MAT.BEDROCK).length;
    const afterSoil = terrain.data.filter((v) => v === TERRAIN_MAT.SOIL).length;

    expect(afterBedrock).toBe(beforeBedrock); // Zero bedrock destroyed!
    expect(res.pixelsCarved).toBe(beforeSoil - afterSoil);
    expect(res.pixelsCarved).toBeGreaterThan(2200); // Half-circle pi*40^2 / 2 ≈ 2513
    expect(res.dirtyRect.width).toBeGreaterThanOrEqual(80);
    expect(res.dirtyRect.height).toBeGreaterThanOrEqual(80);

    // RLE roundtrip reproduces byte-for-byte identical terrain & hash
    const rle = terrain.serializeRle();
    const restored = TerrainBitmask.deserializeRle(rle, 400, 400);
    expect(restored.computeHash()).toBe(terrain.computeHash());
  });

  it('triggers fall-through & Pitfall KO when thin ground beneath a unit is carved out', () => {
    const engine = new GameEngine({
      seed: 4242,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: false,
      units: [
        { id: 'u1', name: 'Alpha', team: 'alpha', isAI: false, weaponId: 'bunker_buster' },
        { id: 'u2', name: 'Bravo', team: 'bravo', isAI: false, weaponId: 'mortar' },
      ],
    });

    const target = engine.getUnit('u2')!;
    expect(target.grounded).toBe(true);
    expect(target.alive).toBe(true);

    // Carve a deep shaft directly under Bravo straight through the thicker floating island
    engine.terrain.carveCircle(target.x, target.y + 30, 85, true);
    engine.terrain.carveCircle(target.x, target.y + 115, 85, true);
    engine.terrain.carveCircle(target.x, target.y + 195, 85, true);
    expect(engine.terrain.getGroundThickness(target.x, target.y)).toBe(0);

    // Advance engine physics until Bravo drops through the island into the void
    engine.state.phase = 'resolving';
    let fellEventSeen = false;
    engine.events.on('UNIT_FELL', (ev) => {
      if (ev.unitId === 'u2' && ev.ko) fellEventSeen = true;
    });

    for (let i = 0; i < 240 && engine.getPhase() !== 'match_over'; i++) {
      engine.stepTick();
    }

    expect(target.alive).toBe(false);
    expect(target.koReason).toBe('pitfall');
    expect(fellEventSeen).toBe(true);
    expect(engine.state.winnerTeam).toBe('alpha');
  });

  it('maintains byte-for-byte identical stateHash across two independent deterministic engines', () => {
    const opts = {
      seed: 9001,
      mapId: 'multi_tier_fortress' as const,
      mode: 'skirmish_1v1' as const,
      enableTurnTimer: false,
      units: [
        { id: 'p1', name: 'Alpha', team: 'alpha' as const, isAI: false, weaponId: 'cluster_bomb' as const },
        { id: 'p2', name: 'Bravo', team: 'bravo' as const, isAI: false, weaponId: 'tesla_coil' as const },
      ],
    };

    const e1 = new GameEngine(opts);
    const e2 = new GameEngine(opts);
    expect(e1.getStateHash()).toBe(e2.getStateHash());

    const commands = [
      { type: 'MOVE' as const, unitId: 'p1', direction: 1 as const, steps: 6 },
      { type: 'USE_ITEM' as const, unitId: 'p1', itemId: 'digging_charge' as const },
      { type: 'FIRE' as const, unitId: 'p1', angleDeg: 58, power: 78 },
    ];

    for (const cmd of commands) {
      const r1 = e1.executeCommand(cmd);
      const r2 = e2.executeCommand(cmd);
      expect(r1.accepted).toBe(true);
      expect(r2.accepted).toBe(true);
      expect(r1.stateHash).toBe(r2.stateHash);
    }

    // Step both engines identically through the entire volley resolution
    for (let t = 0; t < 320; t++) {
      e1.stepTick();
      e2.stepTick();
      if (t % 30 === 0) {
        expect(e1.getStateHash()).toBe(e2.getStateHash());
      }
    }
    expect(e1.getStateHash()).toBe(e2.getStateHash());
    expect(e1.state.turnNumber).toBe(2);
  });

  it('steps headless simulation well under 2ms per tick', () => {
    const engine = new GameEngine({
      seed: 777,
      mapId: 'narrow_bridge',
      mode: 'skirmish_2v2',
      enableTurnTimer: false,
      units: [
        { id: 'a1', name: 'A1', team: 'alpha', isAI: false, weaponId: 'scatter_cannon' },
        { id: 'a2', name: 'A2', team: 'alpha', isAI: false, weaponId: 'cluster_bomb' },
        { id: 'b1', name: 'B1', team: 'bravo', isAI: false, weaponId: 'mortar' },
        { id: 'b2', name: 'B2', team: 'bravo', isAI: false, weaponId: 'ricochet_disc' },
      ],
    });

    engine.executeCommand({ type: 'FIRE', unitId: 'a1', angleDeg: 52, power: 72 });
    const start = performance.now();
    const ticks = 400;
    for (let i = 0; i < ticks; i++) {
      engine.stepTick();
      if (engine.state.phase === 'aiming') {
        const active = engine.getActiveUnit();
        if (active) {
          engine.executeCommand({ type: 'FIRE', unitId: active.id, angleDeg: 50, power: 68 });
        }
      }
    }
    const elapsed = performance.now() - start;
    const msPerTick = elapsed / ticks;
    expect(msPerTick).toBeLessThan(2.0);
  });

  it('spawns all 4 units grounded on substantial solid terrain across all 13 maps', () => {
    const maps = getAllMaps();
    expect(maps.length).toBe(13);
    for (const m of maps) {
      const engine = new GameEngine({
        seed: 2026,
        mapId: m.id,
        mode: 'skirmish_2v2',
        enableTurnTimer: false,
        units: [
          { id: 'a1', name: 'A1', team: 'alpha', isAI: false, weaponId: 'mortar' },
          { id: 'a2', name: 'A2', team: 'alpha', isAI: false, weaponId: 'longbow' },
          { id: 'b1', name: 'B1', team: 'bravo', isAI: false, weaponId: 'mortar' },
          { id: 'b2', name: 'B2', team: 'bravo', isAI: false, weaponId: 'longbow' },
        ],
      });
      const minExpectedThickness = m.id === 'narrow_bridge' ? 60 : 95;
      for (const u of engine.state.units) {
        expect(u.grounded, `${m.id} unit ${u.id} must spawn grounded`).toBe(true);
        const thickness = engine.terrain.getGroundThickness(u.x, u.y);
        expect(
          thickness,
          `${m.id} unit ${u.id} at (${u.x}, ${u.y}) ground thickness`,
        ).toBeGreaterThanOrEqual(minExpectedThickness);
      }
    }
  });
});
