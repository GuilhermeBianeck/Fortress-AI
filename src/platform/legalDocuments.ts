// Legal Policies & Trust Center content for Fortress Battle — Royal Artillery War.
// Covers Terms of Service / EULA (including Final Sales, Anti-Chargeback, Account Rules,
// Pricing Errors & Liability), Layered Privacy Policy (GDPR/RGPD + US CCPA/COPPA),
// Complete Cookie & Local Storage Inventory, Refunds & EU Digital Delivery Waiver,
// Fair Play & Anti-Cheat (with GDPR Art. 22 Human Appeals), and CVAA / WCAG 2.1 AA Accessibility.

import { POLICY_VERSIONS, type PolicyType } from '@shared/platformTypes';

export interface LegalDocumentSection {
  heading: string;
  body: string[];
}

export interface LegalDocument {
  id: PolicyType;
  slug: string;
  title: string;
  shortTitle: string;
  version: string;
  summary: string;
  sections: LegalDocumentSection[];
}

export const POLICY_PATH_TO_TYPE: Record<string, PolicyType> = {
  '/tos': 'terms',
  '/terms': 'terms',
  '/privacy': 'privacy',
  '/refund-policy': 'refunds',
  '/cookies': 'cookies',
  '/fair-play': 'fairPlay',
  '/accessibility': 'accessibility',
};

export const POLICY_TYPE_TO_PATH: Record<PolicyType, string> = {
  terms: '/tos',
  privacy: '/privacy',
  cookies: '/cookies',
  refunds: '/refund-policy',
  fairPlay: '/fair-play',
  accessibility: '/accessibility',
};

export function resolvePolicyFromPathname(pathname: string): PolicyType | null {
  const normalized = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  return POLICY_PATH_TO_TYPE[normalized] ?? null;
}

export const LEGAL_DOCUMENTS: Record<PolicyType, LegalDocument> = {
  terms: {
    id: 'terms',
    slug: '/tos',
    title: 'Terms of Service & End-User License Agreement',
    shortTitle: 'Terms',
    version: POLICY_VERSIONS.terms,
    summary:
      'Governs access to Fortress Battle, player accounts, virtual cosmetics, Zero-P2W commitments, final digital sales, anti-chargeback rules, fair play, and dispute resolution.',
    sections: [
      {
        heading: '1. Binding Agreement & Operator',
        body: [
          'Fortress Battle (www.fortressbattle.com / api.fortressbattle.com) is operated by Make A Block ("Fortress Battle Operations", "we", "us"). By accessing the platform, playing a match, registering an account, or purchasing virtual goods, you agree to be bound by these Terms of Service and our Privacy & Refund Policies.',
          'Material updates to these Terms take effect upon publication and trigger an in-app re-acceptance prompt for registered players.',
        ],
      },
      {
        heading: '2. Eligibility, Age Requirements & Account Security',
        body: [
          'You must meet the minimum digital consent age in your jurisdiction to create a registered email account (13+ in the United States under COPPA; 13–16 in the EU/EEA/UK depending on member state). Players under 13 may play only in Kid-Safe Guest Mode, which disables free-text chat, optional tracking, public leaderboards, and unverified real-money purchases.',
          'You are strictly responsible for maintaining the confidentiality of your login credentials and for all activity conducted under your account. Selling, renting, sharing, or operating multiple accounts to manipulate Ranked MMR, leaderboards, or event rewards is prohibited and may result in permanent suspension.',
        ],
      },
      {
        heading: '3. Virtual Currency, Pricing & Zero Pay-to-Win Guarantee',
        body: [
          'Gold, Gems, heroes, skins, pets, and Battle Pass rewards are limited, revocable, non-transferable digital licenses with zero real-world monetary value outside Fortress Battle and cannot be exchanged for cash.',
          'Fortress Battle enforces a strict Zero-P2W architecture: paid Gems and Royal Store items are purely cosmetic and never modify HP, damage, blast radius, AP, wind, or trajectory accuracy.',
          'Virtual item pricing, store rotations, and game balance parameters may be updated at any time. In the event of an obvious pricing, typographical, or checkout crediting error, we reserve the right to cancel or correct the order and refund any mistaken charge.',
        ],
      },
      {
        heading: '4. Final Digital Sales & Anti-Chargeback Enforcement',
        body: [
          'All completed purchases of Gems and digital items are final and non-refundable except as required by mandatory consumer protection law (see our Refund Policy at /refund-policy).',
          'Initiating an unauthorized payment chargeback or payment reversal for delivered virtual goods is a violation of these Terms and authorizes us to immediately suspend your account and revoke credited virtual currency or cosmetics until resolved.',
        ],
      },
      {
        heading: '5. Fair Play, Anti-Cheat & Termination',
        body: [
          'External ballistic solvers, aimbots, packet tampering, automation bots, slot hijacking, win-trading, harassment, hate speech, and exploit abuse are strictly prohibited.',
          'We may suspend, mute, or terminate accounts that violate these Terms. Players impacted by automated anti-cheat flags have the right to human-reviewed appeal via Account → Fair Play or privacy@fortressbattle.com.',
        ],
      },
      {
        heading: '6. Intellectual Property, Disclaimer & Limitation of Liability',
        body: [
          'All artwork, audio, Living King rigs, and engine code belong to Make A Block / Fortress Battle and its licensors. DMCA / copyright takedown notices (17 U.S.C. § 512) may be sent to legal@fortressbattle.com.',
          'Fortress Battle is provided on an "AS IS" and "AS AVAILABLE" basis without warranty of uninterrupted uptime. To the maximum extent permitted by applicable law, our aggregate liability for any claim arising from the service is limited to the total amount you paid to Fortress Battle in the 12 months preceding the claim.',
          'Mandatory statutory consumer protection rights in the EU, UK, Brazil, and US states remain unaffected by any limitation of liability or dispute clause.',
        ],
      },
    ],
  },
  privacy: {
    id: 'privacy',
    slug: '/privacy',
    title: 'Privacy Policy (EU/UK GDPR & US Privacy Notice)',
    shortTitle: 'Privacy',
    version: POLICY_VERSIONS.privacy,
    summary:
      'Explains what personal data we collect, our lawful bases under GDPR (RGPD), COPPA under-13 safeguards, CCPA/CPRA rights, and how we honor Global Privacy Control (GPC).',
    sections: [
      {
        heading: '1. Data Controller & Contact',
        body: [
          'Make A Block — Fortress Battle Operations (www.fortressbattle.com / api.fortressbattle.com). Privacy & DSAR inquiries: privacy@fortressbattle.com. Security reports: security@fortressbattle.com. Legal inquiries: legal@fortressbattle.com.',
        ],
      },
      {
        heading: '2. Categories of Data & Lawful Bases (GDPR Art. 6)',
        body: [
          'Essential Account & Gameplay Data (Contract — Art. 6(1)(b)): Account ID, optional email address, salted scrypt password hash, display name, career stats, MMR, match command replays, and owned cosmetics.',
          'Security, Anti-Bot & Fair Play Telemetry (Legitimate Interest — Art. 6(1)(f)): Truncated IP rate-limit hashes, session logs, bot-prevention verification signals, and post-match statistical shot anomaly scores (with Art. 22 human appeal).',
          'Optional Product Analytics (Explicit Consent — Art. 6(1)(a)): Pseudonymous funnel and gameplay telemetry (screen views, match flow, store interactions) used to fix drop-offs and improve balance. Strictly OFF by default, disabled for under-13 players, and automatically opted out when Sec-GPC: 1 is detected.',
          'Optional Marketing Dispatches (Explicit Consent — Art. 6(1)(a)): Expansion launches, seasonal Battle Pass updates, and weekend events sent only when you opt in, with RFC 8058 1-click unsubscribe in every email.',
          'Age Verification Minimization: Birth month/year submitted in the Neutral Age Gate is evaluated in memory and discarded immediately — we store ONLY an age bracket (child_under_13, teen_13_17, or adult).',
        ],
      },
      {
        heading: '3. EU/EEA/UK RGPD Rights (30-Day SLA)',
        body: [
          'You have the right to Access & Data Portability (Art. 15 & 20 — self-service JSON download in Account → Privacy), Rectification (Art. 16), Erasure ("Right to be Forgotten", Art. 17), Restriction/Objection (Art. 18 & 21), Withdraw Consent at any time, Human Review of automated sanctions (Art. 22), and to lodge a complaint with your Supervisory Authority.',
        ],
      },
      {
        heading: '4. United States Privacy Rights (CCPA/CPRA, VCDPA, CPA, CTDPA, TDPSA & COPPA)',
        body: [
          'We do NOT sell your personal information for monetary consideration and do NOT engage in cross-context behavioral advertising.',
          'We automatically detect and honor Global Privacy Control (Sec-GPC: 1 / navigator.globalPrivacyControl) signals with zero friction.',
          'US residents may exercise Right to Know, Delete, Correct, Opt-Out, and Non-Discrimination directly in Account → Privacy (45-day statutory SLA). Under-13 children are protected under COPPA Kid-Safe Mode.',
        ],
      },
      {
        heading: '5. Retention & Infrastructure Sub-Processors',
        body: [
          'Sub-processors: Vercel (web frontend CDN), our dedicated VPS host (game server, SQLite database, and self-hosted Stalwart mail server — no third-party email marketing vendors receive your address), Cloudflare Turnstile (optional invisible anti-bot verification on web auth forms), Apple App Store & Google Play (native mobile In-App Purchase billing & tax processing), RevenueCat (mobile IAP receipt validation and cross-device purchase restoration), and PCI-DSS Level 1 web payment processors for web purchases (we never see or store raw card numbers).',
          'Retention: Expired sessions & auth email tokens purged at 7 days; raw IP logs at 30 days; inactive zero-purchase guests at 180 days; optional analytics at 13 months; statutory tax invoices archived 7–10 years isolated from deleted PII.',
        ],
      },
    ],
  },
  cookies: {
    id: 'cookies',
    slug: '/cookies',
    title: 'Cookie & Local Storage Policy',
    shortTitle: 'Cookies',
    version: POLICY_VERSIONS.cookies,
    summary:
      'Complete transparent inventory of strictly necessary cookies/storage vs optional consent-gated analytics. Zero third-party advertising cookies.',
    sections: [
      {
        heading: '1. Strictly Necessary Cookies & Local Storage (Always Active)',
        body: [
          'fortress_sid (HttpOnly, Secure, SameSite cookie, 30 days): Authenticates your active server session.',
          'fortress_ai_session_token_v1 (localStorage): Cross-origin bearer session fallback so your login persists cleanly between www.fortressbattle.com and api.fortressbattle.com.',
          'fortress_ai_compliance_v1 (localStorage): Stores your cookie consent choice, Terms acceptance status, GPC state, and age-tier restriction flag.',
          'fortress_ai_callsign (localStorage): Remembers your chosen commander callsign between visits.',
          'fortress_ai_audio_settings (localStorage): Remembers your master, music, and SFX volume and mute levels.',
          'fortress_ai:profile:v1 / ledger / quests / battlepass / fortress_ai_battle_recaps_v1 (localStorage): Local offline fallback cache for skirmish cosmetics, quests, battle recaps, and settings.',
        ],
      },
      {
        heading: '2. Optional Analytics & Diagnostics (Consent-Gated)',
        body: [
          'We do NOT load third-party ad trackers, Meta Pixels, or cross-site advertising cookies. Optional first-party gameplay and funnel analytics use a rotating pseudonymous analytics_id and NEVER transmit before explicit opt-in, nor when Sec-GPC: 1 or COPPA Kid-Safe Mode is active.',
          'You may withdraw consent or adjust preferences at any time via "Cookie Settings" on the Main Menu or Account → Privacy.',
        ],
      },
      {
        heading: '3. Bot Protection Verification',
        body: [
          'Where enabled on registration or password recovery forms, Cloudflare Turnstile performs privacy-preserving human verification without setting cross-site advertising cookies.',
        ],
      },
    ],
  },
  refunds: {
    id: 'refunds',
    slug: '/refund-policy',
    title: 'Refund, Billing & Virtual Goods Policy',
    shortTitle: 'Refunds',
    version: POLICY_VERSIONS.refunds,
    summary:
      'Finality of digital sales, Apple App Store & Google Play IAP refund rules, Restore Purchases, anti-chargeback terms, and EU 14-day digital withdrawal waiver.',
    sections: [
      {
        heading: '1. Finality of Digital Sales & Platform Billing Channels',
        body: [
          'All Gem bundles display exact localized pricing prior to confirmation. On iOS devices, In-App Purchases are processed exclusively through Apple App Store (StoreKit 2). On Android devices, In-App Purchases are processed exclusively through Google Play Billing. On web browsers, eligible web checkouts are processed through PCI-DSS Level 1 providers. Fortress Battle never collects, logs, or stores credit card numbers or CVV codes.',
          'Because Gems and cosmetic items are digital content delivered immediately to your account, all completed sales are final and non-refundable except where required by applicable consumer law, duplicate billing, or verified non-delivery. You may sync prior purchases across reinstalls or devices at any time using the in-app "Restore Purchases" button in the Royal Gem Vault.',
        ],
      },
      {
        heading: '2. App Store, Google Play & EU/UK Consumer Refund Requests',
        body: [
          'Purchases made via Apple App Store are billed by Apple and subject to Apple Media Services Terms — refund requests for iOS purchases must be submitted directly to Apple via reportaproblem.apple.com.',
          'Purchases made via Google Play are billed by Google and subject to Google Play Refund Policies — refund requests for Android purchases may be submitted via Google Play Order History or by emailing billing@fortressbattle.com with your GPA order ID.',
          'Under the EU Consumer Rights Directive (2011/83/EU) and UK Consumer Contracts Regulations, digital content delivered immediately may waive the 14-day cooling-off period only with your express prior consent. Statutory consumer remedies for defective, duplicate, or undelivered digital items are always fully honored.',
        ],
      },
      {
        heading: '3. Chargebacks, Pricing Errors & Unauthorized Minor Purchases',
        body: [
          'Contact billing@fortressbattle.com before initiating any payment dispute — we investigate and resolve duplicate or erroneous charges promptly. Unauthorized chargebacks for delivered Gems violate our Terms and result in account suspension and virtual currency clawback.',
          'Paid checkout is locked in Kid-Safe Mode (<13) without Verifiable Parental Consent. For billing support or unauthorized minor purchase reviews, email billing@fortressbattle.com with your order ID.',
        ],
      },
    ],
  },
  fairPlay: {
    id: 'fairPlay',
    slug: '/fair-play',
    title: 'Fair Play, Community Guidelines & Anti-Cheat Policy',
    shortTitle: 'Fair Play',
    version: POLICY_VERSIONS.fairPlay,
    summary:
      'Server-authoritative fair play rules, chat moderation, player reporting, and GDPR Art. 22 human-reviewed appeals.',
    sections: [
      {
        heading: '1. Server-Authoritative Integrity',
        body: [
          'All online PvP physics, terrain destruction, wind, AP costs, turn timers, and damage run on our authoritative server. Client debug hooks are stripped from production builds.',
          'Incoming WebSocket commands are schema-validated, bounded, rate-limited, and tied to single-use cryptographic auth tickets.',
        ],
      },
      {
        heading: '2. Post-Match Statistical Anti-Cheat & Human Appeals (GDPR Art. 22)',
        body: [
          'Completed PvP matches may be analyzed server-side for non-human ballistic solver patterns (e.g., robotic aim latency and sustained high-wind unbracketed precision). We never install invasive kernel drivers.',
          'High-confidence anomalies enter human review before permanent sanction. Any flagged player can submit an in-app appeal under Account → Fair Play for human review within 14 days.',
        ],
      },
      {
        heading: '3. Respectful Community & Chat Moderation',
        body: [
          'Harassment, hate speech, slurs, threats, spam, and personal information sharing are prohibited. Automated profanity filtering protects lobby chat, and players can mute, block, or report others directly in the Lobby.',
        ],
      },
    ],
  },
  accessibility: {
    id: 'accessibility',
    slug: '/accessibility',
    title: 'Accessibility Statement (WCAG 2.1 AA & US CVAA)',
    shortTitle: 'Accessibility',
    version: POLICY_VERSIONS.accessibility,
    summary:
      'Commitment to accessible gaming menus, keyboard navigation, high-contrast HUDs, and CVAA-compliant lobby chat.',
    sections: [
      {
        heading: '1. Standards & US CVAA Chat Compliance',
        body: [
          'Fortress Battle targets WCAG 2.1 Level AA across menus, account controls, store, legal policies, and in-game communication UI in alignment with the US 21st Century Communications and Video Accessibility Act (CVAA).',
          'Lobby chat logs expose ARIA live regions (role="log", aria-live="polite"), keyboard-navigable controls, visible focus indicators, and quick-emote alternatives.',
        ],
      },
      {
        heading: '2. Feedback & Assistance',
        body: [
          'If you encounter an accessibility barrier, please contact accessibility@fortressbattle.com with details of your assistive technology and browser.',
        ],
      },
    ],
  },
};
