# AAA Forensic Anti-Slop Audit Report (`v0` Neon Pass Teardown)

> [!CAUTION]
> **Executive Verdict: 100% REJECTED FOR GROUND-UP REBUILD (35/35 asset groups & 6/6 generator scripts failed automatic-fail AAA gates).**
> Every flawed `v0` deliverable and script has been quarantined under `store-creatives/iterations/v0-rejected-slop/` with 1x downscaled storefront simulation proof at `store-creatives/iterations/v0-rejected-slop/storefront-simulations/v0-storefront-thumbnail-audit.png`.

---

## 1. Real 1x Storefront Thumbnail Simulation Findings (`64x64px`, `150px`, `231x87px`)

Downscaling the previous pass to true customer-facing storefront dimensions exposed immediate 50-millisecond squint-test failures:

| Storefront Surface | Native 1x Scale | Forensic Failure Observed on `v0` Assets |
|---|---|---|
| **iOS / Google Play / Steam Home Icons** | `64x64px` & `32x32px` | `icon-master` copied an unlayered Nano Banana 3 diffusion render directly to `app-icon-1024.png`. The generic Clash-clone bearded face mismatches the repo's actual `Ember Sovereign King` rig, and dark brown beard/cannon values collapse into background mud at `32x32px` and `64x64px`. Google Play Adaptive FG floats a tiny disconnected toy cannon inside a radial starburst background with melted micro-castles. |
| **Mobile Search Result Cards (App Store & Play)** | `150px` wide (`150x84px`) | All battle screenshots used `0.85x–1.14x` default debug camera zoom (`CameraController` hard-clamped zoom to `1.45x`), shrinking 52px-tall heroes to **< 2.8% of frame height (~2 pixels tall at `150px` width)**. Worse, `spawnCaptureExplosion()` froze `hitStop` on frame-0 white additive flash circles, turning every impact into a featureless whiteout blob, while `stone.webp` pillars rendered as flat unshaded cream-white slabs. |
| **Steam Search List Row (`small-capsule-462x174`)** | `231x87px` | Stretched raster `logo.webp` to `392px` (**84.8% of canvas width**, violating the `35%–45%` studio balance rule), burying the artwork completely; dark crimson `"BATTLE"` lettering disappears into the dark metallic backing plate at `231x87px`. |

---

## 2. Eight Automatic-Fail "AI Slop" Defect Matrix

### Defect 1 — Generative AI Plastic & Style Drift (**FAIL**)
- **Unlayered Full-Frame AI Adoption:** `icon-master`, `banner-google-feature`, `banner-apple-header`, `capsule-steam-*`, and `event-*` used single-pass AI diffusion scenes full of off-model characters that do not exist in the codebase: tank-tread steampunk mechs (instead of the actual hovered/armored `Ironclad Dreadnought` boss chassis in `public/visuals/boss/`), generic bearded wizards, generic winged angels, dwarf Santas, and glowing cyan crystal clusters (`event-gplay-square`).
- **Root Fix (Phase 3):** Strict ban on full-frame AI key art. Feed actual high-res repository character/boss/weapon renders and exact HEX swatches into Nano Banana 3 strictly to generate **text-free, clean-edge isolated layer components** (transparent-alpha hero/boss subject cutouts, grounded castle/glacier environmental backdrops, and restrained ember/frost VFX accents) under a disciplined 3-color lighting hierarchy.

### Defect 2 — Baked-In AI Text & Upscaled Raster Diffusion Wordmark (**FAIL**)
- **Upscaled Raster `logo.webp`:** Every banner, capsule, event card, screenshot corner watermark, playable header, and video end-slate stretched the raster diffusion image `asset-workbench/royal-menu-v4/runtime/logo.webp` up to `1,460px` wide, introducing soft raster upscale blur and dark blue ribbon mud.
- **Root Fix (Phase 3):** Construct a custom, razor-sharp **scalable vector SVG wordmark & emblem lockup** (`store-creatives/brand/fortress-wordmark.svg`) with high-contrast forged-gold bevel geometry and deep obsidian silhouette separation that scales cleanly from `4320x1080` down to `462x174` (occupying `38%–42%` width on Small Capsule).

### Defect 3 — Cheap SaaS / Web-Banner Screenshot Overlays (**FAIL**)
- **Boxed Headers & Glowing Pill Badges:** `capture-engine.mjs` shoved gameplay down below a `236px–336px` navy web banner packed with 5 competing elements: `border-radius: 999px` glowing CSS pill badges, multi-font `Cinzel` + `Inter` title/subtitle stacks, horizontal gold divider bars, and corner logo stamps.
- **Embarrassing Internal A/B Labels Shipped on Art:** Variant B screenshots literally printed `"VARIANT B • IMPACT HOOK"`, `"VARIANT B • ELEMENTS"`, and `"VARIANT B • BOSS RAID"` inside glowing pill badges on public store screenshots.
- **Banned Buzzword & Pill Clutter in Trailers/Events:** `render-videos.mjs` injected floating rounded pill popups (`#__svo_callout__`), full-screen dark toast overlays (`#__svo_kinetic__` containing banned buzzword `"EPIC CO-OP RAIDS"`), and neon green SaaS web buttons (`PLAY FREE NOW`).
- **Root Fix (Phase 3 & 4):** Zero pill badges, zero rounded boxes, zero subheadline clutter, zero corner watermarks, zero buzzwords. Full-bleed golden-frame gameplay with a clean directional tonal gradient scrim and **one** authoritative display typeface (`Cinzel` 900 uppercase), max **3–5 words per headline**, active verb-led player outcomes (`"CARVE THE TERRAIN"`, `"CURVE EVERY SHOT"`, `"SHATTER BOSS ARMOR"`, etc.). Also enforce strict 24-bit opaque sRGB (`RGB`) on Google Play screenshots in addition to iOS.

### Defect 4 — Idle "Debug-Camera" Gameplay, Flat Stone Slabs & Lifeless UI (**FAIL**)
- **Engine Root Causes Identified in `src/render/`:**
  1. `src/render/camera.ts` hard-clamped `targetZoom` to `<= 1.45`, while `capture-engine.mjs` captured at `0.85x–1.14x`.
  2. `src/render/terrainRenderer.ts` mapped `TERRAIN_MAT.STONE` directly to bright cream `stone.webp` (`RGB ~228,218,204`) with **zero top biome turf/snow crust, zero vertical depth shading, and zero cliff-underside ambient occlusion**, producing flat white cutout blocks across `twin_towers`, `multi_tier_fortress`, `frostpeak_glacier`, `emerald_valley`, and `north_pole_citadel`.
  3. `spawnCaptureExplosion()` triggered `camera.focusImpact()` hit-stop without carving terrain or spawning combat damage popups, freezing frame-0 additive white flash orbs over targets.
  4. Battle HUD displayed default `TURN 1`, `20s`, and disabled `WAIT...` buttons; Story Campaign displayed `0/20` stars (`0` progress); Armory/Wardrobe screenshots captured zoomed-out desktop grids illegible on mobile search cards.
- **Root Fix (Phase 2):** Upgrade `TerrainRenderer`, `CameraController`, `BattleRenderer`, and `BattleScene` DEV/E2E staging hooks: add 3D directional terrain strata shading + stone-ledge biome crust + cliff underside AO, unlock cinematic camera framing (`1.65x–2.35x` rule-of-thirds hero framing), carve real scorched craters with mid-air painted elemental bursts + flying debris + unit recoil/knockback + floating `-420 CRITICAL!` telemetry + authentic mid-match turn/timer/loadout states, and stage focused high-DPI showcase framing for Arsenal, Heroes, and populated Campaign progress.

### Defect 5 — Lazy Center-Cropped Capsules (**FAIL**)
- `banner-apple-header` (`4320x1080`) vertically chopped a 16:9 image (`top: -44%; height: 192%`), decapitating towers. `capsule-steam-small` (`462x174`) buried a dim center-cropped landscape under an `84.8%`-wide raster logo.
- **Root Fix (Phase 3):** Dedicated aspect-ratio-native multi-layer compositions (`bg` + `midground` + `hero cutout` + `vfx accent` + `SVG wordmark`) custom-staged for `4320x1080`, `1024x500`, `1232x706`, `920x430`, `600x900`, and `462x174` (with Small Capsule vector wordmark strictly `38%–42%` of width beside a bold hero cutout).

### Defect 6 — Slideshow / Sinusoidal-Drift / Linear-Pan Video Motion (**FAIL**)
- `render-videos.mjs` opened on a slow `0.63s` zoomed-out aim (delaying first impact to `1.92s`), held `5.5s–8.5s` single-camera stretches, used unmotivated `Math.sin` back-and-forth `smoothDrift()` and a constant-speed linear pan (`390 + frac * 780`), covered cuts with diagonal yellow canvas wipes, and interrupted gameplay with dark full-screen toast cards.
- **Root Fix (Phase 4):** True `0.0s` cold open mid-flight into a massive `0.45s` crater-carving explosion; rhythmic `1.6s–3.0s` cuts quantized directly to 125 BPM musical downbeats and impact transients; weighted cubic-bezier/spring camera tracking + damped-harmonic impact trauma shake; razor-sharp `<= 3-word` editorial title punches (and 100% pure review-compliant live gameplay on Apple App Previews).

### Defect 7 — Toy Oscillator "Beep-Boop" Audio (**FAIL**)
- `playable-preview/playable.js` drove BGM via `window.setInterval(tick, 220)` playing bare unmodulated `sine`, `triangle`, and `sawtooth` oscillators plus raw white-noise bursts.
- `score-and-master-audio.py` sliced arbitrary non-beat-aligned offsets from `public/audio/*.mp3` and synthesized bare `np.sin` chords, charge beeps, and fanfare notes without room acoustics, sub-bass transient shaping, or pre-impact foley layers.
- **Root Fix (Phase 4):** Engineer a beat-locked 125 BPM hybrid orchestral + studio percussion score combining beat-synced `public/audio/*.mp3` orchestral stems with multi-layered sub-bass, transient-shaped war-drums/taikos, stereo FDN room reverb, risers, and 4-layer physical combat foley (doppler ballistic whistle + transient black-powder crack + resonant mortar body + stone/ice debris scatter tail) synced within `±1 frame` of logged events, `-5.0 dB` sidechain ducking, and `-14.0 LUFS` / `<= -1.0 dBTP` mastering. Upgrade `playable-preview` with genuine WebAudio convolution room impulse reverb + multi-oscillator filtered orchestral/percussion ensemble & layered foley synthesis.

### Defect 8 — Thumbnail Mud (**FAIL**)
- Confirmed on `v0-storefront-thumbnail-audit.png` across all three simulated storefront surfaces (`64x64px`, `150px`, `231x87px`).
- **Root Fix (Phases 2–5):** Enforce figure-ground luminance separation (dark obsidian/navy grounds vs warm sunlit gold/fire focal subjects), `1.75x–2.35x` gameplay framing so focal combat action occupies `30%–50%` of frame area, bold vector wordmark contrast, and automated + Adversarial Critic verification at actual 1x thumbnail scale.

---

## 3. Quarantined Inventory & Rebuild Queue

- **Archived Assets & Simulations:** `store-creatives/iterations/v0-rejected-slop/`
- **Machine-Readable Defect Log:** `store-creatives/audit-defects.json` (35 audited items, 0 passed, 35 queued for ground-up rebuild)
- **Scripts Queued for Complete Replacement:**
  1. `store-creatives/pipeline/capture-engine.mjs`
  2. `store-creatives/pipeline/assemble-nb3-and-brands.py`
  3. `store-creatives/pipeline/composite-brands.mjs`
  4. `store-creatives/pipeline/render-videos.mjs`
  5. `store-creatives/pipeline/score-and-master-audio.py`
  6. `store-creatives/playable-preview/playable.js` (+ `index.html` & `playable.css`)
