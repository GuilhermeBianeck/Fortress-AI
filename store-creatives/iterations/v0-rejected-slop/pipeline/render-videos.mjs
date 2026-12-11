#!/usr/bin/env node
/**
 * Fortress Battle — 60fps Live Engine Video Capture, Kinetic Motion Graphics & Audio Master Orchestrator
 * Produces all 4 broadcast-ready H.264 High Profile yuv420p 60fps MP4 trailers:
 *   1. store-creatives/videos/apple-app-preview-iphone-69.mp4 (1920x886, 25s, 60fps)
 *   2. store-creatives/videos/apple-app-preview-ipad-13.mp4   (1600x1200, 25s, 60fps)
 *   3. store-creatives/videos/google-play-promo-1080p60.mp4   (1920x1080, 45s, 60fps)
 *   4. store-creatives/videos/steam-gameplay-trailer-1080p60.mp4 (1920x1080, 50s, 60fps)
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const VIDEOS_DIR = resolve(ROOT, 'store-creatives/videos');
const PORT = 4191;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PYTHON = '/opt/homebrew/bin/python3.11';

mkdirSync(VIDEOS_DIR, { recursive: true });

function fileToDataUri(absPath, mime = 'image/png') {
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
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server timeout: ${url}`);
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
      '-vf', `scale=${width}:${height}:flags=lanczos:out_range=tv,format=yuv420p,fps=60`,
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

function writeFrameToFfmpeg(ffProc, buf) {
  return new Promise((res) => {
    if (!ffProc.stdin.write(buf)) {
      ffProc.stdin.once('drain', res);
    } else {
      res();
    }
  });
}

function closeFfmpeg(ffObj) {
  return new Promise((res, rej) => {
    ffObj.proc.on('close', (code) => {
      if (code === 0) res();
      else rej(new Error(`ffmpeg exited with code ${code}:\n${ffObj.getStderr().slice(-1200)}`));
    });
    ffObj.proc.stdin.end();
  });
}

const V2_GRADE = {
  enabled: true,
  warmRimAlpha: 0.22,
  rimXRatio: 0.54,
  rimYRatio: 0.34,
  vignetteAlpha: 0.25,
  bloomAlpha: 0.2,
  sunRayAlpha: 0.16,
  cssFilter: 'contrast(1.07) saturate(1.13) brightness(1.03)',
};

async function injectOverlayLayer(page, logoUri, endBgUri) {
  await page.evaluate(({ logo, endBg }) => {
    let ov = document.getElementById('__store_video_overlay__');
    if (ov) ov.remove();
    ov = document.createElement('div');
    ov.id = '__store_video_overlay__';
    ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden;';
    ov.innerHTML = `
      <canvas id="__svo_fx__" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
      <div id="__svo_callout__" style="position:absolute;left:50%;top:11%;transform:translateX(-50%) scale(0.92);opacity:0;padding:12px 34px;border-radius:999px;border:2.5px solid #FFE799;background:linear-gradient(180deg,rgba(26,51,94,0.94),rgba(8,19,40,0.96));box-shadow:0 6px 0 #6B3F08,0 16px 36px rgba(0,0,0,0.75);text-align:center;white-space:nowrap;">
        <div id="__svo_c_title__" style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:32px;letter-spacing:0.06em;color:#FFE799;text-shadow:0 3px 0 #4D2904;"></div>
        <div id="__svo_c_sub__" style="font-family:Inter,system-ui,sans-serif;font-weight:800;font-size:15px;letter-spacing:0.15em;color:#72E6FF;margin-top:2px;"></div>
      </div>
      <div id="__svo_kinetic__" style="position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 45%, rgba(26,51,94,0.82) 0%, rgba(8,19,40,0.92) 100%);">
        <div id="__svo_k_badge__" style="padding:7px 24px;border-radius:999px;border:2px solid #72E6FF;background:rgba(10,60,150,0.55);color:#72E6FF;font-family:Inter,sans-serif;font-weight:900;font-size:18px;letter-spacing:0.2em;margin-bottom:14px;"></div>
        <div id="__svo_k_title__" style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:74px;letter-spacing:0.06em;color:#FFE799;text-shadow:0 6px 0 #4D2904,0 18px 40px rgba(0,0,0,0.9);text-align:center;"></div>
        <div id="__svo_k_sub__" style="font-family:Inter,sans-serif;font-weight:800;font-size:26px;letter-spacing:0.16em;color:#F7FAFF;margin-top:10px;text-shadow:0 4px 12px #000;"></div>
      </div>
      <div id="__svo_endslate__" style="position:absolute;inset:0;display:none;overflow:hidden;">
        <img src="${endBg}" id="__svo_end_bg__" style="position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;filter:brightness(0.76) saturate(1.12);" />
        <canvas id="__svo_end_fx__" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;">
          <img src="${logo}" id="__svo_end_logo__" style="width:min(760px,56vw);height:auto;filter:drop-shadow(0 18px 36px rgba(0,0,0,0.9));" />
          <div id="__svo_end_tag__" style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:40px;letter-spacing:0.1em;color:#FFE799;text-shadow:0 4px 0 #4D2904,0 12px 26px rgba(0,0,0,0.92);"></div>
          <div id="__svo_end_cta__" style="padding:14px 44px;border-radius:16px;border:3px solid #82FFB0;background:linear-gradient(180deg,#22EB76 0%,#07B852 55%,#027834 100%);box-shadow:0 6px 0 #075024,0 0 34px rgba(34,235,118,0.65);font-family:Cinzel,Georgia,serif;font-weight:900;font-size:28px;letter-spacing:0.08em;color:#FFFDE8;text-shadow:0 2px 4px rgba(0,0,0,0.85);"></div>
        </div>
      </div>
    `;
    document.body.appendChild(ov);

    window.__VIDEO_OVERLAY__ = {
      setCallout(title, sub, progress01) {
        const el = document.getElementById('__svo_callout__');
        if (!el) return;
        if (!title || progress01 <= 0 || progress01 >= 1) {
          el.style.opacity = '0';
          return;
        }
        document.getElementById('__svo_c_title__').textContent = title;
        document.getElementById('__svo_c_sub__').textContent = sub || '';
        const fadeIn = Math.min(1, progress01 / 0.14);
        const fadeOut = Math.min(1, (1 - progress01) / 0.14);
        const alpha = Math.min(fadeIn, fadeOut);
        const spring = progress01 < 0.2 ? 0.86 + 0.18 * Math.sin((progress01 / 0.2) * Math.PI * 0.65) : 1.0 + Math.sin(progress01 * Math.PI * 4) * 0.015;
        el.style.opacity = String(alpha.toFixed(3));
        el.style.transform = `translateX(-50%) scale(${spring.toFixed(4)})`;
      },
      drawWipe(progress01) {
        const c = document.getElementById('__svo_fx__');
        if (!c) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        if (progress01 <= 0 || progress01 >= 1) return;
        // Golden royal diagonal light-wipe (ZERO black frames — high luminance sweep!)
        const x = -w * 0.35 + progress01 * w * 1.7;
        const grad = ctx.createLinearGradient(x - 260, 0, x + 260, 0);
        grad.addColorStop(0, 'rgba(26, 51, 94, 0)');
        grad.addColorStop(0.28, 'rgba(240, 184, 64, 0.72)');
        grad.addColorStop(0.5, 'rgba(255, 246, 198, 0.96)');
        grad.addColorStop(0.72, 'rgba(255, 122, 47, 0.72)');
        grad.addColorStop(1, 'rgba(26, 51, 94, 0)');
        ctx.save();
        ctx.transform(1, 0, -0.24, 1, 0, 0);
        ctx.fillStyle = grad;
        ctx.fillRect(x - 280, 0, 560, h);
        ctx.restore();
      },
      setKineticCard(visible, badge, title, sub, t01) {
        const el = document.getElementById('__svo_kinetic__');
        if (!el) return;
        if (!visible) {
          el.style.display = 'none';
          return;
        }
        el.style.display = 'flex';
        document.getElementById('__svo_k_badge__').textContent = badge;
        document.getElementById('__svo_k_title__').textContent = title;
        document.getElementById('__svo_k_sub__').textContent = sub;
        // Spring overshoot entrance + continuous drift so zero frames ever freeze!
        const s = t01 < 0.25 ? 0.78 + 0.26 * Math.sin((t01 / 0.25) * Math.PI * 0.65) : 1.0 + (t01 - 0.25) * 0.08;
        const dx = (t01 - 0.5) * 34;
        document.getElementById('__svo_k_title__').style.transform = `translateX(${dx.toFixed(1)}px) scale(${s.toFixed(4)})`;
        document.getElementById('__svo_k_sub__').style.transform = `translateX(${(-dx * 0.7).toFixed(1)}px)`;
        el.style.opacity = t01 > 0.85 ? String(Math.max(0.25, (1 - t01) / 0.15)) : '1';
      },
      renderEndSlate(visible, tagline, cta, tSec) {
        const el = document.getElementById('__svo_endslate__');
        if (!el) return;
        if (!visible) {
          el.style.display = 'none';
          return;
        }
        el.style.display = 'block';
        document.getElementById('__svo_end_tag__').textContent = tagline;
        document.getElementById('__svo_end_cta__').textContent = cta;
        // Subtle zoom & pan on backdrop + spring pulse on logo & CTA
        const bg = document.getElementById('__svo_end_bg__');
        const bgScale = 1.02 + tSec * 0.025;
        const bgShift = Math.sin(tSec * 1.4) * 14;
        bg.style.transform = `scale(${bgScale.toFixed(4)}) translateX(${bgShift.toFixed(1)}px)`;
        const logoEl = document.getElementById('__svo_end_logo__');
        const pop = tSec < 0.4 ? 0.72 + 0.32 * Math.sin((tSec / 0.4) * Math.PI * 0.65) : 1.0 + Math.sin(tSec * 3.6) * 0.025;
        logoEl.style.transform = `scale(${pop.toFixed(4)}) translateY(${(Math.sin(tSec * 2.5) * 6).toFixed(1)}px)`;
        const ctaEl = document.getElementById('__svo_end_cta__');
        ctaEl.style.transform = `scale(${(1.0 + Math.sin(tSec * 5.2) * 0.035).toFixed(4)})`;

        // Dynamic rotating golden sunbeams + rising fiery ember particles on Canvas (guaranteed continuous 60fps motion!)
        const c = document.getElementById('__svo_end_fx__');
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.translate(w * 0.5, h * 0.44);
        ctx.rotate(tSec * 0.24);
        for (let i = 0; i < 12; i++) {
          ctx.rotate((Math.PI * 2) / 12);
          const g = ctx.createLinearGradient(0, 0, 0, -Math.max(w, h) * 0.7);
          g.addColorStop(0, 'rgba(255, 231, 153, 0.22)');
          g.addColorStop(0.5, 'rgba(240, 184, 64, 0.08)');
          g.addColorStop(1, 'rgba(240, 184, 64, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-48, -Math.max(w, h) * 0.7);
          ctx.lineTo(48, -Math.max(w, h) * 0.7);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // 48 continuously rising golden embers
        for (let i = 0; i < 48; i++) {
          const seed = i * 137.5;
          const px = ((seed * 19.3 + tSec * (35 + (i % 7) * 14) * (i % 2 === 0 ? 1 : -0.6)) % w + w) % w;
          const py = h - (((tSec * (110 + (i % 9) * 28) + seed * 11) % (h + 80)) - 40);
          const r = 3 + (i % 5) * 1.8;
          ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 244, 188, 0.85)' : i % 3 === 1 ? 'rgba(255, 146, 56, 0.78)' : 'rgba(114, 230, 255, 0.72)';
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  }, { logo: logoUri, endBg: endBgUri });
}

// Reusable deterministic live gameplay segment builders
async function startMatchForSegment(page, opts) {
  await page.evaluate((o) => {
    window.__FORTRESS_APP__.launchMatch(o, true);
  }, opts);
  await page.waitForFunction(() => {
    const dbg = window.__FORTRESS_DEBUG__;
    return Boolean(dbg && dbg.getMetrics().framesRendered >= 6);
  }, { timeout: 15000 });
  await page.waitForTimeout(250);
  await page.evaluate((grade) => {
    const dbg = window.__FORTRESS_DEBUG__;
    dbg.setManualStepMode(true);
    dbg.clearEventLog();
    dbg.setCaptureGrade(grade);
  }, V2_GRADE);
}

async function recordTrailer({ name, width, height, totalSec, style, segments, endSlate, page, logoUri, endBgUri }) {
  console.log(`\n=== Recording ${name} (${width}x${height} @ 60fps, ${totalSec}s) ===`);
  await page.setViewportSize({ width, height });
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__FORTRESS_APP__), { timeout: 15000 });
  await page.evaluate(() => {
    window.__FORTRESS_APP__.dismissConsent();
    window.__FORTRESS_APP__.setChristmasTheme(false);
    window.__FORTRESS_APP__.unlockShowcaseProfile();
  });
  await injectOverlayLayer(page, logoUri, endBgUri);

  const rawMp4 = resolve(VIDEOS_DIR, `${name}.video-only.mp4`);
  const finalMp4 = resolve(VIDEOS_DIR, `${name}.mp4`);
  const eventsPath = resolve(VIDEOS_DIR, `${name}.events.json`);

  const ff = spawnFfmpegEncoder(rawMp4, width, height);
  const timelineEvents = [];
  let globalFrame = 0;
  const targetFrames = Math.round(totalSec * 60);

  const logEvent = (type, detail = {}) => {
    timelineEvents.push({
      frame: globalFrame,
      timeSec: Math.round((globalFrame / 60) * 1000) / 1000,
      type,
      detail,
    });
  };

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const segFrames = Math.round(seg.durSec * 60);

    await startMatchForSegment(page, seg.matchOptions);
    await injectOverlayLayer(page, logoUri, endBgUri);
    await page.evaluate(({ wind, hideHud }) => {
      const dbg = window.__FORTRESS_DEBUG__;
      dbg.setWind(wind);
      dbg.setHideHud(Boolean(hideHud));
    }, { wind: seg.wind ?? 3.4, hideHud: seg.hideHud });

    if (sIdx > 0) {
      logEvent('SCENE_WHOOSH', { segment: seg.name });
    }

    let seenEngineEvents = 0;

    for (let f = 0; f < segFrames && globalFrame < targetFrames; f++) {
      const tLocal = f / 60;
      const frac = f / Math.max(1, segFrames - 1);

      // Run segment choreography callback inside page
      const choreoEvs = await page.evaluate(
        ({ stepKind, fLocal, segTotal, callout, kinetic }) => {
          const dbg = window.__FORTRESS_DEBUG__;
          const ov = window.__VIDEO_OVERLAY__;
          const localEvents = [];
          const st = dbg.getState();
          const p1 = st.units[0];
          const enemy = st.units.find((u) => u.team === 'bravo' || u.isBoss);

          // Wipe sweep in first 10 frames after scene cut (high-luminance gold sweep, ZERO black!)
          if (fLocal < 10) {
            ov.drawWipe(fLocal / 10);
          } else {
            ov.drawWipe(0);
          }

          // Optional kinetic card during opening 28 frames of Google Play segment
          if (kinetic && fLocal < 28) {
            ov.setKineticCard(true, kinetic.badge, kinetic.title, kinetic.sub, fLocal / 28);
          } else {
            ov.setKineticCard(false, '', '', '', 0);
          }

          // Optional subtle in-context callout pill
          if (callout && fLocal >= 12 && fLocal < segTotal - 14) {
            ov.setCallout(callout.title, callout.sub, (fLocal - 12) / Math.max(1, segTotal - 26));
          } else {
            ov.setCallout('', '', 0);
          }

          // Continuous unclamped sinusoidal camera glide + zoom breathing guarantees
          // 100% continuous optical motion across EVERY 0.1s window (zero edge clamping or freezes!)
          const smoothDrift = (cxBase, cyBase, zBase, ampX = 125, ampY = 26) => {
            const safeCx = Math.max(540, Math.min(1040, cxBase));
            const phase = (fLocal / Math.max(1, segTotal)) * Math.PI * 3.0;
            const driftX = safeCx + Math.sin(phase) * ampX;
            const driftY = Math.max(300, Math.min(520, cyBase)) + Math.cos(phase * 1.35) * ampY;
            const driftZ = zBase + Math.sin(phase * 1.15) * 0.065;
            dbg.setCamera(driftX, driftY, driftZ, true);
          };

          if (stepKind === 'hook_shot') {
            if (fLocal < 38) {
              const pow = 42 + (fLocal / 38) * 38;
              const ang = 42 + (fLocal / 38) * 6;
              dbg.setUnitState('player_1', { aimAngleDeg: ang, rage: 100 });
              dbg.setChargeState(true, pow);
              dbg.setAimPreview({
                active: true,
                cancelled: false,
                angleDeg: ang,
                power: pow,
                pointerWorldX: p1.x + 150 + fLocal * 1.4,
                pointerWorldY: p1.y - 120 - fLocal * 0.9,
              });
              dbg.setCamera(p1.x + 140 + fLocal * 3.8, p1.y - 50, 1.04 + fLocal * 0.002, true);
              if (fLocal === 10 || fLocal === 24) localEvents.push({ type: 'AIM_CHARGE', detail: { power: pow } });
            } else if (fLocal === 38) {
              dbg.setAimPreview(null);
              dbg.setChargeState(false, 0);
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 48, power: 78 });
            } else if (fLocal === 115 && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 14, enemy.y - 18, 96, 'fire', 'exp_supernova_gold', true);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 96, isUltimate: true } });
            } else if (fLocal === 175 || fLocal === 315) {
              dbg.setUnitState('player_1', { aimAngleDeg: 50 + (fLocal > 250 ? 4 : 0), rage: 100 });
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 50, power: 76 });
              localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'mortar', isUltimate: false } });
            } else if ((fLocal === 245 || fLocal === 395) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x + (fLocal > 300 ? -36 : 18), enemy.y - 14, 92, 'fire', 'exp_dragon_fire', fLocal > 300);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 92, isUltimate: fLocal > 300 } });
            } else if (st.projectiles.length === 0) {
              smoothDrift(enemy ? enemy.x - 200 : 880, enemy ? enemy.y - 36 : 410, 1.02);
            }
          } else if (stepKind === 'aim_wind') {
            if (fLocal < 95) {
              const t = fLocal / 95;
              const ang = 34 + Math.sin(t * Math.PI * 1.5) * 18;
              const pow = 52 + Math.sin(t * Math.PI * 1.2) * 28;
              dbg.setUnitState('player_1', { aimAngleDeg: ang });
              dbg.setChargeState(true, pow);
              dbg.setAimPreview({
                active: true,
                cancelled: false,
                angleDeg: ang,
                power: pow,
                pointerWorldX: p1.x + 120 + pow * 1.4,
                pointerWorldY: p1.y - 80 - ang * 2.1,
              });
              dbg.setCamera(p1.x + 160 + t * 240, p1.y - 60, 0.94 + Math.sin(t * Math.PI) * 0.08, true);
              if (fLocal % 28 === 10) localEvents.push({ type: 'AIM_CHARGE', detail: { power: pow } });
            } else if (fLocal === 95 || fLocal === 265) {
              dbg.setAimPreview(null);
              dbg.setChargeState(false, 0);
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 47, power: 77 });
              if (fLocal > 150) localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'longbow', isUltimate: false } });
            } else if ((fLocal === 172 || fLocal === 345) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 10, enemy.y - 14, 88, 'fire', 'exp_supernova_gold', false);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 88 } });
            } else if (st.projectiles.length === 0) {
              smoothDrift(enemy ? enemy.x - 210 : 840, enemy ? enemy.y - 36 : 380, 1.0);
            }
          } else if (stepKind === 'destruction') {
            if (fLocal === 14 || fLocal === 220) {
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 45, power: 68 });
              if (fLocal > 100) localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'cluster_bomb', isUltimate: false } });
            } else if (fLocal === 95 && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 65, enemy.y - 8, 92, 'fire', 'exp_dragon_fire', false);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 92 } });
            } else if ((fLocal === 138 || fLocal === 310 || fLocal === 395) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x + (fLocal > 350 ? -42 : 12), enemy.y - 14, 98, 'fire', 'exp_supernova_gold', true);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 98, isUltimate: true } });
            } else if (st.projectiles.length === 0) {
              smoothDrift(enemy ? enemy.x - 220 : 880, enemy ? enemy.y - 28 : 450, 1.04);
            }
          } else if (stepKind === 'elements') {
            if (fLocal === 12 || fLocal === 215) {
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 47, power: 79 });
              if (fLocal > 100) localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'tesla_coil', isUltimate: false } });
            } else if ((fLocal === 84 || fLocal === 295) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 16, enemy.y - 20, 96, 'lightning', 'exp_cyber_nova', false);
              localEvents.push({ type: 'ELEMENT_TRIGGERED', detail: { reaction: 'WATER_LIGHTNING' } });
            } else if ((fLocal === 136 || fLocal === 365) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x + 24, enemy.y - 14, 92, 'ice', 'exp_frost_shatter', false);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'ice', radius: 92 } });
            } else if (st.projectiles.length === 0) {
              smoothDrift(enemy ? enemy.x - 190 : 860, enemy ? enemy.y - 34 : 410, 1.05);
            }
          } else if (stepKind === 'boss_climax') {
            if (fLocal === 14) {
              dbg.forceBossPhase2();
            }
            if (fLocal < 70 && enemy) {
              dbg.setCamera(enemy.x - 260 + fLocal * 2.2, enemy.y - 30, 0.96 + fLocal * 0.0022, true);
            } else if (fLocal === 70 || fLocal === 275) {
              dbg.releaseCamera();
              dbg.setUnitState('player_1', { rage: 100 });
              dbg.executeCommand({ type: 'ARM_ULTIMATE', unitId: 'player_1', armed: true });
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 46, power: 81 });
              if (fLocal > 150) localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'bunker_buster', isUltimate: true } });
            } else if ((fLocal === 142 || fLocal === 355) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 44, enemy.y - 28, 108, 'fire', 'exp_supernova_gold', true);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 108, isUltimate: true } });
            } else if ((fLocal === 202 || fLocal === 425) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x + 36, enemy.y - 38, 114, 'lightning', 'exp_cyber_nova', true);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'lightning', radius: 114, isUltimate: true } });
            } else if (st.projectiles.length === 0 && enemy) {
              smoothDrift(enemy.x - 210, enemy.y - 34, 1.05);
            }
          } else if (stepKind === 'winter_2v2') {
            if (fLocal === 12 || fLocal === 190) {
              dbg.releaseCamera();
              dbg.executeCommand({ type: 'FIRE', unitId: 'player_1', angleDeg: 54, power: 78 });
              if (fLocal > 100) localEvents.push({ type: 'PROJECTILE_FIRED', detail: { weaponId: 'scatter_cannon', isUltimate: false } });
            } else if ((fLocal === 90 || fLocal === 265) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x - 20, enemy.y - 16, 98, 'ice', 'exp_christmas_starburst', true);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'ice', radius: 98, isUltimate: true } });
            } else if ((fLocal === 148 || fLocal === 315) && enemy) {
              dbg.spawnCaptureExplosion(enemy.x + 25, enemy.y - 24, 92, 'fire', 'exp_supernova_gold', false);
              localEvents.push({ type: 'PROJECTILE_IMPACT', detail: { element: 'fire', radius: 92 } });
            } else {
              dbg.setCamera(390 + (fLocal / Math.max(1, segTotal)) * 780, 410 + Math.sin(fLocal * 0.04) * 18, 0.92 + Math.sin(fLocal * 0.025) * 0.04, true);
            }
          }

          dbg.stepFrame(1 / 60);
          return localEvents;
        },
        {
          stepKind: seg.stepKind,
          fLocal: f,
          segTotal: segFrames,
          callout: seg.callout || null,
          kinetic: seg.kinetic || null,
        },
      );

      // Sync engine events + choreo events
      const engEvs = await page.evaluate(() => window.__FORTRESS_DEBUG__.getEventLog());
      while (seenEngineEvents < engEvs.length) {
        const e = engEvs[seenEngineEvents++];
        logEvent(e.type, e.detail);
      }
      for (const ce of choreoEvs) logEvent(ce.type, ce.detail);

      const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
      await writeFrameToFfmpeg(ff.proc, jpg);
      globalFrame += 1;
      if (globalFrame % 180 === 0) {
        process.stdout.write(`  [${name}] ${globalFrame}/${targetFrames} frames (${(globalFrame / 60).toFixed(1)}s)\n`);
      }
    }
  }

  // Animated 60fps Royal End-Slate (fills exact remaining frames to targetFrames)
  if (endSlate && globalFrame < targetFrames) {
    logEvent('SCENE_WHOOSH', { segment: 'end_slate' });
    logEvent('END_FANFARE', { segment: 'end_slate' });
    const remaining = targetFrames - globalFrame;
    for (let k = 0; k < remaining; k++) {
      await page.evaluate(({ tagline, cta, tSec, kLocal }) => {
        const ov = window.__VIDEO_OVERLAY__;
        ov.setCallout('', '', 0);
        ov.setKineticCard(false, '', '', '', 0);
        ov.renderEndSlate(true, tagline, cta, tSec);
        ov.drawWipe(kLocal < 10 ? kLocal / 10 : 0);
      }, { tagline: endSlate.tagline, cta: endSlate.cta, tSec: k / 60, kLocal: k });
      const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
      await writeFrameToFfmpeg(ff.proc, jpg);
      globalFrame += 1;
    }
  }

  await closeFfmpeg(ff);

  writeFileSync(
    eventsPath,
    JSON.stringify({ video: `${name}.mp4`, fps: 60, totalFrames: globalFrame, durationSec: globalFrame / 60, events: timelineEvents }, null, 2),
  );

  // Score with repo BGM + frame-synced SFX + sidechain ducking + -14 LUFS broadcast mastering!
  execFileSync(PYTHON, [resolve(__dirname, 'score-and-master-audio.py'), rawMp4, eventsPath, finalMp4, style], {
    stdio: 'inherit',
  });

  if (existsSync(rawMp4)) unlinkSync(rawMp4);
  console.log(`✓ Final trailer ready: ${finalMp4}`);
}

function buildMatches() {
  const skyreach1v1 = {
    seed: 10421,
    mapId: 'floating_islands',
    mode: 'skirmish_1v1',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Ember King', team: 'alpha', isAI: false, weaponId: 'mortar', hp: 1000,
        cosmetics: { characterSkinId: 'skin_royal_knight', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_solar_flare', explosionId: 'exp_supernova_gold', companionId: 'pet_war_falcon' },
      },
      {
        id: 'ai_1', name: 'Ivory Frost King', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'tactician', weaponId: 'freeze_ray', hp: 850,
        cosmetics: { characterSkinId: 'skin_frost_knight', weaponSkinId: 'wskin_glacial_prism', trailId: 'trail_frost_petals', explosionId: 'exp_frost_shatter', companionId: 'pet_arcane_owl' },
      },
    ],
  };

  const twinAim = {
    seed: 31107,
    mapId: 'twin_towers',
    mode: 'skirmish_1v1',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Ember King', team: 'alpha', isAI: false, weaponId: 'longbow', hp: 1000,
        cosmetics: { characterSkinId: 'skin_royal_knight', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_solar_flare', explosionId: 'exp_supernova_gold', companionId: 'pet_war_falcon' },
      },
      {
        id: 'ai_1', name: 'Ivory Tactician', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'tactician', weaponId: 'mortar', hp: 900,
        cosmetics: { characterSkinId: 'skin_frost_knight', weaponSkinId: 'wskin_glacial_prism', trailId: 'trail_frost_petals', explosionId: 'exp_frost_shatter' },
      },
    ],
  };

  const moltenCavern = {
    seed: 55109,
    mapId: 'destructible_cavern',
    mode: 'skirmish_1v1',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Ember King', team: 'alpha', isAI: false, weaponId: 'cluster_bomb', hp: 960,
        cosmetics: { characterSkinId: 'skin_royal_knight', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_solar_flare', explosionId: 'exp_dragon_fire', companionId: 'pet_baby_dragon' },
      },
      {
        id: 'ai_1', name: 'Molten Raider', team: 'bravo', isAI: true, aiDifficulty: 'medium', aiArchetype: 'demolitionist', weaponId: 'blunderbuss', hp: 740,
        cosmetics: { characterSkinId: 'skin_frost_knight', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_solar_flare', explosionId: 'exp_standard' },
      },
    ],
  };

  const frostElements = {
    seed: 44192,
    mapId: 'frostpeak_glacier',
    mode: 'skirmish_1v1',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Merlin Starweaver', team: 'alpha', isAI: false, weaponId: 'tesla_coil', hp: 980,
        cosmetics: { characterSkinId: 'hero_court_magician', weaponSkinId: 'wskin_arcane_amethyst', trailId: 'trail_plasma_arc', explosionId: 'exp_cyber_nova', companionId: 'pet_arcane_owl' },
      },
      {
        id: 'ai_1', name: 'Frost Sovereign', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'freeze_ray', hp: 820,
        cosmetics: { characterSkinId: 'skin_frost_knight', weaponSkinId: 'wskin_glacial_prism', trailId: 'trail_frost_petals', explosionId: 'exp_frost_shatter' },
      },
    ],
  };

  const bossRaid = {
    seed: 66041,
    mapId: 'multi_tier_fortress',
    mode: 'boss_raid',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Ember King', team: 'alpha', isAI: false, weaponId: 'bunker_buster', hp: 1180,
        cosmetics: { characterSkinId: 'skin_royal_knight', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_solar_flare', explosionId: 'exp_supernova_gold', companionId: 'pet_baby_dragon' },
      },
      {
        id: 'ally_raid', name: 'Freya Suncrest', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'flintlock_musket', hp: 1100,
        cosmetics: { characterSkinId: 'hero_valkyrie_captain', weaponSkinId: 'wskin_gilded_royal', trailId: 'trail_valkyrie_feathers', explosionId: 'exp_valkyrie_smite', companionId: 'pet_war_falcon' },
      },
    ],
  };

  const winter2v2 = {
    seed: 99317,
    mapId: 'north_pole_citadel',
    mode: 'skirmish_2v2',
    enableTurnTimer: true,
    units: [
      {
        id: 'player_1', name: 'Saint Nicholas', team: 'alpha', isAI: false, weaponId: 'scatter_cannon', hp: 1000,
        cosmetics: { characterSkinId: 'hero_santa_sovereign', weaponSkinId: 'wskin_candy_cane_royal', trailId: 'trail_christmas_sleigh', explosionId: 'exp_christmas_starburst', companionId: 'pet_reindeer_stag' },
      },
      {
        id: 'ally_1', name: 'Astrid Ironvow', team: 'alpha', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'longbow', hp: 920,
        cosmetics: { characterSkinId: 'hero_shieldmaiden', weaponSkinId: 'wskin_glacial_prism', trailId: 'trail_frost_petals', explosionId: 'exp_frost_shatter', companionId: 'pet_war_falcon' },
      },
      {
        id: 'ai_1', name: 'Frost Yeti', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'demolitionist', weaponId: 'freeze_ray', hp: 820, monsterId: 'frost_yeti', monsterScale: 1.25,
      },
      {
        id: 'ai_2', name: 'Shadow Lich', team: 'bravo', isAI: true, aiDifficulty: 'hard', aiArchetype: 'sniper', weaponId: 'tesla_coil', hp: 760, monsterId: 'shadow_lich', monsterScale: 1.2,
      },
    ],
  };

  return { skyreach1v1, twinAim, moltenCavern, frostElements, bossRaid, winter2v2 };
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

    const logoUri = fileToDataUri(resolve(ROOT, 'asset-workbench/royal-menu-v4/runtime/logo.webp'), 'image/webp');
    const nb3EndPath = resolve(ROOT, 'store-creatives/iterations/video-kf-05-endcard/nb3-inspiration.png');
    const fallbackEndPath = resolve(ROOT, 'src/assets/art/mode-1v1.webp');
    const endBgUri = existsSync(nb3EndPath)
      ? fileToDataUri(nb3EndPath, 'image/png')
      : fileToDataUri(fallbackEndPath, 'image/webp');

    const m = buildMatches();

    const appleSegments = [
      { name: 'hook', durSec: 5.5, stepKind: 'hook_shot', matchOptions: m.skyreach1v1, wind: 3.4, callout: { title: 'BLAST RIVAL KINGDOMS', sub: 'REAL-TIME 2D ROYAL ARTILLERY' } },
      { name: 'aim', durSec: 5.0, stepKind: 'aim_wind', matchOptions: m.twinAim, wind: 6.2, callout: { title: 'DRAG, CURVE & MASTER WIND', sub: 'PRECISION BALLISTIC ARCS' } },
      { name: 'destruct', durSec: 4.5, stepKind: 'destruction', matchOptions: m.moltenCavern, wind: 2.1, callout: { title: 'CARVE EVERY BATTLEFIELD', sub: '100% DESTRUCTIBLE TERRAIN' } },
      { name: 'elements', durSec: 4.5, stepKind: 'elements', matchOptions: m.frostElements, wind: -4.5, callout: { title: '17 WEAPONS & ELEMENTS', sub: 'LIGHTNING • FROST • WILDFIRE' } },
      { name: 'boss', durSec: 5.5, stepKind: 'boss_climax', matchOptions: m.bossRaid, wind: 4.8, callout: { title: 'SLAY THE IRONCLAD COLOSSUS', sub: 'CO-OP BOSS RAIDS • ZERO PAY-TO-WIN' } },
    ];

    const googleSegments = [
      { name: 'hook', durSec: 7.5, stepKind: 'hook_shot', matchOptions: m.skyreach1v1, wind: 3.4, callout: { title: 'BLAST RIVAL KINGDOMS', sub: 'EXPLOSIVE 2D ROYAL ARTILLERY' } },
      { name: 'aim', durSec: 7.0, stepKind: 'aim_wind', matchOptions: m.twinAim, wind: 6.2, kinetic: { badge: 'BALLISTIC MASTERY', title: 'CURVE THE WIND', sub: 'DRAG TO AIM • RELEASE TO STRIKE' }, callout: { title: 'PRECISION WIND PHYSICS', sub: '14 HAND-PAINTED REALMS' } },
      { name: 'destruct', durSec: 7.0, stepKind: 'destruction', matchOptions: m.moltenCavern, wind: 2.1, kinetic: { badge: 'PIXEL PHYSICS', title: 'SHATTER THE EARTH', sub: 'DIG CRATERS & DROP RIVALS INTO MAGMA' }, callout: { title: 'PIXEL-DESTRUCTIBLE TERRAIN', sub: 'EVERY CRATER CHANGES THE WAR' } },
      { name: 'elements', durSec: 6.5, stepKind: 'elements', matchOptions: m.frostElements, wind: -4.5, kinetic: { badge: '17 SIEGE WEAPONS', title: 'ELEMENTAL COMBOS', sub: 'CATAPULTS • TREBUCHETS • ARCANE MAGIC' }, callout: { title: 'CHAIN LIGHTNING & FROST', sub: 'ZERO PAY-TO-WIN FAIRNESS' } },
      { name: 'boss', durSec: 7.5, stepKind: 'boss_climax', matchOptions: m.bossRaid, wind: 4.8, kinetic: { badge: 'EPIC CO-OP RAIDS', title: 'CRUSH THE COLOSSUS', sub: 'SHATTER ARMOR PLATES IN PHASE 2' }, callout: { title: 'IRONCLAD DREADNOUGHT', sub: '20 STORY QUESTS & BOSS RAIDS' } },
      { name: 'winter', durSec: 5.5, stepKind: 'winter_2v2', matchOptions: m.winter2v2, wind: -3.6, callout: { title: 'SEASON 3: CHRISTMAS SOVEREIGN', sub: '2v2 CLASHES & LIVE PVP' } },
    ];

    const steamSegments = [
      { name: 'hook', durSec: 8.5, stepKind: 'hook_shot', matchOptions: m.skyreach1v1, wind: 3.4, callout: null },
      { name: 'aim', durSec: 7.5, stepKind: 'aim_wind', matchOptions: m.twinAim, wind: 6.2, callout: null },
      { name: 'destruct', durSec: 8.0, stepKind: 'destruction', matchOptions: m.moltenCavern, wind: 2.1, callout: null },
      { name: 'elements', durSec: 7.5, stepKind: 'elements', matchOptions: m.frostElements, wind: -4.5, callout: null },
      { name: 'boss', durSec: 8.5, stepKind: 'boss_climax', matchOptions: m.bossRaid, wind: 4.8, callout: null },
      { name: 'winter', durSec: 6.0, stepKind: 'winter_2v2', matchOptions: m.winter2v2, wind: -3.6, callout: null },
    ];

    const jobs = [
      {
        name: 'apple-app-preview-iphone-69',
        width: 1920,
        height: 886,
        totalSec: 25.0,
        style: 'apple',
        segments: appleSegments,
        endSlate: null,
      },
      {
        name: 'apple-app-preview-ipad-13',
        width: 1600,
        height: 1200,
        totalSec: 25.0,
        style: 'apple',
        segments: appleSegments,
        endSlate: null,
      },
      {
        name: 'google-play-promo-1080p60',
        width: 1920,
        height: 1080,
        totalSec: 45.0,
        style: 'google',
        segments: googleSegments,
        endSlate: { tagline: 'ROYAL ARTILLERY WAR • ZERO PAY-TO-WIN', cta: 'PLAY FREE ON GOOGLE PLAY' },
      },
      {
        name: 'steam-gameplay-trailer-1080p60',
        width: 1920,
        height: 1080,
        totalSec: 50.0,
        style: 'steam',
        segments: steamSegments,
        endSlate: { tagline: '17 SIEGE WEAPONS • 14 DESTRUCTIBLE REALMS', cta: 'WISHLIST & PLAY ON STEAM' },
      },
    ];

    for (const job of jobs) {
      if (onlyArg && job.name !== onlyArg) continue;
      await recordTrailer({ ...job, page, logoUri, endBgUri });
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
