// Fortress Battle — Game-Art Email Template Suite (Transactional + Marketing)
// Visual language matched 1:1 to `src/ui/royalTheme.css`:
//   Midnight Royal Navy (#060f22 -> #0e2042), Forged Metallic Gold (#ffe799 / #e7b546 / #6b3f08),
//   Recessed Sapphire Plaques (#071429), and Jeweled Emerald/Sapphire/Gold/Crimson CTAs.
// Table-based layout + inline styles + retina JPEG/PNG game art hosted at `${appBaseUrl}/email/`.

export type HeroScene = 'sunlit' | 'ember' | 'winter' | 'wizard';
export type CtaVariant = 'emerald' | 'sapphire' | 'gold' | 'crimson';

export type SecurityAlertEvent =
  | 'password_reset_completed'
  | 'account_deletion_requested'
  | 'sessions_revoked';

export type MarketingTemplateId =
  | 'expansion_launch'
  | 'season_battle_pass'
  | 'weekend_event'
  | 'winback_commander'
  | 'store_spotlight'
  | 'monthly_chronicle';

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

export interface EmailRenderContext {
  appBaseUrl: string;
  /** Optional override for static image URLs (defaults to `${appBaseUrl}/email`). */
  assetBaseUrl?: string;
}

export interface MarketingCommonInput {
  displayName?: string;
  unsubscribeUrl: string;
  managePreferencesUrl?: string;
  ctaUrl?: string;
}

export interface ExpansionLaunchInput extends MarketingCommonInput {
  expansionName?: string;
  tagline?: string;
  headline?: string;
  intro?: string;
  highlights?: Array<{
    icon: string;
    title: string;
    badge: string;
    description: string;
  }>;
  ctaLabel?: string;
}

export interface SeasonBattlePassInput extends MarketingCommonInput {
  seasonNumber?: number;
  seasonTitle?: string;
  endsText?: string;
  featuredRewards?: Array<{
    icon: string;
    name: string;
    rarity: 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
    tierLabel: string;
  }>;
  ctaLabel?: string;
}

export interface WeekendEventInput extends MarketingCommonInput {
  eventName?: string;
  scheduleLabel?: string;
  bonusGoldLabel?: string;
  bonusTrophyLabel?: string;
  summary?: string;
  objectives?: string[];
  ctaLabel?: string;
}

export interface WinbackCommanderInput extends MarketingCommonInput {
  daysAway?: number;
  headline?: string;
  returnGiftSummary?: string;
  whatsNew?: string[];
  ctaLabel?: string;
}

export interface StoreSpotlightInput extends MarketingCommonInput {
  dropTitle?: string;
  subtitle?: string;
  availabilityNote?: string;
  items?: Array<{
    icon: string;
    name: string;
    category: string;
    rarity: 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
    priceLabel: string;
  }>;
  ctaLabel?: string;
}

export interface MonthlyChronicleInput extends MarketingCommonInput {
  issueLabel?: string;
  scene?: HeroScene;
  headline?: string;
  intro?: string;
  sections?: Array<{
    title: string;
    body: string;
  }>;
  patchBullets?: string[];
  ctaLabel?: string;
}

export interface MarketingTemplatePayloadMap {
  expansion_launch: ExpansionLaunchInput;
  season_battle_pass: SeasonBattlePassInput;
  weekend_event: WeekendEventInput;
  winback_commander: WinbackCommanderInput;
  store_spotlight: StoreSpotlightInput;
  monthly_chronicle: MonthlyChronicleInput;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function assetUrl(ctx: EmailRenderContext, filename: string): string {
  const base = (ctx.assetBaseUrl ?? `${ctx.appBaseUrl.replace(/\/+$/, '')}/email`).replace(
    /\/+$/,
    '',
  );
  return `${base}/${filename}`;
}

const CTA_STYLES: Record<
  CtaVariant,
  { bg: string; borderTop: string; border: string; shadow: string; color: string }
> = {
  emerald: {
    bg: '#149a5a',
    borderTop: '#6ef2ae',
    border: '#3ad98b',
    shadow: '#084e2d',
    color: '#ffffff',
  },
  sapphire: {
    bg: '#1562d1',
    borderTop: '#8ce6ff',
    border: '#5ecbff',
    shadow: '#082d6b',
    color: '#ffffff',
  },
  gold: {
    bg: '#d99923',
    borderTop: '#fff3b8',
    border: '#f6cb64',
    shadow: '#6b4009',
    color: '#1b1102',
  },
  crimson: {
    bg: '#b92d34',
    borderTop: '#ff9b93',
    border: '#f2655d',
    shadow: '#5e1116',
    color: '#ffffff',
  },
};

const RARITY_STYLES: Record<'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC', { bg: string; color: string; border: string }> = {
  RARE: { bg: '#0d315c', color: '#7ce3ff', border: '#3897f0' },
  EPIC: { bg: '#301754', color: '#dcb4ff', border: '#a464f2' },
  LEGENDARY: { bg: '#472d08', color: '#ffe38f', border: '#f0b840' },
  MYTHIC: { bg: '#4f1224', color: '#ff9ec2', border: '#ff4f8b' },
};

function renderCtaButton(label: string, url: string, variant: CtaVariant): string {
  const s = CTA_STYLES[variant];
  return `
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:24px auto 12px;">
    <tr>
      <td align="center" bgcolor="${s.bg}" style="border-radius:12px;border:2px solid ${s.border};border-bottom:4px solid ${s.shadow};background-color:${s.bg};">
        <a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:13px 30px;font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;letter-spacing:0.6px;color:${s.color};text-decoration:none;border-radius:10px;">
          ${escapeHtml(label)}
        </a>
      </td>
    </tr>
  </table>`;
}

function renderHeraldBadge(text: string, tone: 'gold' | 'emerald' | 'crimson' | 'sapphire' = 'gold'): string {
  const map = {
    gold: { bg: '#382509', border: '#e7b546', color: '#ffe799' },
    emerald: { bg: '#0a3c29', border: '#4ee89d', color: '#8bffc4' },
    crimson: { bg: '#4b1214', border: '#ff7366', color: '#ffd5d0' },
    sapphire: { bg: '#0d2b57', border: '#66ccff', color: '#b8ecff' },
  }[tone];

  return `
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto 14px;">
    <tr>
      <td style="padding:5px 14px;border-radius:999px;background-color:${map.bg};border:1px solid ${map.border};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;color:${map.color};">
        ${escapeHtml(text)}
      </td>
    </tr>
  </table>`;
}

function renderRoyalShell(params: {
  ctx: EmailRenderContext;
  scene: HeroScene;
  preheader: string;
  badgeText: string;
  badgeTone?: 'gold' | 'emerald' | 'crimson' | 'sapphire';
  heading: string;
  subheading?: string;
  contentHtml: string;
  isMarketing: boolean;
  unsubscribeUrl?: string;
  managePreferencesUrl?: string;
  footerNote?: string;
}): string {
  const { ctx } = params;
  const heroSrc = assetUrl(ctx, `hero-${params.scene}.jpg`);
  const playUrl = ctx.appBaseUrl;
  const manageUrl = params.managePreferencesUrl ?? `${ctx.appBaseUrl}/`;
  const preheaderPadding = '&zwnj;&nbsp;'.repeat(40);

  const footerMarketingBlock = params.isMarketing
    ? `
      <tr>
        <td align="center" style="padding:0 28px 10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:1.5;color:#8ea9c9;">
          You received this Royal Dispatch because you opted in to Fortress Battle news &amp; seasonal events.
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:0 28px 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:1.5;">
          ${
            params.unsubscribeUrl
              ? `<a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#ffe38f;text-decoration:underline;font-weight:600;">1-Click Unsubscribe</a> &nbsp;&bull;&nbsp; `
              : ''
          }
          <a href="${escapeHtml(manageUrl)}" style="color:#8de2ff;text-decoration:underline;">Manage Email Preferences</a>
        </td>
      </tr>`
    : params.footerNote
      ? `
      <tr>
        <td align="center" style="padding:0 28px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;line-height:1.5;color:#8ea9c9;">
          ${escapeHtml(params.footerNote)}
        </td>
      </tr>`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${escapeHtml(params.heading)} — Fortress Battle</title>
</head>
<body style="margin:0;padding:0;background-color:#060f22;color:#f7faff;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#060f22;">
    ${escapeHtml(params.preheader)}${preheaderPadding}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#060f22" style="background-color:#060f22;padding:24px 12px;">
    <tr>
      <td align="center">
        <!-- Outer Royal Gold-Framed Card (600px) -->
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#0e2042;border:2px solid #e7b546;border-bottom:5px solid #6b3f08;border-radius:16px;overflow:hidden;">
          <!-- Composite Game Art Hero Header -->
          <tr>
            <td align="center" style="padding:0;line-height:0;font-size:0;background-color:#09152e;">
              <a href="${escapeHtml(playUrl)}" target="_blank" style="text-decoration:none;border:0;display:block;">
                <img src="${escapeHtml(heroSrc)}" width="600" alt="Fortress Battle — Royal Medieval Artillery Strategy" style="display:block;width:100%;max-width:600px;height:auto;border:0;" />
              </a>
            </td>
          </tr>

          <!-- Title & Herald Badge -->
          <tr>
            <td align="center" style="padding:26px 28px 8px;background-color:#0e2042;">
              ${renderHeraldBadge(params.badgeText, params.badgeTone ?? 'gold')}
              <h1 style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.25;font-weight:bold;color:#ffe799;letter-spacing:0.4px;">
                ${escapeHtml(params.heading)}
              </h1>
              ${
                params.subheading
                  ? `<p style="margin:8px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.5;color:#bed4ee;">
                       ${escapeHtml(params.subheading)}
                     </p>`
                  : ''
              }
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:14px 28px 24px;background-color:#0e2042;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.65;color:#dbe9f8;">
              ${params.contentHtml}
            </td>
          </tr>

          <!-- Forged Gold Divider -->
          <tr>
            <td style="padding:0 28px;background-color:#0b1a36;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="height:2px;background-color:#c47e14;font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Royal Footer -->
          <tr>
            <td style="padding:18px 0 22px;background-color:#0b1a36;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                ${footerMarketingBlock}
                <tr>
                  <td align="center" style="padding:0 28px 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:12px;color:#bed4ee;">
                    <a href="${escapeHtml(playUrl)}" style="color:#ffe38f;text-decoration:none;font-weight:600;">Play Fortress Battle</a>
                    &nbsp;&bull;&nbsp;
                    <a href="${escapeHtml(playUrl)}/tos" style="color:#8de2ff;text-decoration:none;">Terms</a>
                    &nbsp;&bull;&nbsp;
                    <a href="${escapeHtml(playUrl)}/privacy" style="color:#8de2ff;text-decoration:none;">Privacy</a>
                    &nbsp;&bull;&nbsp;
                    <a href="${escapeHtml(playUrl)}/refund-policy" style="color:#8de2ff;text-decoration:none;">Refunds</a>
                    &nbsp;&bull;&nbsp;
                    <a href="mailto:support@fortressbattle.com" style="color:#8de2ff;text-decoration:none;">Support</a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;color:#6e8bb0;">
                    &copy; ${new Date().getUTCFullYear()} Fortress Battle &bull; fortressbattle.com
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// =============================================================================
// 1. TRANSACTIONAL TEMPLATES (Game-Art Styled)
// =============================================================================

export function renderVerificationEmail(
  ctx: EmailRenderContext,
  opts: { displayName: string; verifyUrl: string; expiresHours: number },
): RenderedEmail {
  const subject = 'Verify your Fortress Battle Royal Account';
  const preheader = `Confirm your email within ${opts.expiresHours}h to lock in your Gold, Gems & Ranked stats.`;

  const contentHtml = `
    <p style="margin:0 0 14px;font-size:15px;color:#f7faff;">
      Greetings <strong style="color:#ffe799;">${escapeHtml(opts.displayName)}</strong>,
    </p>
    <p style="margin:0 0 18px;color:#dbe9f8;">
      Your citadel awaits! Verify your email address to lock in cloud sync for your commanders, cosmetics, and ranked stats — and enable one-click password recovery whenever you need it.
    </p>

    <!-- Starter Vault Plaque with Royal Treasure Chest Art -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background-color:#071429;border:1px solid #c99838;border-radius:12px;">
      <tr>
        <td width="92" valign="middle" style="padding:14px 8px 14px 16px;">
          <img src="${escapeHtml(assetUrl(ctx, 'chest-gold.png'))}" width="76" height="76" alt="Royal Treasury Chest" style="display:block;width:76px;height:76px;border-radius:10px;border:0;" />
        </td>
        <td valign="middle" style="padding:14px 16px 14px 8px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;color:#ffe799;margin:0 0 4px;">
            Royal Vault Sync Protected
          </div>
          <div style="font-size:13px;line-height:1.5;color:#bed4ee;">
            Your starter <strong style="color:#ffe38f;">1,400 Gold</strong>, <strong style="color:#72e6ff;">350 Gems</strong>, loadouts, and Battle Pass progress stay bound to your verified Royal Account across every device.
          </div>
        </td>
      </tr>
    </table>

    ${renderCtaButton('Verify Email Address', opts.verifyUrl, 'emerald')}

    <p style="margin:14px 0 0;text-align:center;font-size:12px;color:#8ea9c9;">
      This single-use verification seal expires in <strong style="color:#dbe9f8;">${opts.expiresHours} hours</strong>.
    </p>
    <p style="margin:12px 0 0;padding:10px 12px;background-color:#071429;border-radius:8px;font-size:11px;line-height:1.5;color:#8ea9c9;word-break:break-all;">
      Button not working? Copy this link:<br />
      <a href="${escapeHtml(opts.verifyUrl)}" style="color:#72e6ff;">${escapeHtml(opts.verifyUrl)}</a>
    </p>`;

  const text = [
    `Greetings ${opts.displayName},`,
    '',
    'Confirm your email address to lock in cloud sync for your Fortress Battle Royal Account (Gold, Gems, cosmetics, and ranked stats):',
    opts.verifyUrl,
    '',
    `This verification link expires in ${opts.expiresHours} hours and can only be used once.`,
    'If you did not register this account, you can safely ignore this email.',
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'sunlit',
    preheader,
    badgeText: 'Royal Account Seal',
    badgeTone: 'emerald',
    heading: 'Claim Your Royal Account',
    subheading: 'One click to verify your email and protect your citadel.',
    contentHtml,
    isMarketing: false,
    footerNote: 'If you did not register this Fortress Battle account, you can safely ignore this message.',
  });

  return { subject, preheader, html, text };
}

export function renderWelcomeEmail(
  ctx: EmailRenderContext,
  opts: { displayName: string; playUrl?: string },
): RenderedEmail {
  const playUrl = opts.playUrl ?? ctx.appBaseUrl;
  const subject = `Welcome to the Realm, ${opts.displayName}!`;
  const preheader = 'Your Royal Account is verified — rally 14 Medieval Heroes and 17 siege weapons.';

  const pillars = [
    {
      icon: 'icon-cannons.png',
      title: '17 Siege Weapons',
      desc: 'Mortars, Bunker Busters, Longbows, Cluster Bombs & more.',
    },
    {
      icon: 'icon-crown.png',
      title: '14 Medieval Heroes',
      desc: 'Unlock Sovereign Queen, Frost Knight, Valkyrie Captain & pets.',
    },
    {
      icon: 'icon-trophy.png',
      title: 'PvP & Boss Raids',
      desc: 'Climb Ranked ladders or crush colossal Siege Bosses.',
    },
  ];

  const pillarsHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:18px 0;">
      <tr>
        ${pillars
          .map(
            (p) => `
          <td width="33.33%" valign="top" style="padding:4px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#071429;border:1px solid #355a92;border-radius:10px;">
              <tr>
                <td align="center" style="padding:14px 10px 8px;">
                  <img src="${escapeHtml(assetUrl(ctx, p.icon))}" width="44" height="44" alt="${escapeHtml(p.title)}" style="display:block;width:44px;height:44px;border:0;" />
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0 10px 4px;font-family:Georgia,'Times New Roman',serif;font-size:13px;font-weight:bold;color:#ffe799;">
                  ${escapeHtml(p.title)}
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0 10px 14px;font-size:11px;line-height:1.45;color:#bed4ee;">
                  ${escapeHtml(p.desc)}
                </td>
              </tr>
            </table>
          </td>`,
          )
          .join('')}
      </tr>
    </table>`;

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Hail, Commander <strong style="color:#ffe799;">${escapeHtml(opts.displayName)}</strong>!
    </p>
    <p style="margin:0 0 6px;color:#dbe9f8;">
      Your email is now verified and your Royal Account is battle-ready. Design towering fortresses, dial in your artillery arc against shifting winds, and claim victory across every arena.
    </p>
    ${pillarsHtml}
    ${renderCtaButton('Enter the Battlefield', playUrl, 'gold')}`;

  const text = [
    `Hail, Commander ${opts.displayName}!`,
    '',
    'Your email is verified and your Fortress Battle Royal Account is battle-ready:',
    '- 17 Medieval & Siege Weapons',
    '- 14 Heroes, Companions & Cosmetic Loadouts',
    '- Ranked PvP Arenas & Boss Raids',
    '',
    `Play now: ${playUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'sunlit',
    preheader,
    badgeText: 'Account Verified',
    badgeTone: 'emerald',
    heading: 'Welcome to Fortress Battle',
    subheading: 'Your banners are raised — command your first siege.',
    contentHtml,
    isMarketing: false,
    footerNote: 'You received this one-time welcome scroll because you verified your Fortress Battle email.',
  });

  return { subject, preheader, html, text };
}

export function renderPasswordResetEmail(
  ctx: EmailRenderContext,
  opts: { displayName: string; resetUrl: string; expiresMinutes: number },
): RenderedEmail {
  const subject = 'Reset your Fortress Battle password';
  const preheader = `Use this single-use arcane key within ${opts.expiresMinutes} minutes to set a new password.`;

  const contentHtml = `
    <p style="margin:0 0 14px;font-size:15px;color:#f7faff;">
      Greetings <strong style="color:#ffe799;">${escapeHtml(opts.displayName)}</strong>,
    </p>
    <p style="margin:0 0 18px;color:#dbe9f8;">
      We received a request to reset the password for your Fortress Battle Royal Account. Click the button below to forge a new password.
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background-color:#071429;border:1px solid #4d86d6;border-radius:12px;">
      <tr>
        <td width="64" valign="middle" style="padding:14px 8px 14px 16px;">
          <img src="${escapeHtml(assetUrl(ctx, 'icon-shield.png'))}" width="44" height="44" alt="Security Shield" style="display:block;width:44px;height:44px;border:0;" />
        </td>
        <td valign="middle" style="padding:14px 16px 14px 6px;font-size:13px;line-height:1.5;color:#bed4ee;">
          This link expires in <strong style="color:#72e6ff;">${opts.expiresMinutes} minutes</strong> and works only once. Completing a reset automatically signs out every active session for your safety.
        </td>
      </tr>
    </table>

    ${renderCtaButton('Reset My Password', opts.resetUrl, 'sapphire')}

    <p style="margin:14px 0 0;padding:10px 12px;background-color:#071429;border-radius:8px;font-size:11px;line-height:1.5;color:#8ea9c9;word-break:break-all;">
      Or paste this link into your browser:<br />
      <a href="${escapeHtml(opts.resetUrl)}" style="color:#72e6ff;">${escapeHtml(opts.resetUrl)}</a>
    </p>`;

  const text = [
    `Greetings ${opts.displayName},`,
    '',
    'We received a request to reset your Fortress Battle account password.',
    'Open the link below to choose a new password:',
    opts.resetUrl,
    '',
    `This reset link expires in ${opts.expiresMinutes} minutes and can only be used once.`,
    'Completing a password reset will automatically sign out all active sessions.',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'wizard',
    preheader,
    badgeText: 'Password Recovery',
    badgeTone: 'sapphire',
    heading: 'Forge a New Password',
    subheading: 'Single-use recovery seal for your Fortress Battle citadel.',
    contentHtml,
    isMarketing: false,
    footerNote: 'If you did not request this password reset, no changes have been made to your account.',
  });

  return { subject, preheader, html, text };
}

export function renderSecurityAlertEmail(
  ctx: EmailRenderContext,
  opts: { displayName: string; event: SecurityAlertEvent; details?: string },
): RenderedEmail {
  const copy: Record<
    SecurityAlertEvent,
    { subject: string; heading: string; summary: string; badge: string }
  > = {
    password_reset_completed: {
      subject: 'Security alert: Your Fortress Battle password was changed',
      heading: 'Your Password Was Changed',
      badge: 'Security Alert',
      summary:
        'Your Fortress Battle password was just updated via password recovery and all previous device sessions were automatically signed out.',
    },
    account_deletion_requested: {
      subject: 'Security alert: Fortress Battle account deletion requested',
      heading: 'Account Deletion Scheduled',
      badge: 'Privacy & Security',
      summary:
        'A request to delete your Fortress Battle account and personal data was just confirmed from your authenticated session.',
    },
    sessions_revoked: {
      subject: 'Security alert: Other Fortress Battle sessions signed out',
      heading: 'Other Device Sessions Revoked',
      badge: 'Session Security',
      summary:
        'All other active device sessions connected to your Fortress Battle Royal Account were just signed out.',
    },
  };

  const info = copy[opts.event];
  const preheader = info.summary;

  const contentHtml = `
    <p style="margin:0 0 14px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(opts.displayName)}</strong>,
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;background-color:#3a1015;border:1px solid #ff7366;border-radius:12px;">
      <tr>
        <td width="64" valign="top" style="padding:16px 8px 16px 16px;">
          <img src="${escapeHtml(assetUrl(ctx, 'icon-shield.png'))}" width="44" height="44" alt="Security Alert" style="display:block;width:44px;height:44px;border:0;" />
        </td>
        <td valign="top" style="padding:16px 16px 16px 6px;">
          <p style="margin:0;font-size:14px;line-height:1.6;color:#ffe5e2;">
            ${escapeHtml(info.summary)}
          </p>
          ${
            opts.details
              ? `<p style="margin:10px 0 0;font-size:13px;font-weight:600;color:#ffe799;">
                   ${escapeHtml(opts.details)}
                 </p>`
              : ''
          }
        </td>
      </tr>
    </table>

    <p style="margin:0 0 6px;font-size:13px;color:#bed4ee;">
      If this was you, no action is needed. If you did <strong>not</strong> authorize this change, reset your password immediately or contact our security watch at <a href="mailto:security@fortressbattle.com" style="color:#ffe38f;">security@fortressbattle.com</a>.
    </p>
    ${renderCtaButton('Review Account Security', ctx.appBaseUrl, 'crimson')}`;

  const detailLine = opts.details ? `\nDetails: ${opts.details}` : '';
  const text = [
    `Greetings ${opts.displayName},`,
    '',
    info.summary + detailLine,
    '',
    'If you did not authorize this action, contact security@fortressbattle.com immediately.',
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'ember',
    preheader,
    badgeText: info.badge,
    badgeTone: 'crimson',
    heading: info.heading,
    subheading: 'Automated security dispatch from the Citadel Watch.',
    contentHtml,
    isMarketing: false,
    footerNote: 'Mandatory account security notice — sent regardless of marketing email preferences.',
  });

  return { subject: info.subject, preheader, html, text };
}

// =============================================================================
// 2. MARKETING CAMPAIGN TEMPLATES (Game-Art + GDPR/CAN-SPAM 1-Click Unsubscribe)
// =============================================================================

export function renderMarketingEmail<T extends MarketingTemplateId>(
  templateId: T,
  ctx: EmailRenderContext,
  input: MarketingTemplatePayloadMap[T],
): RenderedEmail {
  switch (templateId) {
    case 'expansion_launch':
      return renderExpansionLaunchEmail(ctx, input as ExpansionLaunchInput);
    case 'season_battle_pass':
      return renderSeasonBattlePassEmail(ctx, input as SeasonBattlePassInput);
    case 'weekend_event':
      return renderWeekendEventEmail(ctx, input as WeekendEventInput);
    case 'winback_commander':
      return renderWinbackCommanderEmail(ctx, input as WinbackCommanderInput);
    case 'store_spotlight':
      return renderStoreSpotlightEmail(ctx, input as StoreSpotlightInput);
    case 'monthly_chronicle':
      return renderMonthlyChronicleEmail(ctx, input as MonthlyChronicleInput);
    default: {
      const _exhaustive: never = templateId;
      throw new Error(`Unsupported marketing email template: ${String(_exhaustive)}`);
    }
  }
}

export function renderExpansionLaunchEmail(
  ctx: EmailRenderContext,
  input: ExpansionLaunchInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const expansionName = input.expansionName ?? 'Medieval Expansion 2.0';
  const headline = input.headline ?? `${expansionName} Has Arrived!`;
  const tagline =
    input.tagline ?? '17 Old-Age Siege Weapons, 14 Medieval Heroes & 8 Cosmetic Categories';
  const intro =
    input.intro ??
    'The war horns have sounded across the realm. Draft devastating new medieval artillery, rally legendary heroes to your battlements, and customize your citadel like never before.';
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Play the Expansion Now';

  const highlights = input.highlights ?? [
    {
      icon: 'icon-cannons.png',
      title: '17 Old-Age Weapons',
      badge: 'ARSENAL',
      description: 'Master Longbows, Flintlock Muskets, Oil Canisters, Gravity Mortars & Scatter Cannons.',
    },
    {
      icon: 'avatar-knight.png',
      title: '14 Medieval Heroes',
      badge: 'ROSTER',
      description: 'Command Sovereign Queen, Frost Knight, Shieldmaiden, Siege Engineer & more.',
    },
    {
      icon: 'icon-dragon.png',
      title: 'Pets & 8 Cosmetic Tiers',
      badge: 'CUSTOMIZE',
      description: 'Equip Baby Dragons, Arcane Owls, gilded weapon finishes, banners & explosions.',
    },
  ];

  const subject = `${expansionName} is LIVE in Fortress Battle!`;
  const preheader = `${tagline} — Jump into battle now, ${name}.`;

  const cardsHtml = highlights
    .map(
      (item) => `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 12px;background-color:#071429;border:1px solid #c99838;border-radius:12px;">
        <tr>
          <td width="76" valign="middle" style="padding:14px 8px 14px 16px;">
            <img src="${escapeHtml(assetUrl(ctx, item.icon))}" width="54" height="54" alt="${escapeHtml(item.title)}" style="display:block;width:54px;height:54px;border:0;" />
          </td>
          <td valign="middle" style="padding:14px 16px 14px 6px;">
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:#382509;border:1px solid #e7b546;font-size:10px;font-weight:700;letter-spacing:1px;color:#ffe799;margin-bottom:5px;">
              ${escapeHtml(item.badge)}
            </span>
            <div style="font-family:Georgia,'Times New Roman',serif;font-size:16px;font-weight:bold;color:#ffe799;margin:0 0 4px;">
              ${escapeHtml(item.title)}
            </div>
            <div style="font-size:13px;line-height:1.5;color:#bed4ee;">
              ${escapeHtml(item.description)}
            </div>
          </td>
        </tr>
      </table>`,
    )
    .join('');

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 18px;color:#dbe9f8;">
      ${escapeHtml(intro)}
    </p>
    ${cardsHtml}
    ${renderCtaButton(ctaLabel, ctaUrl, 'gold')}`;

  const text = [
    `${headline}`,
    `${tagline}`,
    '',
    `Commander ${name},`,
    intro,
    '',
    ...highlights.map((h) => `* [${h.badge}] ${h.title}: ${h.description}`),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'ember',
    preheader,
    badgeText: 'New Expansion Live',
    badgeTone: 'gold',
    heading: headline,
    subheading: tagline,
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export function renderSeasonBattlePassEmail(
  ctx: EmailRenderContext,
  input: SeasonBattlePassInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const seasonNum = input.seasonNumber ?? 2;
  const seasonTitle = input.seasonTitle ?? 'Frostbound Crown';
  const endsText = input.endsText ?? 'Limited seasonal track — earn tiers through every PvP & Boss Raid match.';
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Claim Battle Pass Tiers';

  const rewards = input.featuredRewards ?? [
    { icon: 'avatar-knight.png', name: 'Frost Knight', rarity: 'LEGENDARY', tierLabel: 'Tier 15' },
    { icon: 'icon-weapon-frost.png', name: 'Glacial Cannon', rarity: 'EPIC', tierLabel: 'Tier 30' },
    { icon: 'icon-dragon.png', name: 'Baby Dragon', rarity: 'MYTHIC', tierLabel: 'Tier 50' },
  ];

  const subject = `Season ${seasonNum}: ${seasonTitle} Battle Pass is Live!`;
  const preheader = `Unlock Mythic companions, glacial weapon skins, Gold & Gems in Season ${seasonNum}.`;

  const rewardsHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:14px 0 18px;">
      <tr>
        ${rewards
          .map((r) => {
            const rs = RARITY_STYLES[r.rarity];
            return `
            <td width="33.33%" valign="top" style="padding:4px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#071429;border:1px solid ${rs.border};border-radius:11px;">
                <tr>
                  <td align="center" style="padding:12px 8px 6px;">
                    <img src="${escapeHtml(assetUrl(ctx, r.icon))}" width="52" height="52" alt="${escapeHtml(r.name)}" style="display:block;width:52px;height:52px;border:0;" />
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:2px 8px;">
                    <span style="display:inline-block;padding:2px 7px;border-radius:999px;background-color:${rs.bg};border:1px solid ${rs.border};font-size:9px;font-weight:700;letter-spacing:0.8px;color:${rs.color};">
                      ${r.rarity}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:5px 8px 2px;font-family:Georgia,'Times New Roman',serif;font-size:12px;font-weight:bold;color:#ffe799;">
                    ${escapeHtml(r.name)}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 8px 12px;font-size:11px;color:#8de2ff;">
                    ${escapeHtml(r.tierLabel)}
                  </td>
                </tr>
              </table>
            </td>`;
          })
          .join('')}
      </tr>
    </table>`;

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 16px;color:#dbe9f8;">
      A fresh seasonal ladder has arrived across the snow-capped battlements! Complete daily quests, fire precision artillery volleys, and climb the Season ${seasonNum} Battle Pass.
    </p>

    <!-- Gem Chest + Battle Pass Crest Callout -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 14px;background-color:#071429;border:1px solid #4fa8ff;border-radius:12px;">
      <tr>
        <td width="92" valign="middle" style="padding:12px 8px 12px 16px;">
          <img src="${escapeHtml(assetUrl(ctx, 'chest-gems.png'))}" width="74" height="74" alt="Royal Gem Chest" style="display:block;width:74px;height:74px;border-radius:10px;border:0;" />
        </td>
        <td valign="middle" style="padding:12px 16px 12px 8px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;color:#72e6ff;margin:0 0 4px;">
            Free &amp; Royal Reward Tracks
          </div>
          <div style="font-size:13px;line-height:1.5;color:#bed4ee;">
            ${escapeHtml(endsText)}
          </div>
        </td>
      </tr>
    </table>

    ${rewardsHtml}
    ${renderCtaButton(ctaLabel, ctaUrl, 'gold')}`;

  const text = [
    `Season ${seasonNum}: ${seasonTitle} Battle Pass is Live!`,
    '',
    `Commander ${name},`,
    endsText,
    '',
    'Featured Rewards:',
    ...rewards.map((r) => `* ${r.tierLabel} [${r.rarity}]: ${r.name}`),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'winter',
    preheader,
    badgeText: `Season ${seasonNum} Battle Pass`,
    badgeTone: 'sapphire',
    heading: `${seasonTitle} Awaits`,
    subheading: `Climb 50 tiers of medieval heroes, weapon skins, Gold & Gems.`,
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export function renderWeekendEventEmail(
  ctx: EmailRenderContext,
  input: WeekendEventInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const eventName = input.eventName ?? 'Arcane Siege Weekend';
  const scheduleLabel = input.scheduleLabel ?? 'Friday 18:00 UTC — Sunday 23:59 UTC';
  const bonusGoldLabel = input.bonusGoldLabel ?? '2x Gold Per Victory';
  const bonusTrophyLabel = input.bonusTrophyLabel ?? '+50% Ranked Trophies';
  const summary =
    input.summary ??
    'Rally your best fortress blueprints and take on rivals or the Citadel Boss under arcane moonlight for boosted spoils all weekend long.';
  const objectives = input.objectives ?? [
    'Win 3 PvP skirmishes to unlock a Bonus Treasury Pouch',
    'Defeat the Siege Boss once for an exclusive Arcane Emote',
    'Land 5 direct artillery hits for extra Battle Pass XP',
  ];
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Join the Siege Event';

  const subject = `This Weekend: ${eventName} (${bonusGoldLabel})`;
  const preheader = `${scheduleLabel} — ${bonusGoldLabel} & ${bonusTrophyLabel} in Fortress Battle.`;

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 16px;color:#dbe9f8;">
      ${escapeHtml(summary)}
    </p>

    <!-- Event Boost Pills -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
      <tr>
        <td width="50%" style="padding:0 6px 0 0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#071429;border:1px solid #e7b546;border-radius:11px;">
            <tr>
              <td width="46" valign="middle" style="padding:12px 4px 12px 12px;">
                <img src="${escapeHtml(assetUrl(ctx, 'icon-gold.png'))}" width="32" height="32" alt="Gold Bonus" style="display:block;width:32px;height:32px;border:0;" />
              </td>
              <td valign="middle" style="padding:12px 12px 12px 4px;font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:bold;color:#ffe799;">
                ${escapeHtml(bonusGoldLabel)}
              </td>
            </tr>
          </table>
        </td>
        <td width="50%" style="padding:0 0 0 6px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#071429;border:1px solid #5ecbff;border-radius:11px;">
            <tr>
              <td width="46" valign="middle" style="padding:12px 4px 12px 12px;">
                <img src="${escapeHtml(assetUrl(ctx, 'icon-trophy.png'))}" width="32" height="32" alt="Trophy Bonus" style="display:block;width:32px;height:32px;border:0;" />
              </td>
              <td valign="middle" style="padding:12px 12px 12px 4px;font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:bold;color:#72e6ff;">
                ${escapeHtml(bonusTrophyLabel)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Event Objectives Plaque -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 10px;background-color:#071429;border:1px solid #355a92;border-radius:12px;">
      <tr>
        <td style="padding:14px 18px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:bold;color:#ffe799;margin:0 0 8px;">
            Event War Orders &bull; ${escapeHtml(scheduleLabel)}
          </div>
          ${objectives
            .map(
              (obj) => `<div style="padding:4px 0;font-size:13px;color:#dbe9f8;">&#9876; &nbsp;${escapeHtml(obj)}</div>`,
            )
            .join('')}
        </td>
      </tr>
    </table>

    ${renderCtaButton(ctaLabel, ctaUrl, 'sapphire')}`;

  const text = [
    `${eventName} (${scheduleLabel})`,
    `${bonusGoldLabel} | ${bonusTrophyLabel}`,
    '',
    `Commander ${name},`,
    summary,
    '',
    'Event War Orders:',
    ...objectives.map((o) => `* ${o}`),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'wizard',
    preheader,
    badgeText: 'Limited-Time Event',
    badgeTone: 'sapphire',
    heading: eventName,
    subheading: scheduleLabel,
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export function renderWinbackCommanderEmail(
  ctx: EmailRenderContext,
  input: WinbackCommanderInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const headline = input.headline ?? `Your Fortress Awaits, ${name}`;
  const returnGiftSummary =
    input.returnGiftSummary ??
    'Log back in to collect your daily quest rewards, test the new Medieval 2.0 arsenal, and reclaim your spot on the Ranked leaderboard.';
  const whatsNew = input.whatsNew ?? [
    '17 new old-age artillery weapons with crisp trajectory previews',
    '14 medieval heroes, companions, and animated courtyard arenas',
    'Faster matchmaking, fairer ranked MMR & Boss Raid co-op challenges',
  ];
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Return to Your Citadel';

  const subject = `Your fortress needs you, ${name}!`;
  const preheader = 'New weapons, heroes & ranked arenas are waiting at your battlements.';

  const contentHtml = `
    <p style="margin:0 0 14px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 16px;color:#dbe9f8;">
      ${
        input.daysAway
          ? `It's been ${input.daysAway} days since your last volley — and the realm has grown bolder while your cannons rested.`
          : 'Your banners are still flying over the valley, and fresh challengers have marched up to the bridge.'
      }
    </p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;background-color:#071429;border:1px solid #e7b546;border-radius:12px;">
      <tr>
        <td width="96" valign="middle" style="padding:14px 8px 14px 16px;">
          <img src="${escapeHtml(assetUrl(ctx, 'chest-gold.png'))}" width="80" height="80" alt="Royal Treasury Chest" style="display:block;width:80px;height:80px;border-radius:10px;border:0;" />
        </td>
        <td valign="middle" style="padding:14px 16px 14px 8px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;color:#ffe799;margin:0 0 4px;">
            Ready at Your Gates
          </div>
          <div style="font-size:13px;line-height:1.5;color:#bed4ee;">
            ${escapeHtml(returnGiftSummary)}
          </div>
        </td>
      </tr>
    </table>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 8px;background-color:#071429;border:1px solid #355a92;border-radius:12px;">
      <tr>
        <td style="padding:14px 18px;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:bold;color:#5cf2a4;margin:0 0 8px;">
            What&apos;s New Since Your Last Battle
          </div>
          ${whatsNew
            .map(
              (line) => `<div style="padding:4px 0;font-size:13px;color:#dbe9f8;">&#10022; &nbsp;${escapeHtml(line)}</div>`,
            )
            .join('')}
        </td>
      </tr>
    </table>

    ${renderCtaButton(ctaLabel, ctaUrl, 'emerald')}`;

  const text = [
    headline,
    '',
    returnGiftSummary,
    '',
    "What's New:",
    ...whatsNew.map((w) => `* ${w}`),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'sunlit',
    preheader,
    badgeText: 'Call to Arms',
    badgeTone: 'emerald',
    heading: headline,
    subheading: 'Your cannons are polished and your citadel stands ready.',
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export function renderStoreSpotlightEmail(
  ctx: EmailRenderContext,
  input: StoreSpotlightInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const dropTitle = input.dropTitle ?? 'Royal Treasury Vault Rotation';
  const subtitle =
    input.subtitle ?? 'Hand-forged gilded skins, mythic companions & exclusive fortress banners.';
  const availabilityNote =
    input.availabilityNote ?? 'All items in the Royal Armory are 100% cosmetic — never pay-to-win.';
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Browse the Royal Armory';

  const items = input.items ?? [
    {
      icon: 'avatar-king.png',
      name: 'Royal Sovereign',
      category: 'Hero Skin',
      rarity: 'MYTHIC',
      priceLabel: '320 Gems',
    },
    {
      icon: 'icon-weapon-royal.png',
      name: 'Gilded Royal Mortar',
      category: 'Weapon Finish',
      rarity: 'LEGENDARY',
      priceLabel: '1,200 Gold',
    },
    {
      icon: 'icon-dragon.png',
      name: 'Ember Baby Dragon',
      category: 'Battle Companion',
      rarity: 'EPIC',
      priceLabel: '240 Gems',
    },
  ];

  const subject = `Royal Treasury Drop: ${dropTitle}`;
  const preheader = `${subtitle} Featured cosmetics now rotating in Fortress Battle.`;

  const itemsHtml = items
    .map((item) => {
      const rs = RARITY_STYLES[item.rarity];
      return `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 10px;background-color:#071429;border:1px solid ${rs.border};border-radius:12px;">
        <tr>
          <td width="72" valign="middle" style="padding:12px 8px 12px 14px;">
            <img src="${escapeHtml(assetUrl(ctx, item.icon))}" width="50" height="50" alt="${escapeHtml(item.name)}" style="display:block;width:50px;height:50px;border:0;" />
          </td>
          <td valign="middle" style="padding:12px 10px 12px 4px;">
            <span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:${rs.bg};border:1px solid ${rs.border};font-size:9px;font-weight:700;letter-spacing:0.9px;color:${rs.color};margin-bottom:4px;">
              ${item.rarity} &bull; ${escapeHtml(item.category)}
            </span>
            <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;color:#ffe799;">
              ${escapeHtml(item.name)}
            </div>
          </td>
          <td width="110" align="right" valign="middle" style="padding:12px 14px 12px 4px;">
            <span style="display:inline-block;padding:6px 10px;border-radius:8px;background-color:#132a52;border:1px solid #e7b546;font-size:12px;font-weight:700;color:#ffe799;white-space:nowrap;">
              ${escapeHtml(item.priceLabel)}
            </span>
          </td>
        </tr>
      </table>`;
    })
    .join('');

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Commander <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 16px;color:#dbe9f8;">
      The Royal Armory vaults have rotated! Stand out on the battlements with freshly forged hero attire, gilded artillery skins, and loyal companions.
    </p>

    <!-- Twin Chests Visual Banner -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">
      <tr>
        <td width="50%" align="center" style="padding:10px;background-color:#071429;border:1px solid #c99838;border-radius:12px 0 0 12px;">
          <img src="${escapeHtml(assetUrl(ctx, 'chest-gold.png'))}" width="84" height="84" alt="Gold Chest" style="display:block;margin:0 auto 6px;border:0;" />
          <div style="font-size:12px;font-weight:700;color:#ffe38f;">Earnable with Gold</div>
        </td>
        <td width="50%" align="center" style="padding:10px;background-color:#071429;border:1px solid #4fa8ff;border-left:0;border-radius:0 12px 12px 0;">
          <img src="${escapeHtml(assetUrl(ctx, 'chest-gems.png'))}" width="84" height="84" alt="Gem Chest" style="display:block;margin:0 auto 6px;border:0;" />
          <div style="font-size:12px;font-weight:700;color:#72e6ff;">Royal Gem Exclusives</div>
        </td>
      </tr>
    </table>

    ${itemsHtml}

    <p style="margin:10px 0 0;text-align:center;font-size:12px;color:#8ea9c9;">
      ${escapeHtml(availabilityNote)}
    </p>

    ${renderCtaButton(ctaLabel, ctaUrl, 'gold')}`;

  const text = [
    `Royal Treasury Drop: ${dropTitle}`,
    subtitle,
    '',
    `Commander ${name},`,
    ...items.map((i) => `* [${i.rarity} ${i.category}] ${i.name} — ${i.priceLabel}`),
    '',
    availabilityNote,
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: 'ember',
    preheader,
    badgeText: 'Royal Treasury Vault',
    badgeTone: 'gold',
    heading: dropTitle,
    subheading: subtitle,
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export function renderMonthlyChronicleEmail(
  ctx: EmailRenderContext,
  input: MonthlyChronicleInput,
): RenderedEmail {
  const name = input.displayName || 'Commander';
  const issueLabel = input.issueLabel ?? 'Royal Chronicle • Monthly Dispatch';
  const headline = input.headline ?? 'Inside the Citadel: Dev Notes & Meta Balance';
  const intro =
    input.intro ??
    'Here is everything our engineering and balance team shipped this month — plus a sneak peek at what is forging next in Fortress Battle.';
  const sections = input.sections ?? [
    {
      title: 'Ballistics & Fair-Play Tuning',
      body: 'Server-authoritative trajectory verification and anti-cheat telemetry keep every ranked climb clean, fair, and skill-driven.',
    },
    {
      title: 'Community Spotlight',
      body: 'Commanders fired over hundreds of thousands of siege volleys across Floating Islands and Multi-Tier Fortress this month.',
    },
  ];
  const patchBullets = input.patchBullets ?? [
    'Expanded Medieval Armory with 17 distinct old-age weapons',
    'Upgraded audio mastering across Royal Courtyard and combat SFX',
    'Launched self-hosted Royal Account verification & security alerts',
  ];
  const ctaUrl = input.ctaUrl ?? ctx.appBaseUrl;
  const ctaLabel = input.ctaLabel ?? 'Read & Play Now';

  const subject = `${issueLabel}: ${headline}`;
  const preheader = intro.slice(0, 110);

  const sectionsHtml = sections
    .map(
      (sec) => `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 12px;background-color:#071429;border:1px solid #355a92;border-radius:12px;">
        <tr>
          <td style="padding:14px 18px;">
            <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;font-weight:bold;color:#ffe799;margin:0 0 6px;">
              ${escapeHtml(sec.title)}
            </div>
            <div style="font-size:13px;line-height:1.6;color:#bed4ee;">
              ${escapeHtml(sec.body)}
            </div>
          </td>
        </tr>
      </table>`,
    )
    .join('');

  const patchHtml =
    patchBullets.length > 0
      ? `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 12px;background-color:#071429;border:1px solid #c99838;border-radius:12px;">
        <tr>
          <td style="padding:14px 18px;">
            <div style="font-family:Georgia,'Times New Roman',serif;font-size:14px;font-weight:bold;color:#ffe799;margin:0 0 8px;">
              Patch Highlights
            </div>
            ${patchBullets
              .map(
                (b) => `<div style="padding:3px 0;font-size:13px;color:#dbe9f8;">&#9670; &nbsp;${escapeHtml(b)}</div>`,
              )
              .join('')}
          </td>
        </tr>
      </table>`
      : '';

  const contentHtml = `
    <p style="margin:0 0 12px;font-size:15px;color:#f7faff;">
      Greetings <strong style="color:#ffe799;">${escapeHtml(name)}</strong>,
    </p>
    <p style="margin:0 0 16px;color:#dbe9f8;">
      ${escapeHtml(intro)}
    </p>
    ${sectionsHtml}
    ${patchHtml}
    ${renderCtaButton(ctaLabel, ctaUrl, 'sapphire')}`;

  const text = [
    `${issueLabel} — ${headline}`,
    '',
    `Greetings ${name},`,
    intro,
    '',
    ...sections.flatMap((s) => [s.title, s.body, '']),
    'Patch Highlights:',
    ...patchBullets.map((b) => `* ${b}`),
    '',
    `${ctaLabel}: ${ctaUrl}`,
    '',
    `Unsubscribe: ${input.unsubscribeUrl}`,
  ].join('\n');

  const html = renderRoyalShell({
    ctx,
    scene: input.scene ?? 'winter',
    preheader,
    badgeText: issueLabel,
    badgeTone: 'gold',
    heading: headline,
    subheading: 'Dev Notes, Balance Updates & Citadel Dispatches',
    contentHtml,
    isMarketing: true,
    unsubscribeUrl: input.unsubscribeUrl,
    managePreferencesUrl: input.managePreferencesUrl,
  });

  return { subject, preheader, html, text };
}

export const MARKETING_TEMPLATE_CATALOG: Array<{
  id: MarketingTemplateId;
  name: string;
  scene: HeroScene;
  purpose: string;
}> = [
  {
    id: 'expansion_launch',
    name: 'Expansion / Major Release Drop',
    scene: 'ember',
    purpose: 'Announce major updates like Medieval Expansion 2.0, new weapons & heroes.',
  },
  {
    id: 'season_battle_pass',
    name: 'New Season & Royal Battle Pass',
    scene: 'winter',
    purpose: 'Promote seasonal tracks, tiered hero/weapon skins, and Gem Chest rewards.',
  },
  {
    id: 'weekend_event',
    name: 'Limited-Time Siege / Boss Raid Event',
    scene: 'wizard',
    purpose: 'Drive weekend spikes with 2x Gold, Trophy boosts, and Boss Raid war orders.',
  },
  {
    id: 'winback_commander',
    name: 'Win-Back / Re-Engagement',
    scene: 'sunlit',
    purpose: 'Bring lapsed commanders back with a Royal Treasure Chest & "What\'s New" recap.',
  },
  {
    id: 'store_spotlight',
    name: 'Royal Treasury / Cosmetic Drop',
    scene: 'ember',
    purpose: 'Highlight rotating cosmetic skins, pets, and fair-play no-P2W armory items.',
  },
  {
    id: 'monthly_chronicle',
    name: 'Monthly Royal Chronicle / Patch Notes',
    scene: 'winter',
    purpose: 'Share dev notes, meta balance updates, and community tournament highlights.',
  },
];
