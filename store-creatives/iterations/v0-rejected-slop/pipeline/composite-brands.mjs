#!/usr/bin/env node
/**
 * Fortress Battle — Production Brand Master Compositor
 * Assembles pixel-exact, store-compliant Hero Banners, Apple Product Page Header (4320x1080),
 * Google Play Feature Graphic (1024x500 w/ 15% edge safe zone), all 4 Steam Capsules,
 * all 4 Apple & Google Play Live-Service Event Cards, and Video End-Slate from NB3 key art
 * + official forged-gold FORTRESS BATTLE crest logo + Cinzel/Inter typography.
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const SC_ROOT = resolve(ROOT, 'store-creatives');
const ITER_DIR = resolve(SC_ROOT, 'iterations');
const PYTHON = '/opt/homebrew/bin/python3.11';

function ensureDir(p) {
  mkdirSync(p, { recursive: true });
}

function toDataUri(absPath, mime = 'image/png') {
  return `data:${mime};base64,${readFileSync(absPath).toString('base64')}`;
}

function forceOpaqueSrgbPng(pngPath) {
  execFileSync(PYTHON, [
    '-c',
    `from PIL import Image; p=${JSON.stringify(pngPath)}; im=Image.open(p).convert("RGB"); im.save(p, format="PNG", optimize=True)`,
  ]);
}

async function renderSpec(page, spec) {
  const doc = `<!doctype html><html><head><meta charset="utf-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Inter:wght@700;800;900&display=swap" rel="stylesheet" />
    <style>
      *{margin:0;padding:0;box-sizing:border-box;}
      html,body{width:${spec.w}px;height:${spec.h}px;overflow:hidden;background:#081328;}
    </style>
  </head><body>${spec.html}</body></html>`;

  await page.setViewportSize({ width: spec.w, height: spec.h });
  await page.setContent(doc, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);

  const outAbs = resolve(SC_ROOT, spec.out);
  ensureDir(dirname(outAbs));
  await page.screenshot({ path: outAbs, type: 'png' });

  if (spec.opaqueSrgb) {
    forceOpaqueSrgbPng(outAbs);
  }

  if (spec.iterId) {
    const iterFinal = resolve(ITER_DIR, spec.iterId, 'v2-final.png');
    ensureDir(dirname(iterFinal));
    copyFileSync(outAbs, iterFinal);
  }
  console.log(`[brand-v2] ${spec.iterId} -> ${spec.out} (${spec.w}x${spec.h}${spec.opaqueSrgb ? ' OPAQUE sRGB' : ''})`);
}

async function main() {
  const logoUri = toDataUri(resolve(ROOT, 'asset-workbench/royal-menu-v4/runtime/logo.webp'), 'image/webp');
  const nb3 = (id) => toDataUri(resolve(ITER_DIR, id, 'nb3-inspiration.png'), 'image/png');

  const specs = [
    {
      iterId: 'banner-google-feature',
      w: 1024,
      h: 500,
      out: 'banners/google-play/feature-graphic-1024x500.png',
      opaqueSrgb: false,
      html: `<div style="width:1024px;height:500px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('banner-google-feature')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 46%;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 42%, rgba(8,19,40,0.46) 0%, rgba(8,19,40,0.08) 54%, rgba(8,19,40,0.52) 100%);"></div>
        <!-- Strict 15% edge safe zone (x:154..870, y:75..425) -->
        <div style="position:absolute;left:164px;right:164px;top:82px;bottom:82px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;">
          <img src="${logoUri}" style="width:520px;max-width:100%;height:auto;filter:drop-shadow(0 14px 28px rgba(4,10,24,0.95)) drop-shadow(0 0 22px rgba(255,215,0,0.35));" />
          <div style="padding:7px 26px;border-radius:999px;border:2px solid #FFE799;background:linear-gradient(180deg,rgba(26,51,94,0.92),rgba(8,19,40,0.95));box-shadow:0 4px 0 #6B3F08,0 10px 24px rgba(0,0,0,0.8);font-family:Cinzel,Georgia,serif;font-weight:900;font-size:22px;letter-spacing:0.16em;color:#FFE799;">ROYAL ARTILLERY WAR</div>
        </div>
      </div>`,
    },
    {
      iterId: 'banner-apple-header',
      w: 4320,
      h: 1080,
      out: 'banners/apple/product-page-header-4320x1080.png',
      opaqueSrgb: true,
      html: `<div style="width:4320px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('banner-apple-header')}" style="position:absolute;left:-2%;top:-44%;width:104%;height:192%;object-fit:cover;object-position:center 46%;filter:contrast(1.06) saturate(1.12);" />
        <div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(8,19,40,0.72) 0%, rgba(8,19,40,0.14) 22%, rgba(8,19,40,0.28) 50%, rgba(8,19,40,0.14) 78%, rgba(8,19,40,0.72) 100%), linear-gradient(180deg, rgba(8,19,40,0.25) 0%, rgba(8,19,40,0) 35%, rgba(8,19,40,0.55) 100%);"></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;">
          <img src="${logoUri}" style="width:1460px;height:auto;filter:drop-shadow(0 28px 54px rgba(4,10,24,0.96)) drop-shadow(0 0 42px rgba(255,215,0,0.4));" />
          <div style="padding:14px 54px;border-radius:999px;border:4px solid #FFE799;background:linear-gradient(180deg,rgba(26,51,94,0.92),rgba(8,19,40,0.96));box-shadow:0 8px 0 #6B3F08,0 20px 44px rgba(0,0,0,0.85);font-family:Cinzel,Georgia,serif;font-weight:900;font-size:48px;letter-spacing:0.18em;color:#FFE799;">EXPLOSIVE 2D SIEGE DUELS • ZERO PAY-TO-WIN</div>
        </div>
      </div>`,
    },
    {
      iterId: 'capsule-steam-header',
      w: 920,
      h: 430,
      out: 'banners/steam/header-capsule-920x430.png',
      opaqueSrgb: true,
      html: `<div style="width:920px;height:430px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('capsule-steam-header')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 48%;filter:contrast(1.07) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 52%, rgba(8,19,40,0.62) 0%, rgba(8,19,40,0.16) 62%, rgba(8,19,40,0.52) 100%);"></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;">
          <img src="${logoUri}" style="width:600px;height:auto;filter:drop-shadow(0 14px 28px rgba(0,0,0,0.96)) drop-shadow(0 0 24px rgba(255,215,0,0.38));" />
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:21px;letter-spacing:0.2em;color:#FFE799;text-shadow:0 3px 10px #000,0 0 14px rgba(8,19,40,0.95);">ROYAL ARTILLERY WAR</div>
        </div>
      </div>`,
    },
    {
      iterId: 'capsule-steam-main',
      w: 1232,
      h: 706,
      out: 'banners/steam/main-capsule-1232x706.png',
      opaqueSrgb: true,
      html: `<div style="width:1232px;height:706px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('capsule-steam-main')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 36%;filter:contrast(1.06) saturate(1.12);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.06) 0%, rgba(8,19,40,0.06) 58%, rgba(8,19,40,0.82) 100%);"></div>
        <!-- Strictly Valve Steamworks compliant: clean artwork + official title crest ONLY (zero marketing taglines!) -->
        <div style="position:absolute;left:0;right:0;bottom:34px;display:flex;flex-direction:column;align-items:center;">
          <img src="${logoUri}" style="width:710px;height:auto;filter:drop-shadow(0 18px 36px rgba(0,0,0,0.98)) drop-shadow(0 0 28px rgba(255,215,0,0.44));" />
        </div>
      </div>`,
    },
    {
      iterId: 'capsule-steam-vertical',
      w: 600,
      h: 900,
      out: 'banners/steam/vertical-library-capsule-600x900.png',
      opaqueSrgb: true,
      html: `<div style="width:600px;height:900px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('capsule-steam-vertical')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center center;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.72) 0%, rgba(8,19,40,0.12) 34%, rgba(8,19,40,0.06) 72%, rgba(8,19,40,0.62) 100%);"></div>
        <div style="position:absolute;top:36px;left:24px;right:24px;display:flex;flex-direction:column;align-items:center;gap:10px;">
          <img src="${logoUri}" style="width:520px;height:auto;filter:drop-shadow(0 14px 28px rgba(0,0,0,0.95)) drop-shadow(0 0 22px rgba(255,215,0,0.42));" />
          <div style="padding:5px 18px;border-radius:999px;border:1.5px solid #FFE799;background:rgba(8,19,40,0.82);font-family:Cinzel,Georgia,serif;font-weight:900;font-size:16px;letter-spacing:0.16em;color:#FFE799;">ROYAL ARTILLERY WAR</div>
        </div>
      </div>`,
    },
    {
      iterId: 'capsule-steam-small',
      w: 462,
      h: 174,
      out: 'banners/steam/small-capsule-462x174.png',
      opaqueSrgb: true,
      html: `<div style="width:462px;height:174px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('capsule-steam-small')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 46%;filter:contrast(1.08) saturate(1.12);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%, rgba(8,19,40,0.72) 0%, rgba(8,19,40,0.25) 75%, rgba(8,19,40,0.55) 100%);"></div>
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:12px;">
          <img src="${logoUri}" style="width:392px;height:auto;filter:drop-shadow(0 8px 18px rgba(0,0,0,0.98)) drop-shadow(0 0 18px rgba(255,215,0,0.42));" />
        </div>
      </div>`,
    },
    {
      iterId: 'event-apple-card',
      w: 1920,
      h: 1080,
      out: 'events/apple/in-app-event-card-1920x1080.png',
      opaqueSrgb: true,
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('event-apple-card')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.08) 42%, rgba(8,19,40,0.88) 100%);"></div>
        <div style="position:absolute;left:96px;right:96px;bottom:70px;display:flex;align-items:flex-end;justify-content:space-between;gap:32px;">
          <div>
            <div style="display:inline-block;padding:8px 24px;border-radius:999px;border:2px solid #72E6FF;background:rgba(10,60,150,0.72);font-family:Inter,sans-serif;font-weight:900;font-size:24px;letter-spacing:0.18em;color:#72E6FF;margin-bottom:14px;">SEASON 3 • LIMITED-TIME EVENT</div>
            <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:78px;line-height:1.03;background:linear-gradient(180deg,#FFFBE0 0%,#FFE799 52%,#F0B840 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 6px 0 #4D2904) drop-shadow(0 14px 26px #000);">CHRISTMAS SOVEREIGN</div>
            <div style="font-family:Inter,sans-serif;font-weight:800;font-size:28px;letter-spacing:0.1em;color:#F7FAFF;margin-top:8px;text-shadow:0 3px 12px #000;">NORTH POLE CITADEL • 20-TIER ROYAL PASS &amp; MYTHIC HERO</div>
          </div>
          <img src="${logoUri}" style="height:152px;width:auto;filter:drop-shadow(0 10px 24px rgba(0,0,0,0.92));" />
        </div>
      </div>`,
    },
    {
      iterId: 'event-apple-detail',
      w: 1080,
      h: 1920,
      out: 'events/apple/in-app-event-detail-1080x1920.png',
      opaqueSrgb: true,
      html: `<div style="width:1080px;height:1920px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('event-apple-detail')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 32%;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.62) 0%, rgba(8,19,40,0.06) 24%, rgba(8,19,40,0) 64%, rgba(8,19,40,0.92) 86%, #071326 100%);"></div>
        <!-- Top crest clears >=152px safe zone below iOS status bar & close button; bottom 28% stays clean for Apple native event sheet -->
        <div style="position:absolute;left:72px;right:72px;top:156px;display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center;">
          <img src="${logoUri}" style="width:590px;height:auto;filter:drop-shadow(0 14px 28px rgba(0,0,0,0.94));" />
          <div style="display:inline-block;padding:8px 26px;border-radius:999px;border:2px solid #72E6FF;background:rgba(10,60,150,0.82);font-family:Inter,sans-serif;font-weight:900;font-size:24px;letter-spacing:0.18em;color:#72E6FF;box-shadow:0 6px 18px rgba(0,0,0,0.65);">SEASON 3 • NORTH POLE SIEGE</div>
        </div>
      </div>`,
    },
    {
      iterId: 'event-gplay-landscape',
      w: 1920,
      h: 1080,
      out: 'events/google-play/promo-content-1920x1080.png',
      opaqueSrgb: false,
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('event-gplay-landscape')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.06) 44%, rgba(8,19,40,0.9) 100%);"></div>
        <div style="position:absolute;left:96px;right:96px;bottom:70px;display:flex;align-items:flex-end;justify-content:space-between;gap:32px;">
          <div>
            <div style="display:inline-block;padding:8px 24px;border-radius:999px;border:2px solid #5CF2A4;background:rgba(2,120,52,0.75);font-family:Inter,sans-serif;font-weight:900;font-size:24px;letter-spacing:0.18em;color:#E6FFF3;margin-bottom:14px;">MAJOR UPDATE • NEW BOSS RAID</div>
            <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:78px;line-height:1.03;background:linear-gradient(180deg,#FFFBE0 0%,#FFE799 52%,#F0B840 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 6px 0 #4D2904) drop-shadow(0 14px 26px #000);">AGE OF ROYAL SIEGE</div>
            <div style="font-family:Inter,sans-serif;font-weight:800;font-size:28px;letter-spacing:0.1em;color:#F7FAFF;margin-top:8px;text-shadow:0 3px 12px #000;">17 SIEGE WEAPONS • 14 DESTRUCTIBLE REALMS • ZERO PAY-TO-WIN</div>
          </div>
          <img src="${logoUri}" style="height:152px;width:auto;filter:drop-shadow(0 10px 24px rgba(0,0,0,0.92));" />
        </div>
      </div>`,
    },
    {
      iterId: 'event-gplay-square',
      w: 1080,
      h: 1080,
      out: 'events/google-play/promo-content-1080x1080.png',
      opaqueSrgb: false,
      html: `<div style="width:1080px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('event-gplay-square')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.07) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg, rgba(8,19,40,0.52) 0%, rgba(8,19,40,0.06) 35%, rgba(8,19,40,0.08) 68%, rgba(8,19,40,0.92) 100%);"></div>
        <img src="${logoUri}" style="position:absolute;left:50%;top:56px;transform:translateX(-50%);width:640px;height:auto;filter:drop-shadow(0 14px 28px rgba(0,0,0,0.94));" />
        <div style="position:absolute;left:64px;right:64px;bottom:64px;text-align:center;">
          <div style="display:inline-block;padding:7px 22px;border-radius:999px;border:2px solid #5CF2A4;background:rgba(2,120,52,0.8);font-family:Inter,sans-serif;font-weight:900;font-size:22px;letter-spacing:0.18em;color:#E6FFF3;margin-bottom:12px;">LIVE EVENT &amp; BOSS RAID</div>
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:62px;line-height:1.05;background:linear-gradient(180deg,#FFFBE0 0%,#FFE799 52%,#F0B840 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 5px 0 #4D2904) drop-shadow(0 12px 24px #000);">ROYAL SIEGE CLASH</div>
        </div>
      </div>`,
    },
    {
      iterId: 'video-kf-05-endcard',
      w: 1920,
      h: 1080,
      out: 'videos/keyframes/video-kf-05-endcard.png',
      opaqueSrgb: true,
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#081328;">
        <img src="${nb3('video-kf-05-endcard')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.06) saturate(1.1);" />
        <div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 48%, rgba(8,19,40,0.44) 0%, rgba(8,19,40,0.22) 65%, rgba(8,19,40,0.62) 100%);"></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:28px;">
          <img src="${logoUri}" style="width:920px;height:auto;filter:drop-shadow(0 20px 44px rgba(0,0,0,0.96)) drop-shadow(0 0 36px rgba(255,215,0,0.45));" />
          <div style="font-family:Cinzel,Georgia,serif;font-weight:900;font-size:44px;letter-spacing:0.12em;color:#FFE799;text-shadow:0 5px 0 #4D2904,0 14px 28px #000;">ROYAL ARTILLERY WAR • ZERO PAY-TO-WIN</div>
          <div style="padding:16px 52px;border-radius:16px;border:3px solid #82FFB0;background:linear-gradient(180deg,#22EB76 0%,#07B852 55%,#027834 100%);box-shadow:0 7px 0 #075024,0 0 38px rgba(34,235,118,0.62);font-family:Cinzel,Georgia,serif;font-weight:900;font-size:32px;letter-spacing:0.1em;color:#FFFDE8;text-shadow:0 2px 4px rgba(0,0,0,0.85);">PLAY FREE NOW</div>
        </div>
      </div>`,
    },
  ];

  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const sp of specs) {
      await renderSpec(page, sp);
    }
    await ctx.close();
  } finally {
    await browser.close();
  }
  console.log('\n✓ All 11 production Brand Banners, Capsules, Event Cards & Video End-Slate assembled!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
