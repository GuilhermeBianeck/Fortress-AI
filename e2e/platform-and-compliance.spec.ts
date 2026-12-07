import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';

const SHOTS_DIR = resolve(process.cwd(), 'artifacts/screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

test.describe('Fortress Battle — Auth, Stats, Anti-Cheat, GDPR (RGPD) & US Compliance E2E', () => {
  test('Zero pre-consent telemetry, CMP Reject/Accept, Legal Trust Center, Account Registration, Career Stats & DSAR Export', async ({
    page,
  }) => {
    const telemetryCalls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/telemetry/batch')) {
        telemetryCalls.push(req.url());
      }
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/?api=http://localhost:3001&ws=ws://localhost:3001', {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.getByTestId('main-menu')).toBeVisible();
    // CMP Banner appears on first visit with equal Accept All / Reject All buttons
    await expect(page.getByTestId('cmp-consent-banner')).toBeVisible();
    expect(telemetryCalls).toEqual([]);

    // Click Reject All -> banner closes and ZERO telemetry requests fire
    await page.getByTestId('cmp-reject-btn').click();
    await expect(page.getByTestId('cmp-consent-banner')).toBeHidden();
    await page.waitForTimeout(250);
    expect(telemetryCalls).toEqual([]);

    // Open Legal Trust Center from footer and verify all 6 required policies
    await page.getByTestId('footer-privacy-btn').click();
    await expect(page.getByTestId('legal-center-modal')).toBeVisible();
    for (const tab of ['terms', 'privacy', 'cookies', 'refunds', 'fairPlay', 'accessibility']) {
      await expect(page.getByTestId(`legal-tab-${tab}`)).toBeVisible();
    }
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-legal.png') });
    await page.getByTestId('legal-close-btn').click();
    await expect(page.getByTestId('legal-center-modal')).toBeHidden();

    // Open Account & Stats View -> Register a Royal Account with clickwrap + neutral age gate
    await page.getByTestId('menu-account-btn').click();
    await expect(page.getByTestId('account-stats-view')).toBeVisible();

    const uniqueEmail = `commander_${Date.now()}@fortress.test`;
    await page.getByTestId('auth-displayname-input').fill('SirGalahad');
    await page.getByTestId('auth-email-input').fill(uniqueEmail);
    await page.getByTestId('auth-password-input').fill('RoyalShield2026!');
    await page.getByTestId('auth-birth-month').selectOption('5');
    await page.getByTestId('auth-birth-year').selectOption('1994');
    await page.getByTestId('auth-accept-terms').check();
    await page.getByTestId('auth-accept-privacy').check();
    await page.getByTestId('auth-submit-btn').click();

    await expect(page.getByTestId('account-status-banner')).toContainText('Royal Account registered');
    await expect(page.getByTestId('auth-logout-btn')).toBeVisible();

    // Inspect Career Stats & Leaderboard tab
    await page.getByTestId('account-tab-stats').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-account-stats.png') });

    // Inspect Fair Play tab
    await page.getByTestId('account-tab-fairplay').click();
    await expect(page.getByText(/GDPR Article 22/i)).toBeVisible();

    // Inspect Privacy & Data Rights tab -> trigger DSAR JSON Export
    await page.getByTestId('account-tab-privacy').click();
    await page.getByTestId('dsar-export-btn').click();
    await expect(page.getByTestId('dsar-export-preview')).toContainText(uniqueEmail);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-privacy-dsar.png') });
  });

  test('US COPPA (<13) Kid-Safe Mode & Global Privacy Control (Sec-GPC: 1) Enforcement', async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      extraHTTPHeaders: { 'Sec-GPC': '1' },
    });
    const page = await ctx.newPage();

    await page.goto('/?api=http://localhost:3001&ws=ws://localhost:3001', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByTestId('main-menu')).toBeVisible();

    // GPC badge automatically displayed and honored!
    await expect(page.getByTestId('cmp-gpc-badge')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('cmp-reject-btn').click();

    // Open Account -> Privacy -> Verify Age as under 13 (COPPA)
    await page.getByTestId('footer-privacy-choices-btn').click();
    await expect(page.getByTestId('account-stats-view')).toBeVisible();
    await expect(page.getByTestId('account-gpc-badge')).toBeVisible();

    await page.getByTestId('privacy-open-age-gate-btn').click();
    await expect(page.getByTestId('age-gate-modal')).toBeVisible();
    const kidYear = String(new Date().getUTCFullYear() - 9);
    await page.getByTestId('age-gate-month').selectOption('3');
    await page.getByTestId('age-gate-year').selectOption(kidYear);
    await page.getByTestId('age-gate-submit').click();

    await expect(page.getByTestId('age-gate-modal')).toBeHidden();
    await expect(page.getByTestId('account-status-banner')).toContainText('Kid-Safe Mode');

    // Return to Menu -> verify callsign input is locked, then Store -> verify Gem checkout is locked under COPPA
    await page.getByTestId('account-back-btn').click();
    await expect(page.getByTestId('menu-callsign-input')).toBeDisabled();

    await page.getByTestId('menu-store-btn').click();
    await page.getByTestId('store-tab-gems').click();
    await page.getByTestId('buy-bundle-gems_pouch').click();
    await expect(page.getByTestId('coppa-checkout-lock')).toBeVisible();
    await expect(page.getByTestId('checkout-confirm-btn')).toBeDisabled();

    await ctx.close();
  });
});
