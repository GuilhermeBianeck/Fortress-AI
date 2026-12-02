# Record of Processing Activities (RoPA), DPIA & Incident Response Runbook

- **Controller:** Fortress AI Operations (`privacy@fortressbattle.com`)
- **Last Reviewed:** 2026-12-02
- **Scope:** `https://www.fortressbattle.com` (Frontend) & `https://api.fortressbattle.com` (Authoritative Server)

## 1. Record of Processing Activities (GDPR Art. 30)

| Processing Activity | Data Subjects | Data Categories | Lawful Basis (Art. 6) | Recipients / Sub-processors | Retention |
|---|---|---|---|---|---|
| Guest & Registered Authentication | Players | Account ID, email (optional), `scrypt` password hash, hashed session token, truncated IP hash | Art. 6(1)(b) Contract | VPS Host (`api.fortressbattle.com`) | Active account; sessions purged 7d post-expiry; zero-purchase inactive guests purged at 180d |
| Authoritative PvP & Career Stats | Players | Display name, match outcomes, weapon accuracy, MMR, compact command replay log | Art. 6(1)(b) Contract | VPS Host | Active account; anonymized (`Deleted Commander`) on Art. 17 erasure |
| Server-Side Anti-Cheat & Rate Limiting | Players | Shot timing/precision telemetry, risk score, hashed IP rate-limit counters, appeal text | Art. 6(1)(f) Legitimate Interest + Art. 22 Human Appeal | VPS Host | 12 months max for flagged reports; rate-limit buckets in-memory only |
| Cosmetic Billing & Tax Invoices | Paying Adults | Order ID, hashed account ref, USD cents, billing country, EU withdrawal waiver flag | Art. 6(1)(b) Contract & Art. 6(1)(c) Legal Obligation | Stripe / Paddle (PCI-DSS L1) | 7–10 years in isolated `f2_finance_archive` |
| Consent-Gated Product Analytics | Opted-in Adults | Pseudonymous `analytics_id`, screen/gameplay event names & non-PII counts | Art. 6(1)(a) Explicit Consent (OFF by default in EEA/UK, blocked by COPPA `<13` & US `Sec-GPC: 1`) | VPS Host | 13 months max, purged automatically |
| Consent & Policy Audit Trail | Players | Policy version, consent flags, GPC flag, jurisdiction, UTC timestamp | Art. 6(1)(c) Legal Obligation | VPS Host | Duration of account + statutory defense window |

## 2. Data Protection Impact Assessment (DPIA — GDPR Art. 35) — Anti-Cheat Profiling

- **Necessity & Proportionality:** Deterministic browser artillery games are vulnerable to external ballistic solvers. Post-match statistical scoring evaluates only gameplay command patterns (`distancePx`, `windAbs`, `directHit`, `aimToFireMs`) — zero invasive kernel drivers, zero device fingerprinting, zero background scanning.
- **Safeguards Against False Positives (Art. 22):**
  1. Requires $\ge 4$ shots and conservative multi-factor risk thresholds (`riskScore >= 0.55`).
  2. Flagged reports enter `flagged` / `under_review` queues — **never instant permanent ban of paid accounts without human review**.
  3. Players can inspect their Fair-Play Standing and submit an in-app human-review appeal (`POST /api/fair-play/appeal`).

## 3. Data Breach Notification Runbook (GDPR Art. 33–34 & US State Laws)

1. **T+0 to T+4 Hours (Containment):** Rotate compromised tokens (`f2_sessions` revocation), isolate affected host, preserve logs without tampering.
2. **T+4 to T+24 Hours (Assessment):** Quantify affected accounts, data classes exposed (confirm password hashes are salted `scrypt`, raw DOBs are never stored, raw PAN/CVV are never touched).
3. **Within 72 Hours (EU/UK GDPR Art. 33):** Notify lead Supervisory Authority (and UK ICO if applicable) unless breach is unlikely to result in risk to rights and freedoms.
4. **Without Undue Delay / Strictest US State SLA (<= 30 Days):** Notify affected players and applicable US State Attorneys General (e.g., FL, CO, WA 30-day statutory cap) with clear remediation steps.
