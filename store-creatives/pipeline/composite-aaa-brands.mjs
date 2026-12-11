#!/usr/bin/env node
/**
 * PHASE 3: AAA Multi-Layer Brand, Capsule & Event Key Art Compositor
 * Re-composes every Hero Banner, Steam Capsule (920x430, 1232x706, 600x900, 462x174),
 * Live-Service Event Card, and Video End-Card from:
 *   1. Aspect-ratio-native text-free hand-painted background plate
 *   2. Directional tonal depth scrim (zero muddy radial blotches)
 *   3. Clean-edge transparent RGBA hero/rival/monster foreground cutouts
 *   4. Stylized molten cannonball VFX cutout layer
 *   5. Custom scalable Vector SVG Wordmark (fortress-wordmark.svg / fortress-wordmark-compact.svg)
 *   6. Single authoritative Cinzel 900 editorial headline (ONLY on live-service event cards; ZERO pill badges!)
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const SC_ROOT = resolve(ROOT, 'store-creatives');
const LAYERS = resolve(SC_ROOT, 'iterations/nb3-layers');
const V3_DIR = resolve(SC_ROOT, 'iterations/v3-aaa-final');
const PYTHON = '/opt/homebrew/bin/python3.11';

function ensureDir(p) {
  mkdirSync(p, { recursive: true });
}

function toDataUri(absPath, mime = 'image/png') {
  return `data:${mime};base64,${readFileSync(absPath).toString('base64')}`;
}

function forceOpaque24BitRgb(pngPath) {
  execFileSync(PYTHON, [
    '-c',
    `from PIL import Image; p=${JSON.stringify(pngPath)}; Image.open(p).convert("RGB").save(p, format="PNG", optimize=True)`,
  ]);
}

async function renderSpec(page, spec) {
  const doc = `<!doctype html><html><head><meta charset="utf-8" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&display=swap" rel="stylesheet" />
    <style>
      *{margin:0;padding:0;box-sizing:border-box;}
      html,body{width:${spec.w}px;height:${spec.h}px;overflow:hidden;background:#071122;font-family:'Cinzel',Georgia,serif;}
      .cutout{filter:drop-shadow(0 16px 26px rgba(3,8,18,0.88));}
      .vfx{filter:drop-shadow(0 0 20px rgba(255,136,42,0.52));}
      .ed-headline{
        font-family:'Cinzel',Georgia,serif;
        font-weight:900;
        text-transform:uppercase;
        letter-spacing:0.05em;
        color:#FFF7D6;
        text-shadow:0 4px 0 #1B0F02, 0 12px 28px rgba(3,8,18,0.96);
      }
      .ed-kicker{
        font-family:'Cinzel',Georgia,serif;
        font-weight:700;
        text-transform:uppercase;
        letter-spacing:0.22em;
        color:#F0B840;
        text-shadow:0 2px 10px rgba(3,8,18,0.98);
      }
    </style>
  </head><body>${spec.html}</body></html>`;

  await page.setViewportSize({ width: spec.w, height: spec.h });
  await page.setContent(doc, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(100);

  const outAbs = resolve(SC_ROOT, spec.out);
  ensureDir(dirname(outAbs));
  await page.screenshot({ path: outAbs, type: 'png' });
  forceOpaque24BitRgb(outAbs);

  if (spec.v3Id) {
    ensureDir(V3_DIR);
    copyFileSync(outAbs, resolve(V3_DIR, `${spec.v3Id}.png`));
  }
  console.log(`[aaa-brand] ${spec.v3Id} -> ${spec.out} (${spec.w}x${spec.h} 24-bit RGB)`);
}

async function main() {
  const svgWordmark = readFileSync(resolve(SC_ROOT, 'brand/fortress-wordmark.svg'), 'utf8');
  const svgCompact = readFileSync(resolve(SC_ROOT, 'brand/fortress-wordmark-compact.svg'), 'utf8');
  const wordmarkUri = `data:image/svg+xml;base64,${Buffer.from(svgWordmark).toString('base64')}`;
  const compactUri = `data:image/svg+xml;base64,${Buffer.from(svgCompact).toString('base64')}`;

  const bgValley = toDataUri(resolve(LAYERS, 'bg-royal-valley-wide.png'));
  const bgVertical = toDataUri(resolve(LAYERS, 'bg-citadel-vertical.png'));
  const bgWinter = toDataUri(resolve(LAYERS, 'bg-winter-siege-plate.png'));
  const bgShield = toDataUri(resolve(LAYERS, 'bg-icon-obsidian-shield.png'));

  const heroEmber = toDataUri(resolve(LAYERS, 'cutout-hero-ember-king.png'));
  const rivalIvory = toDataUri(resolve(LAYERS, 'cutout-rival-ivory-king.png'));
  const cannonCrown = toDataUri(resolve(LAYERS, 'cutout-icon-cannon-crown.png'));
  const vfxBall = toDataUri(resolve(LAYERS, 'cutout-vfx-molten-cannonball.png'));

  const santaKing = toDataUri(resolve(ROOT, 'src/assets/art/king-christmas-ember.webp'), 'image/webp');
  const frostYeti = toDataUri(resolve(ROOT, 'src/assets/art/monster-frost_yeti.webp'), 'image/webp');

  const specs = [
    // 1. Google Play Feature Graphic (1024x500) — strict 15% edge safe zone (x:154..870, y:75..425)
    {
      v3Id: 'banner-google-feature',
      w: 1024,
      h: 500,
      out: 'banners/google-play/feature-graphic-1024x500.png',
      html: `<div style="width:1024px;height:500px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 46%;filter:brightness(0.76) contrast(1.08);" />
        <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,14,28,0.42) 0%,rgba(6,14,28,0.62) 50%,rgba(6,14,28,0.45) 100%),linear-gradient(180deg,rgba(6,14,28,0.35) 0%,rgba(6,14,28,0.12) 45%,rgba(6,14,28,0.72) 100%);"></div>
        <!-- Foreground Hero & Rival Cutouts kept strictly inside 15% focal safe zone (x:156..868) with clean center separation -->
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:156px;bottom:92px;height:212px;width:auto;" />
        <img class="cutout" src="${rivalIvory}" style="position:absolute;right:156px;bottom:92px;height:208px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:454px;top:78px;width:124px;height:auto;transform:rotate(-8deg);" />
        <!-- Vector SVG Wordmark centered cleanly inside 15% safe rect -->
        <img src="${wordmarkUri}" style="position:absolute;left:50%;bottom:76px;transform:translateX(-50%);width:420px;height:auto;" />
      </div>`,
    },

    // 2. Apple Product Page Header (4320x1080, 4:1 Panoramic Multi-Layer Stage — ZERO decapitated towers, ZERO pills!)
    {
      v3Id: 'banner-apple-header',
      w: 4320,
      h: 1080,
      out: 'banners/apple/product-page-header-4320x1080.png',
      html: `<div style="width:4320px;height:1080px;position:relative;overflow:hidden;background:linear-gradient(180deg,#08152C 0%,#13294E 55%,#071122 100%);">
        <!-- Panoramic seamlessly feathered dual-cliff stage (no vertical decapitation!) -->
        <img src="${bgValley}" style="position:absolute;left:0;top:0;width:2360px;height:1080px;object-fit:cover;object-position:left 62%;opacity:0.86;mask-image:linear-gradient(90deg,#000 68%,transparent 100%);-webkit-mask-image:linear-gradient(90deg,#000 68%,transparent 100%);" />
        <img src="${bgValley}" style="position:absolute;right:0;top:0;width:2360px;height:1080px;object-fit:cover;object-position:right 62%;opacity:0.86;mask-image:linear-gradient(270deg,#000 68%,transparent 100%);-webkit-mask-image:linear-gradient(270deg,#000 68%,transparent 100%);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(7,17,34,0.78) 0%,rgba(7,17,34,0.28) 54%,rgba(7,17,34,0.68) 100%);"></div>
        <!-- Full Uncropped Hero & Rival Foreground Cutouts Framing Central Vector Wordmark (Zero Cannon Overlap!) -->
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:360px;bottom:56px;height:760px;width:auto;" />
        <img class="cutout" src="${rivalIvory}" style="position:absolute;right:360px;bottom:56px;height:740px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:1560px;top:116px;width:340px;height:auto;transform:rotate(-10deg);" />
        <img src="${wordmarkUri}" style="position:absolute;left:50%;top:54%;transform:translate(-50%,-50%);width:1320px;height:auto;" />
      </div>`,
    },

    // 3. Steam Header Capsule (920x430) — Asymmetric Hero Left + Vector SVG Wordmark Right
    {
      v3Id: 'capsule-steam-header',
      w: 920,
      h: 430,
      out: 'banners/steam/header-capsule-920x430.png',
      html: `<div style="width:920px;height:430px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 50%;filter:brightness(0.72) contrast(1.08);" />
        <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(6,14,28,0.18) 0%,rgba(6,14,28,0.52) 44%,rgba(6,14,28,0.88) 100%);"></div>
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:18px;bottom:-10px;height:396px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:430px;top:24px;width:154px;height:auto;transform:rotate(-8deg);" />
        <img src="${wordmarkUri}" style="position:absolute;right:24px;top:56%;transform:translateY(-50%);width:438px;height:auto;" />
      </div>`,
    },

    // 4. Steam Main Capsule (1232x706) — 3-Plane Siege Showdown + Vector Wordmark (Zero Taglines, Clean Center Separation!)
    {
      v3Id: 'capsule-steam-main',
      w: 1232,
      h: 706,
      out: 'banners/steam/main-capsule-1232x706.png',
      html: `<div style="width:1232px;height:706px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 46%;filter:brightness(0.82) contrast(1.08);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,14,28,0.12) 0%,rgba(6,14,28,0.18) 54%,rgba(5,11,22,0.92) 100%);"></div>
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:16px;bottom:84px;height:392px;width:auto;" />
        <img class="cutout" src="${rivalIvory}" style="position:absolute;right:16px;bottom:84px;height:386px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:498px;top:64px;width:244px;height:auto;transform:rotate(-10deg);" />
        <img src="${wordmarkUri}" style="position:absolute;left:50%;bottom:24px;transform:translateX(-50%);width:596px;height:auto;" />
      </div>`,
    },

    // 5. Steam Vertical Library Capsule (600x900) — True 2:3 Vertical Citadel + Top Sky Wordmark + 100% Unclipped Foreground Hero!
    {
      v3Id: 'capsule-steam-vertical',
      w: 600,
      h: 900,
      out: 'banners/steam/vertical-library-capsule-600x900.png',
      html: `<div style="width:600px;height:900px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgVertical}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:contrast(1.06);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,12,26,0.72) 0%,rgba(5,12,26,0.06) 34%,rgba(5,12,26,0.12) 64%,rgba(5,12,26,0.88) 100%);"></div>
        <img src="${wordmarkUri}" style="position:absolute;left:50%;top:42px;transform:translateX(-50%);width:524px;height:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;right:38px;top:405px;width:168px;height:auto;transform:rotate(-14deg);" />
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:22px;bottom:24px;width:556px;height:auto;" />
      </div>`,
    },

    // 6. Steam Small Capsule (462x174) — Compact Stacked Vector Wordmark = 190px (41.1% of 462px, strictly inside 35%-45%!)
    {
      v3Id: 'capsule-steam-small',
      w: 462,
      h: 174,
      out: 'banners/steam/small-capsule-462x174.png',
      html: `<div style="width:462px;height:174px;position:relative;overflow:hidden;background:#071224;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:left 52%;filter:brightness(0.56) contrast(1.12);" />
        <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(240,152,40,0.16) 0%,rgba(7,18,36,0.72) 50%,rgba(5,12,24,0.95) 100%);"></div>
        <!-- Bold Crowned Cannon Hero Silhouette on Left 52% -->
        <img class="cutout" src="${cannonCrown}" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);height:158px;width:auto;" />
        <!-- Compact Stacked Vector SVG Wordmark: width 190px = 41.1% of 462px canvas! -->
        <img src="${compactUri}" style="position:absolute;right:18px;top:50%;transform:translateY(-50%);width:190px;height:auto;" />
      </div>`,
    },

    // 7. Apple In-App Event Card (1920x1080, 16:9) — Editorial Single-Font Cinzel Typography, Zero Pill Badges!
    {
      v3Id: 'event-apple-card',
      w: 1920,
      h: 1080,
      out: 'events/apple/in-app-event-card-1920x1080.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgWinter}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.84) contrast(1.06);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,11,24,0.15) 0%,rgba(5,11,24,0.22) 54%,rgba(4,9,20,0.94) 100%);"></div>
        <img class="cutout" src="${santaKing}" style="position:absolute;left:108px;bottom:170px;height:760px;width:auto;" />
        <img class="cutout" src="${frostYeti}" style="position:absolute;right:96px;bottom:175px;height:740px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:790px;top:170px;width:310px;height:auto;transform:rotate(-8deg);" />
        <div style="position:absolute;left:108px;right:108px;bottom:58px;display:flex;align-items:flex-end;justify-content:space-between;">
          <div>
            <div class="ed-kicker" style="font-size:24px;margin-bottom:8px;">SEASON 3 LIVE EVENT</div>
            <div class="ed-headline" style="font-size:74px;line-height:1.02;">STORM FROST CITADEL</div>
          </div>
          <img src="${wordmarkUri}" style="width:450px;height:auto;" />
        </div>
      </div>`,
    },

    // 8. Apple In-App Event Detail (1080x1920, 9:16) — Top Safe Zone >=164px, Bottom 30% Clean for Native iOS Sheet!
    {
      v3Id: 'event-apple-detail',
      w: 1080,
      h: 1920,
      out: 'events/apple/in-app-event-detail-1080x1920.png',
      html: `<div style="width:1080px;height:1920px;position:relative;overflow:hidden;background:#060E1E;">
        <img src="${bgWinter}" style="position:absolute;inset:0;width:100%;height:76%;object-fit:cover;object-position:center 38%;filter:brightness(0.84) contrast(1.06);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,12,26,0.78) 0%,rgba(5,12,26,0.10) 24%,rgba(5,12,26,0.18) 58%,rgba(6,14,30,0.98) 74%,#060E1E 100%);"></div>
        <div style="position:absolute;top:168px;left:72px;right:72px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;">
          <img src="${wordmarkUri}" style="width:620px;height:auto;" />
          <div class="ed-kicker" style="font-size:24px;">WINTER SIEGE SEASON</div>
        </div>
        <img class="vfx" src="${vfxBall}" style="position:absolute;right:96px;top:510px;width:250px;height:auto;transform:rotate(-16deg);" />
        <img class="cutout" src="${santaKing}" style="position:absolute;left:50%;top:545px;transform:translateX(-54%);height:780px;width:auto;" />
      </div>`,
    },

    // 9. Google Play Promotional Content Landscape (1920x1080, 16:9) — Zero Pill Badges!
    {
      v3Id: 'event-gplay-landscape',
      w: 1920,
      h: 1080,
      out: 'events/google-play/promo-content-1920x1080.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.80) contrast(1.08);" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,11,24,0.12) 0%,rgba(5,11,24,0.22) 54%,rgba(4,9,20,0.94) 100%);"></div>
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:42px;bottom:188px;height:560px;width:auto;" />
        <img class="cutout" src="${rivalIvory}" style="position:absolute;right:42px;bottom:188px;height:545px;width:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;left:805px;top:120px;width:310px;height:auto;transform:rotate(-10deg);" />
        <div style="position:absolute;left:104px;right:104px;bottom:58px;display:flex;align-items:flex-end;justify-content:space-between;">
          <div>
            <div class="ed-kicker" style="font-size:24px;margin-bottom:8px;">RANKED 2V2 TOURNAMENT</div>
            <div class="ed-headline" style="font-size:74px;line-height:1.02;">CLASH FOR THE CROWN</div>
          </div>
          <img src="${wordmarkUri}" style="width:450px;height:auto;" />
        </div>
      </div>`,
    },

    // 10. Google Play Promotional Content Square (1080x1080, 1:1) — Grounded Layered Cutouts, Zero Cyan AI Crystal Slop!
    {
      v3Id: 'event-gplay-square',
      w: 1080,
      h: 1080,
      out: 'events/google-play/promo-content-1080x1080.png',
      html: `<div style="width:1080px;height:1080px;position:relative;overflow:hidden;background:#071122;">
        <img src="${bgShield}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.68);" />
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.48;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,11,24,0.78) 0%,rgba(5,11,24,0.18) 34%,rgba(5,11,24,0.22) 66%,rgba(4,9,20,0.95) 100%);"></div>
        <img src="${wordmarkUri}" style="position:absolute;left:50%;top:54px;transform:translateX(-50%);width:680px;height:auto;" />
        <img class="vfx" src="${vfxBall}" style="position:absolute;right:82px;top:270px;width:220px;height:auto;transform:rotate(-12deg);" />
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:50%;bottom:178px;transform:translateX(-52%);height:540px;width:auto;" />
        <div style="position:absolute;left:64px;right:64px;bottom:56px;text-align:center;">
          <div class="ed-headline" style="font-size:56px;line-height:1.05;">CLAIM SIEGE VICTORY</div>
        </div>
      </div>`,
    },

    // 11. Trailer End-Card Master Keyframe (1920x1080) — Clean Vector SVG Lockup, Zero Glowing Green SaaS Button!
    {
      v3Id: 'video-kf-05-endcard',
      w: 1920,
      h: 1080,
      out: 'videos/keyframes/video-kf-05-endcard.png',
      html: `<div style="width:1920px;height:1080px;position:relative;overflow:hidden;background:#060E1D;">
        <img src="${bgValley}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(0.62) contrast(1.1);" />
        <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,rgba(7,17,34,0.28) 0%,rgba(5,11,24,0.88) 100%);"></div>
        <img class="cutout" src="${heroEmber}" style="position:absolute;left:38px;bottom:34px;height:520px;width:auto;" />
        <img class="cutout" src="${rivalIvory}" style="position:absolute;right:38px;bottom:34px;height:505px;width:auto;" />
        <div style="position:absolute;left:0;right:0;top:128px;display:flex;flex-direction:column;align-items:center;gap:22px;">
          <img src="${wordmarkUri}" style="width:780px;height:auto;" />
          <div class="ed-headline" style="font-size:40px;letter-spacing:0.12em;">CARVE REALMS. COMMAND THE WIND.</div>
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
  console.log('\n✓ All 11 AAA Multi-Layer Banners, Steam Capsules, Live Events & End-Card assembled!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
