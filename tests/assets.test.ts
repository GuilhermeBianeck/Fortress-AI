import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import itemsJson from '@config/items.json';
import mapsJson from '@config/maps.json';
import storeJson from '@config/store.json';
import vfxJson from '@config/vfx.json';
import weaponsJson from '@config/weapons.json';
import {
  CharacterRig,
  CharacterRigManager,
  SpringChain,
  SpringScalar,
  resolveSkinTheme,
} from '@animation/index';
import {
  DEFAULT_COSMETIC_LOADOUT,
  type AssetManifest,
  type EmoteId,
  type MapConfig,
  type StoreItem,
  type UnitState,
  type WeaponConfig,
} from '@shared/types';
import { VfxEngine } from '@vfx/index';

const ROOT_DIR = resolve(process.cwd());
const ASSETS_DIR = join(ROOT_DIR, 'public');
const MANIFEST_PATH = join(ASSETS_DIR, 'assets-manifest.json');

function isFullBleedTileOrSky(assetId: string): boolean {
  if (assetId.endsWith('_bg_far')) return true;
  if (assetId.endsWith('_soil') || assetId.endsWith('_stone') || assetId.endsWith('_bedrock')) {
    return true;
  }
  return assetId === 'tex_oil' || assetId === 'tex_ice' || assetId === 'tex_water' || assetId === 'tex_lava';
}

function createMockUnit(overrides: Partial<UnitState> = {}): UnitState {
  return {
    id: 'unit_alpha_1',
    name: 'Vanguard One',
    team: 'alpha',
    isAI: false,
    isBoss: false,
    isMinion: false,
    x: 320,
    y: 420,
    vx: 0,
    vy: 0,
    facing: 1,
    slopeAngleRad: 0,
    grounded: true,
    airborneTime: 0,
    fallStartY: 420,
    hp: 1000,
    maxHp: 1000,
    shieldHp: 0,
    ap: 100,
    maxAp: 100,
    rage: 0,
    maxRage: 100,
    turnDelay: 0,
    alive: true,
    weaponId: 'mortar',
    aimAngleDeg: 45,
    lastPower: null,
    lastAngleDeg: null,
    activeModifiers: [],
    powerBoostActive: false,
    diggingChargeActive: false,
    ultimateArmed: false,
    teleportArmed: false,
    itemUses: {
      paper_plane: 2,
      shield: 2,
      heal: 2,
      wind_reversal: 2,
      digging_charge: 2,
      power_boost: 2,
    },
    statuses: [],
    cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
    ...overrides,
  };
}

describe('Asset Manifest & Pixel Integrity QA', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf-8')) as AssetManifest;
  const entriesById = new Map(manifest.assets.map((entry) => [entry.id, entry]));

  it('contains all required character skins, weapons, weapon skins, maps, boss rig, UI, store, and emote assets', () => {
    expect(manifest.assets.length).toBeGreaterThanOrEqual(140);

    // 14 Full Medieval Hero & King Skins x 13 parts
    const skins = [
      'recruit',
      'cyber_vanguard',
      'volcanic_raider',
      'frost_knight',
      'yeoman_archer',
      'shieldmaiden',
      'court_magician',
      'pyro_sorceress',
      'valkyrie_captain',
      'highland_maiden',
      'shadow_rogue',
      'musketeer',
      'siege_engineer',
      'sovereign_queen',
    ] as const;
    const parts = [
      'head',
      'face_neutral',
      'face_aim',
      'face_shocked',
      'face_victory',
      'face_lowhp',
      'torso',
      'arm_front',
      'arm_back',
      'leg_front',
      'leg_back',
      'cape',
      'hat',
    ] as const;
    for (const skin of skins) {
      for (const part of parts) {
        expect(entriesById.has(`char_${skin}_${part}`), `Missing char_${skin}_${part}`).toBe(true);
      }
    }

    // All 17 Medieval Weapons + 17 Projectiles + 8 Weapon Skins + Paper Plane
    const weapons = (weaponsJson as { weapons: WeaponConfig[] }).weapons;
    expect(weapons).toHaveLength(17);
    for (const w of weapons) {
      expect(entriesById.has(`weapon_${w.id}`), `Missing weapon_${w.id}`).toBe(true);
      expect(entriesById.has(`proj_${w.id}`), `Missing proj_${w.id}`).toBe(true);
    }
    expect(entriesById.has('proj_paper_plane')).toBe(true);
    for (const ws of [
      'wskin_neon_pulse',
      'wskin_molten_core',
      'wskin_glacial_prism',
      'wskin_gilded_royal',
      'wskin_damascus',
      'wskin_arcane_amethyst',
      'wskin_dragonbone',
      'wskin_imperial_crown',
    ]) {
      expect(entriesById.has(ws), `Missing ${ws}`).toBe(true);
    }

    // 14 Maps in config; 5 core manifest map backdrops + 9 biome-graded Quick Battle / Story / Holiday realms + 4 shared textures
    const maps = (mapsJson as { maps: MapConfig[] }).maps;
    expect(maps).toHaveLength(14);
    const coreManifestMapIds = new Set([
      'floating_islands',
      'twin_towers',
      'destructible_cavern',
      'narrow_bridge',
      'multi_tier_fortress',
    ]);
    for (const m of maps) {
      if (!coreManifestMapIds.has(m.id)) continue;
      for (const suffix of ['bg_far', 'bg_mid', 'bg_near', 'soil', 'stone', 'bedrock']) {
        expect(entriesById.has(`map_${m.id}_${suffix}`), `Missing map_${m.id}_${suffix}`).toBe(true);
      }
    }
    for (const tex of ['tex_oil', 'tex_ice', 'tex_water', 'tex_lava']) {
      expect(entriesById.has(tex), `Missing ${tex}`).toBe(true);
    }

    // PvE Boss rig parts
    for (const bossPart of [
      'boss_chassis',
      'boss_plate_intact',
      'boss_plate_cracked',
      'boss_core',
      'boss_telegraph',
      'boss_minion',
    ]) {
      expect(entriesById.has(bossPart), `Missing ${bossPart}`).toBe(true);
    }

    // 9 Quick-Emotes + 4 Companion Mascots
    const emotes: EmoteId[] = [
      'gg',
      'boom',
      'sweat',
      'taunt',
      'crown',
      'freeze',
      'bullseye',
      'tavern',
      'jester',
    ];
    for (const emote of emotes) {
      expect(entriesById.has(`emote_${emote}`), `Missing emote_${emote}`).toBe(true);
    }
    for (const pet of ['pet_war_falcon', 'pet_arcane_owl', 'pet_siege_hound', 'pet_baby_dragon']) {
      expect(entriesById.has(pet), `Missing ${pet}`).toBe(true);
    }

    // Cross-check every StoreItem.assetId and ItemConfig.icon resolves in manifest
    const storeItems = (storeJson as { items: StoreItem[] }).items;
    for (const item of storeItems) {
      expect(entriesById.has(item.assetId), `Store item ${item.id} missing assetId ${item.assetId}`).toBe(true);
    }
    const items = (itemsJson as { items: Array<{ id: string; icon: string }> }).items;
    for (const item of items) {
      expect(entriesById.has(item.icon), `Item ${item.id} missing icon ${item.icon}`).toBe(true);
    }
  });

  it('validates every manifest PNG on disk for exact dimensions, non-trivial alpha bounds, and > 16 distinct non-transparent RGB colors', () => {
    for (const entry of manifest.assets) {
      const diskPath = join(ASSETS_DIR, entry.path);
      expect(existsSync(diskPath), `File missing: ${diskPath}`).toBe(true);
      expect(statSync(diskPath).size, `File empty: ${entry.id}`).toBeGreaterThan(100);

      const png = PNG.sync.read(readFileSync(diskPath));
      expect(png.width, `${entry.id} width mismatch`).toBe(entry.width);
      expect(png.height, `${entry.id} height mismatch`).toBe(entry.height);

      let minX = png.width;
      let minY = png.height;
      let maxX = -1;
      let maxY = -1;
      let opaqueCount = 0;
      let transparentCount = 0;
      const distinctRgb = new Set<number>();

      const totalPixels = png.width * png.height;
      for (let y = 0; y < png.height; y++) {
        for (let x = 0; x < png.width; x++) {
          const idx = (y * png.width + x) << 2;
          const r = png.data[idx];
          const g = png.data[idx + 1];
          const b = png.data[idx + 2];
          const a = png.data[idx + 3];

          if (a < 10) {
            transparentCount++;
          }
          if (a >= 16) {
            opaqueCount++;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            distinctRgb.add((r << 16) | (g << 8) | b);
          }
        }
      }

      // Non-blank assertion for every asset
      expect(opaqueCount, `${entry.id} appears blank`).toBeGreaterThan(0);

      // Color richness: EVERY asset must have > 16 distinct non-transparent RGB colors
      expect(
        distinctRgb.size,
        `${entry.id} has only ${distinctRgb.size} distinct RGB colors (expected > 16)`
      ).toBeGreaterThan(16);

      // Non-trivial alpha bounds for sprites (not blank, not solid filled rectangle)
      if (!isFullBleedTileOrSky(entry.id)) {
        expect(
          transparentCount,
          `Sprite ${entry.id} is a solid filled rectangle with zero transparent pixels`
        ).toBeGreaterThan(0);

        const bboxW = maxX - minX + 1;
        const bboxH = maxY - minY + 1;
        expect(bboxW, `Sprite ${entry.id} alpha bbox width too small`).toBeGreaterThanOrEqual(
          Math.floor(entry.width * 0.2)
        );
        expect(bboxH, `Sprite ${entry.id} alpha bbox height too small`).toBeGreaterThanOrEqual(
          Math.floor(entry.height * 0.12)
        );
        expect(
          opaqueCount / totalPixels,
          `Sprite ${entry.id} opaque fill ratio too high (solid rectangle)`
        ).toBeLessThan(0.985);
      }
    }
  });
});

describe('VfxEngine Pool Bounds & Terrain-Bouncing Debris', () => {
  it('enforces hard pre-allocated pool limits even when spawning 2000+ particles', () => {
    const vfx = new VfxEngine();
    expect(vfx.getParticlePoolCapacity()).toBe(vfxJson.particlePoolSize);

    // Spawn 2000+ particles via explosions & trails
    for (let i = 0; i < 40; i++) {
      vfx.spawnExplosion(200 + i * 20, 300, 74, 'fire', 'exp_supernova_gold', true);
    }
    for (let i = 0; i < 500; i++) {
      vfx.spawnTrailParticle(400, 200, 120, -60, 'trail_aurora_prism', '#a855f7');
    }
    for (let i = 0; i < 100; i++) {
      vfx.spawnFloatingText(300, 250, `-${120 + i}`, '#fde047', 1.1);
    }

    expect(vfx.getActiveParticleCount()).toBeLessThanOrEqual(vfxJson.particlePoolSize);
    expect(vfx.getParticlePoolCapacity()).toBe(600);
    expect(vfx.getActiveShockwaveCount()).toBeLessThanOrEqual(vfxJson.shockwavePoolSize);
    expect(vfx.getActiveFloatingTextCount()).toBeLessThanOrEqual(vfxJson.floatingTextPoolSize);
  });

  it('bounces Stage 4 explosion debris off a mock solid terrain floor', () => {
    const vfx = new VfxEngine();
    const floorY = 500;
    const isSolidFloor = (_x: number, y: number): boolean => y >= floorY;

    // Trigger explosion slightly above the solid floor
    vfx.spawnExplosion(400, 470, 70, 'physical', 'exp_standard', false);
    vfx.spawnShellCasing(400, 470, 1);

    let maxBouncesObserved = 0;
    let bouncedDebrisCount = 0;

    for (let step = 0; step < 90; step++) {
      vfx.update(1 / 60, 2.5, isSolidFloor);
      for (const p of vfx.getParticles()) {
        if (p.active && p.collidesTerrain) {
          // Debris must remain above solid floor surface after collision resolution
          expect(p.y).toBeLessThan(floorY + 0.5);
          if (p.bounces > maxBouncesObserved) {
            maxBouncesObserved = p.bounces;
          }
        }
      }
    }

    for (const p of vfx.getParticles()) {
      if (p.collidesTerrain && p.bounces >= 1) {
        bouncedDebrisCount++;
      }
    }

    expect(maxBouncesObserved).toBeGreaterThanOrEqual(1);
    expect(bouncedDebrisCount).toBeGreaterThanOrEqual(3);
  });

  it('manages Ultimate Cut-In banner lifecycle and ambient weather cleanly', () => {
    const vfx = new VfxEngine();
    expect(vfx.isUltimateCutInActive()).toBe(false);

    vfx.triggerUltimateCutIn('Commander Nova', 'alpha', 'Siege Mortar');
    expect(vfx.isUltimateCutInActive()).toBe(true);

    for (let i = 0; i < 18; i++) {
      vfx.update(1 / 60, 0);
    }
    expect(vfx.isUltimateCutInActive()).toBe(true);

    for (let i = 0; i < 18; i++) {
      vfx.update(1 / 60, 0);
    }
    expect(vfx.isUltimateCutInActive()).toBe(false);

    // Exercise all 5 ambient weather kinds without errors
    const bounds = { x: 0, y: 0, width: 1600, height: 900 };
    for (const kind of ['leaves', 'snow', 'embers', 'dust', 'sparks'] as const) {
      vfx.updateAmbientWeather(1 / 60, kind, 4.5, bounds);
    }
  });
});

describe('CharacterRig & SpringPhysics Convergence', () => {
  it('converges SpringScalar smoothly to target after impulse without NaN or oscillation blow-up', () => {
    const spring = new SpringScalar({
      initial: 0,
      target: 0.5,
      stiffness: 180,
      damping: 18,
      min: -2,
      max: 2,
    });

    spring.impulse(12);
    for (let i = 0; i < 240; i++) {
      spring.step(1 / 60);
      expect(Number.isFinite(spring.value)).toBe(true);
      expect(Number.isFinite(spring.velocity)).toBe(true);
    }

    expect(spring.isSettled(0.01, 0.01)).toBe(true);
    expect(Math.abs(spring.value - 0.5)).toBeLessThan(0.01);
  });

  it('converges SpringChain stably under steady wind and reacts to velocity & recoil impulses', () => {
    const chain = new SpringChain({
      segmentCount: 3,
      stiffness: 120,
      damping: 12,
      restAngle: 0,
    });

    // Apply strong wind to the right
    for (let i = 0; i < 120; i++) {
      chain.step(1 / 60, 8, 0, 0);
    }
    const rightWindAngle = chain.getCompositeAngle();
    expect(rightWindAngle).toBeGreaterThan(0.15);

    // Reverse wind to the left
    for (let i = 0; i < 120; i++) {
      chain.step(1 / 60, -8, 0, 0);
    }
    const leftWindAngle = chain.getCompositeAngle();
    expect(leftWindAngle).toBeLessThan(-0.15);

    // Impulse then settle in calm air
    chain.impulse(10);
    for (let i = 0; i < 240; i++) {
      chain.step(1 / 60, 0, 0, 0);
      expect(Number.isFinite(chain.getCompositeAngle())).toBe(true);
    }
    expect(Math.abs(chain.getCompositeAngle())).toBeLessThan(0.15);
  });

  it('drives CharacterRig animation states, recoil decay, footfall dust triggers, and skin theme hot-swapping', () => {
    expect(resolveSkinTheme('skin_recruit')).toBe('recruit');
    expect(resolveSkinTheme('skin_cyber_vanguard')).toBe('cyber_vanguard');
    expect(resolveSkinTheme('skin_volcanic_raider')).toBe('volcanic_raider');
    expect(resolveSkinTheme('skin_frost_knight')).toBe('frost_knight');

    const manager = new CharacterRigManager();
    const unit = createMockUnit();
    const rig: CharacterRig = manager.getOrCreate(unit);

    // Idle
    rig.update(unit, 1 / 60, 2, 0, true);
    expect(rig.state.animState).toBe('idle');

    // Walk & trigger footstep dust
    let dustCount = 0;
    unit.vx = 115;
    for (let i = 0; i < 60; i++) {
      unit.x += 115 / 60;
      if (rig.update(unit, 1 / 60, 2, 0, true)) {
        dustCount++;
      }
    }
    expect(rig.state.animState).toBe('walk');
    expect(dustCount).toBeGreaterThanOrEqual(2);

    // Aim / Charge
    unit.vx = 0;
    rig.update(unit, 1 / 60, 2, 0.75, true);
    expect(rig.state.animState).toBe('aim');

    // Fire -> recoil impulse peaks then converges back to 0
    manager.triggerFire(unit.id, 95, true);
    rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.animState).toBe('fire');
    const peakRecoil = rig.state.recoilSpring.value;
    expect(peakRecoil).toBeGreaterThan(0.5);

    for (let i = 0; i < 120; i++) {
      rig.update(unit, 1 / 60, 0, 0, true);
    }
    expect(Math.abs(rig.state.recoilSpring.value)).toBeLessThan(0.05);

    // Hit flash & hurt state
    manager.triggerHit(unit.id, 240);
    rig.update(unit, 1 / 60, 0, 0, false);
    expect(rig.state.animState).toBe('hit');
    expect(rig.state.hitFlashSec).toBeGreaterThan(0);

    // Airborne
    unit.grounded = false;
    rig.update(unit, 1 / 60, 0, 0, false);
    expect(rig.state.animState).toBe('airborne');

    // Victory
    unit.grounded = true;
    manager.triggerVictory(unit.id);
    rig.update(unit, 1 / 60, 0, 0, false);
    expect(rig.state.animState).toBe('victory');

    // Knockout tumble & fade
    unit.alive = false;
    for (let i = 0; i < 70; i++) {
      rig.update(unit, 1 / 60, 0, 0, false);
    }
    expect(rig.state.animState).toBe('ko');
    expect(rig.state.koProgress).toBeGreaterThan(0.8);
  });
});
