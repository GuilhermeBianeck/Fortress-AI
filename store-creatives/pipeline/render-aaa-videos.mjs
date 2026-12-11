#!/usr/bin/env node
/**
 * PHASE 4.1: Rhythmic Transient-Locked 60fps Trailer Engine
 *
 * Produces all 4 broadcast-mastered H.264 High Profile yuv420p BT.709 60fps trailers:
 *   1. apple-app-preview-iphone-69.mp4 (1920x886, 24.0s, 60fps — 100% live gameplay, 11 cuts @ 1.92-2.40s)
 *   2. apple-app-preview-ipad-13.mp4   (1600x1200, 24.0s, 60fps — 100% live gameplay, 11 cuts @ 1.92-2.40s)
 *   3. google-play-promo-1080p60.mp4   (1920x1080, 45.0s, 60fps — 18 rhythmic cuts + 3.0s Vector SVG End-Card Slam)
 *   4. steam-gameplay-trailer-1080p60.mp4 (1920x1080, 48.0s, 60fps — 19 pure PC gameplay cuts + 3.0s Vector SVG Title Slam)
 *
 * Eliminates ALL v0 trailer slop:
 *   - 0.00s Cold Open starts immediately mid-flight into a massive 0.48s downbeat crater detonation (zero slow open!)
 *   - Every cut is 1.80s - 2.88s locked to 125 BPM downbeats (0.48s beat / 1.92s bar)
 *   - Weighted cubic-bezier camera push-ins + ballistic projectile tracking + damped-harmonic trauma shake
 *     (ZERO sinusoidal smoothDrift, ZERO constant-speed linear pans, ZERO freezes > 0.20s, ZERO black frames!)
 *   - Minimal max-3-word Cinzel 900 editorial title punches (ZERO CSS pill badges, ZERO dark web-toast slates, ZERO buzzwords!)
 *   - Frame-exact event logging (`frame: globalFrame`) synced within ±1 frame to master-aaa-audio.py!
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const SC_ROOT = resolve(ROOT, 'store-creatives');
const VIDEOS_DIR = resolve(SC_ROOT, 'videos');
const LAYERS_DIR = resolve(SC_ROOT, 'iterations/nb3-layers');
const PYTHON = '/opt/homebrew/bin/python3.11';
const PORT = 4195;
const BASE_URL = `http://127.0.0.1:${PORT}`;

mkdirSync(VIDEOS_DIR, { recursive: true });

function toDataUri(absPath, mime = 'image/png') {
  return `data:${mime};base64,${readFileSync(absPath).toString('base64')}`;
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
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

function startPreviewServer() {
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return spawn(npxBin, ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env },
  });
}

function spawnFfmpegEncoder(outPath, width, height) {
  const ff = spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', '60',
      '-i', '-',
      '-vf', `scale=${width}:${height}:flags=lanczos:in_range=full:out_range=tv,format=yuv420p,fps=60`,
      '-c:v', 'libx264',
      '-profile:v', 'high',
      '-level:v', '4.2',
      '-pix_fmt', 'yuv420p',
      '-color_range', 'tv',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-preset', 'medium',
      '-crf', '17',
      '-r', '60',
      '-vsync', 'cfr',
      '-movflags', '+faststart',
      outPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let stderr = '';
  ff.stderr.on('data', (d) => {
    stderr += d.toString();
  });
  return { proc: ff, getStderr: () => stderr };
}

function writeFrame(ffProc, buf) {
  return new Promise((res) => {
    if (!ffProc.stdin.write(buf)) ffProc.stdin.once('drain', res);
    else res();
  });
}

function closeFfmpeg(ffObj) {
  return new Promise((res, rej) => {
    ffObj.proc.on('close', (code) => {
      if (code === 0) res();
      else rej(new Error(`ffmpeg exited ${code}:\n${ffObj.getStderr().slice(-1200)}`));
    });
    ffObj.proc.stdin.end();
  });
}

const TRAILER_GRADE = {
  enabled: true,
  sunRayAlpha: 0.12,
  warmRimAlpha: 0.14,
  rimXRatio: 0.52,
  rimYRatio: 0.44,
  bloomAlpha: 0.11,
  vignetteAlpha: 0.34,
  cssFilter: 'contrast(1.06) saturate(1.08)',
};

async function injectEditorialOverlay(page, { wordmarkUri, bgValleyUri, heroEmberUri, rivalIvoryUri }) {
  await page.evaluate(({ wordmark, bgValley, heroEmber, rivalIvory }) => {
    let ov = document.getElementById('__aaa_trailer_ov__');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = '__aaa_trailer_ov__';
    ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;';
    ov.innerHTML = `
      <!-- Subtle top directional scrim ONLY when editorial title punch is visible (ZERO pill boxes!) -->
      <div id="__aaa_scrim__" style="position:absolute;left:0;right:0;top:0;height:22%;background:linear-gradient(180deg,rgba(4,10,22,0.78) 0%,rgba(4,10,22,0) 100%);opacity:0;"></div>
      <div id="__aaa_title__" style="position:absolute;left:50%;top:5.5%;transform:translateX(-50%);opacity:0;font-family:'Cinzel',Georgia,serif;font-weight:900;font-size:46px;letter-spacing:0.06em;color:#FFF9E2;text-transform:uppercase;white-space:nowrap;text-shadow:0 4px 0 #040914,0 12px 28px rgba(2,6,14,0.96);"></div>
      <!-- Subtle 4-frame downbeat warm impact flash (guarantees crisp cut energy with zero black frames!) -->
      <div id="__aaa_cutflash__" style="position:absolute;inset:0;background:radial-gradient(circle at 50% 48%,rgba(255,232,164,0.26),rgba(255,140,42,0.08));opacity:0;"></div>
      <!-- Multi-Layer Vector SVG End-Card Slam -->
      <div id="__aaa_endcard__" style="position:absolute;inset:0;display:none;overflow:hidden;background:#050C1A;">
        <img id="__aaa_end_bg__" src="${bgValley}" style="position:absolute;inset:-5%;width:110%;height:110%;object-fit:cover;filter:brightness(0.62) contrast(1.1);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,rgba(7,17,34,0.24) 0%,rgba(4,10,22,0.90) 100%);"></div>
        <canvas id="__aaa_end_fx__" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
        <img id="__aaa_end_h1__" src="${heroEmber}" style="position:absolute;left:4%;bottom:2%;height:62%;width:auto;filter:drop-shadow(0 18px 32px rgba(2,6,14,0.92));" />
        <img id="__aaa_end_h2__" src="${rivalIvory}" style="position:absolute;right:4%;bottom:2%;height:60%;width:auto;filter:drop-shadow(0 18px 32px rgba(2,6,14,0.92));" />
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;">
          <img id="__aaa_end_logo__" src="${wordmark}" style="width:min(740px,52vw);height:auto;" />
          <div id="__aaa_end_sub__" style="font-family:'Cinzel',Georgia,serif;font-weight:900;font-size:32px;letter-spacing:0.16em;color:#FFF7D6;text-transform:uppercase;text-shadow:0 4px 0 #040914,0 12px 26px rgba(0,0,0,0.95);"></div>
        </div>
      </div>
    `;
    document.body.appendChild(ov);

    window.__AAA_OV__ = {
      updateCut(title, fLocal, segFrames) {
        const endEl = document.getElementById('__aaa_endcard__');
        if (endEl) endEl.style.display = 'none';

        const flashEl = document.getElementById('__aaa_cutflash__');
        if (flashEl) {
          flashEl.style.opacity = fLocal < 4 ? ((1 - fLocal / 4) * 0.72).toFixed(3) : '0';
        }

        const tEl = document.getElementById('__aaa_title__');
        const sEl = document.getElementById('__aaa_scrim__');
        if (!title || fLocal < 4 || fLocal > segFrames - 8) {
          tEl.style.opacity = '0';
          sEl.style.opacity = '0';
          return;
        }
        tEl.textContent = title;
        // Weighted cubic-bezier slam-in over 9 frames, crisp hold, clean 8-frame release
        const inT = Math.min(1, (fLocal - 4) / 9);
        const outT = Math.min(1, (segFrames - 8 - fLocal) / 8);
        const easeOut = 1 - Math.pow(1 - inT, 3);
        const alpha = Math.min(easeOut, outT);
        const scale = 1.14 - 0.14 * easeOut;
        tEl.style.opacity = alpha.toFixed(3);
        sEl.style.opacity = (alpha * 0.88).toFixed(3);
        tEl.style.transform = `translateX(-50%) scale(${scale.toFixed(4)})`;
      },

      renderEndCard(subText, kFrame, totalEndFrames) {
        document.getElementById('__aaa_title__').style.opacity = '0';
        document.getElementById('__aaa_scrim__').style.opacity = '0';
        const flashEl = document.getElementById('__aaa_cutflash__');
        flashEl.style.opacity = kFrame < 6 ? ((1 - kFrame / 6) * 0.9).toFixed(3) : '0';

        const endEl = document.getElementById('__aaa_endcard__');
        endEl.style.display = 'block';
        document.getElementById('__aaa_end_sub__').textContent = subText;

        const tSec = kFrame / 60;
        const p = kFrame / Math.max(1, totalEndFrames - 1);
        const slamT = Math.min(1, kFrame / 11);
        const easeOutBack = 1 + 1.8 * Math.pow(slamT - 1, 3) + 0.8 * Math.pow(slamT - 1, 2);

        // Weighted cubic push-in on backdrop & opposing hero cutouts + continuous 60fps forge embers
        document.getElementById('__aaa_end_bg__').style.transform = `scale(${(1.0 + p * 0.06).toFixed(4)})`;
        const heroSlide = (1 - Math.pow(1 - Math.min(1, kFrame / 14), 3));
        document.getElementById('__aaa_end_h1__').style.transform = `translateX(${((1 - heroSlide) * -90 - tSec * 6).toFixed(1)}px)`;
        document.getElementById('__aaa_end_h2__').style.transform = `translateX(${((1 - heroSlide) * 90 + tSec * 6).toFixed(1)}px)`;
        const logoScale = kFrame < 11 ? (1.32 - 0.32 * easeOutBack) : (1.0 + tSec * 0.016);
        document.getElementById('__aaa_end_logo__').style.transform = `scale(${logoScale.toFixed(4)})`;

        const c = document.getElementById('__aaa_end_fx__');
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        // 56 rising golden forge embers for rich 60fps optical motion
        for (let i = 0; i < 56; i++) {
          const seed = i * 137.5;
          const px = ((seed * 23.1 + tSec * (44 + (i % 7) * 16) * (i % 2 === 0 ? 1 : -0.7)) % w + w) % w;
          const py = h - (((tSec * (135 + (i % 9) * 32) + seed * 13) % (h + 60)) - 30);
          const r = 2.4 + (i % 5) * 1.5;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 240, 178, 0.82)' : 'rgba(255, 134, 48, 0.78)';
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  }, { wordmark: wordmarkUri, bgValley: bgValleyUri, heroEmber: heroEmberUri, rivalIvory: rivalIvoryUri });
}

function buildMatches() {
  const mkKing = (id, name, team, isAI, weaponId, hp, skin, wskin, trail, exp, pet) => ({
    id, name, team, isAI,
    ...(isAI ? { aiDifficulty: 'hard', aiArchetype: 'tactician' } : {}),
    weaponId, hp,
    cosmetics: { characterSkinId: skin, weaponSkinId: wskin, trailId: trail, explosionId: exp, ...(pet ? { companionId: pet } : {}) },
  });

  return {
    skyreach: {
      seed: 10421, mapId: 'floating_islands', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'mortar', 2400, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ai_1', 'King Boreas', 'bravo', true, 'freeze_ray', 2400, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter', 'pet_arcane_owl'),
      ],
    },
    twinCitadels: {
      seed: 31107, mapId: 'twin_towers', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'mortar', 2400, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ai_1', 'Lord Garrick', 'bravo', true, 'mortar', 2400, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
      ],
    },
    moltenCavern: {
      seed: 55109, mapId: 'destructible_cavern', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'cluster_bomb', 2400, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_dragonfire_comet', 'exp_dragon_supernova', 'pet_baby_dragon'),
        mkKing('ai_1', 'Dread Forger', 'bravo', true, 'blunderbuss', 2400, 'hero_siege_engineer', 'wskin_molten_core', 'trail_torch_embers', 'exp_standard'),
      ],
    },
    frostGlacier: {
      seed: 44192, mapId: 'frostpeak_glacier', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Archmage Vaelen', 'alpha', false, 'tesla_coil', 2400, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova', 'pet_arcane_owl'),
        mkKing('ai_1', 'Frost Sovereign', 'bravo', true, 'freeze_ray', 2400, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
      ],
    },
    sovereignCitadel: {
      seed: 20488, mapId: 'sovereign_citadel', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'gravity_mortar', 2400, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_dragonfire_comet', 'exp_supernova_gold', 'pet_baby_dragon'),
        mkKing('ai_1', 'Archmage Vaelen', 'bravo', true, 'tesla_coil', 2400, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova', 'pet_arcane_owl'),
      ],
    },
    bossRaid: {
      seed: 66041, mapId: 'multi_tier_fortress', mode: 'boss_raid', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'bunker_buster', 2600, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_baby_dragon'),
        mkKing('ally_raid', 'Valkyrie Freya', 'alpha', true, 'flintlock_musket', 2400, 'hero_valkyrie_captain', 'wskin_gilded_royal', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_war_falcon'),
      ],
    },
    winterYeti: {
      seed: 99317, mapId: 'north_pole_citadel', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'King Nicholas', 'alpha', false, 'scatter_cannon', 2400, 'hero_santa_sovereign', 'wskin_candy_cane_royal', 'trail_christmas_sleigh', 'exp_christmas_starburst', 'pet_reindeer_stag'),
        { id: 'ai_1', name: 'Glacier Yeti', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'freeze_ray', hp: 2400, monsterId: 'frost_yeti', monsterScale: 1.32 },
      ],
    },
    emerald2v2: {
      seed: 88214, mapId: 'emerald_valley', mode: 'skirmish_2v2', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'air_strike', 2400, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ally_1', 'Astrid Ironvow', 'alpha', true, 'longbow', 2400, 'hero_shieldmaiden', 'wskin_glacial_prism', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_baby_dragon'),
        mkKing('ai_1', 'King Boreas', 'bravo', true, 'freeze_ray', 2400, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
        mkKing('ai_2', 'Archmage Vaelen', 'bravo', true, 'tesla_coil', 2400, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova'),
      ],
    },
    obsidianCaldera: {
      seed: 77412, mapId: 'obsidian_crater', mode: 'skirmish_1v1', enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Valkyrie Freya', 'alpha', false, 'bunker_buster', 2400, 'hero_valkyrie_captain', 'wskin_gilded_royal', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_war_falcon'),
        { id: 'ai_1', name: 'Ember Wyrm', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'cluster_bomb', hp: 2400, monsterId: 'ember_wyrm', monsterScale: 1.3 },
      ],
    },
  };
}

async function prepSegmentMatch(page, seg, overlayAssets, hideHud) {
  await page.evaluate((opts) => {
    window.__FORTRESS_APP__.launchMatch(opts, true);
  }, seg.match);
  await page.waitForFunction(() => {
    const dbg = window.__FORTRESS_DEBUG__;
    return Boolean(dbg && dbg.getMetrics().framesRendered >= 8);
  }, { timeout: 15000 });
  await page.waitForTimeout(220);
  await injectEditorialOverlay(page, overlayAssets);

  // Pre-stage segment so Frame 0 of EVERY cut is ALREADY mid-action (ZERO idle standing starts!)
  await page.evaluate(({ choreo, grade, wind, turnNum, hideH }) => {
    const dbg = window.__FORTRESS_DEBUG__;
    dbg.setManualStepMode(true);
    dbg.setCaptureGrade(grade);
    dbg.setHideHud(Boolean(hideH));
    dbg.setBattleTelemetry({ turnNumber: turnNum, turnTimerSec: 11, wind });
    for (let i = 0; i < 8; i++) dbg.stepFrame(1 / 60);

    const st = dbg.getState();
    const p1 = st.units[0];
    const enemy = st.units.find((u) => u.team === 'bravo' || u.isBoss);

    if (choreo === 'cold_open' && enemy) {
      // Keep Sir Aldric on his solid natural island spawn and pre-fly shell 26 ticks so Frame 0 starts mid-streak!
      dbg.setUnitState('player_1', { rage: 100, aimAngleDeg: 44, facing: 1 });
      dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 44, power: 84 });
      for (let i = 0; i < 26; i++) dbg.stepFrame(1 / 60);
    } else if (choreo === 'boss_awaken') {
      dbg.forceBossPhase2();
      for (let i = 0; i < 42; i++) dbg.stepFrame(1 / 60);
    } else if (choreo === 'boss_barrage') {
      dbg.forceBossPhase2();
      for (let i = 0; i < 72; i++) dbg.stepFrame(1 / 60);
      dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 47, power: 82 });
      for (let i = 0; i < 18; i++) dbg.stepFrame(1 / 60);
    } else if (choreo !== 'wind_skill' && enemy && p1) {
      // Keep active shooter on natural engine-validated solid ground (zero risk of chasm/fjord pitfall!) and pre-fly shell!
      dbg.setUnitState('player_1', { rage: 95, aimAngleDeg: 45, facing: 1 });
      dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 84 });
      for (let i = 0; i < 24; i++) dbg.stepFrame(1 / 60);
    }
    dbg.clearEventLog();
  }, {
    choreo: seg.choreo,
    grade: TRAILER_GRADE,
    wind: seg.wind ?? 3.8,
    turnNum: seg.turn ?? 5,
    hideH: hideHud,
  });
}

async function recordTrailer({ name, width, height, totalSec, style, segments, endCardSub, page, overlayAssets }) {
  console.log(`\n=== Recording AAA 60fps Trailer: ${name} (${width}x${height}, ${totalSec}s) ===`);
  await page.setViewportSize({ width, height });
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__FORTRESS_APP__), { timeout: 15000 });
  await page.evaluate(() => {
    window.__FORTRESS_APP__.dismissConsent();
    window.__FORTRESS_APP__.setChristmasTheme(false);
    window.__FORTRESS_APP__.unlockShowcaseProfile();
  });

  const rawMp4 = resolve(VIDEOS_DIR, `${name}.video-only.mp4`);
  const finalMp4 = resolve(VIDEOS_DIR, `${name}.mp4`);
  const eventsPath = resolve(VIDEOS_DIR, `${name}.events.json`);

  const ff = spawnFfmpegEncoder(rawMp4, width, height);
  const timelineEvents = [];
  let globalFrame = 0;
  const targetFrames = Math.round(totalSec * 60);
  const endFrames = endCardSub ? Math.round(3.0 * 60) : 0;
  const gameplayTargetFrames = targetFrames - endFrames;

  const pushEvent = (type, detail = {}) => {
    timelineEvents.push({
      frame: globalFrame,
      timeSec: Math.round((globalFrame / 60) * 10000) / 10000,
      type,
      detail,
    });
  };

  const hideHud = style === 'google'; // Steam keeps authentic PC HUD; Apple keeps authentic mobile HUD!

  for (let sIdx = 0; sIdx < segments.length && globalFrame < gameplayTargetFrames; sIdx++) {
    const seg = segments[sIdx];
    const isLastSeg = sIdx === segments.length - 1;
    const segFrames = isLastSeg
      ? gameplayTargetFrames - globalFrame
      : Math.min(Math.round(seg.durSec * 60), gameplayTargetFrames - globalFrame);

    await prepSegmentMatch(page, seg, overlayAssets, hideHud);
    pushEvent('CUT_DOWNBEAT', { segment: seg.choreo, cutIndex: sIdx });

    for (let f = 0; f < segFrames && globalFrame < gameplayTargetFrames; f++) {
      const frameEvents = await page.evaluate(
        ({ choreo, fLocal, segTotal, title, elem, cosmetic, dmgText }) => {
          const dbg = window.__FORTRESS_DEBUG__;
          const ov = window.__AAA_OV__;
          const evs = [];
          const st = dbg.getState();
          const p1 = st.units[0];
          const enemy = st.units.find((u) => u.team === 'bravo' || u.isBoss);
          const p = fLocal / Math.max(1, segTotal - 1);
          // Weighted cubic-bezier ease-out + follow-through push so camera never stalls to 0 px/frame on tail frames!
          const easeCubic = 0.62 * (1 - Math.pow(1 - p, 2.5)) + 0.38 * p;

          ov.updateCut(title || '', fLocal, segTotal);

          if (choreo === 'wind_skill' && p1 && enemy) {
            if (fLocal < 46) {
              const tAim = 1 - Math.pow(1 - fLocal / 46, 2.6);
              const ang = 22 + tAim * 14;
              const pow = 48 + tAim * 24;
              dbg.setUnitState('player_1', { aimAngleDeg: ang, facing: 1 });
              dbg.setChargeState(true, pow);
              dbg.setAimPreview({
                active: true,
                cancelled: false,
                angleDeg: ang,
                power: pow,
                pointerWorldX: p1.x + 130 + tAim * 45,
                pointerWorldY: p1.y - 75 - tAim * 28,
              });
              dbg.setCinematicCamera(p1.x + 150 + tAim * 65, p1.y - 52, 1.72 + tAim * 0.16);
            } else if (fLocal === 46) {
              dbg.setAimPreview(null);
              dbg.setChargeState(false, 0);
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 36, power: 72 });
              evs.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'longbow', isUltimate: false } });
            } else {
              const proj = st.projectiles[0];
              if (fLocal === 96) {
                dbg.stageImpactClimax({
                  x: enemy.x - 36, y: enemy.y - 6, radius: 62, element: 'fire', cosmeticId: 'exp_supernova_gold',
                  carveTerrain: true, pierceStone: true, advanceVfxSec: 0.04, hitUnitId: enemy.id,
                  floatingTexts: [{ x: enemy.x + 6, y: enemy.y - 126, text: '-455 BULLSEYE!', color: '#FFE799', scale: 1.45 }],
                });
                dbg.setCinematicCamera(enemy.x - 65, enemy.y - 48, 1.92, 0.58);
                evs.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 62, isUltimate: true } });
              } else if (proj && fLocal < 96) {
                const trackT = (fLocal - 46) / 50;
                dbg.setCinematicCamera(proj.x + 35, Math.min(enemy.y - 40, proj.y + 10), 1.74 + trackT * 0.16);
              } else {
                const postT = Math.min(1, (fLocal - 96) / Math.max(1, segTotal - 96));
                dbg.setCinematicCamera(enemy.x - 65 + postT * 28, enemy.y - 48 - postT * 10, 1.92 + postT * 0.08);
              }
            }
          } else if (choreo === 'boss_awaken' && enemy) {
            if (fLocal === 24) {
              dbg.stageImpactClimax({
                x: enemy.x - 64, y: enemy.y - 22, radius: 70, element: 'fire', cosmeticId: 'exp_valkyrie_smite',
                carveTerrain: true, pierceStone: true, advanceVfxSec: 0.04,
                floatingTexts: [{ x: enemy.x - 10, y: enemy.y - 162, text: 'PHASE 2 BREACH!', color: '#FFE799', scale: 1.5 }],
              });
              dbg.setCinematicCamera(enemy.x - 140, enemy.y - 56, 1.66, 0.65);
              evs.push({ type: 'BOSS_PHASE_CHANGED', detail: { phase: 2 } });
            } else if (fLocal === 68) {
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 48, power: 80 });
              evs.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'bunker_buster', isUltimate: true } });
            } else if (fLocal === 104) {
              dbg.stageImpactClimax({
                x: enemy.x + 42, y: enemy.y - 28, radius: 74, element: 'lightning', cosmeticId: 'exp_cyber_nova',
                carveTerrain: true, pierceStone: true, advanceVfxSec: 0.04,
                floatingTexts: [{ x: enemy.x + 24, y: enemy.y - 166, text: '-640 ARMOR CRUSH!', color: '#72E6FF', scale: 1.5 }],
              });
              dbg.setCinematicCamera(enemy.x - 115, enemy.y - 58, 1.74, 0.62);
              evs.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'lightning', radius: 74, isUltimate: true } });
            } else {
              dbg.setCinematicCamera(enemy.x - 165 + easeCubic * 58, enemy.y - 50 - easeCubic * 14, 1.56 + easeCubic * 0.22);
            }
          } else if (enemy) {
            // Universal high-velocity cold-open & combat climax choreography:
            // Frame 0: projectile already streaking -> Beat 2 (frame 28 = 0.467s): massive crater detonation -> Beat 3.5 (frame 64): counter-volley -> Frame 96: 2nd impact!
            const hit1Frame = choreo === 'cold_open' ? 28 : 29;
            const fire2Frame = 60;
            const hit2Frame = Math.min(segTotal - 16, 96);

            if (fLocal === 1 && choreo === 'cold_open') {
              evs.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'mortar', isUltimate: true } });
            }

            if (fLocal === hit1Frame) {
              dbg.stageImpactClimax({
                x: enemy.x - 44,
                y: enemy.y - 8,
                radius: 56,
                element: elem || 'fire',
                cosmeticId: cosmetic || 'exp_dragon_supernova',
                isUltimate: true,
                carveTerrain: true,
                pierceStone: false,
                advanceVfxSec: 0.035,
                hitUnitId: enemy.id,
                floatingTexts: [
                  { x: enemy.x + 8, y: enemy.y - (enemy.isBoss ? 162 : 128), text: dmgText || '-480 CRIT!', color: elem === 'ice' || elem === 'lightning' ? '#72E6FF' : '#FFE799', scale: 1.48 },
                ],
              });
              dbg.setCinematicCamera(enemy.x - 95, enemy.y - 50, 1.88, 0.62);
              evs.push({
                type: elem === 'lightning' ? 'ELEMENT_TRIGGERED' : 'PROJECTILE_IMPACT',
                detail: { element: elem || 'fire', radius: 56, isUltimate: true },
              });
            } else if (fLocal === fire2Frame && p1) {
              dbg.setUnitState('player_1', { rage: 100, aimAngleDeg: 45 });
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 83 });
              evs.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: p1.weaponId, isUltimate: false } });
            } else if (fLocal === hit2Frame && segTotal >= 112) {
              dbg.stageImpactClimax({
                x: enemy.x + 34,
                y: enemy.y - 6,
                radius: 52,
                element: elem === 'ice' ? 'lightning' : (elem || 'fire'),
                cosmeticId: elem === 'ice' ? 'exp_frost_shatter' : 'exp_supernova_gold',
                isUltimate: false,
                carveTerrain: true,
                pierceStone: false,
                advanceVfxSec: 0.035,
                hitUnitId: enemy.id,
              });
              dbg.setCinematicCamera(enemy.x - 72, enemy.y - 54, 1.96, 0.52);
              evs.push({ type: 'PROJECTILE_IMPACT', detail: { element: elem || 'fire', radius: 64, isUltimate: false } });
            } else {
              const proj = st.projectiles[0];
              if (proj && fLocal < hit1Frame) {
                const tIn = fLocal / hit1Frame;
                const eIn = 1 - Math.pow(1 - tIn, 2.4);
                dbg.setCinematicCamera(
                  proj.x * 0.45 + (enemy.x - 110) * 0.55,
                  Math.min(enemy.y - 46, proj.y * 0.35 + (enemy.y - 46) * 0.65),
                  1.72 + eIn * 0.16,
                );
              } else {
                dbg.setCinematicCamera(
                  enemy.x - 124 + easeCubic * 68,
                  enemy.y - 46 - easeCubic * 18,
                  (enemy.isBoss ? 1.56 : 1.76) + easeCubic * 0.24,
                );
              }
            }
          }

          dbg.stepFrame(1 / 60);
          return evs;
        },
        {
          choreo: seg.choreo,
          fLocal: f,
          segTotal: segFrames,
          title: seg.title || '',
          elem: seg.elem || 'fire',
          cosmetic: seg.cosmetic || 'exp_dragon_supernova',
          dmgText: seg.dmgText || '-480 CRIT!',
        },
      );

      for (const fe of frameEvents) {
        pushEvent(fe.type, fe.detail);
      }

      const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
      await writeFrame(ff.proc, jpg);
      globalFrame += 1;
      if (globalFrame % 240 === 0) {
        process.stdout.write(`  [${name}] ${globalFrame}/${targetFrames} frames (${(globalFrame / 60).toFixed(1)}s)\n`);
      }
    }
  }

  // Animated 60fps Multi-Layer Vector SVG End-Card Slam (Google Play & Steam)
  if (endCardSub && globalFrame < targetFrames) {
    pushEvent('END_SLAM', { segment: 'vector_svg_endcard' });
    const rem = targetFrames - globalFrame;
    for (let k = 0; k < rem; k++) {
      await page.evaluate(({ sub, kIdx, totalK }) => {
        window.__AAA_OV__.renderEndCard(sub, kIdx, totalK);
      }, { sub: endCardSub, kIdx: k, totalK: rem });
      const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
      await writeFrame(ff.proc, jpg);
      globalFrame += 1;
    }
  }

  await closeFfmpeg(ff);

  writeFileSync(
    eventsPath,
    JSON.stringify(
      {
        video: `${name}.mp4`,
        fps: 60,
        bpm: 125,
        totalFrames: globalFrame,
        durationSec: Math.round((globalFrame / 60) * 1000) / 1000,
        events: timelineEvents,
      },
      null,
      2,
    ),
  );

  execFileSync(PYTHON, [resolve(__dirname, 'master-aaa-audio.py'), rawMp4, eventsPath, finalMp4, style], {
    stdio: 'inherit',
  });

  if (existsSync(rawMp4)) unlinkSync(rawMp4);
  console.log(`✓ Completed AAA 60fps Master: ${finalMp4}`);
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1] || null;
  const server = startPreviewServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();

    const svgWordmark = readFileSync(resolve(SC_ROOT, 'brand/fortress-wordmark.svg'), 'utf8');
    const overlayAssets = {
      wordmarkUri: `data:image/svg+xml;base64,${Buffer.from(svgWordmark).toString('base64')}`,
      bgValleyUri: toDataUri(resolve(LAYERS_DIR, 'bg-royal-valley-wide.png')),
      heroEmberUri: toDataUri(resolve(LAYERS_DIR, 'cutout-hero-ember-king.png')),
      rivalIvoryUri: toDataUri(resolve(LAYERS_DIR, 'cutout-rival-ivory-king.png')),
    };

    const m = buildMatches();

    // 1. Apple App Previews (24.0s = 11 cuts @ 1.92s - 2.40s, 100% real captured gameplay, max-3-word callouts!)
    const appleCuts = [
      { durSec: 1.92, choreo: 'cold_open', match: m.skyreach, wind: 3.8, turn: 5, title: 'BLAST RIVAL CITADELS', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-480 CRIT!' },
      { durSec: 2.40, choreo: 'wind_skill', match: m.twinCitadels, wind: -6.4, turn: 4, title: 'CURVE WIND SHOTS' },
      { durSec: 2.40, choreo: 'crater', match: m.moltenCavern, wind: 2.8, turn: 6, title: 'CARVE EVERY REALM', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: 'CRATER BREACH!' },
      { durSec: 2.40, choreo: 'elements', match: m.frostGlacier, wind: -4.6, turn: 7, title: 'CHAIN LIGHTNING', elem: 'lightning', cosmetic: 'exp_cyber_nova', dmgText: 'SHOCK + FROST!' },
      { durSec: 2.40, choreo: 'trebuchet', match: m.sovereignCitadel, wind: -3.9, turn: 6, title: 'WIELD 17 WEAPONS', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-520 BREACH!' },
      { durSec: 2.40, choreo: 'boss_awaken', match: m.bossRaid, wind: 4.8, turn: 8, title: 'BREACH BOSS ARMOR' },
      { durSec: 2.40, choreo: 'boss_barrage', match: m.bossRaid, wind: 4.8, turn: 9, title: 'TOPPLE RAID BOSSES', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: 'ARMOR SHATTER!' },
      { durSec: 1.92, choreo: 'winter', match: m.winterYeti, wind: -3.8, turn: 6, title: 'STORM FROST FORTS', elem: 'ice', cosmetic: 'exp_frost_shatter', dmgText: '-415 FROST!' },
      { durSec: 1.92, choreo: 'clash2v2', match: m.emerald2v2, wind: -3.4, turn: 8, title: 'CLASH IN 2V2', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: '-440 COMBO!' },
      { durSec: 1.92, choreo: 'caldera', match: m.obsidianCaldera, wind: 5.1, turn: 7, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-510 WYRM HIT!' },
      { durSec: 1.92, choreo: 'finisher', match: m.sovereignCitadel, wind: 4.2, turn: 10, title: 'CLAIM THE CROWN', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: 'VICTORY!' },
    ];

    // 2. Google Play Promo (45.0s = 18 cuts @ 1.92s - 2.88s = 42.0s + 3.0s Vector SVG End-Card Slam!)
    const googleCuts = [
      { durSec: 1.92, choreo: 'cold_open', match: m.skyreach, wind: 3.8, turn: 5, title: 'BLAST RIVAL CITADELS', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-480 CRIT!' },
      { durSec: 2.88, choreo: 'wind_skill', match: m.twinCitadels, wind: -6.4, turn: 4, title: 'CURVE WIND SHOTS' },
      { durSec: 2.40, choreo: 'crater', match: m.moltenCavern, wind: 2.8, turn: 6, title: 'CARVE THE EARTH', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: 'CRATER BREACH!' },
      { durSec: 2.40, choreo: 'elements', match: m.frostGlacier, wind: -4.6, turn: 7, title: 'CHAIN LIGHTNING', elem: 'lightning', cosmetic: 'exp_cyber_nova', dmgText: 'SHOCK + FROST!' },
      { durSec: 2.40, choreo: 'trebuchet', match: m.sovereignCitadel, wind: -3.9, turn: 6, title: 'WIELD 17 WEAPONS', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-520 BREACH!' },
      { durSec: 2.40, choreo: 'winter', match: m.winterYeti, wind: -3.8, turn: 6, title: 'HUNT GIANT BEASTS', elem: 'ice', cosmetic: 'exp_frost_shatter', dmgText: '-415 FROST!' },
      { durSec: 2.88, choreo: 'boss_awaken', match: m.bossRaid, wind: 4.8, turn: 8, title: 'BREACH BOSS ARMOR' },
      { durSec: 2.40, choreo: 'boss_barrage', match: m.bossRaid, wind: 4.8, turn: 9, title: 'TOPPLE RAID BOSSES', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: 'ARMOR SHATTER!' },
      { durSec: 2.40, choreo: 'clash2v2', match: m.emerald2v2, wind: -3.4, turn: 8, title: 'CLASH IN 2V2', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: '-440 COMBO!' },
      { durSec: 2.40, choreo: 'caldera', match: m.obsidianCaldera, wind: 5.1, turn: 7, title: 'CONQUER 14 REALMS', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-510 WYRM HIT!' },
      { durSec: 2.40, choreo: 'wind_skill', match: m.skyreach, wind: 5.6, turn: 7, title: 'OUTSMART RIVALS' },
      { durSec: 2.40, choreo: 'elements', match: m.winterYeti, wind: -4.2, turn: 8, title: 'SHATTER GLACIERS', elem: 'ice', cosmetic: 'exp_frost_shatter', dmgText: 'FROST SHATTER!' },
      // Rapid-fire 1.92s Climax Montage (6 cuts = 11.52s -> cumulative 40.80s + final 1.20s = 42.00s? Wait: keep final cut 2.16s so EVERY cut is strictly inside 1.5s-3.2s!)
      { durSec: 2.16, choreo: 'crater', match: m.moltenCavern, wind: -3.2, turn: 9, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-490 MAGMA!' },
      { durSec: 2.16, choreo: 'trebuchet', match: m.sovereignCitadel, wind: 4.4, turn: 9, title: 'COMMAND 15 HEROES', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-535 CRIT!' },
      { durSec: 2.16, choreo: 'elements', match: m.frostGlacier, wind: -5.2, turn: 10, title: '', elem: 'lightning', cosmetic: 'exp_cyber_nova', dmgText: '-470 ARC!' },
      { durSec: 2.16, choreo: 'clash2v2', match: m.emerald2v2, wind: 3.9, turn: 10, title: '', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: '-465 VOLLEY!' },
      { durSec: 2.16, choreo: 'boss_barrage', match: m.bossRaid, wind: -4.5, turn: 11, title: '', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-690 COLOSSUS!' },
      { durSec: 1.92, choreo: 'finisher', match: m.skyreach, wind: 4.0, turn: 12, title: 'CLAIM THE CROWN', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: 'VICTORY!' },
    ];

    // 3. Steam Gameplay Trailer (48.0s = 19 pure PC gameplay cuts @ 1.92s - 2.88s = 45.0s + 3.0s Vector SVG Title Slam!)
    const steamCuts = [
      { durSec: 1.92, choreo: 'cold_open', match: m.skyreach, wind: 3.8, turn: 5, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-480 CRIT!' },
      { durSec: 2.88, choreo: 'wind_skill', match: m.twinCitadels, wind: -6.4, turn: 4, title: '' },
      { durSec: 2.40, choreo: 'crater', match: m.moltenCavern, wind: 2.8, turn: 6, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: 'CRATER BREACH!' },
      { durSec: 2.40, choreo: 'elements', match: m.frostGlacier, wind: -4.6, turn: 7, title: '', elem: 'lightning', cosmetic: 'exp_cyber_nova', dmgText: 'SHOCK + FROST!' },
      { durSec: 2.40, choreo: 'trebuchet', match: m.sovereignCitadel, wind: -3.9, turn: 6, title: '', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-520 BREACH!' },
      { durSec: 2.40, choreo: 'winter', match: m.winterYeti, wind: -3.8, turn: 6, title: '', elem: 'ice', cosmetic: 'exp_frost_shatter', dmgText: '-415 FROST!' },
      { durSec: 2.88, choreo: 'boss_awaken', match: m.bossRaid, wind: 4.8, turn: 8, title: '' },
      { durSec: 2.40, choreo: 'boss_barrage', match: m.bossRaid, wind: 4.8, turn: 9, title: '', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: 'ARMOR SHATTER!' },
      { durSec: 2.40, choreo: 'clash2v2', match: m.emerald2v2, wind: -3.4, turn: 8, title: '', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: '-440 COMBO!' },
      { durSec: 2.40, choreo: 'caldera', match: m.obsidianCaldera, wind: 5.1, turn: 7, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-510 WYRM HIT!' },
      { durSec: 2.88, choreo: 'wind_skill', match: m.sovereignCitadel, wind: 5.8, turn: 7, title: '' },
      { durSec: 2.40, choreo: 'elements', match: m.winterYeti, wind: -4.4, turn: 8, title: '', elem: 'ice', cosmetic: 'exp_frost_shatter', dmgText: 'FROST SHATTER!' },
      { durSec: 2.40, choreo: 'crater', match: m.obsidianCaldera, wind: -3.6, turn: 9, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: 'CALDERA BREACH!' },
      // Rapid-fire 2.16s / 1.92s Climax Montage (6 cuts = 12.84s -> exact 45.00s gameplay + 3.00s Title Slam = 48.00s!)
      { durSec: 2.16, choreo: 'trebuchet', match: m.twinCitadels, wind: 4.4, turn: 9, title: '', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-535 CRIT!' },
      { durSec: 2.16, choreo: 'elements', match: m.frostGlacier, wind: -5.2, turn: 10, title: '', elem: 'lightning', cosmetic: 'exp_cyber_nova', dmgText: '-470 ARC!' },
      { durSec: 2.16, choreo: 'clash2v2', match: m.emerald2v2, wind: 3.9, turn: 10, title: '', elem: 'fire', cosmetic: 'exp_valkyrie_smite', dmgText: '-465 VOLLEY!' },
      { durSec: 2.16, choreo: 'crater', match: m.moltenCavern, wind: -4.1, turn: 10, title: '', elem: 'fire', cosmetic: 'exp_dragon_supernova', dmgText: '-505 MAGMA!' },
      { durSec: 2.16, choreo: 'boss_barrage', match: m.bossRaid, wind: -4.5, turn: 11, title: '', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: '-690 COLOSSUS!' },
      { durSec: 2.04, choreo: 'finisher', match: m.skyreach, wind: 4.0, turn: 12, title: '', elem: 'fire', cosmetic: 'exp_supernova_gold', dmgText: 'VICTORY!' },
    ];

    const jobs = [
      { name: 'apple-app-preview-iphone-69', width: 1920, height: 886, totalSec: 24.0, style: 'apple', segments: appleCuts, endCardSub: null },
      { name: 'apple-app-preview-ipad-13', width: 1600, height: 1200, totalSec: 24.0, style: 'apple', segments: appleCuts, endCardSub: null },
      { name: 'google-play-promo-1080p60', width: 1920, height: 1080, totalSec: 45.0, style: 'google', segments: googleCuts, endCardSub: 'PLAY ON GOOGLE PLAY' },
      { name: 'steam-gameplay-trailer-1080p60', width: 1920, height: 1080, totalSec: 48.0, style: 'steam', segments: steamCuts, endCardSub: 'WISHLIST ON STEAM' },
    ];

    for (const job of jobs) {
      if (onlyArg && job.name !== onlyArg) continue;
      await recordTrailer({ ...job, page, overlayAssets });
    }

    await ctx.close();
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
