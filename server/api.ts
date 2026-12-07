// Production REST API Router for Fortress Battle:
// Auth (Guest/Register/Login/Sessions/WS-Ticket), User Profile, Server-Authoritative Economy,
// Stripe Webhook Adapter, Career Stats & Leaderboards, Anti-Cheat Appeals & Moderation,
// GDPR (RGPD) & US Compliance (Age Gate, COPPA, CMP, GPC, DSAR Export/Delete, Consent-Gated Telemetry).

import crypto from 'node:crypto';
import express, { type Request, type Response, type Router } from 'express';
import storeConfig from '@config/store.json';
import {
  POLICY_VERSIONS,
  type AgeTier,
  type ChatVisibilityMode,
  type ConsentPreferences,
  type PolicyType,
  type TelemetryEventInput,
} from '@shared/platformTypes';
import type { MapId, MatchMode, StoreItem, WeaponId } from '@shared/types';
import { resolvePrivacyContext, TokenBucketLimiter } from './antiCheat';
import { PlatformDatabase, sha256Hex } from './db';
import { EmailService } from './email';
import { escapeHtml, MARKETING_TEMPLATE_CATALOG } from './emailTemplates';
import { isTurnstileEnabled, verifyTurnstileToken } from './turnstile';

const SESSION_COOKIE_NAME = 'fortress_sid';
const STORE_ITEMS = storeConfig.items as unknown as StoreItem[];
const GEM_BUNDLES = storeConfig.gemBundles as Array<{
  id: string;
  name: string;
  gems: number;
  bonusGems: number;
  priceUsd: number;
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

export function createPlatformApiRouter(
  db: PlatformDatabase,
  emailService: EmailService = new EmailService(),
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
      b.mode === 'skirmish_1v1' || b.mode === 'skirmish_2v2' || b.mode === 'boss_raid'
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
      career,
      account: db.getAccountProfile(auth.accountId),
    });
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
  // ADMIN ANALYTICS & FUNNEL DROP-OFF DASHBOARD API
  // ---------------------------------------------------------------------------

  router.get('/admin/analytics', (req, res) => {
    const ipHash = getClientIpHash(req);
    if (!limiter.consume(`admin-analytics:${ipHash}`, 20, 0.5)) {
      res.status(429).json({ error: 'Too many admin requests. Please wait a moment.' });
      return;
    }

    const configuredKey = (process.env.ADMIN_ANALYTICS_KEY ?? '').trim();
    const configuredAdmins = (process.env.ADMIN_EMAILS ?? '').trim();

    // 1. Check authenticated admin account session first
    const sessionToken = extractSessionToken(req);
    const sessionAuth = sessionToken ? db.resolveSession(sessionToken) : null;
    const sessionAccount = sessionAuth ? db.getAccountProfile(sessionAuth.accountId) : null;
    const authorizedBySession = Boolean(sessionAccount?.isAdmin);

    // 2. Fallback: check break-glass X-Admin-Key / Bearer ADMIN_ANALYTICS_KEY
    let authorizedByKey = false;
    if (!authorizedBySession && configuredKey) {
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
          authorizedByKey = true;
        }
      }
    }

    if (!authorizedBySession && !authorizedByKey) {
      if (!configuredKey && !configuredAdmins) {
        res.status(503).json({
          error: 'Neither ADMIN_EMAILS nor ADMIN_ANALYTICS_KEY is configured on this server.',
        });
        return;
      }
      if (sessionAccount && sessionAccount.accountType === 'registered' && !req.headers['x-admin-key']) {
        res.status(403).json({
          error: 'Your signed-in account does not have admin privileges.',
        });
        return;
      }
      res.status(401).json({
        error: 'Sign in with an authorized admin account or enter a valid Admin Analytics Key.',
      });
      return;
    }

    const days = Number(req.query.days ?? 30);
    const summary = db.getAdminAnalyticsSummary(Number.isFinite(days) ? days : 30);
    res.json(summary);
  });

  return router;
}
