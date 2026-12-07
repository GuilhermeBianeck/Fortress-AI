// Legal Policies & Trust Center content for Fortress Battle — Royal Artillery War.
// Covers Terms of Service / EULA, Layered Privacy Policy (GDPR/RGPD + US CCPA/COPPA),
// Cookie & Local Storage Inventory, Refunds & EU Digital Delivery Waiver,
// Fair Play & Anti-Cheat (with GDPR Art. 22 Human Appeals), and CVAA / WCAG 2.1 AA Accessibility.

import { POLICY_VERSIONS, type PolicyType } from '@shared/platformTypes';

export interface LegalDocumentSection {
  heading: string;
  body: string[];
}

export interface LegalDocument {
  id: PolicyType;
  title: string;
  shortTitle: string;
  version: string;
  summary: string;
  sections: LegalDocumentSection[];
}

export const LEGAL_DOCUMENTS: Record<PolicyType, LegalDocument> = {
  terms: {
    id: 'terms',
    title: 'Terms of Service & End-User License Agreement',
    shortTitle: 'Terms',
    version: POLICY_VERSIONS.terms,
    summary:
      'Governs access to Fortress Battle, player accounts, virtual cosmetics, Zero-P2W commitments, fair play, and dispute resolution.',
    sections: [
      {
        heading: '1. Eligibility & Age Requirements',
        body: [
          'You must meet the minimum digital consent age in your jurisdiction to create a registered email account (13+ in the United States under COPPA; 13–16 in the EU/EEA/UK depending on member state).',
          'Players under 13 may play in Kid-Safe Guest Mode, which disables free-text chat, optional tracking, public leaderboards, and unverified real-money purchases.',
        ],
      },
      {
        heading: '2. Virtual Currency & Zero Pay-to-Win Guarantee',
        body: [
          'Gold and Gems are limited, revocable, non-transferable virtual licenses with no cash value outside Fortress Battle.',
          'Fortress Battle enforces a strict Zero-P2W architecture: paid Gems and Royal Store items are purely cosmetic and never modify HP, damage, blast radius, AP, wind, or trajectory accuracy.',
        ],
      },
      {
        heading: '3. Fair Play, Anti-Cheat & Conduct',
        body: [
          'External ballistic solvers, aimbots, packet tampering, slot hijacking, win-trading, harassment, hate speech, and abuse of bugs are strictly prohibited.',
          'Sanctions may range from chat mutes to permanent ranked bans. Players impacted by automated anti-cheat flags have the right to human-reviewed appeal via the Fair Play tab or privacy@fortressbattle.com.',
        ],
      },
      {
        heading: '4. Intellectual Property & DMCA (17 U.S.C. § 512)',
        body: [
          'All artwork, audio, Living King rigs, and engine code belong to Fortress Battle and its licensors. Copyright takedown notices may be sent to legal@fortressbattle.com.',
          'Mandatory consumer protection rights in the EU, UK, and US states remain unaffected by any limitation of liability or dispute clause.',
        ],
      },
    ],
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy (EU/UK GDPR & US Privacy Notice)',
    shortTitle: 'Privacy',
    version: POLICY_VERSIONS.privacy,
    summary:
      'Explains what personal data we collect, our lawful bases under GDPR (RGPD), COPPA under-13 safeguards, CCPA/CPRA rights, and how we honor Global Privacy Control (GPC).',
    sections: [
      {
        heading: '1. Data Controller & Contact',
        body: [
          'Fortress Battle Operations (www.fortressbattle.com / api.fortressbattle.com). Privacy & DSAR inquiries: privacy@fortressbattle.com. Security reports: security@fortressbattle.com.',
        ],
      },
      {
        heading: '2. Categories of Data & Lawful Bases (GDPR Art. 6)',
        body: [
          'Essential Account & Gameplay Data (Contract — Art. 6(1)(b)): Account ID, optional email, salted scrypt password hash, display name, career stats, MMR, match command replays, and owned cosmetics.',
          'Security & Fair Play Telemetry (Legitimate Interest — Art. 6(1)(f)): Truncated IP rate-limit hashes, session logs, and post-match statistical shot anomaly scores (with Art. 22 human appeal).',
          'Optional Product Analytics (Explicit Consent — Art. 6(1)(a)): Pseudonymous navigation/store telemetry. Strictly OFF by default in EU/EEA/UK, disabled for under-13 players, and automatically opted out when Sec-GPC: 1 is detected.',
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
        heading: '5. Retention & Sub-Processors',
        body: [
          'Infrastructure sub-processors: Vercel (frontend CDN), dedicated EU/US VPS host (game server & SQLite database), and Stripe/Paddle (PCI-DSS Level 1 payment & tax processing; we never see raw card numbers).',
          'Retention: Expired sessions purged at 7 days; raw IP logs at 30 days; inactive zero-purchase guests at 180 days; optional analytics at 13 months; statutory tax invoices archived 7–10 years isolated from deleted PII.',
        ],
      },
    ],
  },
  cookies: {
    id: 'cookies',
    title: 'Cookie & Local Storage Policy',
    shortTitle: 'Cookies',
    version: POLICY_VERSIONS.cookies,
    summary:
      'Complete transparent inventory of strictly necessary cookies/storage vs optional analytics.',
    sections: [
      {
        heading: '1. Strictly Necessary Storage (Always Active)',
        body: [
          'fortress_sid (HttpOnly, Secure, SameSite cookie / bearer token, 30 days): Authenticates your active session.',
          'fortress_ai_audio_settings (localStorage): Remembers your master/music/SFX mute and volume levels.',
          'fortress_ai_compliance_v1 (localStorage): Stores your cookie consent choice, GPC state, and age-tier restriction flag.',
          'fortress_ai:profile:v1 (localStorage): Local offline fallback cache for skirmish cosmetics & settings.',
        ],
      },
      {
        heading: '2. Optional Analytics & Diagnostics (Consent-Gated)',
        body: [
          'Optional gameplay/navigation analytics events use a rotating pseudonymous analytics_id and NEVER transmit before explicit opt-in in EEA/UK, nor when Sec-GPC: 1 or COPPA Kid-Safe Mode is active.',
          'You may toggle optional analytics off at any time in Account → Privacy or "Your Privacy Choices".',
        ],
      },
    ],
  },
  refunds: {
    id: 'refunds',
    title: 'Refund, Billing & Virtual Goods Policy',
    shortTitle: 'Refunds',
    version: POLICY_VERSIONS.refunds,
    summary:
      'Transparent pricing, PCI-DSS Level 1 checkout, US sales tax disclosure, and EU 14-day digital withdrawal rules.',
    sections: [
      {
        heading: '1. Transparent Pricing & Payment Security',
        body: [
          'All Gem bundles display exact USD pricing before checkout. Real-money checkouts are processed exclusively by PCI-DSS Level 1 providers (Stripe / Paddle) with automatic US state sales tax calculation.',
          'Fortress Battle never collects, logs, or stores credit card numbers or CVV codes.',
        ],
      },
      {
        heading: '2. EU / UK 14-Day Right of Withdrawal Waiver',
        body: [
          'Under the EU Consumer Rights Directive (2011/83/EU), digital content delivered immediately may waive the 14-day cooling-off period only with your express prior consent. Before crediting Gems, EU/UK players must check the explicit immediate-delivery waiver box.',
          'Statutory consumer remedies for defective, duplicate, or undelivered items are always fully honored.',
        ],
      },
      {
        heading: '3. Unauthorized Minor Purchases & Support',
        body: [
          'Paid checkout is locked in Kid-Safe Mode (<13) without Verifiable Parental Consent. For billing disputes or unauthorized minor purchase reviews, contact billing@fortressbattle.com with your order ID.',
        ],
      },
    ],
  },
  fairPlay: {
    id: 'fairPlay',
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
