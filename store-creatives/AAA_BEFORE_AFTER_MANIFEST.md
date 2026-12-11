# Fortress Battle — Executive AAA Before/After Audit & Storefront Delivery Manifest (`v3-aaa-final`)

> [!IMPORTANT]
> **Release Gate Status: CLEARED (`verify_aaa_store_suite` Exit Code `0` + Adversarial Art-Director Critic `PASS`)**
> Every `v0` Neon-pass defect has been quarantined under `iterations/v0-rejected-slop/`, rebuilt from the live HTML5 Canvas 2D engine source + layer-separated text-free Nano Banana 3 cutouts + custom Vector SVG typography + 125 BPM multi-stem hybrid orchestral & 4-layer physical foley audio, and verified at both 100% native resolution and real 1x storefront thumbnail scale (`64x64px`, `150px`, `231x87px`).

---

## 1. Eight Slop Defects Eliminated (`v0-rejected-slop` → `v3-aaa-final`)

| # | Defect Category | `v0` Neon Pass Failure (Archived) | `v3-aaa-final` Studio Engineering Fix |
|---|---|---|---|
| **1** | **Generative AI Plastic & Style Drift** | Raw full-frame NB3 Clash-clone faces (`icon-master`), off-model steampunk tank robots, generic angels/wizards, and glowing cyan AI crystal clusters (`event-gplay-square`). | Grounded all 8 NB3 components directly on repository character/cannon masters (`C02-king-master.png`, `C04-cannon-barrel.png`, `assembly.png`, `valley.png`) as **100% text-free isolated RGBA cutouts** + clean environment plates (`iterations/nb3-layers/`). |
| **2** | **Raster AI Wordmark Upscale** | Stretched raster `logo.webp` up to `1,460px` wide with dark crimson `"BATTLE"` mud. | Engineered pure scalable Vector SVG lockups (`brand/fortress-wordmark.svg` & `brand/fortress-wordmark-compact.svg`) with `>9.5:1` WCAG AAA bevel contrast and zero raster `<image>` tags. |
| **3** | **Cheap SaaS / Web-Banner Overlays** | `border-radius: 999px` glowing CSS pill badges everywhere, boxed navy headers, neon green buttons, `"EPIC CO-OP RAIDS"`, and public screenshots literally printing `"VARIANT B • IMPACT HOOK"`. | **0** pill badges (`999px` = 0 hits), **0** rounded boxes, **0** buzzwords. Full-bleed golden-frame gameplay with smooth directional dark scrim + **one** display font (`Cinzel` 900 uppercase, `104–124px`), `3–4` word active verb-led player outcomes. |
| **4** | **Debug-Camera Ants, White Stone Slabs & Whiteout Orbs** | `0.85x–1.08x` zoom shrank heroes to `<2.8%` frame height (`2px` at `150px` search width); `stone.webp` pillars rendered as flat white slabs; `hitStop` froze whiteout flash circles; `TURN 1 / 20s / WAIT...` & `0/20` campaign stars. | Upgraded `src/render/terrainRenderer.ts` (3D slate strata, stone-ledge biome turf/snow caps, cliff-underside AO, seamless `maxStrataScan`), `camera.ts` (`setCinematicCamera` `1.58x–2.02x` FOV lock), `stageImpactClimax` (real carved scorched craters + painted elemental bursts stepped past white flash + staggered recoil + non-overlapping callouts), and seeded `14/20` quests (`39/60` stars). |
| **5** | **Lazy Center-Cropped Capsules** | `4320x1080` vertically chopped 50% off a 16:9 image; `462x174` Small Capsule buried art under an `84.8%`-wide raster logo. | Custom multi-layer stage per aspect ratio (`4320x1080`, `1024x500`, `1232x706`, `920x430`, `600x900`, `462x174`); Small Capsule uses `fortress-wordmark-compact.svg` at **`41.1%` width (`190/462px`)** beside bold crowned siege cannon. |
| **6** | **Sinusoidal / Linear-Pan Video Motion** | Slow `0.63s` idle open (first hit at `1.92s`), `5.5–8.5s` stretches, `Math.sin` drift, linear pans, yellow diagonal wipes, dark toast cards. | Frame-0 mid-flight cold open slamming into a `0.48s` downbeat crater detonation; `11–19` rhythmic `1.92s–2.88s` cuts quantized to `125 BPM` downbeats; cubic-bezier projectile pursuit + damped-harmonic impact shake; `0` black frames, `0` freezes `>0.20s`. |
| **7** | **Toy Oscillator "Beep-Boop" Audio** | `setInterval(tick, 220)` bare `sine`/`triangle` chiptune in `playable.js`; bare `np.sin` chords/fanfares and un-quantized MP3 slices in trailers. | Trailers: `125 BPM` hybrid score (high-passed repo orchestral MP3 stems + tape-saturated `36–58 Hz` sub-bass + 3-layer Taikos + forged anvil offbeats + pre-cut risers + stereo hall reverb) + 4-layer physical combat foley synced within **`±1 frame`** (`-5 dB` sidechain ducking, `-14.0 LUFS` ±0.8 LU, `<= -1.0 dBTP`). Playable: real stereo `ConvolverNode` hall impulse + 3-voice detuned filtered horn ensemble + 4-layer physical foley. |
| **8** | **50ms Thumbnail Mud** | Failed `64x64px`, `150px`, and `231x87px` squint tests on `v0-storefront-thumbnail-audit.png`. | Verified at 1x native storefront pixel dimensions on `comparison-sheets/aaa-proof-01-storefront-1x-thumbnails.png` and cleared by Adversarial Art-Director Critic (`scores`: `{"icons": 9.6, "heroBanners": 9.4, "steamCapsules": 9.5, "liveEvents": 9.3, "captionedScreenshots": 9.3, "steamRawScreenshots": 9.4, "vectorTypography": 9.6, "thumbnail1xReadability": 9.5}`). |

---

## 2. Visual Proof & 1x Storefront Simulation Contact Sheets

- **1x Storefront Thumbnail Squint-Test Strip (`64x64px` Icons, `231x87px` Steam Search Row, `150px` Mobile Search Cards):** `comparison-sheets/aaa-proof-01-storefront-1x-thumbnails.png`
- **Icons, Hero Banners & Steam Capsules (`v0` vs `v3`):** `comparison-sheets/aaa-proof-02-icons-banners-capsules.png`
- **Apple & Google Play Live-Service Events + End-Card (`v0` vs `v3`):** `comparison-sheets/aaa-proof-03-live-events-and-endcard.png`
- **Editorial Screenshots Slots 1–3 & Variant B Experiments (`v0` vs `v3`):** `comparison-sheets/aaa-proof-04-screenshots-hooks-and-ab.png`
- **Editorial Screenshots Slots 4–8: Boss, Arsenal, Heroes, Campaign & 2v2 (`v0` vs `v3`):** `comparison-sheets/aaa-proof-05-screenshots-depth-climax.png`
- **Pure 1920x1080 Zero-Text Steam Gameplay Captures (`v0` vs `v3`):** `comparison-sheets/aaa-proof-06-steam-raw-gameplay.png`
- **Scalable Vector SVG Wordmark Lockups:** `brand/fortress-wordmark.svg` · `brand/fortress-wordmark-compact.svg`

---

## 3. Ready-to-Upload Storefront Mapping

### A. Apple App Store Connect (`com.fortressbattle.app` — Strictly 24-Bit Opaque `RGB`)
| Slot | Deliverable Path | Verified Spec | Editorial Copy / Notes |
|---|---|---|---|
| **App Icon** | `icons/apple/app-icon-1024.png` | `1024x1024` · `RGB` · `1073.5 KB` | Layered Royal Crowned Cannon on Obsidian Shield |
| **Product Page Header** | `banners/apple/product-page-header-4320x1080.png` | `4320x1080` · `RGB` · `4552.0 KB` | 4:1 Panoramic Ember vs Ivory King + SVG Wordmark |
| **In-App Event Card (16:9)** | `events/apple/in-app-event-card-1920x1080.png` | `1920x1080` · `RGB` · `2398.8 KB` | `STORM FROST CITADEL` |
| **In-App Event Detail (9:16)** | `events/apple/in-app-event-detail-1080x1920.png` | `1080x1920` · `RGB` · `1560.4 KB` | Top-safe SVG wordmark; bottom 30% clean for iOS sheet |
| **iPhone 6.9" Slots 1–8** | `screenshots/apple/iphone-69/01.png` .. `screenshots/apple/iphone-69/08.png` | `2868x1320` · `RGB` · `3881.0 KB` | Full-bleed `Cinzel` 900 (`BLAST RIVAL CITADELS` → `CLASH IN 2V2 SIEGES`) |
| **iPhone 6.9" PPO Variant B** | `screenshots/apple/iphone-69/01-variant-b.png` .. `screenshots/apple/iphone-69/03-variant-b.png` | `2868x1320` · `RGB` · `3869.6 KB` | `SHATTER ENEMY FORTS` · `CHAIN LIGHTNING AND FROST` · `BREACH BOSS ARMOR` |
| **iPad 13" Slots 1–8** | `screenshots/apple/ipad-13/01.png` .. `screenshots/apple/ipad-13/08.png` | `2752x2064` · `RGB` · `5233.9 KB` | Native `2752x2064` 24-bit `RGB` |
| **iPad 13" PPO Variant B** | `screenshots/apple/ipad-13/01-variant-b.png` .. `screenshots/apple/ipad-13/03-variant-b.png` | `2752x2064` · `RGB` · `5306.7 KB` | Native `2752x2064` 24-bit `RGB` |
| **App Preview iPhone 6.9"** | `videos/apple-app-preview-iphone-69.mp4` | `1920x886` @ `60fps` · `24.0s` · `26.57 MB` | 100% live gameplay, `11` rhythmic cuts, `-13.9 LUFS` |
| **App Preview iPad 13"** | `videos/apple-app-preview-ipad-13.mp4` | `1600x1200` @ `60fps` · `24.0s` · `28.22 MB` | 100% live gameplay, `11` rhythmic cuts, `-13.9 LUFS` |

### B. Google Play Console (`com.fortressbattle.app`)
| Slot | Deliverable Path | Verified Spec | Editorial Copy / Notes |
|---|---|---|---|
| **Hi-Res Icon** | `icons/google-play/icon-512.png` | `512x512` · `RGBA` · `338.2 KB` | 32-bit PNG (`< 1024 KB`) |
| **Adaptive Foreground** | `icons/google-play/adaptive-foreground-432.png` | `432x432` · `RGBA` · `40.4 KB` | Defringed RGBA cutout inside strict `66dp` (`r <= 122px`) safe zone |
| **Adaptive Background** | `icons/google-play/adaptive-background-432.png` | `432x432` · `RGB` · `172.6 KB` | Clean obsidian-navy & amber backlight ground |
| **Feature Graphic** | `banners/google-play/feature-graphic-1024x500.png` | `1024x500` · `RGB` · `562.1 KB` | All focal subjects & SVG wordmark inside 15% safe zone |
| **Promo Content (16:9)** | `events/google-play/promo-content-1920x1080.png` | `1920x1080` · `RGB` · `2327.8 KB` | `CLASH FOR THE CROWN` (24-bit `RGB`) |
| **Promo Content (1:1)** | `events/google-play/promo-content-1080x1080.png` | `1080x1080` · `RGB` · `1176.4 KB` | `CLAIM SIEGE VICTORY` (24-bit `RGB`) |
| **16:9 Screenshots 1–8** | `screenshots/google-play/01.png` .. `screenshots/google-play/08.png` | `2560x1440` · `RGB` · `3742.7 KB` | Strict 24-bit `RGB` opaque sRGB |
| **Store Experiment Variant B** | `screenshots/google-play/01-variant-b.png` .. `screenshots/google-play/03-variant-b.png` | `2560x1440` · `RGB` · `3741.3 KB` | Strict 24-bit `RGB` opaque sRGB |
| **Promo Video (1080p60)** | `videos/google-play-promo-1080p60.mp4` | `1920x1080` @ `60fps` · `45.0s` · `57.41 MB` | `18` downbeat cuts + 3.0s Vector SVG End-Card Slam |
| **Interactive Playable Slice** | `playable-preview/index.html` & `playable-preview/playable.js` | `< 450 KB` bundle · `< 100ms` local boot | 60fps 3D-strata destructible terrain + `ConvolverNode` hall audio |

### C. Valve Steamworks (Store & Library Assets)
| Slot | Deliverable Path | Verified Spec | Compliance Notes |
|---|---|---|---|
| **Header Capsule** | `banners/steam/header-capsule-920x430.png` | `920x430` · `RGB` · `499.0 KB` | Asymmetric foreground Ember King + Vector SVG Wordmark |
| **Main Capsule** | `banners/steam/main-capsule-1232x706.png` | `1232x706` · `RGB` · `1130.8 KB` | Zero taglines/quotes/awards; pure key art + SVG Wordmark |
| **Vertical Library Capsule** | `banners/steam/vertical-library-capsule-600x900.png` | `600x900` · `RGB` · `672.7 KB` | Native 2:3 vertical citadel + top sky SVG Wordmark |
| **Small Capsule** | `banners/steam/small-capsule-462x174.png` | `462x174` · `RGB` · `101.7 KB` | Stacked SVG Wordmark = `41.1%` width (`35–45%` rule); crisp @ `231x87px` |
| **Client & Community Icons** | `icons/steam/client-icon-256.png`, `icons/steam/community-icon-184.png`, `icons/steam/icon-64.png`, `icons/steam/icon-32.png` | `256` / `184` / `64` / `32` `RGB` | Micro-contrast sharpened at `<= 64px` |
| **Raw Gameplay Screenshots** | `screenshots/steam/01.png` .. `screenshots/steam/06.png` | `1920x1080` · `RGB` · `2421.1 KB` | 100% pure uncropped live gameplay, zero marketing text |
| **Gameplay Trailer (1080p60)** | `videos/steam-gameplay-trailer-1080p60.mp4` | `1920x1080` @ `60fps` · `48.0s` · `58.55 MB` | `19` pure PC gameplay cuts + 3.0s Vector SVG Title Slam |

---

## 4. Broadcast Video & Audio Mastering Telemetry (`ffprobe` + `ebur128`)

| Master File | Resolution / FPS / Codec | Duration | Audio Stream | Integrated Loudness | True Peak | Rhythmic Cuts / Synced Foley Events |
|---|---|---|---|---|---|---|
| `videos/apple-app-preview-iphone-69.mp4` | `1920x886` · `60/1` · H.264 `High` `yuv420p` | `24.0s` | `48000 Hz 2ch AAC 325 kbps` | **`-13.9 LUFS`** | **`-3.0 dBTP`** | `11` cuts · `33` frame-exact foley hits |
| `videos/apple-app-preview-ipad-13.mp4` | `1600x1200` · `60/1` · H.264 `High` `yuv420p` | `24.0s` | `48000 Hz 2ch AAC 325 kbps` | **`-13.9 LUFS`** | **`-3.0 dBTP`** | `11` cuts · `33` frame-exact foley hits |
| `videos/google-play-promo-1080p60.mp4` | `1920x1080` · `60/1` · H.264 `High` `yuv420p` | `45.0s` | `48000 Hz 2ch AAC 327 kbps` | **`-13.9 LUFS`** | **`-1.4 dBTP`** | `18` cuts · `54` frame-exact foley hits |
| `videos/steam-gameplay-trailer-1080p60.mp4` | `1920x1080` · `60/1` · H.264 `High` `yuv420p` | `48.0s` | `48000 Hz 2ch AAC 327 kbps` | **`-14.0 LUFS`** | **`-3.1 dBTP`** | `19` cuts · `57` frame-exact foley hits |
