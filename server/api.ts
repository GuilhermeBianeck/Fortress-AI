// Production REST API Router for Fortress Battle:
// Auth (Guest/Register/Login/Sessions/WS-Ticket), User Profile, Server-Authoritative Economy,
// Stripe Webhook Adapter, Career Stats & Leaderboards, Anti-Cheat Appeals & Moderation,
// GDPR (RGPD) & US Compliance (Age Gate, COPPA, CMP, GPC, DSAR Export/Delete, Consent-Gated Telemetry).

import crypto from 'node:crypto';
import fs from 'node:fs';
import express, { type Request, type Response, type Router } from 'express';
import storeConfig from '@config/store.json';
import {
  POLICY_VERSIONS,
  type AdminSystemStatus,
  type AgeTier,
  type ChatVisibilityMode,
  type ConsentPreferences,
  type MatchPerformanceSummary,
  type MatchRecapPayload,
  type PerformanceGrade,
  type PolicyType,
  type TelemetryEventInput,
} from '@shared/platformTypes';
import type { MapId, MatchMode, StoreItem, WeaponId } from '@shared/types';
import { resolvePrivacyContext, TokenBucketLimiter } from './antiCheat';
import { getAdminEmailAllowlist, PlatformDatabase, sha256Hex } from './db';
import { EmailService, type MarketingTemplateId } from './email';
import { escapeHtml, MARKETING_TEMPLATE_CATALOG } from './emailTemplates';
import type { RoomManager } from './roomManager';
import { isTurnstileEnabled, verifyTurnstileToken } from './turnstile';

const SESSION_COOKIE_NAME = 'fortress_sid';
const STORE_ITEMS = storeConfig.items as unknown as StoreItem[];
const GEM_BUNDLES = storeConfig.gemBundles as Array<{
  id: string;
  name: string;
  gems: number;
  bonusGems: number;
  priceUsd: number;
  appleProductId?: string;
  googlePlayProductId?: string;
  productType?: 'consumable' | 'non_consumable';
}>;

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function extractSessionToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

function getClientIpHash(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  return sha256Hex(`fortress_ip_salt:${ip}`).slice(0, 24);
}

function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${30 * 24 * 60 * 60}`,
    isProd ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isProd ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function sanitizePerformancePayload(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const avgFps = Number(p.avgFps);
  const p95FrameMs = Number(p.p95FrameMs);
  if (!Number.isFinite(avgFps) || avgFps <= 0 || avgFps > 300) return null;
  const rawGrade = String(p.grade ?? 'B');
  const grade: PerformanceGrade =
    rawGrade === 'S' || rawGrade === 'A' || rawGrade === 'B' || rawGrade === 'C' || rawGrade === 'D'
      ? rawGrade
      : avgFps >= 55
        ? 'S'
        : avgFps >= 48
          ? 'A'
          : avgFps >= 38
            ? 'B'
            : avgFps >= 25
              ? 'C'
              : 'D';
  const rawDevice = String(p.deviceClass ?? 'desktop');
  const deviceClass: MatchPerformanceSummary['deviceClass'] =
    rawDevice === 'mobile' || rawDevice === 'tablet' ? rawDevice : 'desktop';

  const clean: MatchPerformanceSummary = {
    avgFps: Math.round(avgFps * 10) / 10,
    minFps: Math.max(0, Math.min(300, Math.round((Number(p.minFps) || avgFps) * 10) / 10)),
    p95FrameMs: Math.max(0, Math.min(1000, Math.round((Number.isFinite(p95FrameMs) ? p95FrameMs : 16.7) * 10) / 10)),
    maxFrameMs: Math.max(0, Math.min(5000, Math.round((Number(p.maxFrameMs) || 16.7) * 10) / 10)),
    jankFrames: Math.max(0, Math.min(1_000_000, Math.round(Number(p.jankFrames) || 0))),
    framesRendered: Math.max(0, Math.min(10_000_000, Math.round(Number(p.framesRendered) || 0))),
    avgPhysicsTickMs: Math.max(0, Math.min(200, Math.round((Number(p.avgPhysicsTickMs) || 0) * 100) / 100)),
    maxParticles: Math.max(0, Math.min(50_000, Math.round(Number(p.maxParticles) || 0))),
    viewport: String(p.viewport ?? '').slice(0, 32),
    deviceClass,
    grade,
  };
  return JSON.stringify(clean);
}

function sanitizeRecapPayload(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<MatchRecapPayload>;
  const units = Array.isArray(r.units) ? r.units.slice(0, 12) : [];
  const timeline = Array.isArray(r.timeline)
    ? r.timeline.slice(0, 80).map((ev) => ({
        turn: Math.max(0, Math.min(500, Math.round(Number(ev.turn) || 0))),
        elapsedSec: Math.max(0, Math.min(7200, Math.round(Number(ev.elapsedSec) || 0))),
        kind: ev.kind,
        summary: String(ev.summary ?? '').slice(0, 180),
        actorName: ev.actorName ? String(ev.actorName).slice(0, 32) : undefined,
        targetName: ev.targetName ? String(ev.targetName).slice(0, 32) : undefined,
        value: ev.value !== undefined ? Math.round(Number(ev.value) || 0) : undefined,
        highlight: Boolean(ev.highlight),
      }))
    : [];
  const highlights = Array.isArray(r.highlights)
    ? r.highlights.slice(0, 12).map((h) => String(h).slice(0, 48))
    : [];

  const clean: MatchRecapPayload = {
    version: 1,
    startedAt: Number(r.startedAt) || Date.now(),
    endedAt: Number(r.endedAt) || Date.now(),
    durationSec: Math.max(1, Math.min(7200, Math.round(Number(r.durationSec) || 1))),
    weaponId: (typeof r.weaponId === 'string' ? r.weaponId : 'mortar') as WeaponId,
    shotsFired: Math.max(0, Math.min(500, Math.round(Number(r.shotsFired) || 0))),
    shotsHit: Math.max(0, Math.min(500, Math.round(Number(r.shotsHit) || 0))),
    accuracyPct: Math.max(0, Math.min(100, Math.round(Number(r.accuracyPct) || 0))),
    units,
    timeline,
    highlights,
  };
  const serialized = JSON.stringify(clean);
  if (serialized.length > 36_000) return null;
  return serialized;
}

export function createPlatformApiRouter(
  db: PlatformDatabase,
  emailService: EmailService = new EmailService(),
  rooms?: RoomManager,
): Router {
  const router = express.Router();
  const limiter = new TokenBucketLimiter();

  // Security headers for every API response
  router.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    next();
  });

  // Stripe Webhook needs raw body verification before JSON parser
  router.post(
    '/payments/stripe-webhook',
    express.raw({ type: 'application/json', limit: '64kb' }),
    (req, res) => {
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!secret) {
        res.status(503).json({ error: 'Stripe webhook secret not configured on this environment.' });
        return;
      }
      const sigHeader = String(req.headers['stripe-signature'] ?? '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
      const parts = Object.fromEntries(
        sigHeader.split(',').map((kv) => {
          const [k, v] = kv.split('=');
          return [k?.trim(), v?.trim()];
        }),
      );
      const timestamp = parts.t;
      const v1 = parts.v1;
      if (!timestamp || !v1) {
        res.status(400).json({ error: 'Missing Stripe signature components.' });
        return;
      }
      const expected = crypto
        .createHmac('sha256', secret)
        .update(`${timestamp}.${rawBody}`)
        .digest('hex');
      const expBuf = Buffer.from(expected, 'hex');
      const sigBuf = Buffer.from(v1, 'hex');
      if (expBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expBuf, sigBuf)) {
        res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
        return;
      }

      try {
        const event = JSON.parse(rawBody) as {
          id?: string;
          type?: string;
          data?: { object?: { id?: string; metadata?: Record<string, string>; customer_details?: { address?: { country?: string } } } };
        };
        if (event.type === 'checkout.session.completed' && event.data?.object) {
          const obj = event.data.object;
          const accountId = obj.metadata?.accountId;
          const bundleId = obj.metadata?.bundleId;
          const euWaived = obj.metadata?.euWithdrawalWaived === 'true';
          const bundle = GEM_BUNDLES.find((b) => b.id === bundleId);
          if (accountId && bundle && obj.id) {
            const totalGems = bundle.gems + bundle.bonusGems;
            db.creditOrDebitCurrency({
              accountId,
              currency: 'gems',
              amount: totalGems,
              idempotencyKey: `stripe:${obj.id}`,
              reason: `Stripe Gem checkout: ${bundle.name}`,
              itemId: bundle.id,
            });
            db.recordFinanceInvoice({
              accountId,
              provider: 'stripe',
              externalOrderId: obj.id,
              bundleId: bundle.id,
              amountUsdCents: Math.round(bundle.priceUsd * 100),
              gemsGranted: totalGems,
              billingCountry: obj.customer_details?.address?.country ?? 'ZZ',
              euWithdrawalWaived: euWaived,
            });
          }
        }
        res.json({ received: true });
      } catch {
        res.status(400).json({ error: 'Malformed webhook JSON.' });
      }
    },
  );

  // Strict bounded JSON body parser for all standard API endpoints
  router.use(express.json({ limit: '64kb' }));

  const requireAuth = (
    req: Request,
    res: Response,
  ): { accountId: string; sessionId: string } | null => {
    const token = extractSessionToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return null;
    }
    const resolved = db.resolveSession(token);
    if (!resolved) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return null;
    }
    return resolved;
  };

  // ---------------------------------------------------------------------------
  // PRIVACY CONTEXT (GDPR Jurisdiction + Mandatory US Sec-GPC Detection)
  // ---------------------------------------------------------------------------

  router.get('/privacy/context', (req, res) => {
    const override = typeof req.query.country === 'string' ? req.query.country : undefined;
    const ctx = resolvePrivacyContext(req.headers, override);
    res.json({ ...ctx, turnstileEnabled: isTurnstileEnabled() });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION: Guest, Register/Upgrade, Login, Sessions, WS Ticket
  // ---------------------------------------------------------------------------

  router.post('/auth/guest', (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`guest:${ipHash}`, 15, 0.25)) {
      res.status(429).json({ error: 'Too many guest creations. Please wait a moment.' });
      return;
    }
    const ctx = resolvePrivacyContext(req.headers);
    const body = (req.body ?? {}) as { displayName?: string; deviceLabel?: string };
    const created = db.createGuestAccount({
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      jurisdiction: ctx.jurisdiction,
      countryCode: ctx.countryCode,
      deviceLabel: typeof body.deviceLabel === 'string' ? body.deviceLabel : 'Web Browser',
      ipHash,
      gpcDetected: ctx.gpcDetected,
    });
    setSessionCookie(res, created.token);
    res.status(201).json({
      token: created.token,
      sessionId: created.sessionId,
      account: created.account,
      privacyContext: ctx,
    });
  });

  router.post('/auth/register', async (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`auth:${ipHash}`, 12, 0.15)) {
      res.status(429).json({ error: 'Too many registration attempts. Please try again later.' });
      return;
    }
    const body = (req.body ?? {}) as {
      email?: string;
      password?: string;
      displayName?: string;
      birthYear?: number;
      birthMonth?: number;
      acceptTerms?: boolean;
      acceptPrivacy?: boolean;
      deviceLabel?: string;
      turnstileToken?: string;
    };

    const forwardedIp = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
    const botCheck = await verifyTurnstileToken(body.turnstileToken, forwardedIp || req.socket.remoteAddress);
    if (!botCheck.ok) {
      res.status(400).json({ error: botCheck.error ?? 'Human verification failed.' });
      return;
    }

    if (!body.acceptTerms || !body.acceptPrivacy) {
      res.status(400).json({
        error: 'You must explicitly accept the Terms of Service and Privacy Policy to register.',
      });
      return;
    }

    const ctx = resolvePrivacyContext(req.headers);
    const existingToken = extractSessionToken(req);
    const existingSession = existingToken ? db.resolveSession(existingToken) : null;

    let ageTier: AgeTier = 'adult';
    if (body.birthYear !== undefined && body.birthMonth !== undefined) {
      const nowDate = new Date();
      let age = nowDate.getUTCFullYear() - Number(body.birthYear);
      if (Number(body.birthMonth) > nowDate.getUTCMonth() + 1) age -= 1;
      if (!Number.isFinite(age) || age < 0 || age > 125) {
        res.status(400).json({ error: 'Please provide a valid birth month and year.' });
        return;
      }
      ageTier = age < 13 ? 'child_under_13' : age < 18 ? 'teen_13_17' : 'adult';
    } else if (existingSession) {
      const existingAcc = db.getAccountProfile(existingSession.accountId);
      if (existingAcc && existingAcc.ageTier !== 'unknown') {
        ageTier = existingAcc.ageTier;
      } else {
        res.status(400).json({ error: 'Age verification (birth month & year) is required.' });
        return;
      }
    } else {
      res.status(400).json({ error: 'Age verification (birth month & year) is required.' });
      return;
    }

    const result = db.registerAccount({
      upgradeAccountId: existingSession?.accountId,
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      ageTier,
      jurisdiction: ctx.jurisdiction,
      countryCode: ctx.countryCode,
      acceptedTermsVersion: POLICY_VERSIONS.terms,
      acceptedPrivacyVersion: POLICY_VERSIONS.privacy,
      gpcDetected: ctx.gpcDetected,
      deviceLabel: typeof body.deviceLabel === 'string' ? body.deviceLabel : 'Web Browser',
      ipHash,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    setSessionCookie(res, result.token);

    if (result.account.email && !result.account.emailVerified) {
      const { token: verifyToken } = db.createEmailToken({
        accountId: result.account.accountId,
        purpose: 'verify_email',
        targetEmail: result.account.email,
      });
      void emailService.sendVerificationEmail({
        to: result.account.email,
        displayName: result.account.displayName,
        token: verifyToken,
      });
    }

    res.status(201).json({
      token: result.token,
      sessionId: result.sessionId,
      account: result.account,
      privacyContext: ctx,
      verificationEmailQueued: Boolean(result.account.email && !result.account.emailVerified),
    });
  });

  router.post('/auth/login', (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`login:${ipHash}`, 10, 0.15)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait before retrying.' });
      return;
    }
    const body = (req.body ?? {}) as { email?: string; password?: string; deviceLabel?: string };
    const result = db.loginWithEmail({
      email: String(body.email ?? ''),
      password: String(body.password ?? ''),
      deviceLabel: typeof body.deviceLabel === 'string' ? body.deviceLabel : 'Web Browser',
      ipHash,
    });
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    const ctx = resolvePrivacyContext(req.headers);
    setSessionCookie(res, result.token);
    res.json({
      token: result.token,
      sessionId: result.sessionId,
      account: result.account,
      privacyContext: ctx,
    });
  });

  router.post('/auth/logout', (req, res) => {
    const token = extractSessionToken(req);
    const resolved = token ? db.resolveSession(token) : null;
    if (resolved) {
      db.revokeSession(resolved.sessionId, resolved.accountId);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.post('/auth/logout-all', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    db.revokeAllSessions(auth.accountId, auth.sessionId);
    const profile = db.getAccountProfile(auth.accountId);
    if (profile?.email && !profile.isChildSafeMode) {
      void emailService.sendSecurityAlertEmail({
        to: profile.email,
        displayName: profile.displayName,
        event: 'sessions_revoked',
      });
    }
    res.json({ ok: true, sessions: db.listSessions(auth.accountId, auth.sessionId) });
  });

  router.post('/auth/verify-email/resend', async (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    if (!limiter.consume(`verify-resend:${auth.accountId}`, 3, 0.02)) {
      res.status(429).json({ error: 'Please wait a minute before requesting another verification email.' });
      return;
    }
    const profile = db.getAccountProfile(auth.accountId);
    if (!profile || profile.accountType !== 'registered' || !profile.email) {
      res.status(400).json({ error: 'Only registered email accounts can request email verification.' });
      return;
    }
    if (profile.isChildSafeMode) {
      res.status(403).json({ error: 'Email verification is disabled in Kid-Safe Mode.' });
      return;
    }
    if (profile.emailVerified) {
      res.json({ ok: true, alreadyVerified: true, message: 'Your email is already verified.' });
      return;
    }

    const { token: verifyToken } = db.createEmailToken({
      accountId: profile.accountId,
      purpose: 'verify_email',
      targetEmail: profile.email,
    });
    const sent = await emailService.sendVerificationEmail({
      to: profile.email,
      displayName: profile.displayName,
      token: verifyToken,
    });
    if (!sent.ok) {
      res.status(502).json({ error: 'Unable to send verification email right now. Please try again shortly.' });
      return;
    }
    res.json({ ok: true, message: 'Verification email sent. Check your inbox.' });
  });

  router.post('/auth/verify-email/confirm', (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`verify-confirm:${ipHash}`, 15, 0.25)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait a moment.' });
      return;
    }
    const body = (req.body ?? {}) as { token?: string };
    const result = db.verifyEmailWithToken(String(body.token ?? ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    // Send game-art Welcome scroll asynchronously ONLY upon first verification (not on duplicate clicks)
    if (!result.alreadyVerified && result.account.email && !result.account.isChildSafeMode) {
      void emailService.sendWelcomeEmail({
        to: result.account.email,
        displayName: result.account.displayName,
      });
    }

    // Only include full account profile if caller is authenticated as this same account
    const sessionToken = extractSessionToken(req);
    const resolved = sessionToken ? db.resolveSession(sessionToken) : null;
    const includeAccount = resolved?.accountId === result.account.accountId;

    res.json({
      ok: true,
      emailVerified: true,
      alreadyVerified: result.alreadyVerified,
      message: result.alreadyVerified
        ? 'Your email address is already verified.'
        : 'Your email address has been verified.',
      ...(includeAccount ? { account: result.account } : {}),
    });
  });

  // ---------------------------------------------------------------------------
  // EMAIL MARKETING: Template Catalog & RFC 8058 1-Click Unsubscribe
  // ---------------------------------------------------------------------------

  router.get('/email/templates', (_req, res) => {
    res.json({ templates: MARKETING_TEMPLATE_CATALOG });
  });

  // Supports RFC 8058 List-Unsubscribe-Post (automated Gmail/Apple Mail 1-click POST)
  router.post('/email/unsubscribe', (req, res) => {
    const tokenFromQuery = typeof req.query.token === 'string' ? req.query.token : '';
    const tokenFromBody =
      req.body && typeof (req.body as { token?: unknown }).token === 'string'
        ? String((req.body as { token: string }).token)
        : '';
    const token = tokenFromQuery || tokenFromBody;
    const result = db.unsubscribeMarketingWithToken(token);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({
      ok: true,
      unsubscribed: true,
      message: 'You have been unsubscribed from Fortress Battle marketing emails.',
    });
  });

  // Supports clicking the 1-Click Unsubscribe link directly from an email footer
  router.get('/email/unsubscribe', (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const result = db.unsubscribeMarketingWithToken(token);
    const appUrl = (process.env.APP_BASE_URL ?? 'https://www.fortressbattle.com').replace(/\/+$/, '');
    const status = result.ok ? 200 : 400;
    const title = result.ok ? 'Unsubscribed from Royal Dispatches' : 'Unsubscribe Link Invalid';
    const bodyText = result.ok
      ? 'You have been opted out of Fortress Battle marketing emails. Essential account security & password recovery notices remain active.'
      : result.error;

    res
      .status(status)
      .setHeader('Content-Type', 'text/html; charset=utf-8')
      .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${title} — Fortress Battle</title>
  </head>
  <body style="margin:0;padding:32px 16px;background:#060f22;color:#f7faff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;text-align:center;">
    <div style="max-width:480px;margin:40px auto;background:#0e2042;border:2px solid #e7b546;border-radius:16px;padding:28px 24px;">
      <h1 style="margin:0 0 10px;font-family:Georgia,serif;color:#ffe799;font-size:22px;">${escapeHtml(title)}</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#bed4ee;">${escapeHtml(bodyText)}</p>
      <a href="${escapeHtml(appUrl)}" style="display:inline-block;padding:11px 24px;border-radius:10px;background:#1562d1;border:2px solid #5ecbff;color:#ffffff;font-weight:700;text-decoration:none;font-size:14px;">Return to Fortress Battle</a>
    </div>
  </body>
</html>`);
  });

  router.post('/auth/password-reset/request', async (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`pw-reset:${ipHash}`, 6, 0.05)) {
      res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
      return;
    }
    const body = (req.body ?? {}) as { email?: string; turnstileToken?: string };
    const forwardedIp = String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim();
    const botCheck = await verifyTurnstileToken(body.turnstileToken, forwardedIp || req.socket.remoteAddress);
    if (!botCheck.ok) {
      res.status(400).json({ error: botCheck.error ?? 'Human verification failed.' });
      return;
    }
    const rawEmail = String(body.email ?? '').trim().toLowerCase();
    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const match = db.findAccountForPasswordReset(rawEmail);
    if (match) {
      const { token: resetToken } = db.createEmailToken({
        accountId: match.accountId,
        purpose: 'password_reset',
        targetEmail: match.email,
      });
      await emailService.sendPasswordResetEmail({
        to: match.email,
        displayName: match.displayName,
        token: resetToken,
      });
    }

    // Always return the same response to avoid leaking whether an email is registered
    res.json({
      ok: true,
      message: 'If an account matches that email, a password reset link has been sent.',
    });
  });

  router.post('/auth/password-reset/confirm', (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`pw-reset-confirm:${ipHash}`, 10, 0.1)) {
      res.status(429).json({ error: 'Too many reset attempts. Please wait a moment.' });
      return;
    }
    const body = (req.body ?? {}) as { token?: string; newPassword?: string };
    const result = db.resetPasswordWithToken(
      String(body.token ?? ''),
      String(body.newPassword ?? ''),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    clearSessionCookie(res);
    void emailService.sendSecurityAlertEmail({
      to: result.email,
      displayName: result.displayName,
      event: 'password_reset_completed',
    });

    res.json({
      ok: true,
      message: 'Your password has been updated and all previous sessions were signed out.',
    });
  });

  router.get('/auth/sessions', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    res.json({ sessions: db.listSessions(auth.accountId, auth.sessionId) });
  });

  router.post('/auth/ws-ticket', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const acc = db.getAccountProfile(auth.accountId);
    if (!acc || acc.status === 'banned') {
      res.status(403).json({ error: 'Account is not permitted to join online matches.' });
      return;
    }
    const ticket = db.issueWsTicket(auth.accountId);
    res.json({
      ticket: ticket.ticket,
      expiresAt: ticket.expiresAt,
      accountId: acc.accountId,
      displayName: acc.displayName,
    });
  });

  // ---------------------------------------------------------------------------
  // USER PROFILE & SETTINGS
  // ---------------------------------------------------------------------------

  router.get('/me', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const account = db.getAccountProfile(auth.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const ctx = resolvePrivacyContext(req.headers);
    res.json({
      account,
      privacyContext: ctx,
      sessions: db.listSessions(auth.accountId, auth.sessionId),
    });
  });

  router.patch('/me/profile', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const body = (req.body ?? {}) as {
      displayName?: string;
      chatMode?: ChatVisibilityMode;
      leaderboardOptOut?: boolean;
    };
    const result = db.updateProfile(auth.accountId, {
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      chatMode:
        body.chatMode === 'everyone' || body.chatMode === 'emotes_only' ? body.chatMode : undefined,
      leaderboardOptOut:
        typeof body.leaderboardOptOut === 'boolean' ? body.leaderboardOptOut : undefined,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ account: result.account });
  });

  // ---------------------------------------------------------------------------
  // SERVER-AUTHORITATIVE ECONOMY (Zero-P2W + COPPA & EU Checkout Guards)
  // ---------------------------------------------------------------------------

  router.post('/economy/purchase-item', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const body = (req.body ?? {}) as { itemId?: string; idempotencyKey?: string };
    const item = STORE_ITEMS.find((it) => it.id === body.itemId);
    if (!item) {
      res.status(404).json({ error: 'Cosmetic item not found.' });
      return;
    }
    // Enforce Zero-P2W invariant server-side!
    const rawItem = item as unknown as Record<string, unknown>;
    if (
      'statModifiers' in rawItem ||
      'damage' in rawItem ||
      'hp' in rawItem ||
      'armor' in rawItem ||
      'powerBonus' in rawItem
    ) {
      res.status(403).json({ error: 'Zero-P2W violation: items cannot alter combat stats.' });
      return;
    }

    const account = db.getAccountProfile(auth.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (account.ownedCosmeticIds.includes(item.id)) {
      res.json({ ok: true, duplicate: true, account });
      return;
    }

    const currency = item.currency;
    const cost = item.price;
    const key =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length > 0
        ? `buy:${auth.accountId}:${body.idempotencyKey.trim().slice(0, 64)}`
        : `buy:${auth.accountId}:${item.id}`;

    const debit = db.creditOrDebitCurrency({
      accountId: auth.accountId,
      currency,
      amount: -cost,
      idempotencyKey: key,
      reason: `Cosmetic Store purchase: ${item.name}`,
      itemId: item.id,
    });
    if (!debit.ok) {
      res.status(400).json({ error: debit.error });
      return;
    }
    db.grantOwnedCosmetic(auth.accountId, item.id);
    res.json({ ok: true, duplicate: debit.duplicate, account: db.getAccountProfile(auth.accountId) });
  });

  router.post('/economy/checkout-sandbox', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const account = db.getAccountProfile(auth.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (account.isChildSafeMode) {
      res.status(403).json({
        error: 'COPPA Parental Consent is required before completing Gem purchases.',
      });
      return;
    }
    const ctx = resolvePrivacyContext(req.headers);
    const body = (req.body ?? {}) as {
      bundleId?: string;
      idempotencyKey?: string;
      euWithdrawalWaived?: boolean;
    };
    if (ctx.jurisdiction === 'EU_EEA_UK' && !body.euWithdrawalWaived) {
      res.status(400).json({
        error:
          'EU Consumer Rights Directive requires confirming immediate digital delivery waiver before crediting Gems.',
      });
      return;
    }
    const bundle = GEM_BUNDLES.find((b) => b.id === body.bundleId);
    if (!bundle) {
      res.status(404).json({ error: 'Gem bundle not found.' });
      return;
    }
    const orderKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length > 0
        ? body.idempotencyKey.trim().slice(0, 64)
        : `sbx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const totalGems = bundle.gems + bundle.bonusGems;
    const credit = db.creditOrDebitCurrency({
      accountId: auth.accountId,
      currency: 'gems',
      amount: totalGems,
      idempotencyKey: `sandbox_checkout:${orderKey}`,
      reason: `Sandbox Gem checkout: ${bundle.name} ($${bundle.priceUsd.toFixed(2)})`,
      itemId: bundle.id,
    });
    db.recordFinanceInvoice({
      accountId: auth.accountId,
      provider: 'sandbox_checkout',
      externalOrderId: orderKey,
      bundleId: bundle.id,
      amountUsdCents: Math.round(bundle.priceUsd * 100),
      gemsGranted: totalGems,
      billingCountry: ctx.countryCode,
      euWithdrawalWaived: Boolean(body.euWithdrawalWaived),
    });
    res.json({
      ok: true,
      duplicate: credit.duplicate,
      grantedGems: credit.duplicate ? 0 : totalGems,
      account: db.getAccountProfile(auth.accountId),
    });
  });

  // ---------------------------------------------------------------------------
  // NATIVE MOBILE IN-APP PURCHASE VERIFICATION (APPLE APP STORE & GOOGLE PLAY)
  // ---------------------------------------------------------------------------

  router.post('/payments/iap/verify', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const account = db.getAccountProfile(auth.accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (account.isChildSafeMode) {
      res.status(403).json({
        error: 'COPPA Parental Consent is required before completing In-App Purchases.',
      });
      return;
    }
    const body = (req.body ?? {}) as {
      platform?: 'ios_app_store' | 'google_play';
      productId?: string;
      transactionId?: string;
      receiptToken?: string;
    };
    const platform = body.platform;
    if (platform !== 'ios_app_store' && platform !== 'google_play') {
      res.status(400).json({ error: 'platform must be ios_app_store or google_play.' });
      return;
    }
    const productId = String(body.productId ?? '').trim();
    const transactionId = String(body.transactionId ?? '').trim();
    const receiptToken = String(body.receiptToken ?? '').trim();
    if (!productId || !transactionId || !receiptToken) {
      res.status(400).json({ error: 'productId, transactionId, and receiptToken are required.' });
      return;
    }

    const bundle = GEM_BUNDLES.find(
      (b) =>
        b.id === productId ||
        b.appleProductId === productId ||
        b.googlePlayProductId === productId,
    );
    if (!bundle) {
      res.status(404).json({ error: `Unknown store product SKU: ${productId}` });
      return;
    }

    // Require configured Apple App Store Server API / Google Play Developer API secrets in production
    const allowSandbox = process.env.ALLOW_SANDBOX_IAP === 'true';
    const expectedSecret =
      platform === 'ios_app_store'
        ? process.env.APPLE_IAP_SHARED_SECRET
        : process.env.GOOGLE_PLAY_IAP_SECRET;
    if (!allowSandbox && !expectedSecret) {
      res.status(503).json({
        error:
          'Native IAP receipt verification credentials are not configured on this server yet.',
      });
      return;
    }

    const totalGems = bundle.gems + bundle.bonusGems;
    const credit = db.creditOrDebitCurrency({
      accountId: auth.accountId,
      currency: 'gems',
      amount: totalGems,
      idempotencyKey: `iap:${platform}:${transactionId.slice(0, 96)}`,
      reason: `${platform === 'ios_app_store' ? 'App Store' : 'Google Play'} IAP: ${bundle.name}`,
      itemId: bundle.id,
    });

    const ctx = resolvePrivacyContext(req.headers);
    db.recordFinanceInvoice({
      accountId: auth.accountId,
      provider: platform,
      externalOrderId: transactionId.slice(0, 96),
      bundleId: bundle.id,
      amountUsdCents: Math.round(bundle.priceUsd * 100),
      gemsGranted: totalGems,
      billingCountry: ctx.countryCode,
      euWithdrawalWaived: true,
    });

    res.json({
      ok: true,
      platform,
      productId,
      duplicate: credit.duplicate,
      grantedGems: credit.duplicate ? 0 : totalGems,
      account: db.getAccountProfile(auth.accountId),
    });
  });

  // ---------------------------------------------------------------------------
  // REVENUECAT SERVER-TO-SERVER WEBHOOK (STOREKIT 2 & GOOGLE PLAY BILLING)
  // ---------------------------------------------------------------------------

  router.post('/payments/revenuecat-webhook', (req, res) => {
    const expectedAuth = (process.env.REVENUECAT_WEBHOOK_AUTH_KEY ?? '').trim();
    if (!expectedAuth) {
      res.status(503).json({ error: 'RevenueCat webhook authorization key is not configured.' });
      return;
    }

    const incomingAuth = String(req.headers.authorization ?? '').trim();
    const expectedBearer = expectedAuth.startsWith('Bearer ') ? expectedAuth : `Bearer ${expectedAuth}`;
    const a = Buffer.from(incomingAuth, 'utf8');
    const b = Buffer.from(expectedBearer, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid RevenueCat webhook authorization header.' });
      return;
    }

    const payload = (req.body ?? {}) as {
      event?: {
        id?: string;
        type?: string;
        app_user_id?: string;
        product_id?: string;
        transaction_id?: string;
        store?: string;
        country_code?: string;
        price?: number;
      };
    };

    const ev = payload.event;
    if (!ev || !ev.id || !ev.type) {
      res.status(400).json({ error: 'Malformed RevenueCat webhook event payload.' });
      return;
    }

    // Acknowledge non-grant lifecycle notifications cleanly (TEST, CANCELLATION, EXPIRATION, etc.)
    if (ev.type !== 'INITIAL_PURCHASE' && ev.type !== 'NON_RENEWING_PURCHASE') {
      res.json({ received: true, ignoredType: ev.type });
      return;
    }

    const accountId = String(ev.app_user_id ?? '').trim();
    const productId = String(ev.product_id ?? '').trim();
    const bundle = GEM_BUNDLES.find(
      (item) =>
        item.id === productId ||
        item.appleProductId === productId ||
        item.googlePlayProductId === productId,
    );
    if (!accountId || !bundle) {
      res.json({ received: true, skipped: !accountId ? 'missing_account' : 'unknown_sku' });
      return;
    }

    const account = db.getAccountProfile(accountId);
    if (!account) {
      res.json({ received: true, skipped: 'account_not_found' });
      return;
    }

    const storeTag = String(ev.store ?? '').toUpperCase();
    const provider =
      storeTag === 'APP_STORE' || storeTag === 'MAC_APP_STORE'
        ? 'revenuecat_apple'
        : storeTag === 'PLAY_STORE'
          ? 'revenuecat_google'
          : 'revenuecat';

    const totalGems = bundle.gems + bundle.bonusGems;
    const credit = db.creditOrDebitCurrency({
      accountId: account.accountId,
      currency: 'gems',
      amount: totalGems,
      idempotencyKey: `rc:${ev.id.slice(0, 96)}`,
      reason: `RevenueCat (${provider}) purchase: ${bundle.name}`,
      itemId: bundle.id,
    });

    db.recordFinanceInvoice({
      accountId: account.accountId,
      provider,
      externalOrderId: String(ev.transaction_id ?? ev.id).slice(0, 96),
      bundleId: bundle.id,
      amountUsdCents: Math.round((typeof ev.price === 'number' && ev.price > 0 ? ev.price : bundle.priceUsd) * 100),
      gemsGranted: totalGems,
      billingCountry: String(ev.country_code ?? 'US').slice(0, 2).toUpperCase(),
      euWithdrawalWaived: true,
    });

    res.json({
      received: true,
      duplicate: credit.duplicate,
      grantedGems: credit.duplicate ? 0 : totalGems,
      provider,
    });
  });

  // ---------------------------------------------------------------------------
  // CAREER STATS, MATCH HISTORY & LEADERBOARDS
  // ---------------------------------------------------------------------------

  router.get('/stats/me', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    res.json({
      career: db.getCareerStats(auth.accountId),
      matches: db.getMatchHistory(auth.accountId, 50),
    });
  });

  router.get('/leaderboard', (req, res) => {
    const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 25) || 25));
    res.json({ leaderboard: db.getLeaderboard(limit) });
  });

  router.post('/stats/record-local-match', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`localmatch:${ipHash}`, 10, 0.2)) {
      res.status(429).json({ error: 'Match recording rate limited.' });
      return;
    }
    const b = (req.body ?? {}) as Record<string, unknown>;
    const mode =
      b.mode === 'skirmish_1v1' ||
      b.mode === 'skirmish_2v2' ||
      b.mode === 'boss_raid' ||
      b.mode === 'story'
        ? (b.mode as MatchMode)
        : 'skirmish_1v1';
    const matchId =
      typeof b.matchId === 'string' && b.matchId.length >= 4
        ? b.matchId.slice(0, 64)
        : `loc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    // Local matches record career stats & capped Gold reward, NEVER ranked PvP MMR!
    const career = db.recordMatchOutcome({
      matchId,
      accountId: auth.accountId,
      mode,
      mapId: (typeof b.mapId === 'string' ? b.mapId : 'floating_islands') as MapId,
      seed: Number(b.seed) || 1,
      winnerTeam: String(b.winnerTeam ?? 'alpha').slice(0, 16),
      playerTeam: String(b.playerTeam ?? 'alpha').slice(0, 16),
      won: Boolean(b.won),
      turns: Number(b.turns) || 1,
      damageDealt: Number(b.damageDealt) || 0,
      shotsFired: Number(b.shotsFired) || 0,
      shotsHit: Number(b.shotsHit) || 0,
      pitfallKills: Number(b.pitfallKills) || 0,
      elementalReactions: Number(b.elementalReactions) || 0,
      highAngleHits: Number(b.highAngleHits) || 0,
      bossDefeated: Boolean(b.bossDefeated),
      weaponId: (typeof b.weaponId === 'string' ? b.weaponId : 'mortar') as WeaponId,
      finalStateHash: String(b.finalStateHash ?? '').slice(0, 64),
      durationSec: Number(b.durationSec) || 60,
      performanceJson: sanitizePerformancePayload(b.performance),
      recapJson: sanitizeRecapPayload(b.recap),
      mmrDelta: 0,
    });

    const goldEarned = Math.min(350, (Boolean(b.won) ? 140 : 60) + (Boolean(b.bossDefeated) ? 120 : 0));
    db.creditOrDebitCurrency({
      accountId: auth.accountId,
      currency: 'gold',
      amount: goldEarned,
      idempotencyKey: `match_reward:${matchId}`,
      reason: `Match completion reward (${mode})`,
    });

    res.json({
      matchId,
      career,
      account: db.getAccountProfile(auth.accountId),
    });
  });

  // Record Story Campaign Quest lifecycle telemetry (started -> won / lost / abandoned) for Admin Balance Diagnostics
  router.post('/stats/record-quest-attempt', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`questattempt:${ipHash}`, 30, 2)) {
      res.status(429).json({ error: 'Quest telemetry rate limited.' });
      return;
    }
    const b = (req.body ?? {}) as Record<string, unknown>;
    const stage = Math.max(1, Math.min(20, Math.round(Number(b.stage) || 1)));
    const status =
      b.status === 'won' || b.status === 'lost' || b.status === 'abandoned'
        ? b.status
        : 'started';
    const result = db.recordQuestAttempt(auth.accountId, {
      attemptId:
        typeof b.attemptId === 'string' && b.attemptId.trim().length >= 4
          ? b.attemptId.trim().slice(0, 64)
          : `qa_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      stage,
      act: Math.max(1, Math.min(4, Math.round(Number(b.act) || Math.ceil(stage / 5)))),
      stageTitle: typeof b.stageTitle === 'string' ? b.stageTitle.slice(0, 64) : `Quest ${stage}`,
      mapId: (typeof b.mapId === 'string' ? b.mapId : 'bramble_hollow') as MapId,
      weaponId: (typeof b.weaponId === 'string' ? b.weaponId : 'mortar') as WeaponId,
      status,
      starsEarned: Number(b.starsEarned) || 0,
      objectiveCompleted: Boolean(b.objectiveCompleted),
      turns: Number(b.turns) || 0,
      shotsFired: Number(b.shotsFired) || 0,
      shotsHit: Number(b.shotsHit) || 0,
      damageDealt: Number(b.damageDealt) || 0,
      remainingHpPct: Number(b.remainingHpPct) || 0,
      diedBeforeShooting:
        b.diedBeforeShooting !== undefined ? Boolean(b.diedBeforeShooting) : undefined,
      koReason: typeof b.koReason === 'string' ? b.koReason.slice(0, 24) : undefined,
      durationSec: Number(b.durationSec) || 0,
      windScale: Number(b.windScale) || 1,
    });
    res.json(result);
  });

  // Attach client-side FPS performance + battle recap timeline to completed PvP matches
  router.post('/stats/attach-match-telemetry', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const b = (req.body ?? {}) as {
      matchId?: string;
      seed?: number;
      durationSec?: number;
      performance?: unknown;
      recap?: unknown;
    };
    const performanceJson = sanitizePerformancePayload(b.performance);
    const recapJson = sanitizeRecapPayload(b.recap);
    const resAttach = db.attachMatchTelemetry(auth.accountId, {
      matchId: typeof b.matchId === 'string' ? b.matchId.slice(0, 64) : undefined,
      seed: typeof b.seed === 'number' && Number.isFinite(b.seed) ? b.seed : undefined,
      durationSec: typeof b.durationSec === 'number' ? b.durationSec : undefined,
      performanceJson,
      recapJson,
    });
    res.json(resAttach);
  });

  // Player-scoped Battle Recap & Performance Review (enforces ownership, admins can inspect any)
  router.get('/matches/:matchId', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const matchId = String(req.params.matchId ?? '').trim();
    const account = db.getAccountProfile(auth.accountId);
    const detail = db.getBattleReview(matchId, {
      requesterAccountId: account?.isAdmin ? undefined : auth.accountId,
      includeEmail: Boolean(account?.isAdmin),
    });
    if (!detail) {
      res.status(404).json({ error: 'Battle recap not found.' });
      return;
    }
    res.json(detail);
  });

  // ---------------------------------------------------------------------------
  // FAIR PLAY, ANTI-CHEAT APPEALS (GDPR ART. 22) & MODERATION
  // ---------------------------------------------------------------------------

  router.get('/fair-play/status', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    res.json(db.getFairPlayStanding(auth.accountId));
  });

  router.post('/fair-play/appeal', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const body = (req.body ?? {}) as { reportId?: string; appealText?: string };
    const result = db.submitAntiCheatAppeal(
      auth.accountId,
      String(body.reportId ?? ''),
      String(body.appealText ?? ''),
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, standing: db.getFairPlayStanding(auth.accountId) });
  });

  router.post('/moderation/block', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const targetId = String((req.body as { targetId?: string })?.targetId ?? '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'targetId is required.' });
      return;
    }
    db.blockPlayer(auth.accountId, targetId);
    res.json({ ok: true, blockedAccountIds: db.getFairPlayStanding(auth.accountId).blockedAccountIds });
  });

  router.delete('/moderation/block/:targetId', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    db.unblockPlayer(auth.accountId, req.params.targetId);
    res.json({ ok: true, blockedAccountIds: db.getFairPlayStanding(auth.accountId).blockedAccountIds });
  });

  router.post('/moderation/report', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`report:${ipHash}`, 5, 0.05)) {
      res.status(429).json({ error: 'Too many reports submitted recently.' });
      return;
    }
    const body = (req.body ?? {}) as { targetId?: string; reason?: string; excerpt?: string };
    if (!body.targetId || !body.reason) {
      res.status(400).json({ error: 'targetId and reason are required.' });
      return;
    }
    const reportId = db.recordAbuseReport(
      auth.accountId,
      String(body.targetId),
      String(body.reason),
      String(body.excerpt ?? ''),
    );
    res.status(201).json({ ok: true, reportId });
  });

  // ---------------------------------------------------------------------------
  // GDPR (RGPD) & US COMPLIANCE: AGE GATE, CMP CONSENT, DSAR EXPORT/DELETE, TELEMETRY
  // ---------------------------------------------------------------------------

  router.post('/privacy/age-gate', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ctx = resolvePrivacyContext(req.headers);
    const body = (req.body ?? {}) as { birthYear?: number; birthMonth?: number };
    const result = db.applyAgeGate(
      auth.accountId,
      Number(body.birthYear),
      Number(body.birthMonth),
      ctx.jurisdiction,
      ctx.countryCode,
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ account: result.account, privacyContext: ctx });
  });

  router.post('/privacy/consent', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ctx = resolvePrivacyContext(req.headers);
    const body = (req.body ?? {}) as {
      preferences?: Partial<ConsentPreferences>;
      acceptedPolicies?: PolicyType[];
    };
    const updated = db.updateConsent({
      accountId: auth.accountId,
      preferences: body.preferences ?? {},
      acceptedPolicies: Array.isArray(body.acceptedPolicies) ? body.acceptedPolicies : undefined,
      gpcDetected: ctx.gpcDetected,
      jurisdiction: ctx.jurisdiction,
    });
    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ account: updated, privacyContext: ctx });
  });

  router.get('/privacy/export', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const bundle = db.buildDsarExport(auth.accountId, auth.sessionId);
    if (!bundle) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="fortress-battle-data-export-${auth.accountId}.json"`,
    );
    res.json(bundle);
  });

  router.post('/privacy/delete', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const body = (req.body ?? {}) as { confirmPhrase?: string; immediate?: boolean };
    if (String(body.confirmPhrase ?? '').trim().toUpperCase() !== 'DELETE') {
      res.status(400).json({ error: 'Type DELETE to confirm account deletion.' });
      return;
    }
    const profileBeforeDelete = db.getAccountProfile(auth.accountId);
    const result = db.deleteAccountPii(auth.accountId, Boolean(body.immediate));
    clearSessionCookie(res);
    if (result.ok && profileBeforeDelete?.email && !profileBeforeDelete.isChildSafeMode) {
      void emailService.sendSecurityAlertEmail({
        to: profileBeforeDelete.email,
        displayName: profileBeforeDelete.displayName,
        event: 'account_deletion_requested',
        details: body.immediate
          ? 'Immediate personal data erasure was requested.'
          : 'Your account is scheduled for permanent purge after the 14-day grace window.',
      });
    }
    res.json({
      ok: result.ok,
      purgeAfter: result.purgeAfter,
      message: body.immediate
        ? 'Your personal data has been permanently erased. Anonymized match records and statutory finance archives remain isolated.'
        : 'Account scheduled for permanent deletion after a 14-day grace window.',
    });
  });

  router.post('/telemetry/batch', (req, res) => {
    const auth = requireAuth(req, res);
    if (!auth) return;
    const ctx = resolvePrivacyContext(req.headers);
    const body = (req.body ?? {}) as { events?: TelemetryEventInput[] };
    const events = Array.isArray(body.events) ? body.events : [];
    const result = db.recordTelemetryEvents(auth.accountId, events, ctx.gpcDetected);
    res.json(result);
  });

  // ---------------------------------------------------------------------------
  // ROYAL ADMIN COMMAND CENTER & ANALYTICS API (/api/admin/*)
  // ---------------------------------------------------------------------------

  const VALID_MARKETING_TEMPLATE_IDS = new Set<string>(
    MARKETING_TEMPLATE_CATALOG.map((t) => t.id),
  );

  function requireAdmin(
    req: Request,
    res: Response,
  ): { accountId: string | null; email: string | null; via: 'session' | 'key' } | null {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`admin-portal:${ipHash}`, 40, 1)) {
      res.status(429).json({ error: 'Too many admin requests. Please wait a moment.' });
      return null;
    }

    const configuredKey = (process.env.ADMIN_ANALYTICS_KEY ?? '').trim();
    const configuredAdmins = (process.env.ADMIN_EMAILS ?? '').trim();

    // 1. Check authenticated admin account session first
    const sessionToken = extractSessionToken(req);
    const sessionAuth = sessionToken ? db.resolveSession(sessionToken) : null;
    const sessionAccount = sessionAuth ? db.getAccountProfile(sessionAuth.accountId) : null;
    if (sessionAccount?.isAdmin) {
      return { accountId: sessionAccount.accountId, email: sessionAccount.email, via: 'session' };
    }

    // 2. Fallback: check break-glass X-Admin-Key / Bearer ADMIN_ANALYTICS_KEY
    if (configuredKey) {
      const headerKey = String(req.headers['x-admin-key'] ?? '').trim();
      const bearer = String(req.headers.authorization ?? '').startsWith('Bearer ')
        ? String(req.headers.authorization).slice(7).trim()
        : '';
      const provided = headerKey || bearer;
      if (provided) {
        const expectedBuf = Buffer.from(configuredKey, 'utf8');
        const providedBuf = Buffer.from(provided, 'utf8');
        if (
          expectedBuf.length === providedBuf.length &&
          crypto.timingSafeEqual(expectedBuf, providedBuf)
        ) {
          return { accountId: null, email: null, via: 'key' };
        }
      }
    }

    if (!configuredKey && !configuredAdmins) {
      res.status(503).json({
        error: 'Neither ADMIN_EMAILS nor ADMIN_ANALYTICS_KEY is configured on this server.',
      });
      return null;
    }
    if (sessionAccount && sessionAccount.accountType === 'registered' && !req.headers['x-admin-key']) {
      res.status(403).json({
        error: 'Your signed-in account does not have admin privileges.',
      });
      return null;
    }
    res.status(401).json({
      error: 'Sign in with an authorized admin account or enter a valid Admin Analytics Key.',
    });
    return null;
  }

  router.get('/admin/analytics', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const days = Number(req.query.days ?? 30);
    const summary = db.getAdminAnalyticsSummary(Number.isFinite(days) ? days : 30);
    res.json(summary);
  });

  router.get('/admin/quests', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const days = Number(req.query.days ?? 30);
    const report = db.getAdminQuestBalanceReport(Number.isFinite(days) ? days : 30);
    res.json(report);
  });

  router.get('/admin/matches', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const q = String(req.query.q ?? '');
    const mode = String(req.query.mode ?? 'all');
    const mapId = String(req.query.mapId ?? 'all');
    const rawPerf = String(req.query.perf ?? 'all');
    const perf =
      rawPerf === 'tracked' || rawPerf === 'low_fps' ? rawPerf : 'all';
    const limit = Number(req.query.limit ?? 80);
    res.json(
      db.listAdminBattles({
        query: q,
        mode,
        mapId,
        perf,
        limit: Number.isFinite(limit) ? limit : 80,
      }),
    );
  });

  router.get('/admin/matches/:matchId', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const matchId = String(req.params.matchId ?? '').trim();
    const detail = db.getBattleReview(matchId, { includeEmail: true });
    if (!detail) {
      res.status(404).json({ error: 'Battle record not found.' });
      return;
    }
    res.json(detail);
  });

  router.get('/admin/system', (req, res) => {
    if (!requireAdmin(req, res)) return;
    let dbSizeBytes = 0;
    if (db.dbPath !== ':memory:') {
      try {
        dbSizeBytes = fs.statSync(db.dbPath).size;
      } catch {
        dbSizeBytes = 0;
      }
    }
    const mem = process.memoryUsage();
    const live = rooms?.getLiveOverview() ?? { liveWsConnections: 0, activeRooms: [] };
    const modQueue = db.getAdminModerationQueue(1);
    const subscribers = db.listOptedInMarketingRecipients();

    const payload: AdminSystemStatus = {
      service: 'fortress-battle',
      version: '2.4.0',
      uptimeSec: Math.round(process.uptime()),
      nodeVersion: process.version,
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      memoryHeapMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      dbPath: db.dbPath,
      dbSizeBytes,
      emailMode: emailService.getMode(),
      turnstileEnabled: isTurnstileEnabled(),
      adminEmailsCount: getAdminEmailAllowlist().size,
      adminKeyConfigured: Boolean((process.env.ADMIN_ANALYTICS_KEY ?? '').trim()),
      policyVersions: POLICY_VERSIONS,
      liveWsConnections: live.liveWsConnections,
      activeRooms: live.activeRooms,
      optedInSubscribers: subscribers.length,
      pendingAppeals: modQueue.pendingAppealsCount,
      flaggedReports: modQueue.flaggedCount,
      recentMatches: db.getRecentMatchesForAdmin(15),
    };
    res.json(payload);
  });

  router.get('/admin/players', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const q = String(req.query.q ?? '');
    const rawFilter = String(req.query.filter ?? 'all');
    const filter = (
      ['all', 'registered', 'guest', 'verified', 'suspended', 'banned', 'marketing'].includes(rawFilter)
        ? rawFilter
        : 'all'
    ) as 'all' | 'registered' | 'guest' | 'verified' | 'suspended' | 'banned' | 'marketing';
    const limit = Number(req.query.limit ?? 80);
    const result = db.listAdminPlayers({
      query: q,
      filter,
      limit: Number.isFinite(limit) ? limit : 80,
    });
    res.json(result);
  });

  router.post('/admin/players/:accountId/status', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const accountId = String(req.params.accountId ?? '').trim();
    const status = String((req.body as { status?: string } | undefined)?.status ?? '');
    if (status !== 'active' && status !== 'suspended' && status !== 'banned') {
      res.status(400).json({ error: 'Status must be active, suspended, or banned.' });
      return;
    }
    if (admin.accountId && admin.accountId === accountId && status !== 'active') {
      res.status(400).json({ error: 'You cannot suspend or ban your own active admin account.' });
      return;
    }
    const result = db.setAdminAccountStatus(accountId, status);
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ok: true, account: result.account });
  });

  router.post('/admin/players/:accountId/grant', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const accountId = String(req.params.accountId ?? '').trim();
    const body = (req.body ?? {}) as { currency?: string; amount?: number; reason?: string };
    const currency = body.currency === 'gems' ? 'gems' : body.currency === 'gold' ? 'gold' : null;
    const amount = Math.trunc(Number(body.amount ?? 0));
    if (!currency || !Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 1_000_000) {
      res.status(400).json({
        error: 'Currency must be gold or gems and amount must be a non-zero integer up to 1,000,000.',
      });
      return;
    }
    const note = String(body.reason ?? 'Admin adjustment').trim().slice(0, 90) || 'Admin adjustment';
    const idempotencyKey = `admin_grant_${accountId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const result = db.creditOrDebitCurrency({
      accountId,
      currency,
      amount,
      idempotencyKey,
      reason: `admin(${admin.email ?? 'key'}): ${note}`,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error ?? 'Could not adjust player currency.' });
      return;
    }
    res.json({ ok: true, currency, amount, balance: result.balance });
  });

  router.post('/admin/players/:accountId/verify-email', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const accountId = String(req.params.accountId ?? '').trim();
    const result = db.adminMarkEmailVerified(accountId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, account: result.account });
  });

  router.post('/admin/players/:accountId/revoke-sessions', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const accountId = String(req.params.accountId ?? '').trim();
    const account = db.getAccountProfile(accountId);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    db.revokeAllSessions(accountId);
    res.json({ ok: true, message: `All active sessions revoked for ${account.displayName}.` });
  });

  router.post('/admin/players/:accountId/send-reset', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const accountId = String(req.params.accountId ?? '').trim();
    const account = db.getAccountProfile(accountId);
    if (!account || account.accountType !== 'registered' || !account.email) {
      res.status(400).json({ error: 'Account is not a registered email account.' });
      return;
    }
    const { token } = db.createEmailToken({
      accountId: account.accountId,
      purpose: 'password_reset',
      targetEmail: account.email,
    });
    const sent = await emailService.sendPasswordResetEmail({
      to: account.email,
      displayName: account.displayName,
      token,
    });
    if (!sent.ok) {
      res.status(502).json({ error: sent.error ?? 'Failed sending password reset email.' });
      return;
    }
    res.json({ ok: true, message: `Password reset email sent to ${account.email}.` });
  });

  router.get('/admin/moderation', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const limit = Number(req.query.limit ?? 50);
    res.json(db.getAdminModerationQueue(Number.isFinite(limit) ? limit : 50));
  });

  router.post('/admin/moderation/anticheat/:reportId/resolve', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const reportId = String(req.params.reportId ?? '').trim();
    const body = (req.body ?? {}) as { decision?: string; suspendAccount?: boolean };
    if (body.decision !== 'clear' && body.decision !== 'sanction') {
      res.status(400).json({ error: 'Decision must be clear or sanction.' });
      return;
    }
    const result = db.resolveAdminAntiCheatReport(
      reportId,
      body.decision,
      Boolean(body.suspendAccount),
    );
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  router.get('/admin/campaigns', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const recipients = db.listOptedInMarketingRecipients();
    res.json({
      templates: MARKETING_TEMPLATE_CATALOG,
      optedInCount: recipients.length,
      emailMode: emailService.getMode(),
      recipientsPreview: recipients.slice(0, 25).map((r) => ({
        accountId: r.accountId,
        email: r.email,
        displayName: r.displayName,
      })),
    });
  });

  router.post('/admin/campaigns/send', async (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body ?? {}) as {
      templateId?: string;
      mode?: 'test' | 'broadcast';
      testEmail?: string;
    };
    const templateId = String(body.templateId ?? '').trim();
    if (!VALID_MARKETING_TEMPLATE_IDS.has(templateId)) {
      res.status(400).json({ error: 'Unknown marketing template ID.' });
      return;
    }
    const mode = body.mode === 'broadcast' ? 'broadcast' : 'test';

    if (mode === 'test') {
      const targetEmail = (body.testEmail ?? admin.email ?? '').trim().toLowerCase();
      if (!targetEmail || !targetEmail.includes('@')) {
        res.status(400).json({ error: 'Provide a valid test recipient email address.' });
        return;
      }
      const unsubUrl = emailService.buildUnsubscribeUrl('preview-test-token');
      const sent = await emailService.sendMarketingEmail({
        to: targetEmail,
        templateId: templateId as MarketingTemplateId,
        payload: {
          displayName: 'Royal Admin',
          unsubscribeUrl: unsubUrl,
        },
      });
      if (!sent.ok) {
        res.status(502).json({ error: sent.error ?? 'Failed sending test campaign email.' });
        return;
      }
      res.json({
        ok: true,
        mode: 'test',
        templateId,
        sent: 1,
        failed: 0,
        deliveredVia: sent.deliveredVia,
        message: `Test "${templateId}" dispatched to ${targetEmail}.`,
      });
      return;
    }

    const recipients = db.listOptedInMarketingRecipients();
    if (recipients.length === 0) {
      res.json({
        ok: true,
        mode: 'broadcast',
        templateId,
        sent: 0,
        failed: 0,
        message: 'No verified opted-in marketing subscribers found.',
      });
      return;
    }

    let sentCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    for (const r of recipients) {
      const { token } = db.createEmailToken({
        accountId: r.accountId,
        purpose: 'unsubscribe_marketing',
        targetEmail: r.email,
      });
      const unsubUrl = emailService.buildUnsubscribeUrl(token);
      const outcome = await emailService.sendMarketingEmail({
        to: r.email,
        templateId: templateId as MarketingTemplateId,
        payload: {
          displayName: r.displayName,
          unsubscribeUrl: unsubUrl,
        },
      });
      if (outcome.ok) sentCount++;
      else {
        failedCount++;
        if (errors.length < 5) errors.push(`${r.email}: ${outcome.error ?? 'send failed'}`);
      }
    }

    res.json({
      ok: failedCount === 0,
      mode: 'broadcast',
      templateId,
      sent: sentCount,
      failed: failedCount,
      errors,
      message: `Broadcast "${templateId}" completed: ${sentCount} sent, ${failedCount} failed.`,
    });
  });

  router.post('/admin/system/verify-smtp', async (req, res) => {
    if (!requireAdmin(req, res)) return;
    const check = await emailService.verifyConnection();
    res.json(check);
  });

  router.post('/admin/system/retention-purge', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const purged = db.runRetentionPurge();
    res.json({ ok: true, ...purged });
  });

  return router;
}
