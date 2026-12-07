# Self-Hosted Email Service (Stalwart Mail Server)

Fortress AI uses a self-hosted **Stalwart Mail Server** container running alongside the backend on the production VPS (`31.220.31.218`) to send transactional authentication & security emails (`noreply@fortressbattle.com`) and receive compliance/support mailboxes (`admin@`, `postmaster@`, `security@`, `privacy@`, `support@`, `dmarc@`).

## Architecture

- **Mail Server Container:** `fortress-stalwart-mail` (`stalwartlabs/stalwart:latest`, RocksDB embedded store) deployed at `/opt/stalwart-mail/docker-compose.yml` (template in [`deploy/mail/docker-compose.yml`](../deploy/mail/docker-compose.yml)).
- **Ports:**
  - `25/tcp` — Inbound/outbound SMTP MX
  - `465/tcp` — SMTPS submission (implicit TLS)
  - `587/tcp` — SMTP submission (STARTTLS — used by `fortress-backend` over `127.0.0.1:587`)
  - `993/tcp` — IMAPS (mailbox access)
  - `8085/tcp` — Internal-only Stalwart WebAdmin & JMAP (routed by Coolify Traefik at `https://mail.fortressbattle.com` via [`deploy/mail/stalwart-traefik.yaml`](../deploy/mail/stalwart-traefik.yaml))
- **TLS Sync:** `/opt/stalwart-mail/sync-traefik-cert.py` runs every 15 minutes via `/etc/cron.d/fortress-stalwart-cert-sync` to copy Traefik's auto-renewed Let's Encrypt certificate for `mail.fortressbattle.com` into Stalwart's certificate store.
- **Backend Integration:** [`server/email.ts`](../server/email.ts) sends mail via Nodemailer using `SMTP_*` variables in `server/.env`. When `SMTP_HOST` is omitted in local dev or tests, messages are captured safely in memory without external delivery.
- **Credentials Storage:** Production admin and SMTP credentials live strictly on the VPS in root-only `/root/fortress-mail-credentials.txt` (mode `600`) and `claw`-owned `/home/claw/Fortress-AI/server/.env` (mode `600`). Never commit them to Git.

## Required Hostinger DNS Records (`fortressbattle.com`)

Add these records in your Hostinger DNS panel so external providers (Gmail, Outlook, iCloud) accept mail from `fortressbattle.com` without flagging it as spam:

| Type | Name / Host | Value | Priority / TTL |
| :--- | :--- | :--- | :--- |
| `A` | `mail` | `31.220.31.218` | Default |
| `MX` | `@` | `mail.fortressbattle.com` | Priority `10` |
| `TXT` | `@` | `v=spf1 mx -all` | Default |
| `TXT` | `mail` | `v=spf1 a -all` | Default |
| `TXT` | `_dmarc` | `v=DMARC1; p=quarantine; rua=mailto:dmarc@fortressbattle.com` | Default |
| `TXT` | `v1-ed25519-20261207._domainkey` | `v=DKIM1; k=ed25519; h=sha256; p=O10bfIyOdr6dDUFyhp5er7fni4bYJBBL/AAacbYWLvQ=` | Default |
| `TXT` | `v1-rsa-20261207._domainkey` | `v=DKIM1; k=rsa; h=sha256; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAv4S4e8jEKPspky/AI5oPdbaYQS7mUNV1XyQ9XQXMMcdqZTtCUARG2FaETKTIlAWqoQ21JOWgSUI5342/IhyJTnJBDB5W5zXky16m0kpJXCLKiajOr6H2caoX7FvN82JJqGJoIfCRQ3t3n9n0yHTgWm8lMXV6VDz7L/1eH3xr+/eqEDqfYdW5Us2Lgm0BmAM19QT2WT8FMZhPI30Gt4XOb9qv8/vcLfBODI+66J2MSyKPEBOqrdNtZrMMG2M9TmNd1aKfoBqt/dRU0oOlkUeBUzaCvYz1HLTW/iPe6Rf8G3foEuXK87FetlWn0OZYsjQSSYLaer637SWA3UujGdayUwIDAQAB` | Default |

> Once DNS has propagated and tested clean via `mail-tester.com`, you can tighten DMARC from `p=quarantine` to `p=reject`, and set `SMTP_TLS_REJECT_UNAUTHORIZED=true` in `server/.env` once Let's Encrypt has issued the certificate for `mail.fortressbattle.com`.

## Required VPS Reverse DNS (PTR)

In your **VPS hosting control panel** (hPanel → VPS → Overview / PTR Record), change the reverse DNS (PTR) for `31.220.31.218` from `srv312350.hstgr.cloud` to:

```
mail.fortressbattle.com
```

Verify once propagated:

```bash
dig +short -x 31.220.31.218
# Expected: mail.fortressbattle.com.
```

## Implemented Email Flows

- **Email Verification:** Automatically queued on `POST /api/auth/register`; resendable via `POST /api/auth/verify-email/resend`; confirmed via single-use hashed token on `POST /api/auth/verify-email/confirm` (flips `email_verified = 1`).
- **Password Reset:** Requested via `POST /api/auth/password-reset/request` (anti-enumeration generic 200 response); confirmed via `POST /api/auth/password-reset/confirm` (30-minute single-use token, revokes all active sessions).
- **Security Alerts:** Sent asynchronously on password reset completion, "Sign out other devices" (`POST /api/auth/logout-all`), and account deletion requests (`POST /api/privacy/delete`).
- **COPPA Protection:** Under-13 Kid-Safe Mode accounts are excluded from all email collection and delivery.
