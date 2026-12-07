#!/usr/bin/env tsx
/**
 * Fortress Battle — Email Template Preview & Marketing Campaign CLI
 *
 * Usage:
 *   npm run email:preview
 *     Renders all 4 transactional + 6 marketing game-art templates into output/email-previews/
 *     with an interactive index.html gallery for instant visual review.
 *
 *   tsx scripts/email-marketing.ts send <templateId> --to you@example.com [--name Commander]
 *     Sends a single live test email via server/.env SMTP (Stalwart Mail Server).
 *
 *   tsx scripts/email-marketing.ts broadcast <marketingTemplateId> [--dry-run | --confirm] [--delay-ms 13000]
 *     Sends a marketing campaign ONLY to verified, non-COPPA accounts with marketingEmails=true,
 *     attaching a unique 1-click unsubscribe token & RFC 8058 headers per recipient.
 */

import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PlatformDatabase } from '../server/db';
import { EmailService } from '../server/email';
import {
  MARKETING_TEMPLATE_CATALOG,
  renderMarketingEmail,
  renderPasswordResetEmail,
  renderSecurityAlertEmail,
  renderVerificationEmail,
  renderWelcomeEmail,
  type EmailRenderContext,
  type MarketingTemplateId,
} from '../server/emailTemplates';

// Load server/.env if present
const serverEnvPath = path.resolve(process.cwd(), 'server/.env');
if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
} else {
  dotenv.config();
}

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

function isMarketingTemplateId(val: string): val is MarketingTemplateId {
  return MARKETING_TEMPLATE_CATALOG.some((t) => t.id === val);
}

function generatePreviews(): void {
  const outDir = path.resolve(process.cwd(), 'output/email-previews');
  fs.mkdirSync(outDir, { recursive: true });

  // Relative asset path so local file:// previews load crisp local PNG/JPG game art offline
  const ctx: EmailRenderContext = {
    appBaseUrl: 'https://www.fortressbattle.com',
    assetBaseUrl: '../../public/email',
  };

  const samples: Array<{
    file: string;
    group: 'Transactional' | 'Marketing';
    title: string;
    rendered: { subject: string; preheader: string; html: string; text: string };
  }> = [
    {
      file: 'transactional-verify-email.html',
      group: 'Transactional',
      title: 'Email Verification',
      rendered: renderVerificationEmail(ctx, {
        displayName: 'KingArthur',
        verifyUrl: 'https://www.fortressbattle.com/?verifyEmailToken=sample_token_preview',
        expiresHours: 24,
      }),
    },
    {
      file: 'transactional-welcome.html',
      group: 'Transactional',
      title: 'Welcome to the Realm',
      rendered: renderWelcomeEmail(ctx, { displayName: 'KingArthur' }),
    },
    {
      file: 'transactional-password-reset.html',
      group: 'Transactional',
      title: 'Password Recovery',
      rendered: renderPasswordResetEmail(ctx, {
        displayName: 'KingArthur',
        resetUrl: 'https://www.fortressbattle.com/?resetPasswordToken=sample_reset_preview',
        expiresMinutes: 30,
      }),
    },
    {
      file: 'transactional-security-alert.html',
      group: 'Transactional',
      title: 'Security Alert',
      rendered: renderSecurityAlertEmail(ctx, {
        displayName: 'KingArthur',
        event: 'password_reset_completed',
        details: 'All active web & mobile sessions were signed out for your protection.',
      }),
    },
    ...MARKETING_TEMPLATE_CATALOG.map((meta) => ({
      file: `marketing-${meta.id}.html`,
      group: 'Marketing' as const,
      title: meta.name,
      rendered: renderMarketingEmail(meta.id, ctx, {
        displayName: 'KingArthur',
        unsubscribeUrl: 'https://api.fortressbattle.com/api/email/unsubscribe?token=sample_unsub',
      }),
    })),
  ];

  for (const s of samples) {
    fs.writeFileSync(path.join(outDir, s.file), s.rendered.html, 'utf8');
  }

  const galleryHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Fortress Battle — Email Template Gallery</title>
  <style>
    body { margin: 0; padding: 28px; background: #060f22; color: #f7faff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    h1 { font-family: Georgia, serif; color: #ffe799; margin: 0 0 6px; }
    p.sub { color: #8ea9c9; margin: 0 0 24px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px; }
    .card { background: #0e2042; border: 1.5px solid #e7b546; border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 8px; }
    .badge { display: inline-block; align-self: flex-start; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; }
    .badge.Transactional { background: #0a3c29; color: #8bffc4; border: 1px solid #4ee89d; }
    .badge.Marketing { background: #382509; color: #ffe799; border: 1px solid #e7b546; }
    .card h2 { margin: 0; font-family: Georgia, serif; font-size: 17px; color: #ffe799; }
    .subj { font-size: 13px; color: #dbe9f8; }
    .pre { font-size: 12px; color: #8ea9c9; }
    a.btn { margin-top: auto; display: inline-block; text-align: center; padding: 9px 14px; border-radius: 9px; background: #1562d1; border: 1.5px solid #5ecbff; color: #fff; font-weight: 700; text-decoration: none; font-size: 13px; }
  </style>
</head>
<body>
  <h1>Fortress Battle — Game-Art Email Template Gallery</h1>
  <p class="sub">${samples.length} production email templates (4 Transactional + 6 Marketing) built from official Medieval Expansion 2.0 game art.</p>
  <div class="grid">
    ${samples
      .map(
        (s) => `
      <div class="card">
        <span class="badge ${s.group}">${s.group}</span>
        <h2>${s.title}</h2>
        <div class="subj"><strong>Subject:</strong> ${s.rendered.subject}</div>
        <div class="pre">${s.rendered.preheader}</div>
        <a class="btn" href="./${s.file}" target="_blank">Preview Full Email &rarr;</a>
      </div>`,
      )
      .join('')}
  </div>
</body>
</html>`;

  fs.writeFileSync(path.join(outDir, 'index.html'), galleryHtml, 'utf8');
  console.log(`Generated ${samples.length} email previews in ${outDir}`);
  console.log(`Gallery: ${path.join(outDir, 'index.html')}`);
}

async function sendSingleTest(templateId: string): Promise<void> {
  const to = getArg('--to');
  const displayName = getArg('--name') ?? 'Commander';
  if (!to) {
    console.error('Missing --to <email> argument.');
    process.exit(1);
  }

  const email = new EmailService();
  if (!email.isConfigured()) {
    console.error('SMTP_HOST is not configured in environment / server/.env.');
    process.exit(1);
  }

  let res: { ok: boolean; error?: string };
  if (templateId === 'verify') {
    res = await email.sendVerificationEmail({ to, displayName, token: 'test-verify-preview' });
  } else if (templateId === 'welcome') {
    res = await email.sendWelcomeEmail({ to, displayName });
  } else if (templateId === 'reset') {
    res = await email.sendPasswordResetEmail({ to, displayName, token: 'test-reset-preview' });
  } else if (templateId === 'security') {
    res = await email.sendSecurityAlertEmail({
      to,
      displayName,
      event: 'password_reset_completed',
      details: 'Test security alert dispatched from Fortress Battle CLI.',
    });
  } else if (isMarketingTemplateId(templateId)) {
    res = await email.sendMarketingEmail({
      to,
      templateId,
      payload: {
        displayName,
        unsubscribeUrl: email.buildUnsubscribeUrl('test-unsubscribe-preview'),
      },
    });
  } else {
    console.error(
      `Unknown template "${templateId}". Use verify | welcome | reset | security | ${MARKETING_TEMPLATE_CATALOG.map((t) => t.id).join(' | ')}`,
    );
    process.exit(1);
  }

  if (!res.ok) {
    console.error(`Delivery failed: ${res.error}`);
    process.exit(1);
  }
  console.log(`Sent "${templateId}" game-art email to ${to} via Stalwart SMTP.`);
}

async function broadcastCampaign(templateId: string): Promise<void> {
  if (!isMarketingTemplateId(templateId)) {
    console.error(
      `Unknown marketing template "${templateId}". Choose one of: ${MARKETING_TEMPLATE_CATALOG.map((t) => t.id).join(', ')}`,
    );
    process.exit(1);
  }

  const confirm = hasFlag('--confirm');
  const delayMs = Number(getArg('--delay-ms') ?? 13_000); // ~4.6/min to stay under Hostinger 5/min cap
  const db = new PlatformDatabase(process.env.FORTRESS_DB_PATH);
  const email = new EmailService();

  try {
    const recipients = db.listOptedInMarketingRecipients();
    console.log(
      `Campaign "${templateId}" matched ${recipients.length} verified, non-COPPA, opted-in recipient(s).`,
    );
    if (!confirm) {
      console.log('Dry-run mode (pass --confirm to send live):');
      for (const r of recipients) {
        console.log(`  - ${r.displayName} <${r.email}> [${r.jurisdiction}]`);
      }
      return;
    }
    if (!email.isConfigured()) {
      console.error('SMTP_HOST is not configured — aborting live broadcast.');
      process.exit(1);
    }

    let sent = 0;
    let failed = 0;
    for (let i = 0; i < recipients.length; i++) {
      const r = recipients[i]!;
      const { token } = db.createEmailToken({
        accountId: r.accountId,
        purpose: 'unsubscribe_marketing',
        targetEmail: r.email,
      });
      const res = await email.sendMarketingEmail({
        to: r.email,
        templateId,
        payload: {
          displayName: r.displayName,
          unsubscribeUrl: email.buildUnsubscribeUrl(token),
        },
      });
      if (res.ok) {
        sent += 1;
        console.log(`[${i + 1}/${recipients.length}] Sent to ${r.email}`);
      } else {
        failed += 1;
        console.error(`[${i + 1}/${recipients.length}] Failed for ${r.email}: ${res.error}`);
      }
      if (i + 1 < recipients.length && delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    console.log(`Broadcast complete: ${sent} sent, ${failed} failed.`);
  } finally {
    db.close();
  }
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? 'preview';
  if (cmd === 'preview') {
    generatePreviews();
  } else if (cmd === 'send') {
    await sendSingleTest(process.argv[3] ?? '');
  } else if (cmd === 'broadcast') {
    await broadcastCampaign(process.argv[3] ?? '');
  } else {
    console.error(`Unknown command "${cmd}". Use: preview | send | broadcast`);
    process.exit(1);
  }
}

void main();
