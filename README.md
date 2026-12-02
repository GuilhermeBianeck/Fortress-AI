<p align="center">
  <img src="public/favicon.svg" width="64" height="64" alt="Fortress AI">
</p>

<h1 align="center">Fortress AI — Royal Artillery War</h1>

<p align="center">
  <strong>Hand-crafted medieval 2D ballistic artillery warfare.</strong>
</p>

<p align="center">
  Turn-based 2D artillery combat uniting walking Living Kings, sunlit hand-painted battlefields, pixel-accurate destructible terrain, tactical AP combos, elemental reactions, Boss Raids, fair AI artillery commanders, and authoritative WebSocket PvP.
</p>

<p align="center">
  <a href="https://www.fortressbattle.com"><strong>Play Now</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/React_19-61DAFB?logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Canvas_2D-E34F26?logo=html5&logoColor=white" alt="Canvas 2D">
  <img src="https://img.shields.io/badge/WebSocket-010101?logo=websocket&logoColor=white" alt="WebSocket">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License">
</p>

---

## Features

- **Pixel-Accurate Destructible Terrain & Wind Ballistics** — Deterministic 60 Hz fixed-timestep simulation over a `Uint8Array` material terrain bitmask (soil, stone, bedrock, oil, ice, water, lava), slope-rotated weapon angle envelopes, dynamic battlefield wind, and pitfall knockouts.
- **Walking Living Kings & Hand-Painted Scenery** — Articulated royal Living Kings holding and aiming all 12 weapons across 5 painted destructible arenas (`Floating Islands`, `Twin Towers`, `Destructible Cavern`, `Narrow Bridge`, `Multi-Tier Fortress`) with dirty-rect terrain rendering and 5-stage pooled explosion VFX.
- **Tactical Arsenal, AP Combos & Elemental Reactions** — 12 distinct weapons, 6 tactical items (Dual Shot, Spread +2, Power Boost, Shield, Paper Plane Teleport, Repair), turn-delay queue management, Rage / POW Ultimates, and terrain reactions (Oil + Fire, Water + Lightning, Ice / Freeze).
- **Fair AI Commanders & PvE Boss Raid** — Non-cheating ballistic AI across 3 difficulty tiers and 3 tactical archetypes (`Sniper`, `Digger`, `Brawler`), plus a multi-phase **Iron Leviathan** Boss Raid.
- **Authoritative WebSocket Multiplayer (`:3001`)** — Shared headless `src/core/` simulation running identically on server and browser for 1v1 & 2v2 PvP rooms, turn-timer authority, canonical `stateHash` verification, reconnect snapshots, and quick-emotes/chat.
- **Mastered Royal Soundtrack & Adaptive Audio** — Original orchestrated menu intro/loop and dual battle themes (`public/audio/`) mixed through a multi-bus WebAudio engine with automatic explosion ducking and material-aware SFX.
- **Zero-P2W Royal Treasury & Progression** — Cosmetic-only Store with live Canvas rig & "Test Fire" preview, Wardrobe, 20-tier Season Battle Pass, Daily/Weekly Quests, append-only currency ledger, and sandbox Mock Checkout — strictly enforcing zero combat stat advantages on paid items.
- **Desktop & Mobile Ready** — Direct touch-drag aiming on canvas (drag farther from your King for more power `5–100`, closer for less, over your King to cancel) with exact ballistic opening trajectory preview, two-finger pinch zoom, and responsive Portrait & Landscape HUDs.

## Quick Start

```bash
# 1. Install dependencies (Node 20+ recommended)
npm install
cd server && npm install && cd ..

# 2. Optional: configure server env
cp server/.env.example server/.env

# 3. Start both Vite client (:5173) and authoritative WS server (:3001)
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite 7, TypeScript 5, Tailwind CSS 4 |
| **Rendering** | Native HTML5 Canvas 2D, offscreen dirty-rect painted terrain, articulated Living King rigs, pooled 5-stage VFX |
| **Core Engine** | Pure headless deterministic 60 Hz physics & turn engine (`src/core/`, shared by client and server) |
| **Backend** | Express 5 + `ws` authoritative room/turn server (`server/`, port `3001`, `GET /health`) |
| **Audio** | Multi-bus WebAudio mixer + mastered royal menu/battle music (`public/audio/`) |
| **Testing & QA** | Vitest (unit, physics, netcode, AI, economy, Zero-P2W), 600+ match headless balance simulator, Playwright E2E (desktop, mobile, live PvP) |

## Project Structure

```text
src/
  core/              Pure deterministic 60 Hz engine, physics, Uint8Array terrain, PRNG, stateHash
  gameplay/          Turn queue, 12 weapons, 6 items, elemental reactions, Boss Raid
  ai/                Fair ballistic solver (3 tiers × 3 archetypes)
  render/            Painted terrain renderer, parallax battlefield, camera, asset loader
  animation/         Walking Living King rigs, spring cape physics, boss & minion rigs
  vfx/               Pooled 5-stage explosion VFX, trails, bouncing debris, weather
  audio/             Multi-bus WebAudio engine, sound bank, themeMusic & menuAmbience
  economy/           Zero-P2W Store, Wardrobe, 20-tier Battle Pass, Quests, MockCheckoutProvider
  ui/                Royal Medieval War HUD, Main Menu, Lobby, Loadout, Store, Wardrobe, Pass, Quests
  app/               App shell, BattleScene (keyboard + direct touch-drag aim + pinch zoom), WS client
  sprites/           Living King cutout registry & reaction poses
  shared/            Frozen protocol, types, events, and world constants

server/              Authoritative Express + WebSocket room server (shares src/core/)
config/              JSON configs for physics, maps, weapons, items, bosses, AI, VFX, audio, store, quests
public/              Mastered audio, PWA manifest, generated weapon/UI/emote PNGs (public/visuals/)
asset-workbench/     Hand-painted battle scenery and Living King runtime cutouts
scripts/             Asset generator (scripts/generate-assets.ts)
simulations/         Headless AI-vs-AI balance runner (660 matches)
tests/               Vitest unit & integration suites
e2e/                 Playwright desktop, mobile & live 2-client PvP E2E suites
```

## Commands

| Command | Description |
|---|---|
| `npm run dev` | Run Vite client (`:5173`) and WS server (`:3001`) together |
| `npm run dev:client` | Run Vite frontend only (`:5173`) |
| `npm run dev:server` | Run authoritative WS server only (`:3001`) |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm run build` | Typecheck and build production frontend (`dist/`) |
| `npm run assets:generate` | Regenerate all 148 weapon/projectile/UI/emote PNGs & `public/assets-manifest.json` |
| `npm run test` | Run all Vitest unit, integration, and Zero-P2W tests |
| `npm run sim:balance` | Run 660 headless AI-vs-AI balance matches across all 12 weapons |
| `npm run test:e2e` | Run Playwright desktop, live 2-client PvP, and mobile E2E tests |

## Environment Variables & Deployment

Production frontend (`https://www.fortressbattle.com`) deploys via Vercel on pushes to `main`. Production backend (`https://api.fortressbattle.com`) runs from `server/` on port `3001`; see [production backend operations](docs/production-backend.md) before updating the VPS.

| Variable | Description | Default |
|---|---|---|
| `PORT` | Backend HTTP + WebSocket port | `3001` |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins | `*` (dev) |
| `VITE_SERVER_URL` | Frontend build: public backend URL (`https://api.fortressbattle.com` or `wss://...`) | Current hostname on port `3001` |

## License

[MIT](LICENSE)
