#!/usr/bin/env node
/**
 * PHASE 4.1: Story-Driven, 100% Real-Physics Smooth Ballistic 60fps Trailer Engine
 *
 * Designed around a clear narrative arc ("The Road to the Sovereign Crown") with
 * ZERO fake mid-flight teleport explosions, ZERO 1-frame camera snaps, and ZERO cut-flash flickering:
 *   1. Exact Deterministic Ballistic Solver (`dbg.solveTrailerShot`): computes the true `(angleDeg, power)`
 *      that physically clears terrain obstacles and lands a real collision on the target.
 *   2. Full Continuous Shot Lifecycle in Every Chapter (5.0s - 7.4s per chapter):
 *      Smooth Aim Sweep -> Muzzle Blast -> Continuous C2-Continuous Steadicam Projectile Flight ->
 *      True 60Hz Engine Collision, Crater Carve & Recoil Aftermath!
 *   3. Multi-Projectile Centroid Tracking: smoothly tracks Cluster Bomb apex splits & Scatter Cannon volleys
 *      with 0.0px jump at split frames.
 *   4. Flicker-Free Editorial Presentation: zero white/orange strobe cut-flashes, gentle cosine-eased
 *      story chapter titles (Cinzel 900), and smooth cross-dissolve into the Vector SVG Royal End-Card.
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
  sunRayAlpha: 0.11,
  warmRimAlpha: 0.13,
  rimXRatio: 0.52,
  rimYRatio: 0.44,
  bloomAlpha: 0.09,
  vignetteAlpha: 0.32,
  cssFilter: 'contrast(1.05) saturate(1.07)',
};

async function injectStoryOverlay(page, { wordmarkUri, bgValleyUri, heroEmberUri, rivalIvoryUri }) {
  await page.evaluate(({ wordmark, bgValley, heroEmber, rivalIvory }) => {
    let ov = document.getElementById('__aaa_story_ov__');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = '__aaa_story_ov__';
    ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;';
    ov.innerHTML = `
      <!-- Subtle top directional tonal scrim ONLY when story chapter headline is shown (ZERO pill boxes, ZERO cut flashes!) -->
      <div id="__aaa_scrim__" style="position:absolute;left:0;right:0;top:0;height:23%;background:linear-gradient(180deg,rgba(4,10,22,0.74) 0%,rgba(4,10,22,0.32) 60%,rgba(4,10,22,0) 100%);opacity:0;"></div>
      <div id="__aaa_chapter_wrap__" style="position:absolute;left:50%;top:4.8%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;opacity:0;">
        <div id="__aaa_kicker__" style="font-family:'Cinzel',Georgia,serif;font-weight:700;font-size:14px;letter-spacing:0.22em;color:#FFD97D;text-transform:uppercase;text-shadow:0 2px 8px rgba(2,6,14,0.95);"></div>
        <div id="__aaa_title__" style="font-family:'Cinzel',Georgia,serif;font-weight:900;font-size:40px;letter-spacing:0.055em;color:#FFF9E4;text-transform:uppercase;white-space:nowrap;text-shadow:0 4px 0 #040914,0 12px 28px rgba(2,6,14,0.96);"></div>
      </div>
      <!-- Smooth Multi-Layer Vector SVG End-Card Resolution (fades in smoothly over 16 frames — ZERO flash strobe!) -->
      <div id="__aaa_endcard__" style="position:absolute;inset:0;display:none;opacity:0;overflow:hidden;background:#050C1A;">
        <img id="__aaa_end_bg__" src="${bgValley}" style="position:absolute;inset:-5%;width:110%;height:110%;object-fit:cover;filter:brightness(0.60) contrast(1.08);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,rgba(7,17,34,0.22) 0%,rgba(4,10,22,0.90) 100%);"></div>
        <canvas id="__aaa_end_fx__" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
        <img id="__aaa_end_h1__" src="${heroEmber}" style="position:absolute;left:4%;bottom:2%;height:61%;width:auto;filter:drop-shadow(0 18px 32px rgba(2,6,14,0.92));" />
        <img id="__aaa_end_h2__" src="${rivalIvory}" style="position:absolute;right:4%;bottom:2%;height:59%;width:auto;filter:drop-shadow(0 18px 32px rgba(2,6,14,0.92));" />
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;">
          <img id="__aaa_end_logo__" src="${wordmark}" style="width:min(720px,50vw);height:auto;" />
          <div id="__aaa_end_sub__" style="font-family:'Cinzel',Georgia,serif;font-weight:900;font-size:30px;letter-spacing:0.16em;color:#FFF7D6;text-transform:uppercase;text-shadow:0 4px 0 #040914,0 12px 26px rgba(0,0,0,0.95);"></div>
        </div>
      </div>
    `;
    document.body.appendChild(ov);

    window.__AAA_STORY_OV__ = {
      updateChapter(kicker, title, fLocal, segFrames, hudVisible) {
        const endEl = document.getElementById('__aaa_endcard__');
        if (endEl) {
          endEl.style.display = 'none';
          endEl.style.opacity = '0';
        }
        const wrap = document.getElementById('__aaa_chapter_wrap__');
        const scrim = document.getElementById('__aaa_scrim__');
        if (!title || fLocal < 6 || fLocal > segFrames - 12) {
          wrap.style.opacity = '0';
          scrim.style.opacity = '0';
          return;
        }
        // Position cleanly below the top-center YOUR TURN HUD bar when HUD is visible (Apple), or upper sky when hidden (Google)
        wrap.style.top = hudVisible ? '8.4%' : '4.8%';
        const kEl = document.getElementById('__aaa_kicker__');
        kEl.textContent = hudVisible ? '' : (kicker || '');
        kEl.style.display = hudVisible || !kicker ? 'none' : 'block';
        const tEl = document.getElementById('__aaa_title__');
        tEl.style.fontSize = hudVisible ? '36px' : '42px';
        tEl.textContent = title;
        // Smooth cosine fade-in (20 frames = 0.33s) and smooth cosine fade-out (22 frames = 0.37s) — zero jarring pop!
        const inP = Math.min(1, (fLocal - 6) / 20);
        const outP = Math.min(1, (segFrames - 12 - fLocal) / 22);
        const smoothIn = 0.5 - 0.5 * Math.cos(Math.PI * inP);
        const smoothOut = 0.5 - 0.5 * Math.cos(Math.PI * outP);
        const alpha = Math.min(smoothIn, smoothOut);
        const liftPx = (1 - smoothIn) * 8;
        wrap.style.opacity = alpha.toFixed(3);
        wrap.style.transform = `translateX(-50%) translateY(${liftPx.toFixed(2)}px)`;
        scrim.style.opacity = (alpha * 0.86).toFixed(3);
      },

      renderEndCard(subText, kFrame, totalEndFrames) {
        document.getElementById('__aaa_chapter_wrap__').style.opacity = '0';
        document.getElementById('__aaa_scrim__').style.opacity = '0';

        const endEl = document.getElementById('__aaa_endcard__');
        endEl.style.display = 'block';
        // Smooth 16-frame cross-dissolve over live victory gameplay (zero white flash!)
        const fadeAlpha = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (kFrame + 1) / 16));
        endEl.style.opacity = fadeAlpha.toFixed(3);
        document.getElementById('__aaa_end_sub__').textContent = subText;

        const tSec = kFrame / 60;
        const p = kFrame / Math.max(1, totalEndFrames - 1);
        const easeOut = 1 - Math.pow(1 - Math.min(1, kFrame / 28), 3);

        document.getElementById('__aaa_end_bg__').style.transform = `scale(${(1.0 + p * 0.05).toFixed(4)})`;
        document.getElementById('__aaa_end_h1__').style.transform = `translateX(${((1 - easeOut) * -48 - tSec * 4).toFixed(2)}px)`;
        document.getElementById('__aaa_end_h2__').style.transform = `translateX(${((1 - easeOut) * 48 + tSec * 4).toFixed(2)}px)`;
        document.getElementById('__aaa_end_logo__').style.transform = `scale(${(0.94 + 0.06 * easeOut + tSec * 0.01).toFixed(4)})`;

        const c = document.getElementById('__aaa_end_fx__');
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        for (let i = 0; i < 48; i++) {
          const seed = i * 137.5;
          const px = ((seed * 23.1 + tSec * (36 + (i % 7) * 12) * (i % 2 === 0 ? 1 : -0.7)) % w + w) % w;
          const py = h - (((tSec * (110 + (i % 9) * 26) + seed * 13) % (h + 60)) - 30);
          const r = 2.2 + (i % 5) * 1.3;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 240, 178, 0.78)' : 'rgba(255, 134, 48, 0.72)';
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  }, { wordmark: wordmarkUri, bgValley: bgValleyUri, heroEmber: heroEmberUri, rivalIvory: rivalIvoryUri });
}

function buildStoryMatches() {
  const mkKing = (id, name, team, isAI, weaponId, hp, skin, wskin, trail, exp, pet) => ({
    id,
    name,
    team,
    isAI,
    ...(isAI ? { aiDifficulty: 'hard', aiArchetype: 'tactician' } : {}),
    weaponId,
    hp,
    cosmetics: {
      characterSkinId: skin,
      weaponSkinId: wskin,
      trailId: trail,
      explosionId: exp,
      ...(pet ? { companionId: pet } : {}),
    },
  });

  return {
    // Act I: Opening Royal Duel across Skyreach Floating Islands
    act1Skyreach: {
      seed: 10421,
      mapId: 'floating_islands',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'mortar', 1800, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ai_1', 'King Boreas', 'bravo', true, 'mortar', 1800, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter', 'pet_arcane_owl'),
      ],
    },
    // Act II: Crosswind Mastery across Twin Citadels River Valley
    act2TwinCitadels: {
      seed: 31107,
      mapId: 'twin_towers',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'longbow', 1800, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ai_1', 'Lord Garrick', 'bravo', false, 'longbow', 1800, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
      ],
    },
    // Act III: Greek Fire Cluster-Bomb Apex Split & Oil+Fire in Molten Cavern
    act3MoltenCavern: {
      seed: 55109,
      mapId: 'destructible_cavern',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'cluster_bomb', 1800, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_dragonfire_comet', 'exp_dragon_supernova', 'pet_baby_dragon'),
        mkKing('ai_1', 'Dread Forger', 'bravo', true, 'blunderbuss', 1800, 'hero_siege_engineer', 'wskin_molten_core', 'trail_torch_embers', 'exp_standard'),
      ],
    },
    // Act IV: High-Angle Arcane Storm over Frostpeak Glacier Summit
    act4FrostGlacier: {
      seed: 44192,
      mapId: 'frostpeak_glacier',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Archmage Vaelen', 'alpha', false, 'tesla_coil', 1800, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova', 'pet_arcane_owl'),
        mkKing('ai_1', 'Frost Sovereign', 'bravo', true, 'freeze_ray', 1800, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
      ],
    },
    // Act V: Story Campaign Monster Hunt vs Colossal Glacier Yeti
    act5WinterYeti: {
      seed: 99317,
      mapId: 'north_pole_citadel',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'King Nicholas', 'alpha', false, 'scatter_cannon', 1800, 'hero_santa_sovereign', 'wskin_candy_cane_royal', 'trail_christmas_sleigh', 'exp_christmas_starburst', 'pet_reindeer_stag'),
        { id: 'ai_1', name: 'Glacier Yeti', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'freeze_ray', hp: 1800, monsterId: 'frost_yeti', monsterScale: 1.32 },
      ],
    },
    // Act VI: 2v2 Alliance Siege across Emerald Valley
    act6Emerald2v2: {
      seed: 88214,
      mapId: 'emerald_valley',
      mode: 'skirmish_2v2',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Astrid Ironvow', 'alpha', false, 'longbow', 1800, 'hero_shieldmaiden', 'wskin_glacial_prism', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_baby_dragon'),
        mkKing('ally_1', 'Sir Aldric', 'alpha', true, 'mortar', 1800, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_war_falcon'),
        mkKing('ai_1', 'King Boreas', 'bravo', true, 'freeze_ray', 1800, 'skin_frost_knight', 'wskin_glacial_prism', 'trail_frost_petals', 'exp_frost_shatter'),
        mkKing('ai_2', 'Archmage Vaelen', 'bravo', true, 'tesla_coil', 1800, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova'),
      ],
    },
    // Act VII: Co-Op Raid vs Enraged Phase-2 Ironclad Dreadnought Boss
    act7BossRaid: {
      seed: 66041,
      mapId: 'multi_tier_fortress',
      mode: 'boss_raid',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'bunker_buster', 2200, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_solar_flare', 'exp_supernova_gold', 'pet_baby_dragon'),
        mkKing('ally_raid', 'Valkyrie Freya', 'alpha', true, 'flintlock_musket', 2000, 'hero_valkyrie_captain', 'wskin_gilded_royal', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_war_falcon'),
      ],
    },
    // Act VIII-B: Story Boss Hunt vs Colossal Ember Wyrm in Obsidian Caldera
    actCalderaWyrm: {
      seed: 77412,
      mapId: 'obsidian_crater',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Valkyrie Freya', 'alpha', false, 'bunker_buster', 1800, 'hero_valkyrie_captain', 'wskin_gilded_royal', 'trail_valkyrie_feathers', 'exp_valkyrie_smite', 'pet_war_falcon'),
        { id: 'ai_1', name: 'Ember Wyrm', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'cluster_bomb', hp: 1800, monsterId: 'ember_wyrm', monsterScale: 1.3 },
      ],
    },
    // Act VIII: Sovereign Citadel Finale — Empowered Grand Trebuchet Siege Climax!
    act8CitadelFinale: {
      seed: 20488,
      mapId: 'sovereign_citadel',
      mode: 'skirmish_1v1',
      enableTurnTimer: true,
      units: [
        mkKing('player_1', 'Sir Aldric', 'alpha', false, 'gravity_mortar', 1800, 'skin_royal_knight', 'wskin_gilded_royal', 'trail_dragonfire_comet', 'exp_supernova_gold', 'pet_baby_dragon'),
        mkKing('ai_1', 'Archmage Vaelen', 'bravo', true, 'tesla_coil', 960, 'hero_court_magician', 'wskin_arcane_amethyst', 'trail_plasma_arc', 'exp_cyber_nova', 'pet_arcane_owl'),
      ],
    },
  };
}

/**
 * Prepares a story chapter and uses the engine's deterministic ballistic solver to compute
 * the exact bullseye shot(s) so every projectile physically flies from muzzle to true collision!
 */
async function prepStoryChapter(page, ch, overlayAssets, hideHud) {
  await page.evaluate((opts) => {
    window.__FORTRESS_APP__.launchMatch(opts, true);
  }, ch.match);
  await page.waitForFunction(() => {
    const dbg = window.__FORTRESS_DEBUG__;
    return Boolean(dbg && dbg.getMetrics().framesRendered >= 6);
  }, { timeout: 15000 });
  await page.waitForTimeout(180);
  await injectStoryOverlay(page, overlayAssets);

  return page.evaluate(({ cfg, grade, hideH }) => {
    const dbg = window.__FORTRESS_DEBUG__;
    dbg.setManualStepMode(true);
    dbg.setCaptureGrade(grade);
    dbg.setHideHud(Boolean(hideH));
    dbg.setSuppressAimGuide(false);
    dbg.setBattleTelemetry({
      turnNumber: cfg.turn ?? 4,
      turnTimerSec: 14,
      wind: cfg.wind ?? 3.6,
      phase: 'aiming',
      activeUnitId: 'player_1',
    });

    // Settle units onto terrain cleanly
    for (let i = 0; i < 14; i++) dbg.stepFrame();

    if (cfg.isBossRaid) {
      dbg.forceBossPhase2();
      // Step past the initial phase-2 flash so boss aura & telegraph glow cleanly
      for (let i = 0; i < 64; i++) dbg.stepFrame();
      dbg.setBattleTelemetry({ phase: 'aiming', activeUnitId: 'player_1', wind: cfg.wind ?? 4.2 });
    }

    if (cfg.isFinale) {
      // Keep rival alive through impact so BattleRenderer's full-screen white kill-cam flash never flickers mid-shot!
      dbg.setUnitState('player_1', { rage: 100, ultimateArmed: false });
      dbg.setUnitState('ai_1', { hp: 520, maxHp: 1200 });
    } else {
      dbg.setUnitState('player_1', { rage: 82, ultimateArmed: false });
    }

    const st = dbg.getState();
    const shooter = st.units.find((u) => u.id === 'player_1') || st.units[0];
    const target =
      st.units.find((u) => u.isBoss && u.alive) ||
      st.units.find((u) => u.team === 'bravo' && u.alive) ||
      st.units[1];

    const sol1 = dbg.solveTrailerShot(shooter.id, target.id, Boolean(cfg.preferHighAngle));
    let sol2 = null;
    if (cfg.counterTurn && target && !target.isBoss) {
      sol2 = dbg.solveTrailerShot(target.id, shooter.id, false);
    }

    // Initialize shooter starting aim 10 deg below solved angle for smooth anticipation sweep
    const initAngle = Math.max(15, (sol1?.angleDeg ?? 44) - 10);
    dbg.setUnitState(shooter.id, { facing: sol1?.facing ?? 1, aimAngleDeg: initAngle });

    // Snap Steadicam cleanly on Frame 0 onto the shooter + forward trajectory space (zero whip-pan!)
    const dir = sol1?.facing ?? 1;
    const startCamX = shooter.x + dir * 135;
    const startCamY = shooter.y - 54;
    dbg.setSmoothCinematicTarget(startCamX, startCamY, cfg.aimZoom ?? 1.46, 6.2, true);
    dbg.stepFrame();
    dbg.clearEventLog();

    return {
      shooterId: shooter.id,
      targetId: target.id,
      shooterX: shooter.x,
      shooterY: shooter.y,
      targetX: target.x,
      targetY: target.y,
      isBoss: Boolean(target.isBoss),
      sol1,
      sol2,
    };
  }, {
    cfg: ch,
    grade: TRAILER_GRADE,
    hideH: hideHud,
  });
}

async function recordTrailer({ name, width, height, totalSec, style, chapters, endCardSub, page, overlayAssets }) {
  console.log(`\n=== Recording Smooth Story-Driven 60fps Trailer: ${name} (${width}x${height}, ${totalSec}s) ===`);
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
  const endFrames = endCardSub ? Math.round(3.6 * 60) : 0;
  const gameplayTargetFrames = targetFrames - endFrames;

  const pushEvent = (type, detail = {}, frameOverride = null) => {
    const fr = frameOverride !== null ? frameOverride : globalFrame;
    timelineEvents.push({
      frame: fr,
      timeSec: Math.round((fr / 60) * 10000) / 10000,
      type,
      detail,
    });
  };

  // Steam & Apple show authentic live gameplay HUD; Google Play showcases clean cinematic widescreen + chapter titles
  const hideHud = style === 'google';

  for (let cIdx = 0; cIdx < chapters.length && globalFrame < gameplayTargetFrames; cIdx++) {
    const ch = chapters[cIdx];
    const isLast = cIdx === chapters.length - 1;
    const segFrames = isLast
      ? gameplayTargetFrames - globalFrame
      : Math.min(Math.round(ch.durSec * 60), gameplayTargetFrames - globalFrame);

    const plan = await prepStoryChapter(page, ch, overlayAssets, hideHud);
    console.log(
      `  [Ch ${cIdx + 1}/${chapters.length}] ${ch.title || ch.id}: solved (${plan.sol1?.angleDeg}°, ${plan.sol1?.power} pwr, ~${plan.sol1?.flightTicks}f flight, miss=${plan.sol1?.missDistance}px)`,
    );
    pushEvent('CUT_DOWNBEAT', { chapter: ch.id, cutIndex: cIdx });

    // Initialize chapter camera tracking memory inside browser context
    await page.evaluate(({ planData, cfg }) => {
      window.__CH_TRACK__ = {
        plan: planData,
        cfg,
        shot1Fired: false,
        shot1Impacted: false,
        impactFrame: -1,
        shot2Started: false,
        shot2Fired: false,
        shot2Impacted: false,
        lastProjX: planData.shooterX,
        lastProjY: planData.shooterY - 40,
      };
    }, { planData: plan, cfg: ch });

    for (let f = 0; f < segFrames && globalFrame < gameplayTargetFrames; f++) {
      const engineEvs = await page.evaluate(({ fLocal, segTotal, showTitles, hudVis }) => {
        const dbg = window.__FORTRESS_DEBUG__;
        const ov = window.__AAA_STORY_OV__;
        const tr = window.__CH_TRACK__;
        const { plan: pl, cfg } = tr;
        const sol = pl.sol1 || { facing: 1, angleDeg: 45, power: 75, impactX: pl.targetX, impactY: pl.targetY };
        const fireFrame = cfg.fireFrame ?? 48;

        ov.updateChapter(
          showTitles ? (cfg.kicker || '') : '',
          showTitles ? (cfg.title || '') : '',
          fLocal,
          segTotal,
          hudVis,
        );

        const stBefore = dbg.getState();
        const shooterNow = stBefore.units.find((u) => u.id === pl.shooterId) || stBefore.units[0];
        const targetNow = stBefore.units.find((u) => u.id === pl.targetId) || stBefore.units[1];

        // -------------------------------------------------------------------
        // PHASE 1: Smooth Aiming & Wind Trajectory Anticipation (0 .. fireFrame - 1)
        // -------------------------------------------------------------------
        if (fLocal < fireFrame) {
          const pAim = fLocal / Math.max(1, fireFrame);
          const smoothAim = 0.5 - 0.5 * Math.cos(Math.PI * pAim); // C1-smooth start and stop
          const startAng = Math.max(15, sol.angleDeg - 10);
          const startPow = Math.max(22, sol.power - 20);
          const curAng = startAng + (sol.angleDeg - startAng) * smoothAim;
          const curPow = startPow + (sol.power - startPow) * smoothAim;

          dbg.setUnitState(pl.shooterId, { aimAngleDeg: curAng, facing: sol.facing });
          dbg.setChargeState(true, curPow);
          dbg.setAimPreview({
            active: true,
            cancelled: false,
            angleDeg: curAng,
            power: curPow,
            pointerWorldX: shooterNow.x + sol.facing * (120 + smoothAim * 42),
            pointerWorldY: shooterNow.y - (62 + smoothAim * 24),
          });

          // Smoothly widen & look ahead along launch direction in anticipation of firing
          const lookX = shooterNow.x + sol.facing * (135 + smoothAim * 65);
          const lookY = shooterNow.y - (54 + smoothAim * 16);
          const zoom = (cfg.aimZoom ?? 1.46) - smoothAim * 0.10;
          dbg.setSmoothCinematicTarget(lookX, lookY, zoom, 6.0, false);
        }
        // -------------------------------------------------------------------
        // PHASE 2: Real Physics Muzzle Launch! (fLocal === fireFrame)
        // -------------------------------------------------------------------
        else if (fLocal === fireFrame && !tr.shot1Fired) {
          tr.shot1Fired = true;
          dbg.setAimPreview(null);
          dbg.setChargeState(false, 0);
          dbg.executeCommand({
            type: 'FIRE',
            unitId: pl.shooterId,
            angleDeg: sol.angleDeg,
            power: sol.power,
          });
        }

        // Update Steadicam target BEFORE stepFrame() so the rendered frame reflects the exact current tick with zero 1-frame lag!
        if (tr.shot1Fired && !tr.shot2Started) {
          const preProjs = dbg.getState().projectiles.filter((p) => p.active);
          if (preProjs.length > 0) {
            let sx = 0, sy = 0, svx = 0, svy = 0;
            for (const p of preProjs) {
              sx += p.x;
              sy += p.y;
              svx += p.vx;
              svy += p.vy;
            }
            const n = preProjs.length;
            const cx = sx / n;
            const cy = sy / n;
            const cvx = svx / n;
            const cvy = svy / n;
            tr.lastProjX = cx;
            tr.lastProjY = cy;

            const leadX = cx + cvx * 0.24;
            const leadY = Math.max(150, Math.min(pl.targetY + 16, cy + cvy * 0.10));
            const flightZoom = preProjs.length > 1 ? 1.22 : (cfg.flightZoom ?? 1.25);
            dbg.setSmoothCinematicTarget(leadX, leadY, flightZoom, 9.2, false);
          } else if (fLocal > fireFrame) {
            if (!tr.shot1Impacted) {
              tr.shot1Impacted = true;
              tr.impactFrame = fLocal;
            }
            const sinceHit = fLocal - tr.impactFrame;
            if (cfg.counterTurn && pl.sol2 && sinceHit >= 34) {
              tr.shot2Started = true;
              tr.shot2StartFrame = fLocal;
              dbg.setBattleTelemetry({
                phase: 'aiming',
                activeUnitId: pl.targetId,
                turnNumber: (cfg.turn ?? 4) + 1,
                turnTimerSec: 14,
              });
            } else {
              // Continuous unclamped inward cinema dolly pan & zoom push (starts inside [halfW..WORLD_WIDTH-halfW] so cX NEVER clamps!)
              const dolly = sinceHit / 85;
              const tNow = stBefore.units.find((u) => u.id === pl.targetId) || targetNow;
              const rawBaseX = tr.lastProjX * 0.30 + (tNow ? tNow.x : pl.targetX) * 0.70;
              const unclampedBaseX = Math.max(560, Math.min(1040, rawBaseX));
              const focusX = unclampedBaseX - sol.facing * (sinceHit * 0.92);
              const focusY = (tNow ? tNow.y : pl.targetY) - (pl.isBoss ? 52 : 36) - sinceHit * 0.32;
              const hitZoom = (pl.isBoss ? 1.36 : 1.42) + dolly * 0.30;
              dbg.setSmoothCinematicTarget(focusX, focusY, hitZoom, 5.6, false);
            }
          }
        }

        // -------------------------------------------------------------------
        // OPTIONAL TURN 2: Rival Counter-Fire Back Across the Valley!
        // -------------------------------------------------------------------
        if (tr.shot2Started && pl.sol2) {
          const f2 = fLocal - tr.shot2StartFrame;
          const fire2At = 32;
          const s2 = pl.sol2;
          const counterUnit = stBefore.units.find((u) => u.id === pl.targetId) || targetNow;
          if (f2 < fire2At) {
            const p2 = f2 / fire2At;
            const sm2 = 0.5 - 0.5 * Math.cos(Math.PI * p2);
            const ang2 = (s2.angleDeg - 8) + 8 * sm2;
            const pow2 = (s2.power - 16) + 16 * sm2;
            dbg.setUnitState(pl.targetId, { aimAngleDeg: ang2, facing: s2.facing });
            dbg.setChargeState(true, pow2);
            dbg.setAimPreview({
              active: true,
              cancelled: false,
              angleDeg: ang2,
              power: pow2,
              pointerWorldX: counterUnit.x + s2.facing * 135,
              pointerWorldY: counterUnit.y - 72,
            });
            dbg.setSmoothCinematicTarget(
              counterUnit.x + s2.facing * (185 + sm2 * 165),
              counterUnit.y - (46 + sm2 * 34),
              1.52 + sm2 * 0.18,
              6.5,
              false,
            );
          } else if (f2 === fire2At && !tr.shot2Fired) {
            tr.shot2Fired = true;
            dbg.setAimPreview(null);
            dbg.setChargeState(false, 0);
            dbg.executeCommand({
              type: 'FIRE',
              unitId: pl.targetId,
              angleDeg: s2.angleDeg,
              power: s2.power,
            });
          } else if (tr.shot2Fired) {
            const projs2 = dbg.getState().projectiles.filter((p) => p.active);
            if (projs2.length > 0) {
              const p = projs2[0];
              tr.lastProjX = p.x;
              tr.lastProjY = p.y;
              dbg.setSmoothCinematicTarget(p.x + p.vx * 0.24, Math.max(150, p.y + p.vy * 0.10), 1.25, 9.2, false);
            } else {
              const since2 = Math.max(0, f2 - fire2At - (s2.flightTicks || 60));
              const heroNow = stBefore.units.find((u) => u.id === pl.shooterId) || shooterNow;
              const base2X = tr.lastProjX * 0.35 + heroNow.x * 0.65;
              dbg.setSmoothCinematicTarget(
                base2X - s2.facing * (36 - since2 * 0.65),
                heroNow.y - 40 - since2 * 0.20,
                1.44 + (since2 / 90) * 0.24,
                5.4,
                false,
              );
            }
          }
        }

        // Advance EXACTLY 1 deterministic 60Hz physics tick + render canvas LAST!
        dbg.stepFrame();

        // Drain real engine events emitted on this exact 60Hz tick for frame-accurate audio foley!
        const rawLogs = dbg.getEventLog();
        dbg.clearEventLog();
        return rawLogs;
      }, {
        fLocal: f,
        segTotal: segFrames,
        showTitles: style !== 'steam', // Steam stays 100% pure zero-text PC gameplay until closing title card
        hudVis: !hideHud,
      });

      for (const ev of engineEvs) {
        pushEvent(ev.type, ev.detail || {});
      }

      const jpg = await page.screenshot({ type: 'jpeg', quality: 93 });
      await writeFrame(ff.proc, jpg);
      globalFrame += 1;
      if (globalFrame % 300 === 0) {
        process.stdout.write(`  [${name}] ${globalFrame}/${targetFrames} frames (${(globalFrame / 60).toFixed(1)}s)\n`);
      }
    }
  }

  // Smooth 60fps Multi-Layer Vector SVG End-Card Resolution (Google Play & Steam)
  if (endCardSub && globalFrame < targetFrames) {
    pushEvent('END_SLAM', { segment: 'vector_svg_endcard' });
    const rem = targetFrames - globalFrame;
    for (let k = 0; k < rem; k++) {
      await page.evaluate(({ sub, kIdx, totalK }) => {
        window.__AAA_STORY_OV__.renderEndCard(sub, kIdx, totalK);
      }, { sub: endCardSub, kIdx: k, totalK: rem });
      const jpg = await page.screenshot({ type: 'jpeg', quality: 93 });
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
  console.log(`✓ Completed Smooth Story-Driven 60fps Master: ${finalMp4}`);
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

    const m = buildStoryMatches();

    // 1. Apple App Previews (25.0s = 5 Complete 5.0s Story Chapters — 100% Real Physics & Captured Gameplay)
    const appleStory = [
      { id: 'act1_duel', durSec: 4.9, fireFrame: 26, match: m.act1Skyreach, wind: 3.6, turn: 3, kicker: 'CHAPTER I', title: 'AIM & READ THE WIND' },
      { id: 'act2_cavern', durSec: 5.0, fireFrame: 42, match: m.act3MoltenCavern, wind: 2.4, turn: 5, preferHighAngle: true, kicker: 'CHAPTER II', title: 'CARVE EVERY BATTLEFIELD' },
      { id: 'act3_glacier', durSec: 5.0, fireFrame: 42, match: m.act4FrostGlacier, wind: -4.2, turn: 6, preferHighAngle: true, kicker: 'CHAPTER III', title: 'ARC OVER GLACIER PEAKS' },
      { id: 'act4_boss', durSec: 5.0, fireFrame: 40, match: m.act7BossRaid, wind: 3.8, turn: 8, isBossRaid: true, kicker: 'CHAPTER IV', title: 'BREACH IRONCLAD BOSSES' },
      { id: 'act5_crown', durSec: 5.1, fireFrame: 42, match: m.act8CitadelFinale, wind: -3.2, turn: 10, isFinale: true, preferHighAngle: true, kicker: 'FINALE', title: 'CLAIM THE CROWN' },
    ];

    // 2. Google Play / YouTube Promo (45.0s = 8 Escalating Story Chapters 41.4s + 3.6s Royal End-Card)
    const googleStory = [
      { id: 'ch1_begin', durSec: 5.0, fireFrame: 26, match: m.act1Skyreach, wind: 3.6, turn: 2, kicker: 'ACT I • THE DUEL BEGINS', title: 'BLAST RIVAL CITADELS' },
      { id: 'ch2_wind', durSec: 5.0, fireFrame: 42, match: m.act2TwinCitadels, wind: -4.8, turn: 4, preferHighAngle: false, kicker: 'ACT II • TRUE BALLISTICS', title: 'CURVE EVERY CROSSWIND' },
      { id: 'ch3_earth', durSec: 5.2, fireFrame: 44, match: m.act3MoltenCavern, wind: 2.4, turn: 5, preferHighAngle: true, kicker: 'ACT III • DESTRUCTIBLE REALMS', title: 'SPLIT THE EARTH' },
      { id: 'ch4_arcane', durSec: 5.2, fireFrame: 44, match: m.act4FrostGlacier, wind: -4.2, turn: 6, preferHighAngle: true, kicker: 'ACT IV • ELEMENTAL ALCHEMY', title: 'ARC OVER GLACIER PEAKS' },
      { id: 'ch5_beasts', durSec: 5.2, fireFrame: 44, match: m.act5WinterYeti, wind: -3.4, turn: 7, kicker: 'ACT V • 20 STORY QUESTS', title: 'HUNT COLOSSAL BEASTS' },
      { id: 'ch6_2v2', durSec: 5.2, fireFrame: 44, match: m.act6Emerald2v2, wind: 3.5, turn: 8, kicker: 'ACT VI • TEAM ARTILLERY', title: 'CLASH IN 2V2 SIEGES' },
      { id: 'ch7_boss', durSec: 5.2, fireFrame: 42, match: m.act7BossRaid, wind: 3.8, turn: 9, isBossRaid: true, kicker: 'ACT VII • CO-OP BOSS RAIDS', title: 'TOPPLE IRONCLAD BOSSES' },
      { id: 'ch8_finale', durSec: 5.2, fireFrame: 42, match: m.act8CitadelFinale, wind: -3.2, turn: 11, isFinale: true, preferHighAngle: true, kicker: 'FINALE • SOVEREIGN CITADEL', title: 'CLAIM THE CROWN' },
    ];

    // 3. Steam Gameplay Trailer (48.0s = 9 Pure Authentic PC HUD Story Chapters 44.4s + 3.6s Title Card)
    const steamStory = [
      { id: 'pc1_skyreach', durSec: 4.9, fireFrame: 26, match: m.act1Skyreach, wind: 3.6, turn: 2 },
      { id: 'pc2_twin_wind', durSec: 4.9, fireFrame: 40, match: m.act2TwinCitadels, wind: -4.8, turn: 4, preferHighAngle: false },
      { id: 'pc3_cavern_split', durSec: 4.9, fireFrame: 40, match: m.act3MoltenCavern, wind: 2.4, turn: 5, preferHighAngle: true },
      { id: 'pc4_glacier_arc', durSec: 4.9, fireFrame: 40, match: m.act4FrostGlacier, wind: -4.2, turn: 6, preferHighAngle: true },
      { id: 'pc5_yeti_hunt', durSec: 4.9, fireFrame: 40, match: m.act5WinterYeti, wind: -3.4, turn: 7 },
      { id: 'pc6_caldera_wyrm', durSec: 4.9, fireFrame: 40, match: m.actCalderaWyrm, wind: 3.8, turn: 8 },
      { id: 'pc7_2v2_valley', durSec: 5.0, fireFrame: 40, match: m.act6Emerald2v2, wind: 3.5, turn: 9 },
      { id: 'pc8_boss_raid', durSec: 5.0, fireFrame: 40, match: m.act7BossRaid, wind: 3.8, turn: 10, isBossRaid: true },
      { id: 'pc9_citadel_ko', durSec: 5.0, fireFrame: 40, match: m.act8CitadelFinale, wind: -3.2, turn: 12, isFinale: true, preferHighAngle: true },
    ];

    const jobs = [
      { name: 'apple-app-preview-iphone-69', width: 1920, height: 886, totalSec: 25.0, style: 'apple', chapters: appleStory, endCardSub: null },
      { name: 'apple-app-preview-ipad-13', width: 1600, height: 1200, totalSec: 25.0, style: 'apple', chapters: appleStory, endCardSub: null },
      { name: 'google-play-promo-1080p60', width: 1920, height: 1080, totalSec: 45.0, style: 'google', chapters: googleStory, endCardSub: 'PLAY ON GOOGLE PLAY' },
      { name: 'steam-gameplay-trailer-1080p60', width: 1920, height: 1080, totalSec: 48.0, style: 'steam', chapters: steamStory, endCardSub: 'WISHLIST ON STEAM' },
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
