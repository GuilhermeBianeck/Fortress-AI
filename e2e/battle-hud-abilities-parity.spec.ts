import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOTS_DIR = resolve(process.cwd(), 'artifacts/screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

const ALL_TACTICAL_TEST_IDS = [
  'combo-btn-damage_50',
  'combo-btn-triple_shot',
  'combo-btn-double_turn',
  'item-btn-paper_plane',
  'item-btn-shield',
  'item-btn-heal',
  'item-btn-wind_reversal',
  'item-btn-digging_charge',
  'item-btn-power_boost',
  'pow-ultimate-btn',
  'ability-guide-toggle',
  'emote-wheel-toggle',
  'hud-weapon-btn',
  'hud-fire-btn',
] as const;

async function waitForBattleFrames(page: Page, minFrames = 14): Promise<void> {
  await page.waitForFunction(
    (target) => {
      const dbg = (
        window as unknown as {
          __FORTRESS_DEBUG__?: { getMetrics: () => { framesRendered: number } };
        }
      ).__FORTRESS_DEBUG__;
      return Boolean(dbg && dbg.getMetrics().framesRendered >= target);
    },
    minFrames,
    { timeout: 15_000 },
  );
}

async function assertAllTacticalAbilitiesInViewport(page: Page, label: string): Promise<void> {
  const report = await page.evaluate((ids) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      controls: ids.map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        const r = el?.getBoundingClientRect();
        return {
          id,
          exists: Boolean(el),
          left: r ? Math.round(r.left) : -1,
          right: r ? Math.round(r.right) : -1,
          top: r ? Math.round(r.top) : -1,
          bottom: r ? Math.round(r.bottom) : -1,
          width: r ? Math.round(r.width) : 0,
          height: r ? Math.round(r.height) : 0,
          inViewport: Boolean(
            r &&
              r.width >= 26 &&
              r.height >= 26 &&
              r.left >= 0 &&
              r.right <= vw + 1 &&
              r.top >= 0 &&
              r.bottom <= vh + 1,
          ),
        };
      }),
    };
  }, ALL_TACTICAL_TEST_IDS as unknown as string[]);

  expect(report.overflow, `${label} horizontal overflow`).toBeLessThanOrEqual(2);
  for (const item of report.controls) {
    expect(item.exists, `[${label}] Missing control ${item.id}`).toBe(true);
    expect(
      item.inViewport,
      `[${label}] Control ${item.id} clipped or off-screen: ${JSON.stringify(item)}`,
    ).toBe(true);
  }
}

test.describe('BattleHUD Desktop & Mobile 10-Ability + POW Parity', () => {
  test('Desktop (1280x720), Mobile Portrait (390x844 & 360x640), and Mobile Landscape (844x390 & 667x375) expose identical abilities & POW controls without clipping', async ({
    browser,
  }) => {
    // 1. Desktop 1280x720 parity + keyboard P shortcut for POW
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const desktopPage = await desktopCtx.newPage();
    await desktopPage.goto('/', { waitUntil: 'domcontentloaded' });
    const desktopCmp = desktopPage.getByTestId('cmp-reject-btn');
    if (await desktopCmp.isVisible().catch(() => false)) {
      await desktopCmp.click();
    }
    await desktopPage.getByTestId('menu-battle-primary-btn').click();
    await expect(desktopPage.getByTestId('battle-scene')).toBeVisible();
    await waitForBattleFrames(desktopPage);

    await assertAllTacticalAbilitiesInViewport(desktopPage, 'Desktop 1280x720');
    await desktopPage.evaluate(() => {
      (
        window as unknown as { __FORTRESS_DEBUG__?: { setActiveUnitRage?: (r: number) => void } }
      ).__FORTRESS_DEBUG__?.setActiveUnitRage?.(100);
    });
    await desktopPage.waitForTimeout(100);
    await desktopPage.keyboard.press('KeyP');
    await expect(desktopPage.getByTestId('hud-fire-btn')).toContainText('FIRE POW!');
    await desktopPage.screenshot({ path: resolve(SHOTS_DIR, 'hud-desktop-parity.png') });
    await desktopCtx.close();

    // 2. Mobile Portrait (390x844 & 360x640) + Mobile Landscape (844x390 & 667x375)
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await mobileCtx.newPage();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const mobileCmp = page.getByTestId('cmp-reject-btn');
    if (await mobileCmp.isVisible().catch(() => false)) {
      await mobileCmp.tap();
    }
    await page.getByTestId('menu-battle-primary-btn').tap();
    await expect(page.getByTestId('battle-scene')).toBeVisible();
    await waitForBattleFrames(page);

    // Verify all 10 abilities + POW + Arsenal Guide + Emotes fit simultaneously on 390x844 & 360x640
    await assertAllTacticalAbilitiesInViewport(page, 'Mobile Portrait 390x844');
    await page.screenshot({ path: resolve(SHOTS_DIR, 'hud-mobile-portrait-parity.png') });

    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(120);
    await assertAllTacticalAbilitiesInViewport(page, 'Mobile Portrait 360x640');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(120);

    // Tapping POW while charging (55%) shows touch coaching toast
    await page.evaluate(() => {
      (
        window as unknown as { __FORTRESS_DEBUG__?: { setActiveUnitRage?: (r: number) => void } }
      ).__FORTRESS_DEBUG__?.setActiveUnitRage?.(55);
    });
    await page.waitForTimeout(100);
    await page.getByTestId('pow-ultimate-btn').tap();
    await expect(page.getByTestId('hud-tactical-feedback')).toContainText('55% / 100%');

    // Tapping '?' opens Floating Tactical Arsenal & POW Guide cleanly above dock without stretching dock
    await page.getByTestId('ability-guide-toggle').tap();
    const popover = page.getByTestId('hud-arsenal-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toContainText('POW ULTIMATE');
    await expect(popover).toContainText('Parchment Glider');
    const dockAndPopover = await page.evaluate(() => {
      const dock = document.querySelector('[data-testid="hud-control-dock"]')?.getBoundingClientRect();
      const pop = document.querySelector('[data-testid="hud-arsenal-popover"]')?.getBoundingClientRect();
      return {
        dockH: dock?.height ?? 0,
        popBottom: pop?.bottom ?? 0,
        dockTop: dock?.top ?? 0,
      };
    });
    expect(dockAndPopover.dockH).toBeLessThan(300);
    expect(dockAndPopover.popBottom).toBeLessThanOrEqual(dockAndPopover.dockTop + 2);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'hud-mobile-arsenal-guide.png') });
    await page.getByTestId('ability-guide-toggle').tap();
    await expect(popover).toBeHidden();

    // At 100% Rage on Mobile Portrait, tapping POW arms Ultimate & upgrades HOLD FIRE -> FIRE POW!
    await page.evaluate(() => {
      (
        window as unknown as { __FORTRESS_DEBUG__?: { setActiveUnitRage?: (r: number) => void } }
      ).__FORTRESS_DEBUG__?.setActiveUnitRage?.(100);
    });
    await page.waitForTimeout(100);
    await page.getByTestId('pow-ultimate-btn').tap();
    await page.getByTestId('combo-btn-damage_50').tap();
    await expect(page.getByTestId('hud-armed-badges')).toContainText('POW 1.55×');
    await expect(page.getByTestId('hud-fire-btn')).toContainText('FIRE POW!');
    await page.screenshot({ path: resolve(SHOTS_DIR, 'hud-mobile-pow-armed.png') });

    // Mobile Landscape (844x390 & compact 667x375)
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(150);
    await assertAllTacticalAbilitiesInViewport(page, 'Mobile Landscape 844x390');
    await page.screenshot({ path: resolve(SHOTS_DIR, 'hud-mobile-landscape-parity.png') });

    await page.setViewportSize({ width: 667, height: 375 });
    await page.waitForTimeout(150);
    await assertAllTacticalAbilitiesInViewport(page, 'Mobile Landscape 667x375');

    await mobileCtx.close();
  });
});
