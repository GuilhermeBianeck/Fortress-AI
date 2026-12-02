# Product Requirements Document (PRD): Identity, Analytics, Anti-Cheat, Legal Policies, GDPR (RGPD) & US Compliance

- **Product:** Fortress AI — Royal Artillery War (`www.fortressbattle.com` / `api.fortressbattle.com`)
- **Document Version:** 1.0
- **Status:** Draft for Engineering & Legal Review
- **Last Updated:** 2026-12-02
- **Scope:** Production readiness gaps across Authentication & Accounts, User Information & Profile, Player Statistics & Telemetry, Anti-Cheat & Economy Security, Legal Policies, EU/EEA/UK GDPR (RGPD), and US Federal & State Compliance.

> **Legal Notice:** This PRD defines product, UX, security, and engineering requirements for regulatory readiness. Final legal policies, Data Processing Agreements (DPAs), Data Protection Impact Assessments (DPIAs), and jurisdiction-specific terms must be reviewed and approved by qualified EU and US privacy/gaming counsel before commercial monetization launch.

---

## 1. Executive Summary & Current-State Gap Audit

Fortress AI currently delivers a verified 60 Hz deterministic 2D ballistic artillery core (`src/core/`), a live Vercel frontend (`https://www.fortressbattle.com`), and an authoritative Node/Express/WebSocket backend (`https://api.fortressbattle.com`, `server/`). However, it is **not yet commercially launch-ready** for public accounts, real-money monetization, ranked PvP, or international distribution across the EU/EEA and United States.

### Concrete Codebase Gaps Identified Today

| Domain | Current State in Repo | Commercial / Legal Risk |
|---|---|---|
| **Login & Identity** | No login system. `server/roomManager.ts` accepts any client-supplied `HELLO.playerId` string unauthenticated. Callsign is stored only in `localStorage` (`fortress_ai_callsign`). | Trivial account/slot hijacking in live PvP rooms; clearing browser storage destroys all player progress; zero cross-device continuity. |
| **User Profile & Economy Persistence** | `src/economy/profileStore.ts` stores Gold, Gems, owned cosmetics, Battle Pass XP, quests, and `MockCheckoutProvider` entirely in browser `localStorage` (`fortress_ai:profile:v1`). | Any user can edit `localStorage` in DevTools to grant unlimited Gems/cosmetics; real-money purchases cannot be trusted client-side. |
| **Anti-Cheat & Production Hardening** | `src/app/BattleScene.tsx` exposes `window.__FORTRESS_DEBUG__` (including `forcePlayerWin()` and `executeCommand()`) in production builds. `server/roomManager.ts` lacks WS payload size caps, rate limiting, and strict schema validation. | Clients can invoke debug win hooks, flood rooms/chat, inject `NaN`/`Infinity` values, or run external ballistic aimbots against client-visible terrain & wind data. |
| **User Statistics & Telemetry** | No persistent career stats, MMR/ranked history, match replays, or operational/product analytics pipeline. Legacy `server/data/events.jsonl` is unused. | Blind to retention, crash rates, weapon balance in live PvP, abuse patterns, and conversion metrics; players have no career profile or leaderboards. |
| **Policies & Legal Center** | Zero Terms of Service, Privacy Policy, Cookie Policy, Refund Policy, Community Guidelines, or versioned clickwrap acceptance. | Unenforceable terms, payment processor rejection (Stripe/Apple/Google), and statutory non-compliance in EU and US. |
| **EU/EEA/UK RGPD (GDPR)** | No Consent Management Platform (CMP), no age of digital consent gate, no DSAR Export/Delete endpoints, no retention TTLs, no Art. 22 automated-ban human review workflow. | Exposure to GDPR fines (up to €20M or 4% global turnover) and ePrivacy enforcement. |
| **United States Compliance** | No COPPA neutral age gate or under-13 kid-safe mode; no CCPA/CPRA & multi-state privacy disclosures; no `Sec-GPC: 1` Global Privacy Control handling; no PCI-DSS real payment adapter or sales tax; no CVAA chat accessibility audit. | FTC COPPA & dark-pattern enforcement, California CPPA penalties, ADA/CVAA risk, and payment compliance failures. |

---

## 2. Target Architecture Principles

1. **Server-Authoritative Identity & Economy:** The browser is an untrusted display/input client. Accounts, balances, inventories, purchases, match outcomes, MMR, and sanctions are owned exclusively by the backend database (`PostgreSQL` recommended for multi-region scale, or `SQLite` WAL for single-node MVP under `FORTRESS_DB_PATH`).
2. **Privacy by Design & Default:** Collect the minimum personal data strictly needed. Separate **Operational Gameplay Data** (necessary to run matches/accounts) from **Optional Analytics** (strictly opt-in in EEA/UK; opt-out + GPC honored in US).
3. **Zero-P2W Integrity:** Real-money spending remains strictly cosmetic; anti-cheat and monetization systems must never grant combat stat advantages.
4. **Auditable Append-Only Ledgers:** Currency credits/debits, consent receipts, policy acceptances, purchase webhooks, and moderation sanctions are immutable append-only records.

---

## 3. Pillar 1 — Login, Authentication & User Information

### 3.1 Goals
- Enable frictionless onboarding (instant Guest play) with seamless upgrade to a persistent cross-device account.
- Eliminate `HELLO.playerId` impersonation in `server/roomManager.ts`.
- Give players full self-service control over their personal information, security sessions, and linked logins.

### 3.2 Authentication Flows

| Requirement ID | Requirement | Details & Acceptance Criteria |
|---|---|---|
| **AUTH-01** | **Instant Guest Session (Cryptographic)** | First-time players receive a server-issued `account_id` (UUIDv7) + 256-bit cryptographically random bearer token stored only as an `Argon2id` or `SHA-256` hash server-side. Client never chooses `playerId`. |
| **AUTH-02** | **Account Registration & Upgrade** | Guests can upgrade to a full account without losing Gold, Gems, cosmetics, Battle Pass, or stats. Supported methods: **Email Magic Link / Email + Password (Argon2id)**, **Passkeys (WebAuthn)**, and OAuth 2.0 / OIDC (**Google**, **Discord**, **Apple** — mandatory if shipping on iOS). |
| **AUTH-03** | **Session & WebSocket Auth** | REST auth issues short-lived signed JWT access tokens (`15 min`) + rotating `HttpOnly`, `Secure`, `SameSite=Lax` refresh tokens (`30 days`). WebSocket `HELLO` requires a valid signed short-lived WS ticket (`POST /api/auth/ws-ticket`, single-use, 30s TTL) instead of trusting a raw `playerId`. |
| **AUTH-04** | **Account Security Controls** | Rate-limited login/reset endpoints, brute-force lockout/exponential backoff, optional TOTP 2FA, "Active Sessions" viewer with "Sign out all devices", and security alert emails on password/email change or new device login. |
| **AUTH-05** | **Age Gate Before Account / Consent** | Neutral birth-month/year (or full DOB where required) age gate presented before account creation or telemetry opt-in. Enforces COPPA (<13 US) and GDPR Art. 8 (13–16 EU member state) rules automatically (see Sections 7 & 8). |

### 3.3 User Information & Profile Management

| Requirement ID | Field / Capability | Rules & Constraints |
|---|---|---|
| **PROF-01** | **Public Player Profile** | `display_name` (3–18 chars, Unicode-normalized, profanity/homoglyph filtered, 14-day rename cooldown), numeric discriminator (`#1234`) for uniqueness, selected King skin & crest, rank tier, and career summary stats. |
| **PROF-02** | **Private Account Information** | Verified email address (encrypted/access-controlled), linked OAuth providers, country/jurisdiction code (derived at signup for legal regime routing, never precise GPS), age-tier flag (`child_under_13`, `teen_minor`, `adult` — store age bracket/verification status rather than raw DOB wherever legally permitted to minimize PII). |
| **PROF-03** | **Communication & Privacy Preferences** | Per-account toggles for: Gameplay Analytics, Crash Diagnostics, Product Emails (strictly opt-in, default OFF), Chat Visibility (`Everyone` / `Friends` / `Emotes Only`), and Online Status. |
| **PROF-04** | **Blocked / Muted Players** | Players can mute or block another player in 2 clicks from lobby or battle HUD; persists server-side across sessions. |

### 3.4 Minimum Core Data Schema (Relational)
- `accounts` (`id`, `role`, `status`, `age_tier`, `jurisdiction_country`, `jurisdiction_region`, `email_normalized`, `email_verified_at`, `password_hash`, `created_at`, `deleted_at`, `purge_after`)
- `auth_identities` (`id`, `account_id`, `provider`, `provider_subject`, `created_at`)
- `auth_sessions` (`id`, `account_id`, `refresh_token_hash`, `device_label`, `ip_hash`, `expires_at`, `revoked_at`)
- `profiles` (`account_id`, `display_name`, `discriminator`, `rename_cooldown_until`, `loadout_json`, `owned_cosmetics_json`, `updated_at`)
- `consent_records` (`id`, `account_id`, `policy_type`, `policy_version`, `accepted`, `preferences_json`, `source`, `ip_truncated`, `created_at`)

---

## 4. Pillar 2 — User Tracking, Player Statistics & Telemetry

### 4.1 Strict Separation of Data Categories
To satisfy GDPR/ePrivacy and US state privacy laws cleanly, telemetry is split into **two isolated pipelines**:

1. **Pipeline A — Essential Gameplay & Operational Data (No ad-consent required):**
   - Server-authoritative match results, career stats, MMR, weapon win-rate telemetry (aggregated/pseudonymized), server errors, WebSocket disconnect/desync diagnostics, and anti-cheat signals.
2. **Pipeline B — Optional Product & Behavioral Analytics (Consent-Gated):**
   - Screen navigation funnels, Store browsing heatmaps, marketing attribution/UTM parameters, A/B UI experiments, and session cohorts.
   - **Hard Gate:** Pipeline B MUST NOT initialize, transmit, or store identifiers if: (a) user is in EEA/UK/Switzerland without affirmative opt-in, (b) user is flagged `child_under_13`, or (c) browser sends `Sec-GPC: 1` / user opted out in US!

### 4.2 Player Career & Match Statistics (User-Facing)

| Requirement ID | Feature | Metrics & Requirements |
|---|---|---|
| **STAT-01** | **Career Dashboard** | Matches played, Wins / Losses / Draws, Win %, Total Damage Dealt, Average Damage per Turn, Shot Accuracy %, Direct Hits, High-Angle Hits (+15%), Pitfall KOs, Elemental Reactions triggered, Boss Raid Clears, Current & Best Win Streak, Total Time Played. |
| **STAT-02** | **Per-Weapon Mastery Stats** | Breakdown across all 12 weapons (`mortar`, `cluster_bomb`, `bunker_buster`, `scatter_cannon`, `boomerang`, `oil_canister`, `tesla_coil`, `freeze_ray`, `air_strike`, `ricochet_disc`, `gravity_mortar`, `gravity_well`): matches used, shots fired, hit rate, avg damage, pitfall KOs. |
| **STAT-03** | **Match History & Deterministic Replays** | Persist last 50 matches per player with `match_id`, mode (`1v1`, `2v2`, `boss_raid`, `skirmish`), `map_id`, `seed`, participants, turn count, final `stateHash`, reward breakdown, and compact `GameCommand[]` log (~2–5 KB per match!) allowing exact deterministic replay verification in-browser! |
| **STAT-04** | **Competitive Rating & Leaderboards** | Glicko-2 or Elo MMR per PvP queue (`1v1 Ranked`, `2v2 Ranked`), seasonal rank tiers (Bronze → Grand Sovereign), placement matches, and paginated global/regional leaderboards (players can opt out of public leaderboard display). |

### 4.3 Product, Economy & Ops Analytics (Internal)

| Event Group | Key Events | Purpose |
|---|---|---|
| **Acquisition & Onboarding** | `app_loaded`, `age_gate_completed`, `guest_created`, `account_upgraded`, `first_match_started`, `first_shot_fired`, `first_match_completed` | Measure D1/D7/D30 retention and drop-off points. |
| **Gameplay & Balance** | `match_completed` (map, mode, duration, turns, winner, weapon pick/win, pitfall rate, sudden death rate), `boss_phase_reached` | Continuous weapon & map balance monitoring (mirrors `sim:balance` in live play). |
| **Technical & Network Health** | `ws_connected`, `ws_disconnected`, `ws_rtt_bucket`, `state_hash_mismatch`, `snapshot_resync`, `client_fps_bucket`, `js_error` | Detect regressions, mobile performance drops, and netcode desyncs early. |
| **Economy & Store (Zero-P2W)** | `store_viewed`, `item_preview_fired`, `checkout_started`, `checkout_completed`, `checkout_failed`, `bp_tier_claimed`, `quest_claimed` | Monitor currency sinks/faucets, refund/failure rates, and cosmetic engagement. |

### 4.4 Engineering Requirements for Telemetry
- **No Raw PII in Events:** Never send email, raw IP, passwords, or exact DOB in analytics payloads; use rotating pseudonymous `analytics_id` separate from `account_id`.
- **Schema Validation & Batching:** Strictly typed event schema (Zod) with `sendBeacon` / batched HTTPS ingestion (`POST /api/telemetry/batch`), server-side stripping of unknown fields, and rate limiting.

---

## 5. Pillar 3 — Anti-Cheat, Fair Play & Economy Security

### 5.1 Threat Model for Fortress AI

Because Fortress AI is a browser-based 2D turn-based artillery game using deterministic client-side prediction/rendering, the primary real-world attack vectors are:

| Threat Vector | Severity | Attack Mechanism | Required Mitigation |
|---|---|---|---|
| **1. Production Debug Backdoor** | **P0 Critical** | Calling `window.__FORTRESS_DEBUG__.forcePlayerWin()` or `executeCommand()` in DevTools (`BattleScene.tsx:224`). | Gate `__FORTRESS_DEBUG__` behind `import.meta.env.MODE !== 'production' && import.meta.env.VITE_ENABLE_DEBUG === 'true'` so Vite tree-shakes it completely from production bundles. |
| **2. Unauthenticated Slot Hijacking** | **P0 Critical** | Sending `HELLO { playerId: "p_1" }` in `server/roomManager.ts:104` to take over an opponent's live socket and forfeit/sabotage their turn. | Require single-use signed WS auth ticket bound to authenticated `account_id`; reject duplicate takeover unless authenticated by the same account. |
| **3. Client-Side Economy Tampering** | **P0 Critical** | Editing `localStorage` (`fortress_ai:profile:v1`) to grant infinite Gems/Gold/Skins or replaying `MockCheckoutProvider`. | Move `CurrencyLedger`, `StoreService`, `BattlePassService`, `QuestService`, and inventory **100% server-side**. Disable `MockCheckoutProvider` in production builds; grant Gems exclusively via signed server payment webhooks (Stripe/Paddle/Apple/Google). |
| **4. WebSocket Fuzzing & DoS** | **P0 Critical** | Oversized WS frames, room-spam, chat flooding, `NaN`/`Infinity` angles/powers, negative `steps`, or unauthorized `unitId`. | Configure `WebSocketServer({ maxPayload: 16 * 1024 })`, strict Zod validation on every `ClientMessage`, per-IP & per-account token-bucket rate limits (e.g., max 12 commands/sec, 3 chat msgs/5s, 2 rooms/min), finite number bounds checks, and strict server turn/AP/cooldown authority. |
| **5. External Aimbot / Ballistic Solver Overlay** | **P1 High** | Reading canvas memory, WS messages (`wind`, `terrainRle`, unit coords), or browser extension computing exact `(angleDeg, power)` using `simulateBallisticShot()` automatically every turn. | Multi-layered detection & deterrence (see Section 5.2 below). |
| **6. Desync / State Manipulation** | **P1 High** | Modifying local JS physics to misreport outcomes or trigger constant `REQUEST_SNAPSHOT` spam. | Server executes the sole canonical `GameEngine` and determines match winner, damage, and rewards. Client `stateHash` is strictly for client self-healing; rate-limit `REQUEST_SNAPSHOT` (max 1 per 5s) and flag accounts with abnormal mismatch spikes. |
| **7. Win-Trading, Smurfing & Griefing** | **P2 Medium** | Queuing alt accounts together in private/ranked rooms to farm XP/Quests/MMR, or intentional self-pitfalls / AFK stalling. | Separate Ranked (matchmade only, no friend-code MMR gain) from Private Rooms (capped daily XP/quest credit); detect repeated ultra-short forfeits/self-KOs between same account/IP/subnet pairs; escalate AFK turn-timeout penalties. |

### 5.2 Aimbot & Solver Detection Architecture (Turn-Based Ballistics)
In a deterministic browser game, client-side obfuscation alone cannot stop a determined cheat — **server-side behavioral telemetry and replay forensics** are essential:

1. **Aim-Input & Precision Telemetry (Non-Intrusive):**
   - Collect per-shot statistical features server-side (derived from `GAME_COMMAND` stream + server timestamps):
     - Exact direct-hit rate across long distances (`> 700px`), high wind (`|wind| >= 5.0`), and elevation deltas (`|dy| > 120px`).
     - First-shot accuracy (hitting exact target on shot #1 with no bracketing/calibration shot).
     - Time-to-fire consistency (bot-like fixed latency or sub-human `AIM` → `FIRE` timing after wind changes).
     - Exact decimal angle/power entropy (e.g., repeated unnatural precision like `43.7° / 71.4` matching an ideal solver root to `< 0.2%` error across 10+ consecutive shots).
2. **Server-Side Replay Scoring (Cheat Trust Score):**
   - Run an asynchronous post-match heuristic analyzer on flagged ranked matches comparing player shots against our own `ballisticsSolver.ts` ideal solutions.
   - Maintain a rolling **Fair-Play Risk Score** per account (never ban on a single lucky shot — require multi-match statistical confidence, e.g., $p < 10^{-6}$ over $\ge 10$ matches).
3. **Zero-Trust Enforcement & GDPR Art. 22 Safeguard:**
   - **Tier 1 (Low Risk):** Silent flag + match replay queued for audit.
   - **Tier 2 (Medium Risk):** Temporary ranked queue cooldown or shadow-review pool + automated integrity verification.
   - **Tier 3 (High Confidence):** Account suspension / permanent ranked ban + leaderboard removal — **MUST include human-review verification before permanent ban and an in-app Ban Appeal workflow** (required under GDPR Art. 22 for automated decisions with legal/significant effects, especially when paid cosmetics are locked!).
4. **Hardening & Transport Security:**
   - Strict `Content-Security-Policy` (CSP), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, HTTPS/WSS-only with HSTS, CORS locked exclusively to production origins, and WebSocket `Origin` header validation in `server/index.ts` (currently Express checks CORS on HTTP, but `WebSocketServer` `verifyClient` / upgrade handler must also enforce `ALLOWED_ORIGINS`!).

---

## 6. Pillar 4 — Legal Policies & Trust Center

### 6.1 Required Public Documents
All policies must be accessible without login via clean routes (`/legal/terms`, `/legal/privacy`, `/legal/cookies`, `/legal/refunds`, `/legal/fair-play`, `/legal/accessibility`) and linked persistently from the Main Menu footer, Account/Settings modal, and Checkout modal:

1. **Terms of Service (ToS) & End-User License Agreement (EULA):**
   - Eligibility & minimum age rules by jurisdiction.
   - License scope for virtual currency (`Gems` / `Gold`) and cosmetics: revocable limited license, no real-world monetary value, non-transferable, Zero-P2W promise.
   - Anti-cheat, fair play, chat conduct, account suspension/termination rules, and appeal process.
   - Intellectual property, user feedback license, limitation of liability, dispute resolution (compliant with EU consumer rights — mandatory US arbitration clauses must carve out EU/UK consumers and include a 30-day opt-out).
2. **Privacy Policy (Layered & Plain Language):**
   - Data Controller identity, legal entity name, physical business address, privacy contact (`privacy@fortressbattle.com`), and EU/UK Representative / DPO contact (if applicable).
   - Clear table of data categories, processing purposes, lawful bases (GDPR Art. 6), retention periods, and recipients/sub-processors (e.g., Vercel, VPS infrastructure provider, Stripe/Paddle, OAuth providers, email provider).
   - International data transfer mechanisms (EU-US Data Privacy Framework / Standard Contractual Clauses).
   - Dedicated sections for **EEA/UK Rights (GDPR)** and **US State Privacy Rights (California, Virginia, Colorado, Connecticut, Texas, etc.)** + **Children's Privacy (COPPA)**.
3. **Cookie & Local Storage Policy:**
   - Explicit itemized table listing every cookie and `localStorage` key (name, provider, purpose, duration, Essential vs Optional classification).
4. **Refund, Billing & Virtual Goods Policy:**
   - Clear USD/EUR tax-inclusive (EU) or tax-disclosed (US) pricing before checkout.
   - **EU Consumer Rights Directive (2011/83/EU):** Explicit checkbox before checkout acknowledging immediate digital delivery of Gems/cosmetics and consenting to waive the 14-day right of withdrawal once Gems are credited, while honoring statutory remedies for defective/undelivered items.
   - Chargeback fraud handling & minor unauthorized purchase review policy.
5. **Community Guidelines, Moderation & Fair Play Policy:**
   - Prohibited chat/callsign content (hate speech, harassment, slurs, doxxing, scams, illegal content), chat reporting flow, mute/ban escalation ladder, and appeal SLA (e.g., 7 business days).
6. **Security & Responsible Disclosure (`/.well-known/security.txt`):**
   - Contact email (`security@fortressbattle.com`), PGP key, and safe-harbor disclosure policy.

### 6.2 Clickwrap & Policy Versioning Requirements
- **POL-01:** Users must affirmatively accept ToS + Privacy Policy (unchecked checkbox or explicit "I Agree" action, never passive browsewrap) on account registration and before any real-money purchase.
- **POL-02:** Every acceptance is recorded in `consent_records` with `policy_version` (e.g., `tos-2026-12-01`), UTC timestamp, and account ID.
- **POL-03:** Material policy updates trigger a re-consent interstitial modal upon next login (with a clear summary of changes and 30-day advance email notice for active registered users).

---

## 7. Pillar 5 — RGPD / GDPR & UK/EEA Compliance

Applicable whenever Fortress AI offers gameplay or monetization to players in the EU, EEA, or UK (GDPR Art. 3(2) extraterritorial scope).

### 7.1 Lawful Basis Matrix (GDPR Art. 6)

| Processing Activity | Data Involved | Lawful Basis | Notes |
|---|---|---|---|
| Account login, profile, PvP rooms, match persistence | `account_id`, email, OAuth subject, callsign, stats, loadout | **Contract — Art. 6(1)(b)** | Strictly necessary to deliver the requested game service. |
| Real-money Gem purchases & receipts | Order ID, payment provider token, billing country, tax invoice | **Contract — Art. 6(1)(b)** & **Legal Obligation — Art. 6(1)(c)** | Tax/accounting retention mandated by law (7–10 years). |
| Anti-cheat, rate limiting, DDoS/fraud defense, server logs | IP hash, command telemetry, match replay, risk score | **Legitimate Interest — Art. 6(1)(f)** | Document Legitimate Interest Assessment (LIA) + Art. 22 human appeal safeguard. |
| Optional product analytics, funnels, A/B testing | Pseudonymous `analytics_id`, screen/click events | **Consent — Art. 6(1)(a)** | Strictly opt-in via CMP; default OFF in EEA/UK. |
| Marketing / release newsletters | Email address, preference flag | **Consent — Art. 6(1)(a)** | Double opt-in + 1-click unsubscribe in every email. |

### 7.2 Consent Management Platform (CMP) & ePrivacy Directive
- **GDPR-01:** Detect EEA/UK/CH visitors server-side via edge geo-header (e.g., Vercel `x-vercel-ip-country`) and display a compliant Cookie/Storage Consent Banner on first visit **before** loading any non-essential script or telemetry.
- **GDPR-02:** Banner MUST provide **equal visual prominence** for **"Accept All"**, **"Reject All"**, and **"Manage Preferences"** on the first layer (no dark patterns, no pre-ticked boxes, no hidden reject links).
- **GDPR-03:** Users can change or withdraw consent at any time with the same ease via a persistent **"Privacy & Cookie Settings"** button in the Main Menu & Settings modal.
- **GDPR-04:** Strictly necessary client storage (`audio_settings`, active auth cookie, CSRF token, consent choice itself) works even when all optional cookies/telemetry are rejected.

### 7.3 Data Subject Access Rights (DSAR) — Self-Service & 30-Day Statutory SLA

| Right | GDPR Article | Product & Engineering Requirement |
|---|---|---|
| **Access & Data Portability** | Art. 15 & 20 | Self-service **"Download My Data"** button in Account Settings (`POST /api/privacy/export`). Generates a password-protected or signed time-limited download (JSON + human-readable summary) containing profile, stats, match history, owned items, currency ledger, consent records, and chat messages within 24 hours (max 30 days). |
| **Rectification** | Art. 16 | Self-service editing of email, display name, and preferences directly in Account Settings. |
| **Erasure ("Right to be Forgotten")** | Art. 17 | Self-service **"Delete Account"** button (`POST /api/privacy/delete`) with re-authentication and optional 14-day cancellation grace period. Upon purge: hard-delete email, OAuth links, password hash, IP logs, sessions, and free-text chat; replace display name in historical matches with `"Deleted Commander"`; retain ONLY legally required billing/tax records in an isolated finance table (Art. 17(3)(b)). |
| **Restriction & Objection** | Art. 18 & 21 | Self-service opt-out of optional analytics/profiling; support workflow to freeze processing during disputes. |
| **Automated Decision-Making** | Art. 22 | Any automated anti-cheat sanction impacting account access or paid cosmetics must notify the player of the reason category and provide a **human-reviewed appeal** within 14 days. |

### 7.4 Data Retention & Automated Purging Schedule (Art. 5(1)(e))

| Data Category | Retention Period | Automated Disposal Method |
|---|---|---|
| Raw IP addresses in access/security logs | 30 days (hashed immediately for rate-limiting) | Daily cron log rotation & shred |
| Expired/revoked auth sessions & WS tickets | 7 days post-expiry | Daily DB purge job |
| In-game lobby/match chat logs | 90 days (unless preserved for active abuse report) | Daily DB purge job |
| Inactive anonymous Guest accounts (0 purchases) | 180 days of inactivity | Automated deletion job |
| Optional product analytics events | 13 months max (aggregated thereafter) | Automated partition drop |
| Deleted user PII after grace period | 0 days post-14-day grace window | Irreversible wipe + anonymization |
| Paid transaction & tax invoices | 7–10 years (statutory tax law) | Isolated finance archive, purged on expiry |

### 7.5 Governance, Age Consent & Incident Readiness
- **Art. 8 Digital Age of Consent:** Respect EU member-state thresholds (13–16 years, defaulting to 16 where unmapped): users below threshold cannot enable optional tracking, marketing, or public free-text chat without Verifiable Parental Consent (VPC).
- **Art. 30 Record of Processing Activities (RoPA):** Maintain an internal `docs/compliance/ropa.md` listing every processing flow, lawful basis, retention, and sub-processor.
- **Art. 35 Data Protection Impact Assessment (DPIA):** Complete a DPIA prior to enabling automated behavioral anti-cheat profiling or large-scale telemetry.
- **Art. 28 Sub-Processor DPAs & Chapter V Transfers:** Execute DPAs with Vercel, VPS provider, Stripe/Paddle, email/auth providers, and analytics vendors; rely on EU-US Data Privacy Framework (DPF) certification or 2021 EU Standard Contractual Clauses (SCCs) + Transfer Impact Assessment (TIA).
- **Art. 33–34 Breach Notification Runbook:** Documented incident response SLA capable of notifying the lead Supervisory Authority within **72 hours** of awareness and affected players without undue delay for high-risk breaches.

---

## 8. Pillar 6 — United States Compliance (Federal & State)

### 8.1 COPPA — Children's Online Privacy Protection Act (Federal, Under 13)
Because Fortress AI features charming cartoon medieval kings and accessible gameplay that may attract players under 13, **COPPA compliance is a strict P0 launch blocker in the United States**:

- **US-COPPA-01 (Neutral Age Gate):** On first launch (or account creation), ask for birth month & year with blank inputs and neutral wording ("Enter your birth month and year to continue"). Prevent trivial back-button bypass during the same session via a strictly necessary local flag (never storing raw DOB in plain cookies).
- **US-COPPA-02 (Restricted Kid-Safe Mode for `< 13`):** If the user indicates age `< 13` (without Verifiable Parental Consent):
  - **Zero PII Collection:** No email registration, no OAuth linking, no persistent behavioral/advertising IDs.
  - **Zero Optional Analytics:** Pipeline B completely disabled (`disabled_reason: "coppa"`).
  - **Zero Free-Text Chat / Custom Callsigns:** Assign a safe preset Royal Title (e.g., `"Royal Knight 482"`) and restrict communication strictly to the 6 safe visual **Quick-Emotes** (no free-text lobby/match chat!).
  - **Zero Real-Money Purchases Without VPC:** Hide or parent-gate real-money Gem store checkout until Verifiable Parental Consent (e.g., parent email + credit-card micro-authorization or KWS/Privo VPC verification) is completed.
- **US-COPPA-03 (Parental Rights):** Parents who grant VPC can inspect their child's collected data, revoke consent, disable features, and request immediate deletion via a dedicated Parental Controls portal / `privacy@fortressbattle.com`.

### 8.2 CCPA / CPRA (California) & Multi-State US Privacy Laws
Design a single unified US privacy layer that meets the strictest common denominator across **California (CCPA/CPRA), Virginia (VCDPA), Colorado (CPA), Connecticut (CTDPA), Utah (UCPA), Texas (TDPSA), Oregon (OCPA), Montana (MTCDPA), New Jersey (NJDPA), Delaware, Maryland, and Minnesota**:

- **US-PRIV-01 (Global Privacy Control — Mandatory Technical Signal):**
  - Read `navigator.globalPrivacyControl === true` on client AND `Sec-GPC: 1` HTTP header on server.
  - Automatically treat GPC as a valid opt-out of sale/sharing and targeted analytics **without showing friction prompts**, persist the state for that session/account, and show a subtle confirmation badge (`"GPC Opt-Out Signal Honored"`) in Privacy Settings.
- **US-PRIV-02 ("Your Privacy Choices" Link & Notice at Collection):**
  - Persistent footer & settings link titled **"Your Privacy Choices"** (with the California opt-out icon) opening the US Privacy Controls modal.
  - Clear Notice at Collection at signup/checkout explaining categories of personal info collected, retention, and explicit attestation if Fortress AI does not sell personal data.
- **US-PRIV-03 (Consumer Rights Portal — 45-Day Statutory SLA):**
  - Reuse the unified DSAR engine from Section 7.3 to support Right to Know/Access, Right to Delete, Right to Correct, Right to Opt-Out of Sale/Sharing/Profiling, Right to Limit Sensitive Personal Information, and **Right to Non-Discrimination** (opting out of analytics NEVER degrades gameplay, matchmaking, rewards, or pricing!).
- **US-PRIV-04 (Teen Protections — Ages 13–17):**
  - Default OFF for any cross-context sharing, targeted ads, or behavioral profiling for users aged 13–17 (affirmative opt-in required for 13–15 in CA, and 13–17 in states like CO/CT/MD/NJ).

### 8.3 FTC Consumer Protection, Virtual Currency & Payments
- **US-FTC-01 (No Dark Patterns / Transparent Pricing):** Always display exact USD prices clearly next to Gem bundles; clearly separate free earned Gold from purchased Gems; never use fake scarcity timers, pre-checked upsells, or deceptive "confirmshaming" copy.
- **US-FTC-02 (ROSCA Compliance for Any Future Subscriptions):** If a recurring Season Pass subscription is ever introduced, clearly disclose recurring price/cadence before payment, collect separate express informed consent, and provide **1-click online cancellation** in Account Settings.
- **US-FTC-03 (Zero Loot Boxes / Gambling Avoidance):** Preserve Fortress AI's current direct-purchase transparent cosmetic catalog (never sell randomized paid loot boxes), keeping the product cleanly outside state gambling scrutiny and platform odds-disclosure mandates.
- **US-PAY-01 (PCI-DSS & Sales Tax Nexus):**
  - Replace `MockCheckoutProvider` in production with a PCI-DSS Level 1 hosted processor (**Stripe Checkout + Stripe Tax** or **Paddle Merchant of Record**). Fortress AI servers must NEVER receive, log, or store raw credit card numbers or CVV.
  - Collect billing ZIP/state at checkout via the payment provider for automated US economic-nexus sales tax calculation and remittance across all applicable states.

### 8.4 Accessibility (ADA / CVAA) & DMCA Safe Harbor
- **US-ACC-01 (CVAA Chat Accessibility — Mandatory for US Video Game Chat):**
  - Lobby and battle text chat + quick-emote menus MUST meet **WCAG 2.1 Level AA**: full keyboard navigation (`Tab`/`Enter`/`Esc`), ARIA live regions (`role="log"`, `aria-live="polite"`), high contrast (`>= 4.5:1`), visible focus rings, and scalable text without layout breakage.
- **US-DMCA-01 (DMCA Safe Harbor — 17 U.S.C. § 512):**
  - Register a Designated DMCA Agent with the US Copyright Office (`$6` filing) and publish notice-and-takedown instructions in `/legal/terms` if user-generated content (chat, custom guild names, custom avatars) is supported.
- **US-BREACH-01 (State Breach Notification Readiness):**
  - Incident response runbook covers state-level notification clocks (strictest: 30 days, e.g., FL/CO/WA) and state Attorney General reporting thresholds.

---

## 9. Prioritized Delivery Roadmap & Acceptance Gates

### Phase P0 — Commercial & Legal Launch Blockers (Must Ship Before Public Accounts or Real Money)
1. **Production Security & Auth Hardening:**
   - Strip `window.__FORTRESS_DEBUG__` from production builds (`BattleScene.tsx`).
   - Implement server-side Account Auth (Guest cryptographic token + Email/OAuth upgrade) and signed single-use WS tickets for `HELLO` (`server/roomManager.ts`).
   - Add WebSocket `maxPayload` (`16 KB`), `Origin` verification, strict Zod validation on every `ClientMessage`, and per-IP/account rate limiting.
2. **Server-Authoritative Economy & Real Payments:**
   - Move `CurrencyLedger`, inventory, Store, Battle Pass, and Quests to server DB; remove `MockCheckoutProvider` from production builds and integrate Stripe Checkout + Stripe Tax (or Paddle) with signed webhook idempotency.
3. **Compliance & Legal Baseline:**
   - Publish lawyer-reviewed ToS, Privacy Policy, Cookie Policy, Refund Policy, and Community Guidelines with versioned clickwrap logging.
   - Launch **Neutral Age Gate** + **COPPA Kid-Safe Mode (<13)** (no tracking, no free-text chat, preset callsign, parent-gated store).
   - Launch **EU/UK CMP Banner** (equal Accept/Reject, blocks non-essential telemetry before opt-in) + **US `Sec-GPC: 1` automatic honoring** + **"Your Privacy Choices"** modal.
   - Ship self-service **DSAR Account Export (JSON)** & **Account Deletion** with automated retention TTL cron jobs.

### Phase P1 — Player Retention, Competitive Integrity & Fair Play
1. **Player Statistics & Match History:**
   - Persist server-authoritative match results, career stats, per-weapon mastery stats, compact deterministic command replays, and 1v1/2v2 MMR leaderboards.
2. **Anti-Cheat Telemetry & Moderation:**
   - Implement server-side post-match ballistic anomaly scoring (comparing shots against `ballisticsSolver.ts`), rate-limited `REQUEST_SNAPSHOT` monitoring, in-game player report/mute/block, profanity filter, and human-reviewed Ban Appeal portal (GDPR Art. 22).
3. **Consent-Gated Product Analytics & CVAA Audit:**
   - Launch batched Pipeline B telemetry (strictly behind CMP/COPPA/GPC gates) and complete WCAG 2.1 AA / CVAA accessibility pass on lobby chat and HUD controls.

### Phase P2 — Scale, Governance & Audit Readiness
1. **Governance Documentation:** Complete formal RoPA (GDPR Art. 30), DPIA (GDPR Art. 35) for anti-cheat profiling, signed Sub-Processor DPAs, and `/.well-known/security.txt`.
2. **Enterprise Ops:** Migrate single-node SQLite to managed PostgreSQL + Redis pub/sub when scaling past 1 authoritative game server node; rehearse 72-hour breach response & backup restoration drills quarterly.

---

## 10. Verification & Compliance Acceptance Checklist

Before flipping real-money payments or public EU/US marketing live, QA and Engineering must pass automated verification tests for:
- [ ] **Auth Hijack Test:** Unauthenticated or mismatched `HELLO` WS handshake is rejected (`4401` / `ERROR`).
- [ ] **Prod Debug Strip Test:** `window.__FORTRESS_DEBUG__` is `undefined` in `dist/` production bundle.
- [ ] **Economy Integrity Test:** Mutating `localStorage` does not alter server-verified Gold, Gems, or equipped cosmetics in PvP.
- [ ] **WS Fuzz & Rate-Limit Test:** Oversized frames (`> 16 KB`), `NaN`/`Infinity` fire commands, and >20 msg/sec bursts are rejected/throttled without crashing the room.
- [ ] **Zero-Pre-Consent Test (EEA):** Playwright test from simulated EU locale verifies 0 optional analytics requests fire before clicking "Accept All", and 0 fire after clicking "Reject All".
- [ ] **GPC Signal Test (US):** Browser sending `Sec-GPC: 1` / `navigator.globalPrivacyControl = true` automatically opts out Pipeline B telemetry and displays `"GPC Opt-Out Signal Honored"`.
- [ ] **COPPA Under-13 Test:** Selecting age `< 13` disables free-text chat, assigns a preset callsign, blocks optional analytics, and hides/gates paid Gem checkout.
- [ ] **DSAR Roundtrip Test:** Export returns complete user JSON; Delete wipes PII after grace window while preserving anonymized match records and isolated tax ledger.
