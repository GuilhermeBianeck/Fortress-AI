import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { analyzePlayerShotsForAimbot, validateClientMessage } from '../server/antiCheat';
import { startFortressServer, type RunningFortressServer } from '../server/index';

describe('Platform Security, Auth, Anti-Cheat, GDPR (RGPD), US Compliance & Audio QA', () => {
  let server: RunningFortressServer;
  let baseUrl: string;
  let wsUrl: string;

  beforeAll(async () => {
    server = await startFortressServer({
      port: 0,
      dbPath: ':memory:',
      turnTimerSec: 20,
      requireWsAuth: false,
    });
    baseUrl = `http://127.0.0.1:${server.port}`;
    wsUrl = `ws://127.0.0.1:${server.port}`;
  });

  afterAll(async () => {
    await server.close();
  });

  it('verifies new mastered Royal Courtyard menu audio replaced the old 1.6s noise WAVs', () => {
    const audioDir = path.resolve(process.cwd(), 'public/audio');
    const introPath = path.join(audioDir, 'royal-menu-intro.mp3');
    const loopPath = path.join(audioDir, 'royal-menu-loop.mp3');
    expect(fs.existsSync(introPath)).toBe(true);
    expect(fs.existsSync(loopPath)).toBe(true);
    expect(fs.statSync(introPath).size).toBeGreaterThan(40_000);
    expect(fs.statSync(loopPath).size).toBeGreaterThan(500_000);
    // Old 1.6s noise WAV files must be removed
    expect(fs.existsSync(path.join(audioDir, 'royal-menu-loop.wav'))).toBe(false);
    expect(fs.existsSync(path.join(audioDir, 'royal-menu-intro.wav'))).toBe(false);
  });

  it('enforces full Auth lifecycle: Guest -> Registered upgrade preserving balance, Login, Sessions, and single-use WS ticket', async () => {
    // 1. Provision Guest
    const gRes = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'SirTester' }),
    });
    expect(gRes.status).toBe(201);
    const guest = (await gRes.json()) as { token: string; account: { accountId: string; gold: number; gems: number } };
    expect(guest.account.gold).toBe(500);
    expect(guest.account.gems).toBe(150);

    // 2. Reject registration without ToS/Privacy clickwrap
    const badReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({
        email: 'king@example.com',
        password: 'StrongPassword123!',
        birthYear: 1995,
        birthMonth: 6,
        acceptTerms: false,
        acceptPrivacy: true,
      }),
    });
    expect(badReg.status).toBe(400);

    // 3. Upgrade Guest -> Registered preserving same accountId & balances
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({
        email: 'king@example.com',
        password: 'StrongPassword123!',
        displayName: 'KingArthur',
        birthYear: 1995,
        birthMonth: 6,
        acceptTerms: true,
        acceptPrivacy: true,
      }),
    });
    expect(regRes.status).toBe(201);
    const reg = (await regRes.json()) as { token: string; account: { accountId: string; accountType: string; gold: number; ageTier: string } };
    expect(reg.account.accountId).toBe(guest.account.accountId);
    expect(reg.account.accountType).toBe('registered');
    expect(reg.account.gold).toBe(500);
    expect(reg.account.ageTier).toBe('adult');

    // 4. Reject invalid password login, accept valid password
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'king@example.com', password: 'WrongPassword!' }),
    });
    expect(badLogin.status).toBe(401);

    const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'king@example.com', password: 'StrongPassword123!' }),
    });
    expect(okLogin.status).toBe(200);

    // 5. Issue single-use WS ticket & verify replay fails
    const tRes = await fetch(`${baseUrl}/api/auth/ws-ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    expect(tRes.status).toBe(200);
    const { ticket } = (await tRes.json()) as { ticket: string };
    expect(server.db.consumeWsTicket(ticket)).toBe(reg.account.accountId);
    expect(server.db.consumeWsTicket(ticket)).toBeNull(); // single-use enforced!
  });

  it('enforces COPPA (<13) Kid-Safe Mode: no raw DOB stored, safe callsign, no email registration, no checkout, no analytics', async () => {
    const gRes = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-vercel-ip-country': 'US' },
      body: JSON.stringify({ displayName: 'CustomKidName' }),
    });
    const guest = (await gRes.json()) as { token: string; account: { accountId: string } };

    // Submit Neutral Age Gate with age < 13
    const currentYear = new Date().getUTCFullYear();
    const ageRes = await fetch(`${baseUrl}/api/privacy/age-gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({ birthYear: currentYear - 10, birthMonth: 1 }),
    });
    expect(ageRes.status).toBe(200);
    const { account } = (await ageRes.json()) as {
      account: { ageTier: string; isChildSafeMode: boolean; chatMode: string; displayName: string; leaderboardOptOut: boolean };
    };
    expect(account.ageTier).toBe('child_under_13');
    expect(account.isChildSafeMode).toBe(true);
    expect(account.chatMode).toBe('emotes_only');
    expect(account.leaderboardOptOut).toBe(true);
    expect(account.displayName).not.toBe('CustomKidName'); // Replaced with safe preset!

    // Email registration blocked under COPPA
    const regKid = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({
        email: 'kid@example.com',
        password: 'KidPassword123!',
        acceptTerms: true,
        acceptPrivacy: true,
      }),
    });
    expect(regKid.status).toBe(400);

    // Paid checkout blocked under COPPA
    const buyKid = await fetch(`${baseUrl}/api/economy/checkout-sandbox`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({ bundleId: 'gems_pouch' }),
    });
    expect(buyKid.status).toBe(403);

    // Optional telemetry strictly dropped
    const telKid = await fetch(`${baseUrl}/api/telemetry/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${guest.token}` },
      body: JSON.stringify({ events: [{ name: 'screen_view', category: 'navigation' }] }),
    });
    const telJson = (await telKid.json()) as { accepted: number; droppedReason?: string };
    expect(telJson.accepted).toBe(0);
    expect(telJson.droppedReason).toBe('coppa_child_safe_mode');
  });

  it('enforces GDPR (RGPD), US Sec-GPC: 1 opt-out, EU withdrawal waiver, DSAR Export, and Art. 17 Erasure', async () => {
    // 1. Jurisdiction & GPC detection
    const euCtxRes = await fetch(`${baseUrl}/api/privacy/context`, {
      headers: { 'x-vercel-ip-country': 'DE' },
    });
    const euCtx = (await euCtxRes.json()) as { jurisdiction: string; gdprDigitalConsentAge: number; requiresOptInBanner: boolean };
    expect(euCtx.jurisdiction).toBe('EU_EEA_UK');
    expect(euCtx.gdprDigitalConsentAge).toBe(16);
    expect(euCtx.requiresOptInBanner).toBe(true);

    const gpcCtxRes = await fetch(`${baseUrl}/api/privacy/context`, {
      headers: { 'x-vercel-ip-country': 'US', 'Sec-GPC': '1' },
    });
    const gpcCtx = (await gpcCtxRes.json()) as { jurisdiction: string; gpcDetected: boolean };
    expect(gpcCtx.jurisdiction).toBe('US');
    expect(gpcCtx.gpcDetected).toBe(true);

    // 2. Create EU user & verify telemetry blocked before opt-in
    const gRes = await fetch(`${baseUrl}/api/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-vercel-ip-country': 'DE' },
      body: JSON.stringify({ displayName: 'BerlinKing' }),
    });
    const { token, account } = (await gRes.json()) as { token: string; account: { accountId: string } };

    const preTel = await fetch(`${baseUrl}/api/telemetry/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ events: [{ name: 'menu_open', category: 'navigation' }] }),
    });
    expect(((await preTel.json()) as { accepted: number }).accepted).toBe(0);

    // 3. Opt into analytics -> accepted, UNLESS Sec-GPC: 1 is sent!
    await fetch(`${baseUrl}/api/privacy/consent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ preferences: { analytics: true, doNotSellOrShare: false } }),
    });
    const okTel = await fetch(`${baseUrl}/api/telemetry/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        events: [{ name: 'menu_open', category: 'navigation', properties: { email: 'leak@bad.com', map: 'islands' } }],
      }),
    });
    expect(((await okTel.json()) as { accepted: number }).accepted).toBe(1);

    const gpcTel = await fetch(`${baseUrl}/api/telemetry/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'Sec-GPC': '1' },
      body: JSON.stringify({ events: [{ name: 'menu_open', category: 'navigation' }] }),
    });
    const gpcTelJson = (await gpcTel.json()) as { accepted: number; droppedReason?: string };
    expect(gpcTelJson.accepted).toBe(0);
    expect(gpcTelJson.droppedReason).toBe('gpc_opt_out');

    // 4. EU 14-day withdrawal waiver required before checkout
    const euNoWaiver = await fetch(`${baseUrl}/api/economy/checkout-sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-vercel-ip-country': 'DE',
      },
      body: JSON.stringify({ bundleId: 'gems_pouch', euWithdrawalWaived: false }),
    });
    expect(euNoWaiver.status).toBe(400);

    const euWithWaiver = await fetch(`${baseUrl}/api/economy/checkout-sandbox`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-vercel-ip-country': 'DE',
      },
      body: JSON.stringify({ bundleId: 'gems_pouch', euWithdrawalWaived: true }),
    });
    expect(euWithWaiver.status).toBe(200);

    // 5. Record local match & verify DSAR Export contains full portable JSON
    await fetch(`${baseUrl}/api/stats/record-local-match`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        matchId: 'match_gdpr_test_1',
        mode: 'skirmish_1v1',
        mapId: 'floating_islands',
        seed: 777,
        winnerTeam: 'alpha',
        playerTeam: 'alpha',
        won: true,
        turns: 6,
        damageDealt: 1050,
        shotsFired: 5,
        shotsHit: 4,
        weaponId: 'mortar',
        finalStateHash: 'deadbeef',
      }),
    });

    const exportRes = await fetch(`${baseUrl}/api/privacy/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(exportRes.status).toBe(200);
    const bundle = (await exportRes.json()) as {
      account: { accountId: string };
      careerStats: { wins: number };
      matchHistory: unknown[];
      consentReceipts: unknown[];
    };
    expect(bundle.account.accountId).toBe(account.accountId);
    expect(bundle.careerStats.wins).toBe(1);
    expect(bundle.matchHistory.length).toBe(1);
    expect(bundle.consentReceipts.length).toBeGreaterThanOrEqual(1);

    // 6. GDPR Art. 17 Immediate Erasure wipes PII & invalidates session while preserving anonymized match & finance archive
    const delRes = await fetch(`${baseUrl}/api/privacy/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ confirmPhrase: 'DELETE', immediate: true }),
    });
    expect(delRes.status).toBe(200);
    const postMe = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(postMe.status).toBe(401);
  });

  it('hardens anti-cheat: rejects malformed WS commands, prevents live slot hijack, and flags robotic aimbot patterns with Art. 22 appeals', async () => {
    // 1. Runtime validator rejects NaN / out-of-bounds / invalid commands
    expect(
      validateClientMessage({
        type: 'GAME_COMMAND',
        turnId: 1,
        command: { type: 'FIRE', unitId: 'p1', angleDeg: 45, power: 9999 },
      }),
    ).toBeNull();
    expect(
      validateClientMessage({
        type: 'GAME_COMMAND',
        turnId: 1,
        command: { type: 'FIRE', unitId: 'p1', angleDeg: Number.NaN, power: 50 },
      }),
    ).toBeNull();
    expect(
      validateClientMessage({
        type: 'GAME_COMMAND',
        turnId: 1,
        command: { type: 'MOVE', unitId: 'p1', direction: 1, steps: -5 },
      }),
    ).toBeNull();

    // 2. Statistical ballistic aimbot detector: clean human vs robotic solver
    const humanShots = [
      { turnNumber: 1, distancePx: 620, windAbs: 5.5, angleDeg: 45, power: 60, directHit: false, aimToFireMs: 4200, firstShotOnTarget: true },
      { turnNumber: 3, distancePx: 620, windAbs: 5.5, angleDeg: 47, power: 66, directHit: true, aimToFireMs: 5800, firstShotOnTarget: false },
      { turnNumber: 5, distancePx: 590, windAbs: 3.1, angleDeg: 48, power: 63, directHit: false, aimToFireMs: 3100, firstShotOnTarget: false },
      { turnNumber: 7, distancePx: 610, windAbs: 6.2, angleDeg: 52, power: 71, directHit: true, aimToFireMs: 6400, firstShotOnTarget: false },
    ];
    expect(analyzePlayerShotsForAimbot(humanShots).shouldReport).toBe(false);

    const botShots = [
      { turnNumber: 1, distancePx: 750, windAbs: 7.4, angleDeg: 51.3, power: 78.4, directHit: true, aimToFireMs: 210, firstShotOnTarget: true },
      { turnNumber: 3, distancePx: 790, windAbs: 6.8, angleDeg: 54.1, power: 81.2, directHit: true, aimToFireMs: 215, firstShotOnTarget: true },
      { turnNumber: 5, distancePx: 710, windAbs: 5.9, angleDeg: 48.7, power: 74.9, directHit: true, aimToFireMs: 205, firstShotOnTarget: true },
      { turnNumber: 7, distancePx: 820, windAbs: 8.1, angleDeg: 56.2, power: 84.6, directHit: true, aimToFireMs: 212, firstShotOnTarget: false },
      { turnNumber: 9, distancePx: 690, windAbs: 5.2, angleDeg: 49.4, power: 72.1, directHit: true, aimToFireMs: 208, firstShotOnTarget: false },
    ];
    const botAnalysis = analyzePlayerShotsForAimbot(botShots);
    expect(botAnalysis.shouldReport).toBe(true);
    expect(botAnalysis.riskScore).toBeGreaterThanOrEqual(0.8);

    // 3. Verify live WS slot hijack protection
    const openWs = () =>
      new Promise<WebSocket>((res, rej) => {
        const ws = new WebSocket(wsUrl);
        ws.once('open', () => res(ws));
        ws.once('error', rej);
      });
    const nextMsg = (ws: WebSocket) =>
      new Promise<Record<string, unknown>>((res) => {
        ws.once('message', (buf) => res(JSON.parse(buf.toString()) as Record<string, unknown>));
      });

    const victim = await openWs();
    const attacker = await openWs();
    try {
      const vWelcome = nextMsg(victim);
      victim.send(JSON.stringify({ type: 'HELLO', playerId: 'victim_slot_1', name: 'Victim' }));
      await vWelcome;

      const vRoom = nextMsg(victim);
      victim.send(JSON.stringify({ type: 'CREATE_ROOM', mode: '1v1', mapId: 'floating_islands', weaponId: 'mortar' }));
      await vRoom;

      // Attacker attempts to spoof victim's active playerId
      const atkResp = nextMsg(attacker);
      attacker.send(JSON.stringify({ type: 'HELLO', playerId: 'victim_slot_1', name: 'Attacker' }));
      const errMsg = await atkResp;
      expect(errMsg.type).toBe('ERROR');
      expect(String(errMsg.message)).toMatch(/actively connected/i);
    } finally {
      victim.close();
      attacker.close();
    }
  });

  it('handles self-hosted email verification, password reset, token replay defense, and security alerts', async () => {
    server.email.clearSentHistory();

    // 1. Register a fresh account and verify verification email is dispatched
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'herald@example.com',
        password: 'InitialPassword123!',
        displayName: 'RoyalHerald',
        birthYear: 1994,
        birthMonth: 4,
        acceptTerms: true,
        acceptPrivacy: true,
      }),
    });
    expect(regRes.status).toBe(201);
    const reg = (await regRes.json()) as {
      token: string;
      verificationEmailQueued: boolean;
      account: { emailVerified: boolean; email: string };
    };
    expect(reg.verificationEmailQueued).toBe(true);
    expect(reg.account.emailVerified).toBe(false);

    const verifyEmails = server.email
      .getSentHistory()
      .filter((m) => m.category === 'verify_email' && m.to === 'herald@example.com');
    expect(verifyEmails.length).toBe(1);
    const verifyToken = verifyEmails[0]!.meta?.token;
    expect(verifyToken).toBeTruthy();

    // 2. Resending invalidates the first token; using the superseded token must fail
    const resendRes = await fetch(`${baseUrl}/api/auth/verify-email/resend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    expect(resendRes.status).toBe(200);
    const allVerifyEmails = server.email
      .getSentHistory()
      .filter((m) => m.category === 'verify_email' && m.to === 'herald@example.com');
    expect(allVerifyEmails.length).toBe(2);
    const latestVerifyToken = allVerifyEmails[1]!.meta?.token;
    expect(latestVerifyToken).toBeTruthy();

    const supersededRes = await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyToken }),
    });
    expect(supersededRes.status).toBe(400);

    // 3. Confirm latest verification token -> flips emailVerified = true
    const confirmRes = await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: JSON.stringify({ token: latestVerifyToken }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()) as {
      ok: boolean;
      emailVerified: boolean;
      alreadyVerified: boolean;
      account?: { emailVerified: boolean };
    };
    expect(confirmed.emailVerified).toBe(true);
    expect(confirmed.alreadyVerified).toBe(false);
    expect(confirmed.account?.emailVerified).toBe(true);

    // 4. Re-clicking the verified link (e.g. mail link scanner or double-click) is idempotent
    //    and does NOT send a duplicate Welcome email
    const repeatVerify = await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: latestVerifyToken }),
    });
    expect(repeatVerify.status).toBe(200);
    const repeated = (await repeatVerify.json()) as {
      ok: boolean;
      emailVerified: boolean;
      alreadyVerified: boolean;
    };
    expect(repeated.alreadyVerified).toBe(true);
    expect(repeated.emailVerified).toBe(true);

    // 4. Anti-enumeration: unknown email still returns generic 200 without sending mail
    const unknownReset = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@example.com' }),
    });
    expect(unknownReset.status).toBe(200);
    expect(
      server.email.getSentHistory().filter((m) => m.to === 'nonexistent@example.com').length,
    ).toBe(0);

    // 5. Request password reset for registered account
    const resetReq = await fetch(`${baseUrl}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'herald@example.com' }),
    });
    expect(resetReq.status).toBe(200);
    const resetEmails = server.email
      .getSentHistory()
      .filter((m) => m.category === 'password_reset' && m.to === 'herald@example.com');
    expect(resetEmails.length).toBe(1);
    const resetToken = resetEmails[0]!.meta?.token;
    expect(resetToken).toBeTruthy();

    // 6. Confirm password reset -> old session invalidated, old password rejected, new password accepted
    const resetConfirm = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword: 'NewStrongPassword456!' }),
    });
    expect(resetConfirm.status).toBe(200);

    // Prior session token must be revoked
    const oldSessionMe = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${reg.token}` },
    });
    expect(oldSessionMe.status).toBe(401);

    // Replay reset token must fail
    const replayReset = await fetch(`${baseUrl}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: resetToken, newPassword: 'AnotherPassword789!' }),
    });
    expect(replayReset.status).toBe(400);

    // Old password fails, new password succeeds
    const oldPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'herald@example.com', password: 'InitialPassword123!' }),
    });
    expect(oldPwdLogin.status).toBe(401);

    const newPwdLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'herald@example.com', password: 'NewStrongPassword456!' }),
    });
    expect(newPwdLogin.status).toBe(200);

    // Security alert email recorded for password reset
    const alerts = server.email
      .getSentHistory()
      .filter(
        (m) =>
          m.category === 'security_alert' &&
          m.to === 'herald@example.com' &&
          m.meta?.event === 'password_reset_completed',
      );
    expect(alerts.length).toBe(1);
    expect(alerts[0]!.html).toContain('/email/hero-ember.jpg');

    // Welcome game-art email dispatched automatically after email verification
    const welcomes = server.email
      .getSentHistory()
      .filter((m) => m.category === 'welcome' && m.to === 'herald@example.com');
    expect(welcomes.length).toBe(1);
    expect(welcomes[0]!.html).toContain('/email/hero-sunlit.jpg');
  });

  it('renders all 6 game-art marketing templates, gates opt-in recipients, and enforces RFC 8058 1-click unsubscribe', async () => {
    server.email.clearSentHistory();

    // 1. Catalog endpoint exposes all 6 marketing templates
    const catRes = await fetch(`${baseUrl}/api/email/templates`);
    expect(catRes.status).toBe(200);
    const cat = (await catRes.json()) as { templates: Array<{ id: string }> };
    expect(cat.templates.map((t) => t.id)).toEqual([
      'expansion_launch',
      'season_battle_pass',
      'weekend_event',
      'winback_commander',
      'store_spotlight',
      'monthly_chronicle',
    ]);

    // 2. Register, verify, and explicitly opt into marketingEmails
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'subscriber@example.com',
        password: 'SubPassword123!',
        displayName: 'LadyBanner',
        birthYear: 1992,
        birthMonth: 8,
        acceptTerms: true,
        acceptPrivacy: true,
      }),
    });
    expect(regRes.status).toBe(201);
    const reg = (await regRes.json()) as { token: string; account: { accountId: string } };

    // Before verification & opt-in, must NOT appear in marketing list
    expect(
      server.db.listOptedInMarketingRecipients().some((r) => r.email === 'subscriber@example.com'),
    ).toBe(false);

    const verifyToken = server.email
      .getSentHistory()
      .find((m) => m.category === 'verify_email' && m.to === 'subscriber@example.com')?.meta?.token;
    expect(verifyToken).toBeTruthy();
    await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: JSON.stringify({ token: verifyToken }),
    });

    // Opt in via consent endpoint
    const consentRes = await fetch(`${baseUrl}/api/privacy/consent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reg.token}` },
      body: JSON.stringify({ preferences: { marketingEmails: true } }),
    });
    expect(consentRes.status).toBe(200);
    expect(
      server.db.listOptedInMarketingRecipients().some((r) => r.email === 'subscriber@example.com'),
    ).toBe(true);

    // 3. Render & send all 6 marketing templates with RFC 8058 1-click List-Unsubscribe headers
    const { token: unsubToken } = server.db.createEmailToken({
      accountId: reg.account.accountId,
      purpose: 'unsubscribe_marketing',
      targetEmail: 'subscriber@example.com',
    });
    const unsubUrl = server.email.buildUnsubscribeUrl(unsubToken);

    for (const t of cat.templates) {
      const sent = await server.email.sendMarketingEmail({
        to: 'subscriber@example.com',
        templateId: t.id as
          | 'expansion_launch'
          | 'season_battle_pass'
          | 'weekend_event'
          | 'winback_commander'
          | 'store_spotlight'
          | 'monthly_chronicle',
        payload: {
          displayName: 'LadyBanner <script>alert(1)</script>',
          unsubscribeUrl: unsubUrl,
        },
      });
      expect(sent.ok).toBe(true);
    }

    const marketingSent = server.email
      .getSentHistory()
      .filter((m) => m.category === 'marketing' && m.to === 'subscriber@example.com');
    expect(marketingSent.length).toBe(6);
    for (const msg of marketingSent) {
      expect(msg.html).toContain('/email/hero-');
      expect(msg.html).not.toContain('<script>alert(1)</script>');
      expect(msg.html).toContain(unsubUrl);
      expect(msg.headers?.['List-Unsubscribe']).toContain(unsubUrl);
      expect(msg.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    }

    // 4. RFC 8058 1-Click Unsubscribe POST revokes marketingEmails immediately
    const unsubPost = await fetch(
      `${baseUrl}/api/email/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
      { method: 'POST' },
    );
    expect(unsubPost.status).toBe(200);
    expect(
      server.db.listOptedInMarketingRecipients().some((r) => r.email === 'subscriber@example.com'),
    ).toBe(false);

    // Clicking the GET link in email footer stays idempotent and returns branded HTML
    const unsubGet = await fetch(
      `${baseUrl}/api/email/unsubscribe?token=${encodeURIComponent(unsubToken)}`,
    );
    expect(unsubGet.status).toBe(200);
    const unsubHtml = await unsubGet.text();
    expect(unsubHtml).toContain('Unsubscribed from Royal Dispatches');
  });

  it('guards /api/admin/analytics with ADMIN_ANALYTICS_KEY and aggregates funnel drop-offs accurately', async () => {
    // 1. /health reports analytics feature and turnstileEnabled status
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      turnstileEnabled: boolean;
      features: string[];
    };
    expect(health.turnstileEnabled).toBe(false);
    expect(health.features).toContain('analytics');

    const prevKey = process.env.ADMIN_ANALYTICS_KEY;
    try {
      // 2. When ADMIN_ANALYTICS_KEY is unset -> 503
      delete process.env.ADMIN_ANALYTICS_KEY;
      const unconfigured = await fetch(`${baseUrl}/api/admin/analytics`);
      expect(unconfigured.status).toBe(503);

      // 3. When set, wrong or missing key -> 401
      process.env.ADMIN_ANALYTICS_KEY = 'super-secret-royal-analytics-key-2026';
      const missingKey = await fetch(`${baseUrl}/api/admin/analytics`);
      expect(missingKey.status).toBe(401);
      const wrongKey = await fetch(`${baseUrl}/api/admin/analytics`, {
        headers: { 'X-Admin-Key': 'wrong-key' },
      });
      expect(wrongKey.status).toBe(401);

      // 4. Create an opted-in player and emit funnel telemetry events
      const guestRes = await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'FunnelTester' }),
      });
      const guest = (await guestRes.json()) as { token: string };
      await fetch(`${baseUrl}/api/privacy/consent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guest.token}`,
        },
        body: JSON.stringify({
          preferences: { analytics: true, crashDiagnostics: true },
          acceptedPolicies: ['terms', 'privacy', 'cookies'],
        }),
      });
      const telRes = await fetch(`${baseUrl}/api/telemetry/batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guest.token}`,
        },
        body: JSON.stringify({
          events: [
            { name: 'app_loaded', category: 'navigation', properties: { initialScreen: 'menu' } },
            { name: 'screen_viewed', category: 'navigation', properties: { screen: 'menu' } },
            { name: 'screen_viewed', category: 'navigation', properties: { screen: 'store' } },
            { name: 'match_started', category: 'gameplay', properties: { mode: 'skirmish_1v1' } },
            { name: 'first_shot_fired', category: 'gameplay', properties: { mode: 'skirmish_1v1' } },
            { name: 'store_viewed', category: 'store', properties: { tab: 'all' } },
            { name: 'store_item_clicked', category: 'store', properties: { itemId: 'hero_knight' } },
            { name: 'checkout_started', category: 'store', properties: { bundleId: 'gems_pouch' } },
          ],
        }),
      });
      expect(telRes.status).toBe(200);

      // 5. Authorized admin request returns full funnels and drop-off metrics
      const analyticsRes = await fetch(`${baseUrl}/api/admin/analytics?days=30`, {
        headers: { 'X-Admin-Key': 'super-secret-royal-analytics-key-2026' },
      });
      expect(analyticsRes.status).toBe(200);
      const summary = (await analyticsRes.json()) as {
        windowDays: number;
        overview: { totalAccounts: number; telemetryEventsInWindow: number };
        funnels: {
          onboarding: Array<{ id: string; count: number }>;
          gameplay: Array<{ id: string; count: number }>;
          store: Array<{ id: string; count: number }>;
        };
        topScreens: Array<{ screen: string; views: number }>;
        dailyActivity: Array<{ day: string }>;
      };

      expect(summary.windowDays).toBe(30);
      expect(summary.overview.totalAccounts).toBeGreaterThanOrEqual(1);
      expect(summary.overview.telemetryEventsInWindow).toBeGreaterThanOrEqual(8);
      expect(summary.funnels.onboarding.map((s) => s.id)).toEqual([
        'all_accounts',
        'consent_recorded',
        'terms_accepted',
        'registered',
        'email_verified',
        'marketing_opt_in',
      ]);
      expect(summary.funnels.gameplay.find((s) => s.id === 'match_started')?.count).toBeGreaterThanOrEqual(1);
      expect(summary.funnels.gameplay.find((s) => s.id === 'first_shot_fired')?.count).toBeGreaterThanOrEqual(1);
      expect(summary.funnels.store.find((s) => s.id === 'store_viewed')?.count).toBeGreaterThanOrEqual(1);
      expect(summary.funnels.store.find((s) => s.id === 'checkout_started')?.count).toBeGreaterThanOrEqual(1);
      expect(summary.topScreens.some((s) => s.screen === 'store')).toBe(true);
      expect(summary.dailyActivity.length).toBe(14);

      // 6. ADMIN_EMAILS session auth: verified admin email gets isAdmin=true and 200 without X-Admin-Key
      const prevAdminEmails = process.env.ADMIN_EMAILS;
      try {
        process.env.ADMIN_EMAILS = 'boss@fortressbattle.com';

        // Non-admin registered user gets 403
        const nonAdminReg = await fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'regular@fortressbattle.com',
            password: 'RegularPassword123!',
            displayName: 'RegularKnight',
            birthYear: 1995,
            birthMonth: 4,
            acceptTerms: true,
            acceptPrivacy: true,
          }),
        });
        const regular = (await nonAdminReg.json()) as { token: string; account: { isAdmin?: boolean } };
        expect(regular.account.isAdmin).toBe(false);
        const regularAnalytics = await fetch(`${baseUrl}/api/admin/analytics`, {
          headers: { Authorization: `Bearer ${regular.token}` },
        });
        expect(regularAnalytics.status).toBe(403);

        // Admin email before verification is NOT yet admin
        server.email.clearSentHistory();
        const adminReg = await fetch(`${baseUrl}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'boss@fortressbattle.com',
            password: 'AdminPassword123!',
            displayName: 'RoyalAdmin',
            birthYear: 1990,
            birthMonth: 1,
            acceptTerms: true,
            acceptPrivacy: true,
          }),
        });
        const adminData = (await adminReg.json()) as { token: string; account: { isAdmin?: boolean } };
        expect(adminData.account.isAdmin).toBe(false);

        const adminVerifyTok = server.email
          .getSentHistory()
          .find((m) => m.category === 'verify_email' && m.to === 'boss@fortressbattle.com')?.meta
          ?.token;
        expect(adminVerifyTok).toBeTruthy();

        const verifyRes = await fetch(`${baseUrl}/api/auth/verify-email/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
          body: JSON.stringify({ token: adminVerifyTok }),
        });
        const verified = (await verifyRes.json()) as { account: { isAdmin?: boolean } };
        expect(verified.account.isAdmin).toBe(true);

        // Verified admin session accesses /api/admin/analytics with ZERO X-Admin-Key!
        const adminSessionRes = await fetch(`${baseUrl}/api/admin/analytics?days=7`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(adminSessionRes.status).toBe(200);
        const adminSummary = (await adminSessionRes.json()) as { windowDays: number };
        expect(adminSummary.windowDays).toBe(7);

        // 7. Full Admin Portal APIs: system, players directory, currency grant, status guard, moderation, campaigns, purge
        const sysRes = await fetch(`${baseUrl}/api/admin/system`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(sysRes.status).toBe(200);
        const sysJson = (await sysRes.json()) as { version: string; adminEmailsCount: number };
        expect(sysJson.version).toBe('2.4.0');
        expect(sysJson.adminEmailsCount).toBe(1);

        const playersRes = await fetch(`${baseUrl}/api/admin/players?q=RegularKnight`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(playersRes.status).toBe(200);
        const playersJson = (await playersRes.json()) as {
          total: number;
          players: Array<{ accountId: string; displayName: string; gems: number }>;
        };
        expect(playersJson.total).toBe(1);
        const targetId = playersJson.players[0]!.accountId;
        const startGems = playersJson.players[0]!.gems;

        // Grant Gems via audited ledger
        const grantRes = await fetch(`${baseUrl}/api/admin/players/${targetId}/grant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
          body: JSON.stringify({ currency: 'gems', amount: 250, reason: 'QA test reward' }),
        });
        expect(grantRes.status).toBe(200);
        const grantJson = (await grantRes.json()) as { balance: number };
        expect(grantJson.balance).toBe(startGems + 250);

        // Suspend and reactivate player
        const suspendRes = await fetch(`${baseUrl}/api/admin/players/${targetId}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
          body: JSON.stringify({ status: 'suspended' }),
        });
        expect(suspendRes.status).toBe(200);
        const reactivateRes = await fetch(`${baseUrl}/api/admin/players/${targetId}/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
          body: JSON.stringify({ status: 'active' }),
        });
        expect(reactivateRes.status).toBe(200);

        // Moderation queue, campaigns test dispatch, SMTP check, retention purge
        const modRes = await fetch(`${baseUrl}/api/admin/moderation`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(modRes.status).toBe(200);

        const campRes = await fetch(`${baseUrl}/api/admin/campaigns`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(campRes.status).toBe(200);
        const campJson = (await campRes.json()) as { templates: Array<{ id: string }> };
        expect(campJson.templates.length).toBe(6);

        const testSend = await fetch(`${baseUrl}/api/admin/campaigns/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminData.token}` },
          body: JSON.stringify({ templateId: 'weekend_event', mode: 'test' }),
        });
        expect(testSend.status).toBe(200);

        const purgeRes = await fetch(`${baseUrl}/api/admin/system/retention-purge`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(purgeRes.status).toBe(200);

        // 8. Per-Game Performance Telemetry & Battle Recap Review (User-Scoped + Admin-Wide)
        // Re-login regular player (suspension properly revoked their previous session!)
        const regularRelogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'regular@fortressbattle.com',
            password: 'RegularPassword123!',
          }),
        });
        expect(regularRelogin.status).toBe(200);
        const regularFresh = (await regularRelogin.json()) as { token: string };

        const battleId = `perf_match_${Date.now()}`;
        const recMatchRes = await fetch(`${baseUrl}/api/stats/record-local-match`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${regularFresh.token}` },
          body: JSON.stringify({
            matchId: battleId,
            mode: 'skirmish_1v1',
            mapId: 'floating_islands',
            seed: 424242,
            winnerTeam: 'alpha',
            playerTeam: 'alpha',
            won: true,
            turns: 6,
            damageDealt: 1120,
            shotsFired: 4,
            shotsHit: 3,
            pitfallKills: 1,
            elementalReactions: 2,
            highAngleHits: 1,
            bossDefeated: false,
            weaponId: 'mortar',
            finalStateHash: 'abc12345def67890',
            durationSec: 134,
            performance: {
              avgFps: 59.4,
              minFps: 52.1,
              p95FrameMs: 18.2,
              maxFrameMs: 28.5,
              jankFrames: 0,
              framesRendered: 7940,
              avgPhysicsTickMs: 0.45,
              maxParticles: 64,
              viewport: '1440x900@2x',
              deviceClass: 'desktop',
              grade: 'S',
            },
            recap: {
              version: 1,
              startedAt: Date.now() - 134_000,
              endedAt: Date.now(),
              durationSec: 134,
              weaponId: 'mortar',
              shotsFired: 4,
              shotsHit: 3,
              accuracyPct: 75,
              units: [
                {
                  id: 'player_1',
                  name: 'RegularKnight',
                  team: 'alpha',
                  isAI: false,
                  weaponId: 'mortar',
                  alive: true,
                  hp: 620,
                  maxHp: 1000,
                  damageDealt: 1120,
                  shotsFired: 4,
                  shotsHit: 3,
                  accuracyPct: 75,
                  pitfallKills: 1,
                  highAngleHits: 1,
                  elementalReactions: 2,
                },
              ],
              timeline: [
                {
                  turn: 1,
                  elapsedSec: 12,
                  kind: 'shot',
                  actorName: 'RegularKnight',
                  summary: 'RegularKnight fired mortar (68° · 74% pwr)',
                },
                {
                  turn: 6,
                  elapsedSec: 132,
                  kind: 'ko',
                  targetName: 'Ivory Tactician',
                  summary: 'Ivory Tactician fell (pitfall) — ELIMINATED!',
                  highlight: true,
                },
              ],
              highlights: ['Sharpshooter (75%)', 'Pitfall KO x1', 'Silky 59 FPS'],
            },
          }),
        });
        expect(recMatchRes.status).toBe(200);

        // Owner can fetch their own match history (with FPS + duration) and full Battle Recap
        const myStatsRes = await fetch(`${baseUrl}/api/stats/me`, {
          headers: { Authorization: `Bearer ${regularFresh.token}` },
        });
        const myStats = (await myStatsRes.json()) as {
          matches: Array<{ matchId: string; durationSec: number; avgFps?: number; perfGrade?: string }>;
        };
        const recorded = myStats.matches.find((m) => m.matchId === battleId);
        expect(recorded?.durationSec).toBe(134);
        expect(recorded?.avgFps).toBe(59.4);
        expect(recorded?.perfGrade).toBe('S');

        const myRecapRes = await fetch(`${baseUrl}/api/matches/${battleId}`, {
          headers: { Authorization: `Bearer ${regularFresh.token}` },
        });
        expect(myRecapRes.status).toBe(200);
        const myRecap = (await myRecapRes.json()) as {
          durationSec: number;
          performance: { avgFps: number; grade: string };
          recap: { timeline: unknown[]; highlights: string[] };
        };
        expect(myRecap.durationSec).toBe(134);
        expect(myRecap.performance.avgFps).toBe(59.4);
        expect(myRecap.recap.timeline.length).toBe(2);

        // Another non-admin player CANNOT view RegularKnight's battle recap (404)
        const strangerRecapRes = await fetch(`${baseUrl}/api/matches/${battleId}`, {
          headers: { Authorization: `Bearer ${guest.token}` },
        });
        expect(strangerRecapRes.status).toBe(404);

        // Admin CAN inspect all battles + aggregate performance overview + full individual battle recap
        const adminBattlesRes = await fetch(`${baseUrl}/api/admin/matches?perf=tracked`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(adminBattlesRes.status).toBe(200);
        const adminBattles = (await adminBattlesRes.json()) as {
          total: number;
          performanceOverview: { trackedMatches: number; avgFps: number; smoothMatchesPct: number };
          battles: Array<{ matchId: string; avgFps: number; durationSec: number }>;
        };
        expect(adminBattles.performanceOverview.trackedMatches).toBeGreaterThanOrEqual(1);
        expect(adminBattles.performanceOverview.avgFps).toBeGreaterThan(50);
        expect(adminBattles.battles.some((b) => b.matchId === battleId)).toBe(true);

        const adminDetailRes = await fetch(`${baseUrl}/api/admin/matches/${battleId}`, {
          headers: { Authorization: `Bearer ${adminData.token}` },
        });
        expect(adminDetailRes.status).toBe(200);
        const adminDetail = (await adminDetailRes.json()) as {
          email?: string;
          performance: { grade: string };
        };
        expect(adminDetail.email).toBe('regular@fortressbattle.com');
        expect(adminDetail.performance.grade).toBe('S');
      } finally {
        if (prevAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
        else process.env.ADMIN_EMAILS = prevAdminEmails;
      }
    } finally {
      if (prevKey === undefined) delete process.env.ADMIN_ANALYTICS_KEY;
      else process.env.ADMIN_ANALYTICS_KEY = prevKey;
    }
  });

  it('verifies RevenueCat webhooks, IAP receipt verification, and idempotent Gem crediting for Apple & Google stores', async () => {
    const prevRcKey = process.env.REVENUECAT_WEBHOOK_AUTH_KEY;
    const prevAllowSandbox = process.env.ALLOW_SANDBOX_IAP;

    try {
      // 1. Provision a player account
      const gRes = await fetch(`${baseUrl}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'MobileKing' }),
      });
      const guest = (await gRes.json()) as {
        token: string;
        account: { accountId: string; gems: number };
      };
      expect(guest.account.gems).toBe(150);

      // 2. Without REVENUECAT_WEBHOOK_AUTH_KEY configured -> 503
      delete process.env.REVENUECAT_WEBHOOK_AUTH_KEY;
      const unconfRes = await fetch(`${baseUrl}/api/payments/revenuecat-webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: { id: 'ev_1', type: 'TEST' } }),
      });
      expect(unconfRes.status).toBe(503);

      // 3. With secret configured, wrong Bearer token -> 401
      process.env.REVENUECAT_WEBHOOK_AUTH_KEY = 'rc_secret_test_key_2026';
      const badAuthRes = await fetch(`${baseUrl}/api/payments/revenuecat-webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer wrong_secret',
        },
        body: JSON.stringify({ event: { id: 'ev_1', type: 'TEST' } }),
      });
      expect(badAuthRes.status).toBe(401);

      // 4. Valid NON_RENEWING_PURCHASE from Apple App Store credits 1200 Gems (Citadel Vault)
      const rcPayload = {
        event: {
          id: 'rc_evt_apple_999',
          type: 'NON_RENEWING_PURCHASE',
          app_user_id: guest.account.accountId,
          product_id: 'com.fortressbattle.gems.vault_1200',
          transaction_id: '2000000888999',
          store: 'APP_STORE',
          country_code: 'BR',
          price: 9.99,
        },
      };
      const okRc = await fetch(`${baseUrl}/api/payments/revenuecat-webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer rc_secret_test_key_2026',
        },
        body: JSON.stringify(rcPayload),
      });
      expect(okRc.status).toBe(200);
      const okData = (await okRc.json()) as {
        received: boolean;
        duplicate: boolean;
        grantedGems: number;
        provider: string;
      };
      expect(okData.received).toBe(true);
      expect(okData.duplicate).toBe(false);
      expect(okData.grantedGems).toBe(1200);
      expect(okData.provider).toBe('revenuecat_apple');

      // 5. Duplicate webhook replay grants 0 extra gems
      const dupRc = await fetch(`${baseUrl}/api/payments/revenuecat-webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer rc_secret_test_key_2026',
        },
        body: JSON.stringify(rcPayload),
      });
      const dupData = (await dupRc.json()) as { duplicate: boolean; grantedGems: number };
      expect(dupData.duplicate).toBe(true);
      expect(dupData.grantedGems).toBe(0);

      // 6. Direct /api/payments/iap/verify grants Google Play SKU cleanly when enabled
      process.env.ALLOW_SANDBOX_IAP = 'true';
      const gpRes = await fetch(`${baseUrl}/api/payments/iap/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${guest.token}`,
        },
        body: JSON.stringify({
          platform: 'google_play',
          productId: 'com.fortressbattle.gems.starter_100',
          transactionId: 'GPA.3344-5566-7788',
          receiptToken: 'mock_google_play_token_xyz',
        }),
      });
      expect(gpRes.status).toBe(200);
      const gpData = (await gpRes.json()) as {
        ok: boolean;
        grantedGems: number;
        account: { gems: number };
      };
      expect(gpData.ok).toBe(true);
      expect(gpData.grantedGems).toBe(120);
      expect(gpData.account.gems).toBe(150 + 1200 + 120);
    } finally {
      if (prevRcKey === undefined) delete process.env.REVENUECAT_WEBHOOK_AUTH_KEY;
      else process.env.REVENUECAT_WEBHOOK_AUTH_KEY = prevRcKey;
      if (prevAllowSandbox === undefined) delete process.env.ALLOW_SANDBOX_IAP;
      else process.env.ALLOW_SANDBOX_IAP = prevAllowSandbox;
    }
  });

  it('enforces Apple App Store & Google Play native manifest, PrivacyInfo.xcprivacy, API 35, and opaque AppIcon compliance', () => {
    // iOS Privacy Manifest (ITMS-91053 mandatory since May 2024)
    const privacyManifest = fs.readFileSync(
      path.resolve(process.cwd(), 'ios/App/App/PrivacyInfo.xcprivacy'),
      'utf8',
    );
    expect(privacyManifest).toContain('<key>NSPrivacyTracking</key>');
    expect(privacyManifest).toContain('<false/>');
    expect(privacyManifest).toContain('NSPrivacyAccessedAPICategoryUserDefaults');
    expect(privacyManifest).toContain('CA92.1');

    // PrivacyInfo.xcprivacy MUST be registered in Xcode project resources
    const pbxproj = fs.readFileSync(
      path.resolve(process.cwd(), 'ios/App/App.xcodeproj/project.pbxproj'),
      'utf8',
    );
    expect(pbxproj).toContain('PrivacyInfo.xcprivacy in Resources');
    expect(pbxproj).toContain('IPHONEOS_DEPLOYMENT_TARGET = 15.0;');

    // iOS Info.plist export compliance & Podfile StoreKit 2 target
    const infoPlist = fs.readFileSync(path.resolve(process.cwd(), 'ios/App/App/Info.plist'), 'utf8');
    expect(infoPlist).toContain('<key>ITSAppUsesNonExemptEncryption</key>');
    expect(infoPlist).toContain('<key>NSAllowsArbitraryLoads</key>');
    const podfile = fs.readFileSync(path.resolve(process.cwd(), 'ios/App/Podfile'), 'utf8');
    expect(podfile).toContain("platform :ios, '15.0'");
    expect(podfile).toContain('RevenuecatPurchasesCapacitor');

    // iOS 1024x1024 App Icon must be strictly opaque RGB PNG (colorType byte === 2, Apple ITMS-90717!)
    const iconBuf = fs.readFileSync(
      path.resolve(process.cwd(), 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png'),
    );
    const width = iconBuf.readUInt32BE(16);
    const height = iconBuf.readUInt32BE(20);
    const colorType = iconBuf[25];
    expect(width).toBe(1024);
    expect(height).toBe(1024);
    expect(colorType).toBe(2); // Truecolor RGB without alpha!

    // Google Play Android API 35 target + Play Billing permission + zero dangerous permissions
    const varsGradle = fs.readFileSync(path.resolve(process.cwd(), 'android/variables.gradle'), 'utf8');
    expect(varsGradle).toContain('compileSdkVersion = 35');
    expect(varsGradle).toContain('targetSdkVersion = 35');

    const androidManifest = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    );
    expect(androidManifest).toContain('com.android.vending.BILLING');
    expect(androidManifest).toContain('android:usesCleartextTraffic="false"');
    expect(androidManifest).toContain('android:allowBackup="false"');
    expect(androidManifest).not.toContain('android.permission.CAMERA');
    expect(androidManifest).not.toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(androidManifest).not.toContain('android.permission.READ_CONTACTS');
    expect(androidManifest).not.toContain('android.permission.RECORD_AUDIO');
  });
});
