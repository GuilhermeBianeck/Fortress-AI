// Self-hosted SMTP Email Service for Fortress Battle (Stalwart Mail / Postfix / Mailpit).
// Sends Game-Art HTML + plain-text transactional and GDPR-compliant marketing emails via Nodemailer.
// When SMTP_HOST is not configured (local dev / automated tests), captures messages in memory cleanly.

import nodemailer, { type Transporter } from 'nodemailer';
import {
  renderMarketingEmail,
  renderPasswordResetEmail,
  renderSecurityAlertEmail,
  renderVerificationEmail,
  renderWelcomeEmail,
  type EmailRenderContext,
  type MarketingTemplateId,
  type MarketingTemplatePayloadMap,
  type SecurityAlertEvent,
} from './emailTemplates';

export type { SecurityAlertEvent, MarketingTemplateId, MarketingTemplatePayloadMap };

export type EmailCategory =
  | 'verify_email'
  | 'welcome'
  | 'password_reset'
  | 'security_alert'
  | 'marketing';

export interface SentEmailRecord {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
  category: EmailCategory;
  sentAt: number;
  deliveredVia: 'smtp' | 'memory';
  messageId?: string;
  headers?: Record<string, string>;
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
  apiBaseUrl?: string;
  assetBaseUrl?: string;
  tlsServername?: string;
  tlsRejectUnauthorized?: boolean;
  transporter?: Transporter;
}

function parseBoolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value.toLowerCase() === 'true' || value === '1';
}

export class EmailService {
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly replyTo: string | undefined;
  private readonly appBaseUrl: string;
  private readonly apiBaseUrl: string;
  private readonly assetBaseUrl: string | undefined;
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

    this.from = (opts?.from ?? process.env.SMTP_FROM ?? 'Fortress Battle <noreply@fortressbattle.com>').trim();
    const rawReplyTo = (opts?.replyTo ?? process.env.SMTP_REPLY_TO ?? '').trim();
    this.replyTo = rawReplyTo || undefined;
    this.appBaseUrl = (opts?.appBaseUrl ?? process.env.APP_BASE_URL ?? 'https://www.fortressbattle.com')
      .trim()
      .replace(/\/+$/, '');
    this.apiBaseUrl = (opts?.apiBaseUrl ?? process.env.API_BASE_URL ?? 'https://api.fortressbattle.com')
      .trim()
      .replace(/\/+$/, '');
    const rawAssetBase = (opts?.assetBaseUrl ?? process.env.EMAIL_ASSET_BASE_URL ?? '').trim();
    this.assetBaseUrl = rawAssetBase ? rawAssetBase.replace(/\/+$/, '') : undefined;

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

  getRenderContext(): EmailRenderContext {
    return {
      appBaseUrl: this.appBaseUrl,
      assetBaseUrl: this.assetBaseUrl,
    };
  }

  buildUnsubscribeUrl(token: string): string {
    return `${this.apiBaseUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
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
    category: EmailCategory;
    headers?: Record<string, string>;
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
        headers: params.headers,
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
        headers: params.headers,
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
        headers: params.headers,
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
    const rendered = renderVerificationEmail(this.getRenderContext(), {
      displayName: opts.displayName,
      verifyUrl,
      expiresHours,
    });

    return this.deliver({
      to: opts.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      category: 'verify_email',
      meta: { token: opts.token, verifyUrl },
    });
  }

  async sendWelcomeEmail(opts: {
    to: string;
    displayName: string;
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    const rendered = renderWelcomeEmail(this.getRenderContext(), {
      displayName: opts.displayName,
      playUrl: this.appBaseUrl,
    });

    return this.deliver({
      to: opts.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      category: 'welcome',
      meta: { displayName: opts.displayName },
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
    const rendered = renderPasswordResetEmail(this.getRenderContext(), {
      displayName: opts.displayName,
      resetUrl,
      expiresMinutes,
    });

    return this.deliver({
      to: opts.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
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
    const rendered = renderSecurityAlertEmail(this.getRenderContext(), {
      displayName: opts.displayName,
      event: opts.event,
      details: opts.details,
    });

    return this.deliver({
      to: opts.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      category: 'security_alert',
      meta: { event: opts.event },
    });
  }

  /**
   * Sends a Game-Art Marketing Email with RFC 8058 1-Click List-Unsubscribe headers.
   * Callers MUST verify `account.consent.marketingEmails === true && !account.isChildSafeMode`.
   */
  async sendMarketingEmail<T extends MarketingTemplateId>(opts: {
    to: string;
    templateId: T;
    payload: MarketingTemplatePayloadMap[T];
  }): Promise<{ ok: boolean; deliveredVia: 'smtp' | 'memory'; error?: string }> {
    const rendered = renderMarketingEmail(opts.templateId, this.getRenderContext(), opts.payload);
    const unsubUrl = opts.payload.unsubscribeUrl;

    return this.deliver({
      to: opts.to,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      category: 'marketing',
      headers: {
        'List-Unsubscribe': `<${unsubUrl}>, <mailto:privacy@fortressbattle.com?subject=Unsubscribe>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        Precedence: 'bulk',
      },
      meta: {
        templateId: opts.templateId,
        unsubscribeUrl: unsubUrl,
      },
    });
  }
}
