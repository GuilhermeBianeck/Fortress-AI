#!/usr/bin/env node
/**
 * Fortress Battle — Deterministic Live Engine Capture & Storefront Compositor
 * Boots the real Vite-built Fortress Battle engine in high-DPI headless Chromium,
 * drives deterministic gameplay scenarios, captures raw live canvas/HUD frames,
 * and composites platform-compliant store creatives.
 *
 * Usage:
 *   node store-creatives/pipeline/capture-engine.mjs --phase baseline
 *   node store-creatives/pipeline/capture-engine.mjs --phase final
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const OUT_ROOT = resolve(ROOT, 'store-creatives');
const args = process.argv.slice(2);
const phaseIdx = args.indexOf('--phase');
const PHASE = phaseIdx >= 0 ? args[phaseIdx + 1] : 'baseline';
const IS_FINAL = PHASE === 'final';
const PORT = 4189;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function ensureDir(p) {
  mkdirSync(p, { recursive: true });
}

function fileToDataUri(absPath, mime = 'image/webp') {
  const buf = readFileSync(absPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer() {
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const child = spawn(npxBin, ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
  });
  return child;
}

const DEFAULT_V2_GRADE = {
  enabled: true,
  warmRimAlpha: 0.22,
  rimXRatio: 0.54,
  rimYRatio: 0.34,
  vignetteAlpha: 0.28,
  bloomAlpha: 0.16,
  sunRayAlpha: 0.16,
  cssFilter: 'contrast(1.07) saturate(1.13) brightness(1.03)',
};

const SCENARIOS = [
  {
    id: 'shot-01-hook',
    fileIdx: '01',
    headline: 'BLAST RIVAL KINGDOMS',
    subheadline: 'EXPLOSIVE 2D ROYAL ARTILLERY DUELS',
    badge: 'LIVE ENGINE ACTION',
    kind: 'battle',
    gradeOverride: { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.26, bloomAlpha: 0.22 },
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 10421,
        mapId: 'floating_islands',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Ember King',
            team: 'alpha',
            isAI: false,
            weaponId: 'mortar',
            hp: 1000,
            cosmetics: {
              characterSkinId: 'skin_royal_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_supernova_gold',
              companionId: 'pet_war_falcon',
            },
          },
          {
            id: 'ai_1',
            name: 'Ivory Frost King',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'medium',
            aiArchetype: 'tactician',
            weaponId: 'freeze_ray',
            hp: 620,
            cosmetics: {
              characterSkinId: 'skin_frost_knight',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
              companionId: 'pet_arcane_owl',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(3.4);
        dbg.setUnitState('player_1', { rage: 100, aimAngleDeg: 47 });
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 47, power: 78 });
        // Frame dramatic impact BESIDE rival king (post-flash ember bloom — 100% unobstructed silhouette!)
        let impacted = false;
        for (let i = 0; i < 160; i++) {
          const st = dbg.stepFrame(1 / 60);
          const evs = dbg.getEventLog();
          if (evs.some((e) => e.type === 'PROJECTILE_IMPACT')) {
            // Advance 14 frames past peak white flash so fiery petals, sparks & debris frame the King cleanly
            for (let j = 0; j < 14; j++) dbg.stepFrame(1 / 60);
            impacted = true;
            break;
          }
          if (i > 40 && st.projectiles === 0) break;
        }
        const state = dbg.getState();
        const enemy = state.units.find((u) => u.team === 'bravo');
        if (enemy) {
          if (grade) {
            // Offset secondary golden fiery burst in front of rival King so King & island silhouette pop sharply!
            dbg.spawnCaptureExplosion(enemy.x - 108, enemy.y - 6, 86, 'fire', 'exp_supernova_gold', false);
            for (let j = 0; j < 16; j++) dbg.stepFrame(1 / 60);
          } else if (!impacted) {
            dbg.spawnCaptureExplosion(enemy.x - 12, enemy.y - 18, 92, 'fire', 'exp_supernova_gold', false);
            for (let j = 0; j < 6; j++) dbg.stepFrame(1 / 60);
          }
        }
        const targetX = enemy ? enemy.x - (grade ? 175 : 95) : 1080;
        const targetY = enemy ? enemy.y - 38 : 400;
        dbg.setCamera(targetX, targetY, grade ? 1.04 : 1.02, true);
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.28, bloomAlpha: 0.24 } : null);
    },
  },
  {
    id: 'shot-01-hook-b',
    fileIdx: '01-variant-b',
    isVariantB: true,
    headline: 'AIM. FIRE. SHATTER REALMS.',
    subheadline: 'UNLEASH GOLDEN ULTIMATE ARTILLERY',
    badge: 'VARIANT B • IMPACT HOOK',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 20488,
        mapId: 'sovereign_citadel',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Ember King',
            team: 'alpha',
            isAI: false,
            weaponId: 'gravity_mortar',
            hp: 940,
            cosmetics: {
              characterSkinId: 'skin_royal_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_supernova_gold',
              companionId: 'pet_baby_dragon',
            },
          },
          {
            id: 'ai_1',
            name: 'Storm Archmage',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'sniper',
            weaponId: 'tesla_coil',
            hp: 580,
            cosmetics: {
              characterSkinId: 'hero_court_magician',
              weaponSkinId: 'wskin_arcane_amethyst',
              trailId: 'trail_plasma_arc',
              explosionId: 'exp_cyber_nova',
              companionId: 'pet_arcane_owl',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(-2.8);
        dbg.setUnitState('player_1', { rage: 100, aimAngleDeg: 52 });
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'ARM_ULTIMATE', unitId: 'player_1', armed: true });
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 52, power: 82 });
        for (let i = 0; i < 42; i++) dbg.stepFrame(1 / 60);
        const state = dbg.getState();
        const lead = state.projectiles[0];
        const enemy = state.units.find((u) => u.team === 'bravo');
        if (enemy) {
          dbg.spawnCaptureExplosion(enemy.x - (grade ? 96 : 16), enemy.y - 8, 98, 'fire', 'exp_supernova_gold', !grade);
          for (let j = 0; j < (grade ? 16 : 7); j++) dbg.stepFrame(1 / 60);
          dbg.setCamera(enemy.x - (grade ? 120 : 60), enemy.y - 34, grade ? 1.14 : 1.18, true);
        } else if (lead) {
          dbg.setCamera(lead.x, lead.y, 1.16, true);
        }
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.3, bloomAlpha: 0.26, cssFilter: 'contrast(1.09) saturate(1.16) brightness(1.04)' } : null);
    },
  },
  {
    id: 'shot-02-aim',
    fileIdx: '02',
    headline: 'DRAG, CURVE & MASTER WIND',
    subheadline: 'TACTILE BALLISTIC ARC PRECISION',
    badge: 'WIND PHYSICS',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 31107,
        mapId: 'twin_towers',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Ember King',
            team: 'alpha',
            isAI: false,
            weaponId: 'longbow',
            hp: 1000,
            cosmetics: {
              characterSkinId: 'skin_royal_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_supernova_gold',
              companionId: 'pet_war_falcon',
            },
          },
          {
            id: 'ai_1',
            name: 'Ivory Tactician',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'medium',
            aiArchetype: 'tactician',
            weaponId: 'mortar',
            hp: 910,
            cosmetics: {
              characterSkinId: 'skin_frost_knight',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(6.2);
        if (grade) dbg.setCaptureGrade(grade);
        for (let i = 0; i < 12; i++) dbg.stepFrame(1 / 60);
        const st = dbg.getState();
        const hero = st.units[0];
        dbg.setUnitState('player_1', { aimAngleDeg: 48, facing: 1 });
        dbg.setChargeState(true, 76);
        dbg.setAimPreview({
          active: true,
          cancelled: false,
          angleDeg: 48,
          power: 76,
          pointerWorldX: hero.x + 175,
          pointerWorldY: hero.y - 165,
        });
        dbg.setCamera(hero.x + 250, hero.y - 75, grade ? 0.94 : 0.9, true);
        for (let i = 0; i < 4; i++) dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.2, sunRayAlpha: 0.18 } : null);
    },
  },
  {
    id: 'shot-02-aim-b',
    fileIdx: '02-variant-b',
    isVariantB: true,
    headline: 'IGNITE ELEMENTAL COMBOS',
    subheadline: 'CHAIN LIGHTNING, FROST & WILDFIRE',
    badge: 'VARIANT B • ELEMENTS',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 44192,
        mapId: 'frostpeak_glacier',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Merlin Starweaver',
            team: 'alpha',
            isAI: false,
            weaponId: 'tesla_coil',
            hp: 980,
            cosmetics: {
              characterSkinId: 'hero_court_magician',
              weaponSkinId: 'wskin_arcane_amethyst',
              trailId: 'trail_plasma_arc',
              explosionId: 'exp_cyber_nova',
              companionId: 'pet_arcane_owl',
            },
          },
          {
            id: 'ai_1',
            name: 'Frost Sovereign',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'demolitionist',
            weaponId: 'freeze_ray',
            hp: 740,
            cosmetics: {
              characterSkinId: 'skin_frost_knight',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(-4.5);
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 46, power: 79 });
        for (let i = 0; i < 48; i++) dbg.stepFrame(1 / 60);
        const st = dbg.getState();
        const enemy = st.units.find((u) => u.team === 'bravo');
        if (enemy) {
          dbg.spawnCaptureExplosion(enemy.x - (grade ? 98 : 10), enemy.y - 16, 94, 'lightning', 'exp_cyber_nova', false);
          dbg.spawnCaptureExplosion(enemy.x + (grade ? 82 : 28), enemy.y - 8, 72, 'ice', 'exp_frost_shatter', false);
          for (let j = 0; j < (grade ? 15 : 6); j++) dbg.stepFrame(1 / 60);
          dbg.setCamera(enemy.x - 135, enemy.y - 38, 1.08, true);
        }
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.16, bloomAlpha: 0.25, cssFilter: 'contrast(1.08) saturate(1.18) brightness(1.04)' } : null);
    },
  },
  {
    id: 'shot-03-destruct',
    fileIdx: '03',
    headline: 'CARVE EVERY BATTLEFIELD',
    subheadline: 'DESTRUCTIBLE TERRAIN & PITFALL KOS',
    badge: 'PIXEL PHYSICS',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 55109,
        mapId: 'destructible_cavern',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Ember King',
            team: 'alpha',
            isAI: false,
            weaponId: 'cluster_bomb',
            hp: 960,
            cosmetics: {
              characterSkinId: 'skin_royal_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_dragon_fire',
              companionId: 'pet_baby_dragon',
            },
          },
          {
            id: 'ai_1',
            name: 'Molten Raider',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'medium',
            aiArchetype: 'demolitionist',
            weaponId: 'blunderbuss',
            hp: 700,
            cosmetics: {
              characterSkinId: 'skin_frost_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_standard',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(2.1);
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 44, power: 68 });
        for (let i = 0; i < 130; i++) {
          dbg.stepFrame(1 / 60);
          if (dbg.getEventLog().filter((e) => e.type === 'PROJECTILE_IMPACT').length >= 2) {
            for (let j = 0; j < 5; j++) dbg.stepFrame(1 / 60);
            break;
          }
        }
        const st = dbg.getState();
        const enemy = st.units.find((u) => u.team === 'bravo');
        const cx = enemy ? enemy.x - 160 : 960;
        const cy = enemy ? enemy.y - 20 : 480;
        dbg.spawnCaptureExplosion(cx + 90, cy + 12, 86, 'fire', 'exp_dragon_fire', false);
        for (let j = 0; j < 6; j++) dbg.stepFrame(1 / 60);
        dbg.setCamera(cx, cy, 1.06, true);
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.28, bloomAlpha: 0.24 } : null);
    },
  },
  {
    id: 'shot-03-destruct-b',
    fileIdx: '03-variant-b',
    isVariantB: true,
    headline: 'CRUSH COLOSSAL RAID BOSSES',
    subheadline: 'SHATTER ARMOR PLATES IN CO-OP SIEGES',
    badge: 'VARIANT B • BOSS RAID',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await setupBossRaidScene(page, isFinal, 0.88, true);
    },
  },
  {
    id: 'shot-04-boss',
    fileIdx: '04',
    headline: 'SLAY THE IRONCLAD COLOSSUS',
    subheadline: 'MULTI-PHASE BOSS RAIDS & TELEGRAPHS',
    badge: 'BOSS RAID',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await setupBossRaidScene(page, isFinal, 0.90, false);
    },
  },
  {
    id: 'shot-05-arsenal',
    fileIdx: '05',
    headline: '17 MEDIEVAL SIEGE WEAPONS',
    subheadline: 'CATAPULTS, TREBUCHETS, ARBALESTS & MAGIC',
    badge: 'ROYAL ARMORY',
    kind: 'ui',
    setup: async (page) => {
      await openUiScreen(page, 'loadout');
      await page.waitForTimeout(350);
      const card = page.getByTestId('weapon-card-cluster_bomb');
      if (await card.isVisible().catch(() => false)) {
        await card.click();
        await page.waitForTimeout(250);
      }
    },
  },
  {
    id: 'shot-06-heroes',
    fileIdx: '06',
    headline: 'COMMAND 15 ROYAL HEROES',
    subheadline: 'CUSTOM SKINS, TRAILS & COMPANIONS',
    badge: 'ZERO PAY-TO-WIN',
    kind: 'ui',
    setup: async (page, isFinal) => {
      await openUiScreen(page, 'wardrobe');
      await page.waitForTimeout(450);
      if (isFinal) {
        const testFire = page.getByTestId('test-fire-preview-btn');
        if (await testFire.isVisible().catch(() => false)) {
          await testFire.click();
          // Capture 620ms after firing so sparks/trails shine brightly without peak whiteout orb!
          await page.waitForTimeout(620);
        }
      }
    },
  },
  {
    id: 'shot-07-campaign',
    fileIdx: '07',
    headline: 'CONQUER 20 STORY QUESTS',
    subheadline: '4 ACTS, 14 REALMS & 12 MONSTER FOES',
    badge: 'STORY CAMPAIGN',
    kind: 'ui',
    setup: async (page) => {
      await openUiScreen(page, 'story');
      await page.waitForTimeout(550);
    },
  },
  {
    id: 'shot-08-climax',
    fileIdx: '08',
    headline: '2v2 CLASHES & LIVE PVP',
    subheadline: 'FAIR SKILL DUELS • SEASON 3 LIVE NOW',
    badge: 'MULTIPLAYER & CO-OP',
    kind: 'battle',
    setup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 88214,
        mapId: 'emerald_valley',
        mode: 'skirmish_2v2',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Ember King',
            team: 'alpha',
            isAI: false,
            weaponId: 'air_strike',
            hp: 940,
            cosmetics: {
              characterSkinId: 'skin_royal_knight',
              weaponSkinId: 'wskin_gilded_royal',
              trailId: 'trail_solar_flare',
              explosionId: 'exp_supernova_gold',
              companionId: 'pet_war_falcon',
            },
          },
          {
            id: 'ally_1',
            name: 'Astrid Ironvow',
            team: 'alpha',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'sniper',
            weaponId: 'longbow',
            hp: 890,
            cosmetics: {
              characterSkinId: 'hero_shieldmaiden',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
              companionId: 'pet_baby_dragon',
            },
          },
          {
            id: 'ai_1',
            name: 'Ivory Frost King',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'tactician',
            weaponId: 'freeze_ray',
            hp: 760,
            cosmetics: {
              characterSkinId: 'skin_frost_knight',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
            },
          },
          {
            id: 'ai_2',
            name: 'Merlin Starweaver',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'demolitionist',
            weaponId: 'tesla_coil',
            hp: 640,
            cosmetics: {
              characterSkinId: 'hero_court_magician',
              weaponSkinId: 'wskin_arcane_amethyst',
              trailId: 'trail_plasma_arc',
              explosionId: 'exp_cyber_nova',
              companionId: 'pet_arcane_owl',
            },
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(-3.2);
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 58, power: 81 });
        for (let i = 0; i < 62; i++) dbg.stepFrame(1 / 60);
        const st = dbg.getState();
        const enemy = st.units.find((u) => u.team === 'bravo');
        if (enemy) {
          dbg.spawnCaptureExplosion(enemy.x - 40, enemy.y - 14, 96, 'fire', 'exp_supernova_gold', false);
          for (let j = 0; j < 6; j++) dbg.stepFrame(1 / 60);
        }
        dbg.setCamera(820, 420, 0.85, true);
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.24, sunRayAlpha: 0.2 } : null);
    },
  },
];

async function setupBossRaidScene(page, isFinal, zoom = 0.90, fireActiveVolley = false) {
  await launchBattle(page, {
    seed: 66041,
    mapId: 'multi_tier_fortress',
    mode: 'boss_raid',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1',
        name: 'Ember King',
        team: 'alpha',
        isAI: false,
        weaponId: 'bunker_buster',
        hp: 1180,
        cosmetics: {
          characterSkinId: 'skin_royal_knight',
          weaponSkinId: 'wskin_gilded_royal',
          trailId: 'trail_solar_flare',
          explosionId: 'exp_supernova_gold',
          companionId: 'pet_baby_dragon',
        },
      },
      {
        id: 'ally_raid',
        name: 'Freya Suncrest',
        team: 'alpha',
        isAI: true,
        aiDifficulty: 'hard',
        aiArchetype: 'sniper',
        weaponId: 'flintlock_musket',
        hp: 1090,
        cosmetics: {
          characterSkinId: 'hero_valkyrie_captain',
          weaponSkinId: 'wskin_gilded_royal',
          trailId: 'trail_valkyrie_feathers',
          explosionId: 'exp_valkyrie_smite',
          companionId: 'pet_war_falcon',
        },
      },
    ],
  }, isFinal);
  await page.evaluate(({ grade, z, volley }) => {
    const dbg = window.__FORTRESS_DEBUG__;
    dbg.setManualStepMode(true);
    dbg.setWind(4.8);
    if (grade) dbg.setCaptureGrade(grade);
    for (let i = 0; i < 14; i++) dbg.stepFrame(1 / 60);
    dbg.forceBossPhase2();
    const st = dbg.getState();
    const boss = st.units.find((u) => u.isBoss);
    if (boss) {
      if (grade) {
        // Step 76 frames past forceBossPhase2() so peak white flash AND ghosted red floating text clear cleanly
        for (let j = 0; j < 76; j++) dbg.stepFrame(1 / 60);
        if (volley) {
          // Variant B: active blazing projectile arcing mid-flight toward the Colossus!
          dbg.setUnitState('player_1', { aimAngleDeg: 47, rage: 100 });
          dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 47, power: 79 });
          for (let j = 0; j < 36; j++) dbg.stepFrame(1 / 60);
        }
        // Subtle small sparks flanking the boss platform edges without obscuring the boss body
        dbg.spawnCaptureExplosion(boss.x - 135, boss.y + 10, 40, 'fire', 'exp_dragon_fire', false);
        dbg.spawnCaptureExplosion(boss.x + 128, boss.y + 8, 38, 'fire', 'exp_dragon_fire', false);
        for (let j = 0; j < 18; j++) dbg.stepFrame(1 / 60);
      } else {
        dbg.spawnCaptureExplosion(boss.x - 42, boss.y - 36, 98, 'fire', 'exp_supernova_gold', false);
        for (let j = 0; j < 7; j++) dbg.stepFrame(1 / 60);
      }
      // Wide balanced framing keeping BOTH Freya Suncrest + Ember King + Ironclad Dreadnought 100% unclipped!
      dbg.setCamera(boss.x - 365, boss.y - 32, z, true);
    }
    dbg.stepFrame(1 / 60);
  }, { grade: isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.28, bloomAlpha: 0.25 } : null, z: zoom, volley: fireActiveVolley });
}

const STEAM_SCENARIOS = [
  { id: 'steam-01', idx: '01', scenarioId: 'shot-01-hook' },
  { id: 'steam-02', idx: '02', scenarioId: 'shot-03-destruct' },
  { id: 'steam-03', idx: '03', scenarioId: 'shot-04-boss' },
  { id: 'steam-04', idx: '04', scenarioId: 'shot-02-aim-b' },
  { id: 'steam-05', idx: '05', scenarioId: 'shot-08-climax' },
  {
    id: 'steam-06',
    idx: '06',
    customSetup: async (page, isFinal) => {
      await launchBattle(page, {
        seed: 99317,
        mapId: 'north_pole_citadel',
        mode: 'skirmish_1v1',
        enableTurnTimer: true,
        units: [
          {
            id: 'player_1',
            name: 'Saint Nicholas',
            team: 'alpha',
            isAI: false,
            weaponId: 'scatter_cannon',
            hp: 1000,
            cosmetics: {
              characterSkinId: 'hero_santa_sovereign',
              weaponSkinId: 'wskin_candy_cane_royal',
              trailId: 'trail_christmas_sleigh',
              explosionId: 'exp_christmas_starburst',
              companionId: 'pet_reindeer_stag',
            },
          },
          {
            id: 'ai_1',
            name: 'Frost Yeti',
            team: 'bravo',
            isAI: true,
            aiDifficulty: 'hard',
            aiArchetype: 'demolitionist',
            weaponId: 'freeze_ray',
            hp: 760,
            monsterId: 'frost_yeti',
            monsterScale: 1.25,
          },
        ],
      }, isFinal);
      await page.evaluate((grade) => {
        const dbg = window.__FORTRESS_DEBUG__;
        dbg.setManualStepMode(true);
        dbg.setWind(-3.8);
        if (grade) dbg.setCaptureGrade(grade);
        dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 74 });
        for (let i = 0; i < 48; i++) dbg.stepFrame(1 / 60);
        const st = dbg.getState();
        const enemy = st.units.find((u) => u.team === 'bravo');
        if (enemy) {
          // Offset starburst 115px left of Frost Yeti & step 18 frames past white flash so Yeti silhouette is 100% clear!
          dbg.spawnCaptureExplosion(enemy.x - (grade ? 115 : 24), enemy.y - 12, grade ? 76 : 92, 'ice', 'exp_christmas_starburst', false);
          for (let j = 0; j < (grade ? 18 : 6); j++) dbg.stepFrame(1 / 60);
          dbg.setCamera(enemy.x - 260, enemy.y - 36, 0.96, true);
        }
        dbg.stepFrame(1 / 60);
      }, isFinal ? { ...DEFAULT_V2_GRADE, warmRimAlpha: 0.2, bloomAlpha: 0.22 } : null);
    },
  },
];

async function bootApp(page) {
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__FORTRESS_APP__), { timeout: 15000 });
  await page.evaluate(() => {
    window.__FORTRESS_APP__.dismissConsent();
    window.__FORTRESS_APP__.setChristmasTheme(false);
    window.__FORTRESS_APP__.unlockShowcaseProfile();
  });
  await page.waitForTimeout(250);
}

async function openUiScreen(page, screen) {
  await page.evaluate((s) => {
    window.__FORTRESS_APP__.openScreen(s);
  }, screen);
  await page.waitForTimeout(400);
}

async function launchBattle(page, matchOptions) {
  await page.evaluate((opts) => {
    window.__FORTRESS_APP__.launchMatch(opts, true);
  }, matchOptions);
  await page.waitForFunction(() => {
    const dbg = window.__FORTRESS_DEBUG__;
    return Boolean(dbg && dbg.getMetrics().framesRendered >= 8);
  }, { timeout: 15000 });
  // Wait for realm vista & textures to decode
  await page.waitForTimeout(350);
}

async function compositeCaptionedFrame(compPage, { rawPngPath, outPath, width, height, headline, subheadline, badge, platform, isFinal }) {
  const rawUri = fileToDataUri(rawPngPath, 'image/png');
  const logoUri = fileToDataUri(resolve(ROOT, 'asset-workbench/royal-menu-v4/runtime/logo.webp'), 'image/webp');

  const isIphone = platform === 'iphone69';
  const isIpad = platform === 'ipad13';
  const safeSide = isIphone ? 190 : isIpad ? 114 : 96;
  const topBandH = isIphone ? 236 : isIpad ? 336 : 244;
  const titlePx = isIphone ? 78 : isIpad ? 94 : 78;
  const subPx = isIphone ? 30 : isIpad ? 36 : 30;
  const badgePx = isIphone ? 20 : isIpad ? 24 : 20;
  const shotHeight = height - topBandH;

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Inter:wght@600;700;800;900&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: #081328;
    font-family: 'Inter', system-ui, sans-serif;
  }
  .frame {
    position: relative;
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: linear-gradient(180deg, #163262 0%, #081328 100%);
  }
  .game-shot {
    position: absolute;
    left: 0;
    top: ${topBandH}px;
    width: ${width}px;
    height: ${shotHeight}px;
    object-fit: fill;
    ${isFinal ? 'filter: contrast(1.04) saturate(1.06);' : ''}
  }
  .top-scrim {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    height: ${topBandH + 18}px;
    background: ${
      isFinal
        ? 'radial-gradient(ellipse at 50% 0%, rgba(50, 158, 255, 0.28) 0%, transparent 62%), linear-gradient(180deg, #11264d 0%, #0a1833 88%, rgba(8, 19, 40, 0) 100%)'
        : 'linear-gradient(180deg, #0b1c3b 0%, #0f244a 92%, rgba(15, 36, 74, 0) 100%)'
    };
  }
  .gold-bar {
    position: absolute;
    left: 0;
    right: 0;
    top: ${topBandH - 4}px;
    height: ${isFinal ? 5 : 2}px;
    background: linear-gradient(90deg, #6b3f08 0%, #f0b840 20%, #fff6c8 50%, #f0b840 80%, #6b3f08 100%);
    box-shadow: 0 2px 14px rgba(255, 215, 0, 0.55);
  }
  .header {
    position: absolute;
    top: ${isIphone ? 22 : isIpad ? 40 : 24}px;
    left: ${safeSide}px;
    right: ${safeSide}px;
    height: ${topBandH - (isIphone ? 38 : isIpad ? 60 : 40)}px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: ${isIpad ? 12 : 7}px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 5px 22px;
    border-radius: 999px;
    border: 2px solid ${isFinal ? '#ffe799' : '#c47e14'};
    background: ${
      isFinal
        ? 'linear-gradient(180deg, rgba(26, 51, 94, 0.96) 0%, rgba(8, 19, 40, 0.98) 100%)'
        : 'rgba(15, 33, 66, 0.85)'
    };
    color: ${isFinal ? '#72e6ff' : '#bed4ee'};
    font-size: ${badgePx}px;
    font-weight: 800;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    box-shadow: 0 3px 0 #6b3f08, 0 6px 16px rgba(0, 0, 0, 0.5);
  }
  .title {
    font-family: 'Cinzel', Georgia, serif;
    font-weight: 900;
    font-size: ${titlePx}px;
    line-height: 1.02;
    letter-spacing: 0.045em;
    ${
      isFinal
        ? `background: linear-gradient(180deg, #fffde8 0%, #ffe799 44%, #f0b840 78%, #d48918 100%);
           -webkit-background-clip: text;
           -webkit-text-fill-color: transparent;
           filter: drop-shadow(0 5px 0 #4d2904) drop-shadow(0 12px 22px rgba(4, 10, 24, 0.94));`
        : `color: #ffe799;
           text-shadow: 0 4px 10px rgba(4, 10, 24, 0.85);`
    }
  }
  .subtitle {
    font-family: 'Inter', system-ui, sans-serif;
    font-weight: 800;
    font-size: ${subPx}px;
    letter-spacing: 0.14em;
    color: #f7faff;
    text-shadow: 0 3px 12px rgba(4, 10, 24, 0.94);
  }
  .corner-logo {
    position: absolute;
    right: ${safeSide}px;
    top: ${isIphone ? 32 : isIpad ? 54 : 34}px;
    height: ${isIphone ? 82 : isIpad ? 112 : 84}px;
    width: auto;
    filter: drop-shadow(0 6px 14px rgba(4, 10, 24, 0.85));
    display: ${isFinal ? 'block' : 'none'};
  }
</style>
</head>
<body>
  <div class="frame">
    <img class="game-shot" src="${rawUri}" />
    <div class="top-scrim"></div>
    <div class="header">
      <div class="badge">${badge}</div>
      <div class="title">${headline}</div>
      <div class="subtitle">${subheadline}</div>
    </div>
    <div class="gold-bar"></div>
    <img class="corner-logo" src="${logoUri}" />
  </div>
</body>
</html>`;

  await compPage.setViewportSize({ width, height });
  await compPage.setContent(html, { waitUntil: 'networkidle' });
  await compPage.evaluate(() => document.fonts.ready);
  await compPage.waitForTimeout(100);
  ensureDir(dirname(outPath));
  await compPage.screenshot({ path: outPath, type: 'png' });

  // Apple App Store compliance: strip alpha strictly on all iPhone 6.9" and iPad 13" screenshots!
  if (isIphone || isIpad) {
    execFileSync('/opt/homebrew/bin/python3.11', [
      '-c',
      `from PIL import Image; p=${JSON.stringify(outPath)}; Image.open(p).convert("RGB").save(p, format="PNG", optimize=True)`,
    ]);
  }
}

async function renderBaselineBrandAssets(compPage, liveShots) {
  const logoUri = fileToDataUri(resolve(ROOT, 'asset-workbench/royal-menu-v4/runtime/logo.webp'), 'image/webp');
  const mode1v1Uri = fileToDataUri(resolve(ROOT, 'src/assets/art/mode-1v1.webp'), 'image/webp');
  const modeBossUri = fileToDataUri(resolve(ROOT, 'src/assets/art/mode-boss.webp'), 'image/webp');
  const seasonXmasUri = fileToDataUri(resolve(ROOT, 'src/assets/art/banner-season-christmas.webp'), 'image/webp');
  const season2Uri = fileToDataUri(resolve(ROOT, 'src/assets/art/banner-season2.webp'), 'image/webp');
  const kingEmberUri = fileToDataUri(resolve(ROOT, 'src/assets/art/king-christmas-ember.webp'), 'image/webp');
  const faviconUri = fileToDataUri(resolve(ROOT, 'public/favicon-512x512.png'), 'image/png');
  const hookShotUri = fileToDataUri(liveShots.hook, 'image/png');

  const specs = [
    {
      id: 'icon-master',
      w: 1024,
      h: 1024,
      out: 'v1-baseline/icons/icon-master-1024.png',
      html: `<div style="width:1024px;height:1024px;position:relative;overflow:hidden;background:radial-gradient(circle at 50% 35%, #234987 0%, #0d1f42 62%, #071326 100%);display:flex;align-items:center;justify-content:center;">
        <img src="${mode1v1Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.42;" />
        <div style="position:absolute;inset:24px;border:18px solid #f0b840;border-radius:190px;box-shadow:inset 0 0 60px rgba(255,242,176,0.4);"></div>
        <img src="${faviconUri}" style="position:relative;width:620px;height:620px;filter:drop-shadow(0 20px 30px rgba(0,0,0,0.7));" />
      </div>`,
    },
    {
      id: 'icon-adaptive-fg',
      w: 432,
      h: 432,
      transparent: true,
      out: 'v1-baseline/icons/adaptive-fg-432.png',
      html: `<div style="width:432px;height:432px;background:transparent;display:flex;align-items:center;justify-content:center;">
        <img src="${faviconUri}" style="width:240px;height:240px;filter:drop-shadow(0 8px 14px rgba(0,0,0,0.55));" />
      </div>`,
    },
    {
      id: 'icon-adaptive-bg',
      w: 432,
      h: 432,
      out: 'v1-baseline/icons/adaptive-bg-432.png',
      html: `<div style="width:432px;height:432px;background:radial-gradient(circle at 50% 40%, #244a8c 0%, #0f2142 65%, #071326 100%);"></div>`,
    },
    {
      id: 'banner-google-feature',
      w: 1024,
      h: 500,
      out: 'v1-baseline/banners/google-feature-1024x500.png',
      html: `<div style="width:1024px;height:500px;position:relative;overflow:hidden;background:#081328;">
        <img src="${mode1v1Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.82);" />
        <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 50%, rgba(8,19,40,0.18) 0%, rgba(8,19,40,0.72) 100%);"></div>
        <div style="position:absolute;inset:75px 154px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;">
          <img src="${logoUri}" style="width:540px;filter:drop-shadow(0 12px 24px rgba(0,0,0,0.85));" />
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:28px;color:#ffe799;letter-spacing:0.12em;text-shadow:0 3px 10px #000;">ROYAL ARTILLERY WAR</div>
        </div>
      </div>`,
    },
    {
      id: 'banner-apple-header',
      w: 4320,
      h: 1080,
      out: 'v1-baseline/banners/apple-header-4320x1080.png',
      html: `<div style="width:4320px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${mode1v1Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 48%;filter:brightness(0.84);" />
        <div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(8,19,40,0.82) 0%, rgba(8,19,40,0.22) 38%, rgba(8,19,40,0.22) 62%, rgba(8,19,40,0.82) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-54%);width:1520px;filter:drop-shadow(0 24px 48px rgba(0,0,0,0.85));" />
      </div>`,
    },
    {
      id: 'capsule-steam-header',
      w: 920,
      h: 430,
      out: 'v1-baseline/banners/steam-header-920x430.png',
      html: `<div style="width:920px;height:430px;position:relative;overflow:hidden;background:#081328;">
        <img src="${mode1v1Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.82);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.15) 0%, rgba(8,19,40,0.75) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;top:52%;transform:translate(-50%,-50%);width:620px;filter:drop-shadow(0 12px 24px rgba(0,0,0,0.85));" />
      </div>`,
    },
    {
      id: 'capsule-steam-main',
      w: 1232,
      h: 706,
      out: 'v1-baseline/banners/steam-main-1232x706.png',
      html: `<div style="width:1232px;height:706px;position:relative;overflow:hidden;background:#081328;">
        <img src="${modeBossUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.84);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.15) 0%, rgba(8,19,40,0.8) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;bottom:54px;transform:translateX(-50%);width:740px;filter:drop-shadow(0 14px 28px rgba(0,0,0,0.9));" />
      </div>`,
    },
    {
      id: 'capsule-steam-vertical',
      w: 600,
      h: 900,
      out: 'v1-baseline/banners/steam-vertical-600x900.png',
      html: `<div style="width:600px;height:900px;position:relative;overflow:hidden;background:#081328;">
        <img src="${modeBossUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:62% center;filter:brightness(0.82);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.68) 0%, rgba(8,19,40,0.12) 48%, rgba(8,19,40,0.86) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;top:72px;transform:translateX(-50%);width:510px;filter:drop-shadow(0 12px 24px rgba(0,0,0,0.9));" />
      </div>`,
    },
    {
      id: 'capsule-steam-small',
      w: 462,
      h: 174,
      out: 'v1-baseline/banners/steam-small-462x174.png',
      html: `<div style="width:462px;height:174px;position:relative;overflow:hidden;background:#081328;">
        <img src="${mode1v1Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.75);" />
        <img src="${logoUri}" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:360px;filter:drop-shadow(0 6px 14px rgba(0,0,0,0.9));" />
      </div>`,
    },
    {
      id: 'event-apple-card',
      w: 1920,
      h: 1080,
      out: 'v1-baseline/events/apple-event-card-1920x1080.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${seasonXmasUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.12) 45%, rgba(8,19,40,0.88) 100%);"></div>
        <div style="position:absolute;left:96px;bottom:76px;right:96px;">
          <div style="font-family:Inter,sans-serif;font-weight:800;font-size:28px;color:#72e6ff;letter-spacing:0.16em;">SEASON 3 LIVE EVENT</div>
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:74px;color:#ffe799;text-shadow:0 6px 18px #000;">CHRISTMAS SOVEREIGN</div>
        </div>
      </div>`,
    },
    {
      id: 'event-apple-detail',
      w: 1080,
      h: 1920,
      out: 'v1-baseline/events/apple-event-detail-1080x1920.png',
      html: `<div style="width:1080px;height:1920px;position:relative;overflow:hidden;background:#081328;">
        <img src="${seasonXmasUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:42% center;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.68) 0%, rgba(8,19,40,0.15) 45%, rgba(8,19,40,0.92) 100%);"></div>
        <img src="${kingEmberUri}" style="position:absolute;left:50%;bottom:380px;transform:translateX(-50%);height:760px;filter:drop-shadow(0 18px 36px rgba(0,0,0,0.8));" />
        <div style="position:absolute;left:84px;right:84px;bottom:140px;text-align:center;">
          <div style="font-family:Inter,sans-serif;font-weight:800;font-size:30px;color:#72e6ff;letter-spacing:0.16em;">LIMITED-TIME SEASON</div>
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:68px;color:#ffe799;text-shadow:0 6px 18px #000;">NORTH POLE SIEGE</div>
        </div>
      </div>`,
    },
    {
      id: 'event-gplay-landscape',
      w: 1920,
      h: 1080,
      out: 'v1-baseline/events/gplay-promo-1920x1080.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${season2Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.12) 45%, rgba(8,19,40,0.88) 100%);"></div>
        <div style="position:absolute;left:96px;bottom:76px;right:96px;display:flex;align-items:flex-end;justify-content:space-between;">
          <div>
            <div style="font-family:Inter,sans-serif;font-weight:800;font-size:28px;color:#5cf2a4;letter-spacing:0.16em;">NEW BOSS RAID & PASS</div>
            <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:70px;color:#ffe799;text-shadow:0 6px 18px #000;">AGE OF ROYAL SIEGE</div>
          </div>
          <img src="${logoUri}" style="height:140px;" />
        </div>
      </div>`,
    },
    {
      id: 'event-gplay-square',
      w: 1080,
      h: 1080,
      out: 'v1-baseline/events/gplay-promo-1080x1080.png',
      html: `<div style="width:1080px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${season2Uri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.22) 0%, rgba(8,19,40,0.88) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;top:90px;transform:translateX(-50%);width:620px;" />
        <div style="position:absolute;left:72px;right:72px;bottom:84px;text-align:center;">
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:58px;color:#ffe799;text-shadow:0 6px 18px #000;">ROYAL SIEGE EVENT</div>
        </div>
      </div>`,
    },
    {
      id: 'video-kf-05-endcard',
      w: 1920,
      h: 1080,
      out: 'v1-baseline/video-keyframes/video-kf-05-endcard.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${hookShotUri}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(4px) brightness(0.42);" />
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;">
          <img src="${logoUri}" style="width:940px;filter:drop-shadow(0 18px 36px rgba(0,0,0,0.85));" />
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:44px;color:#ffe799;letter-spacing:0.12em;">PLAY FREE — ZERO PAY-TO-WIN</div>
        </div>
      </div>`,
    },
  ];

  for (const sp of specs) {
    await compPage.setViewportSize({ width: sp.w, height: sp.h });
    const doc = `<!doctype html><html><head><meta charset="utf-8" />
      <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Inter:wght@700;800;900&display=swap" rel="stylesheet" />
      <style>*{margin:0;padding:0;box-sizing:border-box;}html,body{width:${sp.w}px;height:${sp.h}px;overflow:hidden;background:${sp.transparent ? 'transparent' : '#081328'};}</style>
      </head><body>${sp.html}</body></html>`;
    await compPage.setContent(doc, { waitUntil: 'networkidle' });
    await compPage.evaluate(() => document.fonts.ready);
    await compPage.waitForTimeout(80);

    const outAbs = resolve(OUT_ROOT, sp.out);
    ensureDir(dirname(outAbs));
    await compPage.screenshot({ path: outAbs, type: 'png', omitBackground: Boolean(sp.transparent) });

    const iterPath = resolve(OUT_ROOT, 'iterations', sp.id, 'v1-baseline.png');
    ensureDir(dirname(iterPath));
    copyFileSync(outAbs, iterPath);
    console.log(`[baseline-brand] ${sp.id} (${sp.w}x${sp.h})`);
  }
}

async function main() {
  console.log(`\n=== Fortress Battle Live Engine Capture [${PHASE.toUpperCase()}] ===`);
  const server = startPreviewServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });

    const compCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const compPage = await compCtx.newPage();

    const PLATFORMS = IS_FINAL
      ? [
          // Exact playfield height = (outH - topBandH) / 2 at DPR=2 -> 100% unclipped bottom tactical HUD!
          { key: 'google-play', label: 'googlePlay', viewW: 1280, viewH: 598, dpr: 2, outW: 2560, outH: 1440, dir: 'google-play' },
          { key: 'iphone69', label: 'iphone69', viewW: 1434, viewH: 542, dpr: 2, outW: 2868, outH: 1320, dir: 'apple/iphone-69' },
          { key: 'ipad13', label: 'ipad13', viewW: 1376, viewH: 864, dpr: 2, outW: 2752, outH: 2064, dir: 'apple/ipad-13' },
        ]
      : [
          { key: 'google-play', label: 'googlePlay', viewW: 1280, viewH: 720, dpr: 2, outW: 2560, outH: 1440, dir: 'google-play' },
          { key: 'iphone69', label: 'iphone69', viewW: 1434, viewH: 660, dpr: 2, outW: 2868, outH: 1320, dir: 'apple/iphone-69' },
          { key: 'ipad13', label: 'ipad13', viewW: 1376, viewH: 1032, dpr: 2, outW: 2752, outH: 2064, dir: 'apple/ipad-13' },
        ];

    const liveShots = {};

    // 1. Capture all 11 narrative screenshot frames (8 main + 3 Variant B) across all 3 platforms
    for (const plat of PLATFORMS) {
      const ctx = await browser.newContext({
        viewport: { width: plat.viewW, height: plat.viewH },
        deviceScaleFactor: plat.dpr,
      });
      const page = await ctx.newPage();
      await bootApp(page);

      for (const sc of SCENARIOS) {
        await sc.setup(page, IS_FINAL);
        await page.waitForTimeout(160);

        const baseFolder = IS_FINAL
          ? resolve(OUT_ROOT, 'screenshots', plat.dir)
          : resolve(OUT_ROOT, 'v1-baseline/screenshots', plat.dir);
        const rawDir = resolve(baseFolder, 'raw');
        ensureDir(rawDir);
        const rawPath = resolve(rawDir, `${sc.fileIdx}-${sc.id}.png`);
        await page.screenshot({ path: rawPath, type: 'png' });

        const captionedPath = resolve(baseFolder, `${sc.fileIdx}.png`);
        await compositeCaptionedFrame(compPage, {
          rawPngPath: rawPath,
          outPath: captionedPath,
          width: plat.outW,
          height: plat.outH,
          headline: sc.headline,
          subheadline: sc.subheadline,
          badge: sc.badge,
          platform: plat.key,
          isFinal: IS_FINAL,
        });

        // Save primary 16:9 Google Play frame into iterations/<asset_id>/ for NB3 loop & Critic gate
        if (plat.key === 'google-play') {
          const iterFile = resolve(OUT_ROOT, 'iterations', sc.id, IS_FINAL ? 'v2-final.png' : 'v1-baseline.png');
          ensureDir(dirname(iterFile));
          copyFileSync(captionedPath, iterFile);
          if (sc.id === 'shot-01-hook') liveShots.hook = rawPath;
          if (sc.id === 'shot-02-aim') liveShots.aim = rawPath;
          if (sc.id === 'shot-02-aim-b') liveShots.elements = rawPath;
          if (sc.id === 'shot-04-boss') liveShots.boss = rawPath;
        }
        console.log(`[${PHASE}] ${plat.key} -> ${sc.id} (${plat.outW}x${plat.outH})`);
      }
      await ctx.close();
    }

    // 2. Capture 6 pure raw 1920x1080 Steam action screenshots (zero marketing text/borders!)
    const steamCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const steamPage = await steamCtx.newPage();
    await bootApp(steamPage);

    const steamOutDir = IS_FINAL
      ? resolve(OUT_ROOT, 'screenshots/steam')
      : resolve(OUT_ROOT, 'v1-baseline/screenshots/steam');
    ensureDir(steamOutDir);

    for (const st of STEAM_SCENARIOS) {
      if (st.customSetup) {
        await st.customSetup(steamPage, IS_FINAL);
      } else {
        const refSc = SCENARIOS.find((s) => s.id === st.scenarioId);
        await refSc.setup(steamPage, IS_FINAL);
      }
      await steamPage.waitForTimeout(160);
      const outAbs = resolve(steamOutDir, `${st.idx}.png`);
      await steamPage.screenshot({ path: outAbs, type: 'png' });

      const iterFile = resolve(OUT_ROOT, 'iterations', st.id, IS_FINAL ? 'v2-final.png' : 'v1-baseline.png');
      ensureDir(dirname(iterFile));
      copyFileSync(outAbs, iterFile);
      console.log(`[${PHASE}] steam raw -> ${st.id} (1920x1080)`);
    }

    // 3. Video keyframes (01..04 from native 1920x1080 live gameplay — ZERO post-crop HUD clipping!)
    const aimSc = SCENARIOS.find((s) => s.id === 'shot-02-aim');
    await aimSc.setup(steamPage, IS_FINAL);
    await steamPage.waitForTimeout(160);
    const kf02Native = resolve(
      OUT_ROOT,
      IS_FINAL ? 'videos/keyframes' : 'v1-baseline/video-keyframes',
      'video-kf-02-aim.png',
    );
    ensureDir(dirname(kf02Native));
    await steamPage.screenshot({ path: kf02Native, type: 'png' });
    const kf02Iter = resolve(OUT_ROOT, 'iterations', 'video-kf-02-aim', IS_FINAL ? 'v2-final.png' : 'v1-baseline.png');
    ensureDir(dirname(kf02Iter));
    copyFileSync(kf02Native, kf02Iter);
    console.log(`[${PHASE}] video keyframe -> video-kf-02-aim (native 1920x1080 unclipped)`);

    const kfMap = [
      { id: 'video-kf-01-hook', src: resolve(steamOutDir, '01.png') },
      { id: 'video-kf-03-elements', src: resolve(steamOutDir, '04.png') },
      { id: 'video-kf-04-boss', src: resolve(steamOutDir, '03.png') },
    ];
    for (const kf of kfMap) {
      const kfOut = resolve(
        OUT_ROOT,
        IS_FINAL ? 'videos/keyframes' : 'v1-baseline/video-keyframes',
        `${kf.id}.png`,
      );
      ensureDir(dirname(kfOut));
      copyFileSync(kf.src, kfOut);
      const iterFile = resolve(OUT_ROOT, 'iterations', kf.id, IS_FINAL ? 'v2-final.png' : 'v1-baseline.png');
      ensureDir(dirname(iterFile));
      copyFileSync(kfOut, iterFile);
      console.log(`[${PHASE}] video keyframe -> ${kf.id}`);
    }

    await steamCtx.close();

    // 4. In baseline phase, also render baseline illustrative brand assets for NB3 inspiration references
    if (!IS_FINAL) {
      await renderBaselineBrandAssets(compPage, liveShots);
    }

    await compCtx.close();
    console.log(`\n✓ Capture phase [${PHASE}] completed successfully.`);
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
