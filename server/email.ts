// Self-hosted SMTP Email Service for Fortress AI (Stalwart Mail / Postfix / Mailpit).
// Sends transactional auth & security emails via Nodemailer with XSS-safe HTML + plain-text templates.
// When SMTP_HOST is not configured (local dev / automated tests), captures messages in memory cleanly.

import nodemailer, { type Transporter } from 'nodemailer';

export type SecurityAlertEvent =
  | 'password_reset_completed'
  | 'account_deletion_requested'
  | 'sessions_revoked';

export interface SentEmailRecord {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
  category: 'verify_email' | 'password_reset' | 'security_alert';
  sentAt: number;
  deliveredVia: 'smtp' | 'memory';
  messageId?: string;
  meta?: Record<string, string>;
}

export interface EmailServiceOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
  replyTo?: string;
  appBaseUrl?: string;
  tlsServername?: string;
  tlsRejectUnauthorized?: boolean;
  transporter?: Transporter;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseBoolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

function buildRoyalEmailHtml(params: {
  title: string;
  greeting: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
}): string {
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<p style="margin:24px 0;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#1562d1;color:#ffffff;font-weight:700;text-decoration:none;border:2px solid #7ce3ff;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </p>
         <p style="font-size:12px;color:#9bb8d8;word-break:break-all;">
           Or copy this link into your browser:<br />
           <a href="${escapeHtml(params.ctaUrl)}" style="color:#7ce3ff;">${escapeHtml(params.ctaUrl)}</a>
         </p>`
      : '';

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#071226;color:#dbe9f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#0e203d;border:2px solid #d4a342;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:20px 24px;background:#132a4f;border-bottom:1px solid #d4a342;">
          <h1 style="margin:0;font-size:20px;color:#ffe694;letter-spacing:0.4px;">Fortress AI</h1>
          <p style="margin:4px 0 0;font-size:12px;color:#a7c4e5;">${escapeHtml(params.title)}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;font-size:14px;line-height:1.6;color:#dbe9f8;">
          <p style="margin:0 0 14px;">${escapeHtml(params.greeting)}</p>
          ${params.bodyHtml}
          ${ctaBlock}
          <hr style="border:none;border-top:1px solid #23406d;margin:24px 0 16px;" />
          <p style="margin:0;font-size:12px;color:#9bb8d8;">${escapeHtml(params.footerNote)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export class EmailService {
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly replyTo: string | undefined;
  private readonly appBaseUrl: string;
  private readonly mode: 'smtp' | 'memory';
  private readonly sentHistory: SentEmailRecord[] = [];

  constructor(opts?: EmailServiceOptions) {
    const host = (opts?.host ?? process.env.SMTP_HOST ?? '').trim();
    const port = Number(opts?.port ?? process.env.SMTP_PORT ?? 587);
    const secure = opts?.secure ?? parseBoolEnv(process.env.SMTP_SECURE, port === 465);
    const user = (opts?.user ?? process.env.SMTP_USER ?? '').trim();
    const pass = opts?.pass ?? process.env.SMTP_PASS ?? '';
    const tlsServername = (opts?.tlsServername ?? process.env.SMTP_TLS_SERVERNAME ?? '').trim();
    const tlsRejectUnauthorized =
      opts?.tlsRejectUnauthorized ?? parseBoolEnv(process.env.SMTP_TLS_REJECT_UNAUTHORIZED, true);

    this.from = (opts?.from ?? process.env.SMTP_FROM ?? 'Fortress AI <noreply@fortressbattle.com>').trim();
    const rawReplyTo = (opts?.replyTo ?? process.env.SMTP_REPLY_TO ?? '').trim();
    this.replyTo = rawReplyTo || undefined;
    this.appBaseUrl = (opts?.appBaseUrl ?? process.env.APP_BASE_URL ?? 'https://www.fortressbattle.com')
      .trim()
      .replace(/\/+$/, '');

    if (opts?.transporter) {
      this.transporter = opts.transporter;
      this.mode = 'smtp';
    } else if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user ? { user, pass } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        tls: {
          rejectUnauthorized: tlsRejectUnauthorized,
          ...(tlsServername ? { servername: tlsServername } : {}),
        },
      });
      this.mode = 'smtp';
    } else {
      this.transporter = null;
      this.mode = 'memory';
    }
  }

  getMode(): 'smtp' | 'memory' {
    return this.mode;
  }

  isConfigured(): boolean {
    return this.mode === 'smtp';
  }

  /** Recent messages captured (bounded to 100 entries for diagnostics/tests). */
  getSentHistory(): SentEmailRecord[] {
    return [...this.sentHistory];
  }

  clearSentHistory(): void {
    this.sentHistory.length = 0;
  }

  async verifyConnection(): Promise<{ ok: boolean; mode: 'smtp' | 'memory'; error?: string }> {
    if (!this.transporter) {
      return { ok: true, mode: 'memory' };
    }
    try {
      await this.transporter.verify();
      return { ok: true, mode: 'smtp' };
    } catch (err) {
      return {
        ok: false,
        mode: 'smtp',
        error: err instanceof Error ? err.message : 'SMTP verification failed',
      };
    }
  }

  private recordSent(entry: SentEmailRecord): void {
    this.sentHistory.push(entry);
    if (this.sentHistory.length > 100) {
      this.sentHistory.splice(0, this.sentHistory.length - 100);
    }
  }

  private async deliver(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
    category: SentEmailRecord['category'];
    meta?: Record<string, string>;
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    if (!this.transporter) {
      this.recordSent({
        to: params.to,
        from: this.from,
        subject: params.subject,
        text: params.text,
        html: params.html,
        category: params.category,
        sentAt: Date.now(),
        deliveredVia: 'memory',
        meta: params.meta,
      });
      return { ok: true, deliveredVia: 'memory' };
    }

    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: params.to,
        replyTo: this.replyTo,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      this.recordSent({
        to: params.to,
        from: this.from,
        subject: params.subject,
        text: params.text,
        html: params.html,
        category: params.category,
        sentAt: Date.now(),
        deliveredVia: 'smtp',
        messageId: typeof info.messageId === 'string' ? info.messageId : undefined,
        meta: params.meta,
      });
      return { ok: true, deliveredVia: 'smtp' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown SMTP error';
      console.error(`[EmailService] Failed to send ${params.category} email:`, message);
      return { ok: false, deliveredVia: 'smtp', error: message };
    }
  }

  async sendVerificationEmail(opts: {
    to: string;
    displayName: string;
    token: string;
    expiresHours?: number;
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    const expiresHours = opts.expiresHours ?? 24;
    const verifyUrl = `${this.appBaseUrl}/?verifyEmailToken=${encodeURIComponent(opts.token)}`;
    const subject = 'Verify your Fortress AI Royal Account';
    const text = [
      `Greetings ${opts.displayName},`,
      '',
      'Please verify your email address to secure your Fortress AI account and enable password recovery:',
      verifyUrl,
      '',
      `This verification link expires in ${expiresHours} hours and can only be used once.`,
      'If you did not register this account, you can safely ignore this email.',
    ].join('\n');

    const html = buildRoyalEmailHtml({
      title: 'Email Verification',
      greeting: `Greetings ${opts.displayName},`,
      bodyHtml: `<p style="margin:0 0 12px;">Confirm your email address to protect your Fortress AI account, cosmetics, and ranked stats.</p>
                 <p style="margin:0;">This link expires in <strong>${expiresHours} hours</strong> and can only be used once.</p>`,
      ctaLabel: 'Verify Email Address',
      ctaUrl: verifyUrl,
      footerNote: 'If you did not register this Fortress AI account, you can safely ignore this message.',
    });

    return this.deliver({
      to: opts.to,
      subject,
      text,
      html,
      category: 'verify_email',
      meta: { token: opts.token, verifyUrl },
    });
  }

  async sendPasswordResetEmail(opts: {
    to: string;
    displayName: string;
    token: string;
    expiresMinutes?: number;
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    const expiresMinutes = opts.expiresMinutes ?? 30;
    const resetUrl = `${this.appBaseUrl}/?resetPasswordToken=${encodeURIComponent(opts.token)}`;
    const subject = 'Reset your Fortress AI password';
    const text = [
      `Greetings ${opts.displayName},`,
      '',
      'We received a request to reset your Fortress AI account password.',
      'Open the link below to choose a new password:',
      resetUrl,
      '',
      `This reset link expires in ${expiresMinutes} minutes and can only be used once.`,
      'Completing a password reset will automatically sign out all active sessions.',
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n');

    const html = buildRoyalEmailHtml({
      title: 'Password Recovery',
      greeting: `Greetings ${opts.displayName},`,
      bodyHtml: `<p style="margin:0 0 12px;">We received a request to reset your Fortress AI password.</p>
                 <p style="margin:0;">This link expires in <strong>${expiresMinutes} minutes</strong> and revokes all active sessions once completed.</p>`,
      ctaLabel: 'Reset Password',
      ctaUrl: resetUrl,
      footerNote:
        'If you did not request this password reset, no changes have been made to your account.',
    });

    return this.deliver({
      to: opts.to,
      subject,
      text,
      html,
      category: 'password_reset',
      meta: { token: opts.token, resetUrl },
    });
  }

  async sendSecurityAlertEmail(opts: {
    to: string;
    displayName: string;
    event: SecurityAlertEvent;
    details?: string;
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    const copy: Record<SecurityAlertEvent, { subject: string; title: string; summary: string }> = {
      password_reset_completed: {
        subject: 'Security alert: Your Fortress AI password was changed',
        title: 'Password Changed',
        summary:
          'Your Fortress AI password was just reset and all previous device sessions were signed out.',
      },
      account_deletion_requested: {
        subject: 'Security alert: Fortress AI account deletion requested',
        title: 'Account Deletion Scheduled',
        summary:
          'A request to delete your Fortress AI account and personal data was just confirmed.',
      },
      sessions_revoked: {
        subject: 'Security alert: Other Fortress AI sessions signed out',
        title: 'Sessions Revoked',
        summary: 'All other device sessions on your Fortress AI account were signed out.',
      },
    };

    const info = copy[opts.event];
    const detailLine = opts.details ? `\nDetails: ${opts.details}` : '';
    const text = [
      `Greetings ${opts.displayName},`,
      '',
      info.summary + detailLine,
      '',
      'If you did not authorize this action, contact security@fortressbattle.com immediately.',
    ].join('\n');

    const detailHtml = opts.details
      ? `<p style="margin:12px 0 0;color:#ffe494;">${escapeHtml(opts.details)}</p>`
      : '';

    const html = buildRoyalEmailHtml({
      title: `Security Alert — ${info.title}`,
      greeting: `Greetings ${opts.displayName},`,
      bodyHtml: `<p style="margin:0;">${escapeHtml(info.summary)}</p>${detailHtml}`,
      footerNote:
        'If you did not authorize this action, contact security@fortressbattle.com immediately.',
    });

    return this.deliver({
      to: opts.to,
      subject: info.subject,
      text,
      html,
      category: 'security_alert',
      meta: { event: opts.event },
    });
  }
}
