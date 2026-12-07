import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOTS_DIR = resolve(process.cwd(), 'artifacts/screenshots');
mkdirSync(SHOTS_DIR, { recursive: true });

async function waitForFrames(page: Page, minFrames = 12): Promise<void> {
  await page.waitForFunction(
    (target) => {
      const dbg = (window as unknown as { __FORTRESS_DEBUG__?: { getMetrics: () => { framesRendered: number } } })
        .__FORTRESS_DEBUG__;
      return Boolean(dbg && dbg.getMetrics().framesRendered >= target);
    },
    minFrames,
    { timeout: 15_000 },
  );
}

async function assertCanvasNonBlank(page: Page, selector = '[data-testid="battle-canvas"]'): Promise<void> {
  const variance = await page.evaluate((sel) => {
    const canvas = document.querySelector(sel) as HTMLCanvasElement | null;
    if (!canvas || canvas.width === 0 || canvas.height === 0) return 0;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0;
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const colors = new Set<number>();
    const stride = Math.max(4, Math.floor(data.length / 4 / 2000)) * 4;
    for (let i = 0; i < data.length; i += stride) {
      colors.add(((data[i]! >> 3) << 10) | ((data[i + 1]! >> 3) << 5) | (data[i + 2]! >> 3));
    }
    return colors.size;
  }, selector);
  expect(variance).toBeGreaterThan(24);
}

test.describe('Fortress Battle — Royal Medieval War Desktop & Mobile E2E', () => {
  test('Desktop 1280x720: Menu, Store + Test Fire, Battle Pass, Living King Battle, VFX, Boss Phase 2 & Post-Match', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // 1. Royal Castle Courtyard Main Menu
    await expect(page.getByTestId('main-menu')).toBeVisible();
    await expect(page.getByTestId('menu-battle-primary-btn')).toBeVisible();
    const desktopCmp = page.getByTestId('cmp-reject-btn');
    if (await desktopCmp.isVisible().catch(() => false)) {
      await desktopCmp.click();
    }
    await page.waitForTimeout(500);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-menu.png') });

    // 1b. Medieval Armory (17 Old-Age Weapons Ranked I–IV, Earned-Gold Unlocks)
    await page.getByTestId('menu-loadout-btn').click();
    await expect(page.getByTestId('loadout-view')).toBeVisible();
    await expect(page.getByTestId('weapon-card-longbow')).toBeVisible();
    await expect(page.getByTestId('weapon-card-war_sling')).toBeVisible();
    await expect(page.getByTestId('weapon-card-flintlock_musket')).toBeVisible();
    await page.getByTestId('weapon-card-flintlock_musket').click();
    await expect(page.getByTestId('armory-unlock-flintlock_musket')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-armory.png') });
    await page.getByTestId('loadout-back-btn').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();

    // 2. Royal Store + Live King Test Fire + Companion Mascot + Sandbox Mock Checkout
    await page.getByTestId('menu-store-btn').click();
    await expect(page.getByTestId('store-view')).toBeVisible();
    await expect(page.getByTestId('zero-p2w-badge')).toBeVisible();

    // Buy & Equip Ivory Citadel King with starter Gold, then Test Fire Preview
    await page.getByTestId('buy-item-skin_frost_knight').click();
    await expect(page.getByTestId('equip-item-skin_frost_knight')).toBeVisible();
    await page.getByTestId('equip-item-skin_frost_knight').click();
    await page.getByTestId('test-fire-preview-btn').click();
    await page.waitForTimeout(350);
    await assertCanvasNonBlank(page, '[data-testid="rig-preview-canvas"]');
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-store.png') });

    // Sandbox Mock Gem Checkout + Buy & Equip Starweaver Arcane Owl Companion
    await page.getByTestId('store-tab-gems').click();
    await page.getByTestId('buy-bundle-gems_pouch').click();
    await expect(page.getByTestId('mock-checkout-modal')).toBeVisible();
    await page.getByTestId('checkout-confirm-btn').click();
    await expect(page.getByTestId('mock-checkout-modal')).toBeHidden();

    await page.getByTestId('store-tab-companion_relic').click();
    await page.getByTestId('buy-item-pet_arcane_owl').click();
    await expect(page.getByTestId('equip-item-pet_arcane_owl')).toBeVisible();
    await page.getByTestId('equip-item-pet_arcane_owl').click();

    // 2b. Royal Wardrobe (8 Cosmetic Slots + Live Hero & Companion Rig)
    await page.getByTestId('store-back-btn').click();
    await page.getByTestId('menu-wardrobe-btn').click();
    await expect(page.getByTestId('wardrobe-view')).toBeVisible();
    await page.waitForTimeout(300);
    await assertCanvasNonBlank(page, '[data-testid="rig-preview-canvas"]');
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-wardrobe.png') });
    await page.getByTestId('wardrobe-back-btn').click();

    // 3. Battle Pass (Season 2: Age of Chivalry & Siege)
    await page.getByTestId('menu-battlepass-btn').click();
    await expect(page.getByTestId('battlepass-view')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-battlepass.png') });

    // 4. Live 1v1 Battle with Walking Living Kings Holding Guns & Painted Scenery
    await page.getByTestId('bp-back-btn').click();
    await page.getByTestId('menu-battle-primary-btn').click();
    await expect(page.getByTestId('battle-scene')).toBeVisible();
    await waitForFrames(page, 18);
    await assertCanvasNonBlank(page);

    // Check zero HUD overlap between top bar & bottom dock
    const hudRects = await page.evaluate(() => {
      const top = document.querySelector('[data-testid="hud-wind-timer"]')?.getBoundingClientRect();
      const dock = document.querySelector('[data-testid="hud-control-dock"]')?.getBoundingClientRect();
      return { topBottom: top?.bottom ?? 0, dockTop: dock?.top ?? 0 };
    });
    expect(hudRects.dockTop - hudRects.topBottom).toBeGreaterThan(360);

    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-battle.png') });

    // Walk King smoothly by holding move-right, raise angle, then hold FIRE to verify dynamic 60fps power bar sweep!
    const moveRightBtn = page.getByTestId('hud-move-right');
    const moveBox = await moveRightBtn.boundingBox();
    expect(moveBox).not.toBeNull();
    const startX = await page.evaluate(
      () =>
        (window as unknown as { __FORTRESS_DEBUG__?: { getState: () => { units: Array<{ id: string; x: number }> } } })
          .__FORTRESS_DEBUG__?.getState().units[0]?.x ?? 0,
    );
    await page.mouse.move(moveBox!.x + moveBox!.width * 0.5, moveBox!.y + moveBox!.height * 0.5);
    await page.mouse.down();
    await page.waitForTimeout(260);
    await page.mouse.up();
    const afterWalkX = await page.evaluate(
      () =>
        (window as unknown as { __FORTRESS_DEBUG__?: { getState: () => { units: Array<{ id: string; x: number }> } } })
          .__FORTRESS_DEBUG__?.getState().units[0]?.x ?? 0,
    );
    expect(afterWalkX).toBeGreaterThan(startX + 8);

    await page.getByTestId('hud-angle-up').click();
    await page.getByTestId('hud-angle-up').click();

    // Hold FIRE button and prove the power bar dynamically animates upward & renders the glowing needle!
    const fireBtn = page.getByTestId('hud-fire-btn');
    const fireBox = await fireBtn.boundingBox();
    expect(fireBox).not.toBeNull();
    await page.mouse.move(fireBox!.x + fireBox!.width * 0.5, fireBox!.y + fireBox!.height * 0.5);
    await page.mouse.down();
    await page.waitForTimeout(140);
    const fillEarly = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="hud-power-fill"]') as HTMLElement | null;
      return parseFloat(el?.style.width ?? '0');
    });
    await page.waitForTimeout(520);
    const fillMid = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="hud-power-fill"]') as HTMLElement | null;
      return parseFloat(el?.style.width ?? '0');
    });
    expect(fillMid).toBeGreaterThan(fillEarly + 12);
    await expect(page.getByTestId('hud-power-needle')).toBeVisible();
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-charging.png') });
    await page.mouse.up();

    // Wait for impact & capture explosion screenshot
    await page.waitForFunction(
      () => {
        const dbg = (window as unknown as { __FORTRESS_DEBUG__?: { getMetrics: () => { dirtyRectUpdates: number } } })
          .__FORTRESS_DEBUG__;
        return Boolean(dbg && dbg.getMetrics().dirtyRectUpdates >= 1);
      },
      undefined,
      { timeout: 10_000 },
    );
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-explosion.png') });

    // 5. Post-Match Royal Victory Screen
    await page.evaluate(() => {
      (window as unknown as { __FORTRESS_DEBUG__?: { forcePlayerWin: () => void } }).__FORTRESS_DEBUG__?.forcePlayerWin();
    });
    await expect(page.getByTestId('postmatch-modal')).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-postmatch.png') });

    // 6. Boss Raid Phase 2 Showcase + Quests & Gem Vault visual captures
    await page.getByTestId('postmatch-quests-btn').click();
    await expect(page.getByTestId('quests-view')).toBeVisible();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-quests.png') });
    await page.getByTestId('quests-back-btn').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();

    await page.getByTestId('menu-store-btn').click();
    await expect(page.getByTestId('store-view')).toBeVisible();
    await page.getByTestId('store-tab-gems').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-gem-vault.png') });
    await page.getByTestId('store-back-btn').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();

    await page.getByTestId('menu-boss-raid-btn').click();
    await expect(page.getByTestId('battle-scene')).toBeVisible();
    await waitForFrames(page, 18);
    await page.evaluate(() => {
      (window as unknown as { __FORTRESS_DEBUG__?: { forceBossPhase2: () => void } }).__FORTRESS_DEBUG__?.forceBossPhase2();
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-boss.png') });

    expect(errors, `Unexpected console/page errors: ${errors.join('\n')}`).toEqual([]);
  });

  test('Live 2-Client Authoritative WebSocket PvP Sync on Port 3001', async ({ browser }) => {
    const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const hostPage = await hostCtx.newPage();
    const guestPage = await guestCtx.newPage();

    await hostPage.goto('/?ws=ws://localhost:3001', { waitUntil: 'domcontentloaded' });
    await guestPage.goto('/?ws=ws://localhost:3001', { waitUntil: 'domcontentloaded' });

    await hostPage.getByTestId('menu-pvp-lobby-btn').click();
    if (await hostPage.getByTestId('terms-acceptance-modal').isVisible({ timeout: 1_500 }).catch(() => false)) {
      await hostPage.getByTestId('tos-gate-checkbox').check();
      await hostPage.getByTestId('tos-gate-accept-btn').click();
    }
    await guestPage.getByTestId('menu-pvp-lobby-btn').click();
    if (await guestPage.getByTestId('terms-acceptance-modal').isVisible({ timeout: 1_500 }).catch(() => false)) {
      await guestPage.getByTestId('tos-gate-checkbox').check();
      await guestPage.getByTestId('tos-gate-accept-btn').click();
    }

    await expect(hostPage.getByTestId('lobby-connection-status')).toContainText('CONNECTED', {
      timeout: 10_000,
    });
    await expect(guestPage.getByTestId('lobby-connection-status')).toContainText('CONNECTED', {
      timeout: 10_000,
    });

    await hostPage.getByTestId('lobby-create-room-btn').click();
    const roomCodeEl = hostPage.getByTestId('lobby-room-code');
    await expect(roomCodeEl).toBeVisible();
    const roomCode = (await roomCodeEl.textContent())!.trim();

    await guestPage.getByTestId('lobby-join-code-input').fill(roomCode);
    await guestPage.getByTestId('lobby-join-room-btn').click();
    await expect(guestPage.getByTestId('lobby-room-code')).toContainText(roomCode);

    await hostPage.getByTestId('lobby-ready-btn').click();
    await guestPage.getByTestId('lobby-ready-btn').click();
    await expect(hostPage.getByTestId('lobby-start-match-btn')).toBeEnabled();
    await hostPage.getByTestId('lobby-start-match-btn').click();

    await expect(hostPage.getByTestId('battle-scene')).toBeVisible({ timeout: 10_000 });
    await expect(guestPage.getByTestId('battle-scene')).toBeVisible({ timeout: 10_000 });
    await hostPage.bringToFront();
    await waitForFrames(hostPage, 8);
    await guestPage.bringToFront();
    await waitForFrames(guestPage, 8);
    await hostPage.bringToFront();

    const hostHash1 = await hostPage.evaluate(
      () => (window as unknown as { __FORTRESS_DEBUG__?: { getStateHash: () => string } }).__FORTRESS_DEBUG__?.getStateHash(),
    );
    const guestHash1 = await guestPage.evaluate(
      () => (window as unknown as { __FORTRESS_DEBUG__?: { getStateHash: () => string } }).__FORTRESS_DEBUG__?.getStateHash(),
    );
    expect(hostHash1).toBeTruthy();
    expect(hostHash1).toBe(guestHash1);

    // Active player moves right; verify both clients converge to identical deterministic stateHash
    await hostPage.getByTestId('hud-move-right').click();
    await hostPage.waitForTimeout(350);
    const hostHash2 = await hostPage.evaluate(
      () => (window as unknown as { __FORTRESS_DEBUG__?: { getStateHash: () => string } }).__FORTRESS_DEBUG__?.getStateHash(),
    );
    const guestHash2 = await guestPage.evaluate(
      () => (window as unknown as { __FORTRESS_DEBUG__?: { getStateHash: () => string } }).__FORTRESS_DEBUG__?.getStateHash(),
    );
    expect(hostHash2).toBe(guestHash2);

    await hostCtx.close();
    await guestCtx.close();
  });

  test('Mobile Portrait (390x844) & Landscape (844x390): Zero Overflow, Touch Targets, and Direct Drag Aim Power Direction', async ({
    browser,
  }) => {
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await mobileCtx.newPage();

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('main-menu')).toBeVisible();
    await expect(page.getByTestId('menu-battle-primary-btn')).toBeVisible();
    const mobileCmp = page.getByTestId('cmp-reject-btn');
    if (await mobileCmp.isVisible().catch(() => false)) {
      await mobileCmp.tap();
    }
    await page.waitForTimeout(500);

    // Assert zero horizontal overflow on mobile menu
    const menuOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(menuOverflow).toBeLessThanOrEqual(2);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-mobile-menu.png') });

    // Launch battle in portrait
    await page.getByTestId('menu-battle-primary-btn').tap();
    await expect(page.getByTestId('battle-scene')).toBeVisible();
    await waitForFrames(page, 18);
    await assertCanvasNonBlank(page);

    const portraitMetrics = await page.evaluate(() => {
      const top = document.querySelector('[data-testid="hud-wind-timer"]')?.getBoundingClientRect();
      const dock = document.querySelector('[data-testid="hud-control-dock"]')?.getBoundingClientRect();
      const fire = document.querySelector('[data-testid="hud-fire-btn"]')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        clearPlayfieldH: (dock?.top ?? 0) - (top?.bottom ?? 0),
        fireH: fire?.height ?? 0,
      };
    });
    expect(portraitMetrics.overflow).toBeLessThanOrEqual(2);
    expect(portraitMetrics.clearPlayfieldH).toBeGreaterThan(420);
    expect(portraitMetrics.fireH).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-mobile-portrait.png') });

    // Direct touch-drag aiming test: moving FARTHER increases power, moving CLOSER decreases power!
    const kingPos = await page.evaluate(
      () =>
        (
          window as unknown as {
            __FORTRESS_DEBUG__?: { getActiveUnitScreenPos: () => { x: number; y: number } | null };
          }
        ).__FORTRESS_DEBUG__?.getActiveUnitScreenPos() ?? null,
    );
    expect(kingPos).not.toBeNull();

    // Start drag near the King
    await page.mouse.move(kingPos!.x + 30, kingPos!.y - 20);
    await page.mouse.down();

    // Drag close to King
    await page.mouse.move(kingPos!.x + 55, kingPos!.y - 35, { steps: 4 });
    const closePreview = await page.evaluate(
      () =>
        (
          window as unknown as {
            __FORTRESS_DEBUG__?: { getAimPreview: () => { power: number; cancelled: boolean } | null };
          }
        ).__FORTRESS_DEBUG__?.getAimPreview(),
    );
    expect(closePreview).not.toBeNull();
    expect(closePreview!.cancelled).toBe(false);

    // Drag FARTHER from King -> power MUST strictly increase!
    await page.mouse.move(kingPos!.x + 175, kingPos!.y - 110, { steps: 6 });
    const farPreview = await page.evaluate(
      () =>
        (
          window as unknown as {
            __FORTRESS_DEBUG__?: { getAimPreview: () => { power: number; cancelled: boolean } | null };
          }
        ).__FORTRESS_DEBUG__?.getAimPreview(),
    );
    expect(farPreview).not.toBeNull();
    expect(farPreview!.power).toBeGreaterThan(closePreview!.power + 20);
    await page.waitForTimeout(120);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-mobile-aim-drag.png') });

    // Move CLOSER again -> power MUST strictly decrease!
    await page.mouse.move(kingPos!.x + 55, kingPos!.y - 35, { steps: 5 });
    const closerAgain = await page.evaluate(
      () =>
        (
          window as unknown as {
            __FORTRESS_DEBUG__?: { getAimPreview: () => { power: number; cancelled: boolean } | null };
          }
        ).__FORTRESS_DEBUG__?.getAimPreview(),
    );
    expect(closerAgain).not.toBeNull();
    expect(closerAgain!.power).toBeLessThan(farPreview!.power - 20);

    // Drag out to fire cleanly
    await page.mouse.move(kingPos!.x + 130, kingPos!.y - 80, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    const phaseAfterRelease = await page.evaluate(
      () =>
        (window as unknown as { __FORTRESS_DEBUG__?: { getState: () => { phase: string } } })
          .__FORTRESS_DEBUG__?.getState().phase,
    );
    expect(phaseAfterRelease).not.toBe('aiming');

    // Landscape mobile check (844x390)
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(300);
    const landscapeMetrics = await page.evaluate(() => {
      const top = document.querySelector('[data-testid="hud-wind-timer"]')?.getBoundingClientRect();
      const dock = document.querySelector('[data-testid="hud-control-dock"]')?.getBoundingClientRect();
      const fire = document.querySelector('[data-testid="hud-fire-btn"]')?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        clearPlayfieldH: (dock?.top ?? 0) - (top?.bottom ?? 0),
        fireH: fire?.height ?? 0,
      };
    });
    expect(landscapeMetrics.overflow).toBeLessThanOrEqual(2);
    expect(landscapeMetrics.clearPlayfieldH).toBeGreaterThan(175);
    expect(landscapeMetrics.fireH).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-mobile-landscape.png') });

    // Mobile Portrait Defeat Screen visual & zero-overflow verification (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      (
        window as unknown as { __FORTRESS_DEBUG__?: { forcePlayerDefeat: () => void } }
      ).__FORTRESS_DEBUG__?.forcePlayerDefeat();
    });
    await expect(page.getByTestId('postmatch-modal')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId('postmatch-headline')).toContainText('DEFEAT');
    await page.waitForTimeout(300);
    const defeatOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(defeatOverflow).toBeLessThanOrEqual(2);
    await page.screenshot({ path: resolve(SHOTS_DIR, 'royal-defeat-mobile.png') });

    await mobileCtx.close();
  });
});
