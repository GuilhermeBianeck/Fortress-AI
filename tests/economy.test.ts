import { describe, it, expect, beforeEach } from 'vitest';
import { TypedEventBus } from '@shared/events';
import type { CosmeticCategory, StoreItem } from '@shared/types';
import {
  BattlePassService,
  CurrencyLedger,
  MockCheckoutProvider,
  QuestService,
  STARTER_GEMS_GRANT,
  STARTER_GOLD_GRANT,
  StoreService,
  ZeroP2WViolationError,
  assertZeroP2WItem,
  createMemoryStorage,
  createProfileStore,
  createSafeStorage,
  getProfileStore,
  resetProfileStoreSingleton,
} from '@economy/index';

describe('CurrencyLedger — Append-only Persistence, Idempotency & Negative-Balance Guard', () => {
  it('derives balances purely from summing append-only transactions and persists/reloads cleanly', () => {
    const storage = createMemoryStorage();
    const ledger = new CurrencyLedger({ storage });

    expect(ledger.getBalances()).toEqual({ gold: 0, gems: 0 });

    const r1 = ledger.credit({
      itemId: 'reward_1',
      currency: 'gold',
      amount: 500,
      idempotencyKey: 'k_gold_1',
      reason: 'Skirmish win',
    });
    const r2 = ledger.credit({
      itemId: 'bundle_1',
      currency: 'gems',
      amount: 300,
      idempotencyKey: 'k_gems_1',
      reason: 'Gem grant',
    });
    const r3 = ledger.debit({
      itemId: 'emote_boom',
      currency: 'gold',
      amount: 350,
      idempotencyKey: 'k_spend_1',
      reason: 'Buy emote',
    });

    expect(r1.applied).toBe(true);
    expect(r2.applied).toBe(true);
    expect(r3.applied).toBe(true);
    expect(ledger.getBalances()).toEqual({ gold: 150, gems: 300 });
    expect(ledger.getTransactions()).toHaveLength(3);

    // Verify balances equal raw sum of append-only transactions
    const sumGold = ledger
      .getTransactions()
      .filter((tx) => tx.currency === 'gold')
      .reduce((acc, tx) => acc + tx.delta, 0);
    const sumGems = ledger
      .getTransactions()
      .filter((tx) => tx.currency === 'gems')
      .reduce((acc, tx) => acc + tx.delta, 0);
    expect(sumGold).toBe(150);
    expect(sumGems).toBe(300);

    // Reload from persistent storage in a brand-new ledger instance
    const reloaded = new CurrencyLedger({ storage });
    expect(reloaded.getBalances()).toEqual({ gold: 150, gems: 300 });
    expect(reloaded.getTransactions()).toHaveLength(3);
    expect(reloaded.hasIdempotencyKey('k_spend_1')).toBe(true);
  });

  it('enforces strict idempotency without double-crediting or double-debiting', () => {
    const storage = createMemoryStorage();
    const ledger = new CurrencyLedger({ storage });

    const firstCredit = ledger.credit({
      itemId: 'starter',
      currency: 'gold',
      amount: 1000,
      idempotencyKey: 'dup_credit_key',
      reason: 'Initial grant',
    });
    const dupCredit = ledger.credit({
      itemId: 'starter',
      currency: 'gold',
      amount: 1000,
      idempotencyKey: 'dup_credit_key',
      reason: 'Initial grant retry',
    });

    expect(firstCredit.applied).toBe(true);
    expect(firstCredit.duplicate).toBe(false);
    expect(dupCredit.applied).toBe(false);
    expect(dupCredit.duplicate).toBe(true);
    expect(dupCredit.transaction?.id).toBe(firstCredit.transaction?.id);
    expect(ledger.getBalance('gold')).toBe(1000);
    expect(ledger.getTransactions()).toHaveLength(1);

    // Debit 800, leaving 200. Retrying the SAME debit key must return duplicate=true, not INSUFFICIENT_FUNDS!
    const firstDebit = ledger.debit({
      itemId: 'skin_test',
      currency: 'gold',
      amount: 800,
      idempotencyKey: 'dup_debit_key',
      reason: 'Purchase skin',
    });
    const dupDebit = ledger.debit({
      itemId: 'skin_test',
      currency: 'gold',
      amount: 800,
      idempotencyKey: 'dup_debit_key',
      reason: 'Purchase skin retry',
    });

    expect(firstDebit.applied).toBe(true);
    expect(dupDebit.applied).toBe(false);
    expect(dupDebit.duplicate).toBe(true);
    expect(dupDebit.error).toBeUndefined();
    expect(dupDebit.transaction?.id).toBe(firstDebit.transaction?.id);
    expect(ledger.getBalance('gold')).toBe(200);
    expect(ledger.getTransactions()).toHaveLength(2);
  });

  it('rejects any debit exceeding balance with INSUFFICIENT_FUNDS and never appends a transaction', () => {
    const storage = createMemoryStorage();
    const ledger = new CurrencyLedger({ storage });

    ledger.credit({
      itemId: 'seed',
      currency: 'gems',
      amount: 100,
      idempotencyKey: 'seed_gems',
      reason: 'Seed',
    });

    const overdraw = ledger.debit({
      itemId: 'expensive_skin',
      currency: 'gems',
      amount: 101,
      idempotencyKey: 'overdraw_1',
      reason: 'Attempt overdraw',
    });

    expect(overdraw.applied).toBe(false);
    expect(overdraw.duplicate).toBe(false);
    expect(overdraw.error).toBe('INSUFFICIENT_FUNDS');
    expect(overdraw.transaction).toBeUndefined();
    expect(overdraw.balance).toBe(100);
    expect(ledger.getBalance('gems')).toBe(100);
    expect(ledger.getTransactions()).toHaveLength(1);
    expect(ledger.hasIdempotencyKey('overdraw_1')).toBe(false);
  });

  it('provides a safe Node/browser storage fallback via createSafeStorage()', () => {
    const safe = createSafeStorage();
    safe.setItem('test_k', 'test_v');
    expect(safe.getItem('test_k')).toBe('test_v');
  });
});

describe('MockCheckoutProvider — Ethical Gem Bundle Checkout', () => {
  it('confirm grants exact gems + bonusGems with checkout:${sessionId} key and prevents double-grant', async () => {
    const storage = createMemoryStorage();
    const ledger = new CurrencyLedger({ storage });
    const provider = new MockCheckoutProvider(ledger);

    const bundle = {
      id: 'gems_satchel',
      name: 'Artillery Satchel',
      gems: 750,
      bonusGems: 100,
      priceUsd: 6.99,
      badge: 'POPULAR',
    };

    const session = await provider.startCheckout(bundle, 'order_satchel_001');
    expect(session.status).toBe('pending');
    expect(session.totalGems).toBe(850);

    const firstConfirm = await provider.completeCheckout(session.sessionId, 'confirm');
    expect(firstConfirm.status).toBe('confirmed');
    expect(firstConfirm.grantedGems).toBe(850);
    expect(firstConfirm.duplicate).toBe(false);
    expect(firstConfirm.transaction?.idempotencyKey).toBe(`checkout:${session.sessionId}`);
    expect(ledger.getBalance('gems')).toBe(850);

    // Double-confirm same session
    const secondConfirm = await provider.completeCheckout(session.sessionId, 'confirm');
    expect(secondConfirm.status).toBe('confirmed');
    expect(secondConfirm.grantedGems).toBe(0);
    expect(secondConfirm.duplicate).toBe(true);
    expect(ledger.getBalance('gems')).toBe(850);

    // Replay same idempotencyKey on a brand-new provider instance after reload
    const providerAfterReload = new MockCheckoutProvider(new CurrencyLedger({ storage }));
    const replayedSession = await providerAfterReload.startCheckout(bundle, 'order_satchel_001');
    const replayedConfirm = await providerAfterReload.completeCheckout(
      replayedSession.sessionId,
      'confirm',
    );
    expect(replayedConfirm.grantedGems).toBe(0);
    expect(replayedConfirm.duplicate).toBe(true);
    expect(new CurrencyLedger({ storage }).getBalance('gems')).toBe(850);
  });

  it('cancel and simulated failure grant 0 gems and block subsequent confirmation', async () => {
    const ledger = new CurrencyLedger({ storage: createMemoryStorage() });
    const provider = new MockCheckoutProvider(ledger);
    const bundle = {
      id: 'gems_pouch',
      name: 'Scout Gem Pouch',
      gems: 300,
      bonusGems: 0,
      priceUsd: 2.99,
    };

    const cancelSession = await provider.startCheckout(bundle, 'cancel_test');
    const cancelResult = await provider.completeCheckout(cancelSession.sessionId, 'cancel');
    expect(cancelResult.status).toBe('cancelled');
    expect(cancelResult.grantedGems).toBe(0);
    expect(ledger.getBalance('gems')).toBe(0);

    // Cannot confirm a cancelled session
    const confirmCancelled = await provider.completeCheckout(cancelSession.sessionId, 'confirm');
    expect(confirmCancelled.grantedGems).toBe(0);
    expect(confirmCancelled.error).toBeDefined();
    expect(ledger.getBalance('gems')).toBe(0);

    const failSession = await provider.startCheckout(bundle, 'fail_test');
    const failResult = await provider.completeCheckout(failSession.sessionId, 'fail');
    expect(failResult.status).toBe('failed');
    expect(failResult.grantedGems).toBe(0);
    expect(failResult.error).toContain('failed');
    expect(ledger.getBalance('gems')).toBe(0);
    expect(ledger.getTransactions()).toHaveLength(0);
  });
});

describe('StoreService, Wardrobe Equip Validation & Zero-P2W Assertions', () => {
  it('enforces assertZeroP2WItem on catalog items and rejects any gameplay stat key', () => {
    const ledger = new CurrencyLedger({ storage: createMemoryStorage() });
    const store = new StoreService({ ledger });

    expect(store.getAllItems().length).toBeGreaterThanOrEqual(20);
    expect(store.getGemBundles().length).toBe(6);
    expect(store.getFeaturedItems().length).toBeGreaterThan(0);

    const categories: CosmeticCategory[] = [
      'character_skin',
      'weapon_skin',
      'trail',
      'explosion',
      'emote',
      'kill_banner',
    ];
    for (const cat of categories) {
      expect(store.getItemsByCategory(cat).length).toBeGreaterThan(0);
    }

    const baseValid: StoreItem = {
      id: 'skin_test_clean',
      name: 'Clean Skin',
      description: 'Purely cosmetic test skin.',
      category: 'character_skin',
      rarity: 'rare',
      currency: 'gold',
      price: 500,
      assetId: 'char_recruit_torso',
      previewColor: '#38bdf8',
    };
    expect(() => assertZeroP2WItem(baseValid)).not.toThrow();

    // Forbidden combat stat keys must throw ZeroP2WViolationError
    const p2wPayloads: Array<Record<string, unknown>> = [
      { ...baseValid, damage: 25 },
      { ...baseValid, hp: 100 },
      { ...baseValid, armor: 15 },
      { ...baseValid, ap: 20 },
      { ...baseValid, critChance: 0.1 },
      { ...baseValid, windResist: 0.5 },
      { ...baseValid, stats: { attackBonus: 10 } },
      { ...baseValid, undocumentedCombatPerk: true },
    ];

    for (const bad of p2wPayloads) {
      expect(() => assertZeroP2WItem(bad)).toThrowError(ZeroP2WViolationError);
    }
  });

  it('handles purchase, emits COSMETIC_PURCHASED, blocks duplicates & insufficient funds, and validates Wardrobe equip', () => {
    const storage = createMemoryStorage();
    const bus = new TypedEventBus();
    const profile = createProfileStore(storage, bus);

    const purchasedEvents: Array<{ itemId: string; currency: string; price: number }> = [];
    bus.on('COSMETIC_PURCHASED', (evt) => purchasedEvents.push(evt));

    // Starter wallet & starter free items
    expect(profile.getBalances()).toEqual({
      gold: STARTER_GOLD_GRANT,
      gems: STARTER_GEMS_GRANT,
    });
    expect(profile.ownsCosmetic('skin_recruit')).toBe(true);
    expect(profile.ownsCosmetic('skin_frost_knight')).toBe(false);

    // Wardrobe rejects equipping unowned skin & unowned emote
    const badEquipSkin = profile.equipCosmetic('skin_frost_knight');
    expect(badEquipSkin.success).toBe(false);
    expect(badEquipSkin.error).toBe('NOT_OWNED');
    expect(profile.getLoadout().characterSkinId).toBe('skin_recruit');

    const badEquipEmote = profile.equipCosmetic('emote_crown');
    expect(badEquipEmote.success).toBe(false);
    expect(badEquipEmote.error).toBe('NOT_OWNED');
    expect(profile.getLoadout().emoteIds).not.toContain('crown');

    // Insufficient funds: Volcanic Raider costs 1150 gems (starter has 150 gems)
    const tooExpensive = profile.purchaseItem('skin_volcanic_raider');
    expect(tooExpensive.success).toBe(false);
    expect(tooExpensive.error).toBe('INSUFFICIENT_FUNDS');
    expect(profile.ownsCosmetic('skin_volcanic_raider')).toBe(false);
    expect(profile.getBalance('gems')).toBe(STARTER_GEMS_GRANT);
    expect(purchasedEvents).toHaveLength(0);

    // Earn match Gold + top up small starter gems pack so we can buy Frost Knight (1800g) & Crown Emote (200 gems)
    profile.ledger.credit({
      itemId: 'test_gold_fund',
      currency: 'gold',
      amount: 2000,
      idempotencyKey: 'test_gold_fund_1',
      reason: 'Test match gold',
    });
    profile.ledger.credit({
      itemId: 'test_gem_fund',
      currency: 'gems',
      amount: 100,
      idempotencyKey: 'test_gem_fund_1',
      reason: 'Test gem bonus',
    });
    const goldPreBuy = profile.getBalance('gold');
    const gemsPreBuy = profile.getBalance('gems');

    // Purchase Frost Knight (1800 gold) & Artillery Crown Emote (200 gems)
    const buySkin = profile.purchaseItem('skin_frost_knight');
    expect(buySkin.success).toBe(true);
    expect(profile.ownsCosmetic('skin_frost_knight')).toBe(true);
    expect(profile.getBalance('gold')).toBe(goldPreBuy - 1800);
    expect(purchasedEvents).toHaveLength(1);
    expect(purchasedEvents[0]).toEqual({
      itemId: 'skin_frost_knight',
      currency: 'gold',
      price: 1800,
    });

    // Duplicate purchase rejected without extra debit or extra event
    const dupBuy = profile.purchaseItem('skin_frost_knight');
    expect(dupBuy.success).toBe(false);
    expect(dupBuy.error).toBe('ALREADY_OWNED');
    expect(profile.getBalance('gold')).toBe(goldPreBuy - 1800);
    expect(purchasedEvents).toHaveLength(1);

    // Buy emote with gems
    const buyEmote = profile.purchaseItem('emote_crown');
    expect(buyEmote.success).toBe(true);
    expect(profile.getBalance('gems')).toBe(gemsPreBuy - 200);

    // Equip purchased skin & emote
    const equipSkin = profile.equipCosmetic('skin_frost_knight');
    expect(equipSkin.success).toBe(true);
    expect(profile.getLoadout().characterSkinId).toBe('skin_frost_knight');
    expect(profile.isEquipped('skin_frost_knight')).toBe(true);

    const equipEmote = profile.equipCosmetic('emote_crown');
    expect(equipEmote.success).toBe(true);
    expect(profile.getLoadout().emoteIds).toContain('crown');
    expect(profile.isEquipped('emote_crown')).toBe(true);

    // Reload profile from storage: ownership, loadout, and wallet persist without re-granting starter bonus
    const reloaded = createProfileStore(storage, new TypedEventBus());
    expect(reloaded.getBalances()).toEqual({
      gold: goldPreBuy - 1800,
      gems: gemsPreBuy - 200,
    });
    expect(reloaded.ownsCosmetic('skin_frost_knight')).toBe(true);
    expect(reloaded.getLoadout().characterSkinId).toBe('skin_frost_knight');
    expect(reloaded.getLoadout().emoteIds).toContain('crown');
  });
});

describe('BattlePassService — XP Progression, Premium Unlock & Reward Claiming', () => {
  it('tracks multi-tier XP progression, Premium unlock, and Free/Premium currency & cosmetic claims', async () => {
    const storage = createMemoryStorage();
    const profile = createProfileStore(storage, new TypedEventBus());

    expect(profile.battlePass.getTiers()).toHaveLength(20);
    expect(profile.battlePass.getSeasonId()).toBe('s3_christmas_sovereign');
    expect(profile.battlePass.getSeasonName()).toBe('Season 3: Christmas Sovereign');
    expect(profile.battlePass.getCurrentTier()).toBe(0);
    expect(profile.ownsCosmetic('scene_christmas_wonderland')).toBe(true);

    // Cannot claim Tier 1 before reaching 200 XP
    const earlyClaim = profile.claimBattlePassReward(1, 'free');
    expect(earlyClaim.success).toBe(false);
    expect(earlyClaim.error).toBe('TIER_NOT_REACHED');

    // Add 2100 XP -> reaches Tier 5 (2000 XP required)
    const xpResult = profile.addBattlePassXp(2100);
    expect(xpResult.previousTier).toBe(0);
    expect(xpResult.newTier).toBe(5);
    expect(xpResult.tiersGained).toBe(5);

    // Claim Free Tier 1 (250 Gold) & Free Tier 5 (cosmetic: exp_frost_shatter)
    const goldBefore = profile.getBalance('gold');
    const claimFree1 = profile.claimBattlePassReward(1, 'free');
    expect(claimFree1.success).toBe(true);
    expect(profile.getBalance('gold')).toBe(goldBefore + 250);

    // Duplicate free claim blocked
    const dupClaimFree1 = profile.claimBattlePassReward(1, 'free');
    expect(dupClaimFree1.success).toBe(false);
    expect(dupClaimFree1.error).toBe('ALREADY_CLAIMED');
    expect(profile.getBalance('gold')).toBe(goldBefore + 250);

    expect(profile.ownsCosmetic('exp_frost_shatter')).toBe(false);
    const claimFree5 = profile.claimBattlePassReward(5, 'free');
    expect(claimFree5.success).toBe(true);
    expect(claimFree5.unlockedItemId).toBe('exp_frost_shatter');
    expect(profile.ownsCosmetic('exp_frost_shatter')).toBe(true);
    expect(profile.equipCosmetic('exp_frost_shatter').success).toBe(true);

    // Premium reward blocked before unlocking Premium Pass
    const blockedPrem = profile.claimBattlePassReward(1, 'premium');
    expect(blockedPrem.success).toBe(false);
    expect(blockedPrem.error).toBe('PREMIUM_REQUIRED');

    // Starter gems = 150 < 950 premiumPriceGems -> fails with INSUFFICIENT_FUNDS
    const failUnlock = profile.unlockPremiumBattlePass();
    expect(failUnlock.success).toBe(false);
    expect(failUnlock.error).toBe('INSUFFICIENT_FUNDS');

    // Top up gems via MockCheckoutProvider (Citadel Vault $9.99 = 1200 gems -> 1350 gems total)
    const session = await profile.startGemCheckout('gems_chest', 'bp_topup_1');
    await profile.completeGemCheckout(session.sessionId, 'confirm');
    expect(profile.getBalance('gems')).toBe(1350);

    // Unlock Premium Battle Pass (950 gems -> 400 gems left)
    const unlockRes = profile.unlockPremiumBattlePass();
    expect(unlockRes.success).toBe(true);
    expect(unlockRes.unlockedRetroactiveCount).toBe(5);
    expect(profile.battlePass.isPremiumUnlocked()).toBe(true);
    expect(profile.getBalance('gems')).toBe(400);

    // Previous reached Premium tiers stay unlocked for manual claiming (NOT auto-claimed)
    expect(profile.battlePass.getState().claimedPremiumTiers).toEqual([]);
    expect(profile.battlePass.getClaimableRewards().filter((r) => r.track === 'premium')).toHaveLength(5);

    // Duplicate unlock blocked
    const dupUnlock = profile.unlockPremiumBattlePass();
    expect(dupUnlock.success).toBe(false);
    expect(dupUnlock.error).toBe('ALREADY_UNLOCKED');
    expect(profile.getBalance('gems')).toBe(400);

    // Claim Premium Tier 1 (cosmetic: banner_yuletide_king) & Premium Tier 2 (100 Gems)
    const claimPrem1 = profile.claimBattlePassReward(1, 'premium');
    expect(claimPrem1.success).toBe(true);
    expect(claimPrem1.unlockedItemId).toBe('banner_yuletide_king');
    expect(profile.ownsCosmetic('banner_yuletide_king')).toBe(true);

    const claimPrem2 = profile.claimBattlePassReward(2, 'premium');
    expect(claimPrem2.success).toBe(true);
    expect(profile.getBalance('gems')).toBe(500);

    // Reload BattlePassService standalone against same storage
    const reloadedBp = new BattlePassService({
      ledger: new CurrencyLedger({ storage }),
      storage,
    });
    expect(reloadedBp.getXp()).toBe(2100);
    expect(reloadedBp.getCurrentTier()).toBe(5);
    expect(reloadedBp.isPremiumUnlocked()).toBe(true);
    expect(reloadedBp.isRewardClaimed(1, 'free')).toBe(true);
    expect(reloadedBp.isRewardClaimed(1, 'premium')).toBe(true);
  });

  it('refunds 50% currency for already-owned Battle Pass cosmetics and reconciles Premium & claimed items on reload', async () => {
    const storage = createMemoryStorage();
    const profile = createProfileStore(storage, new TypedEventBus());

    // Reach Tier 8 (4400 XP) and buy two Season 3 Christmas cosmetics from the Store beforehand:
    // - banner_yuletide_king (Tier 1 Premium, 1400 Gold -> 700 Gold duplicate refund)
    // - trail_christmas_sleigh (Tier 8 Premium, 360 Gems -> 180 Gems duplicate refund)
    profile.addBattlePassXp(4450);
    expect(profile.battlePass.getCurrentTier()).toBe(8);

    profile.ledger.credit({
      itemId: 'test_gold_topup',
      currency: 'gold',
      amount: 2000,
      idempotencyKey: 'bp_dup_gold_topup',
      reason: 'Test gold top-up',
    });
    const session = await profile.startGemCheckout('gems_sovereign', 'bp_dup_topup');
    await profile.completeGemCheckout(session.sessionId, 'confirm');

    expect(profile.purchaseItem('banner_yuletide_king').success).toBe(true);
    expect(profile.purchaseItem('trail_christmas_sleigh').success).toBe(true);

    // Unlock Premium -> all 8 reached Premium tiers unlock for manual claim
    const unlockRes = profile.unlockPremiumBattlePass();
    expect(unlockRes.success).toBe(true);
    expect(unlockRes.unlockedRetroactiveCount).toBe(8);
    expect(profile.getSnapshot().claimableBattlePassCount).toBe(16); // 8 free + 8 premium

    // Manually claim Tier 1 Premium (already owned Gold cosmetic -> +700 Gold refund)
    const goldBefore = profile.getBalance('gold');
    const dupGoldClaim = profile.claimBattlePassReward(1, 'premium');
    expect(dupGoldClaim.success).toBe(true);
    expect(dupGoldClaim.duplicateCompensation).toEqual({ currency: 'gold', amount: 700 });
    expect(profile.getBalance('gold')).toBe(goldBefore + 700);

    // Manually claim Tier 8 Premium (already owned Gem cosmetic -> +180 Gems refund)
    const gemsBefore = profile.getBalance('gems');
    const dupGemClaim = profile.claimBattlePassReward(8, 'premium');
    expect(dupGemClaim.success).toBe(true);
    expect(dupGemClaim.duplicateCompensation).toEqual({ currency: 'gems', amount: 180 });
    expect(profile.getBalance('gems')).toBe(gemsBefore + 180);

    // Manually claim Tier 4 Premium (unowned emote_freeze -> unlocks cosmetic without refund)
    const normalClaim = profile.claimBattlePassReward(4, 'premium');
    expect(normalClaim.success).toBe(true);
    expect(normalClaim.duplicateCompensation).toBeUndefined();
    expect(profile.ownsCosmetic('emote_freeze')).toBe(true);

    // If local profile storage is cleared, reloading ProfileStore reconciles claimed BP cosmetics
    storage.removeItem?.('fortress_ai:profile:v1');
    const reconciledProfile = createProfileStore(storage, new TypedEventBus());
    expect(reconciledProfile.ownsCosmetic('emote_freeze')).toBe(true);

    // If local battlepass storage is cleared, reloading reconciles paid Premium Pass from ledger
    storage.removeItem?.('fortress_ai:battlepass:v1');
    const ledgerReconciled = createProfileStore(storage, new TypedEventBus());
    expect(ledgerReconciled.battlePass.isPremiumUnlocked()).toBe(true);
  });
});

describe('QuestService — TypedEventBus Auto-Tracking (All 6 Metrics) & Claiming', () => {
  it('auto-tracks all 6 combat metrics via TypedEventBus, emits QUEST_COMPLETED, and grants Gold + BP XP on claim', () => {
    const storage = createMemoryStorage();
    const bus = new TypedEventBus();
    const ledger = new CurrencyLedger({ storage });
    const battlePass = new BattlePassService({ ledger, storage });
    const quests = new QuestService({ ledger, battlePass, eventBus: bus, storage });

    expect(quests.getDefinitions()).toHaveLength(9);

    const completedEvents: Array<{ questId: string; rewardGold: number; rewardXp: number }> = [];
    bus.on('QUEST_COMPLETED', (evt) => completedEvents.push(evt));

    const playerUnits = new Set(['player_1']);
    const detach = quests.attachEventBus(bus, () => playerUnits, 'alpha');

    // 1 & 2. UNIT_DAMAGED -> tracks damage_dealt (1500 target) and high_angle_shots (2 target)
    // Enemy hitting player should be ignored
    bus.emit('UNIT_DAMAGED', {
      unitId: 'player_1',
      attackerId: 'enemy_1',
      amount: 500,
      remainingHp: 500,
      shieldAbsorbed: 0,
      element: 'physical',
      isCrit: false,
      isHighAngle: true,
      x: 200,
      y: 300,
    });
    expect(quests.getQuestProgress('daily_damage_dealer')?.current).toBe(0);
    expect(quests.getQuestProgress('daily_high_angle')?.current).toBe(0);

    // Two high-angle player hits totaling 1600 damage
    bus.emit('UNIT_DAMAGED', {
      unitId: 'enemy_1',
      attackerId: 'player_1',
      amount: 800,
      remainingHp: 200,
      shieldAbsorbed: 0,
      element: 'fire',
      isCrit: true,
      isHighAngle: true,
      x: 900,
      y: 300,
    });
    bus.emit('UNIT_DAMAGED', {
      unitId: 'enemy_2',
      attackerId: 'player_1',
      amount: 800,
      remainingHp: 200,
      shieldAbsorbed: 0,
      element: 'fire',
      isCrit: false,
      isHighAngle: true,
      x: 1000,
      y: 300,
    });

    expect(quests.getQuestProgress('daily_damage_dealer')).toMatchObject({
      current: 1500,
      completed: true,
      claimed: false,
    });
    expect(quests.getQuestProgress('daily_high_angle')).toMatchObject({
      current: 2,
      completed: true,
      claimed: false,
    });

    // 3. ELEMENT_TRIGGERED -> tracks elemental_reactions (1 target)
    bus.emit('ELEMENT_TRIGGERED', {
      reaction: 'OIL_FIRE',
      x: 950,
      y: 320,
      radius: 90,
      sourceUnitId: 'player_1',
      affectedUnitIds: ['enemy_1'],
    });
    expect(quests.getQuestProgress('daily_elemental_spark')).toMatchObject({
      current: 1,
      completed: true,
    });

    // 4. UNIT_FELL -> tracks pitfall_kills (2 target); non-KO fall damage & player deaths ignored
    bus.emit('UNIT_FELL', {
      unitId: 'enemy_1',
      attackerId: 'player_1',
      x: 900,
      y: 600,
      reason: 'fall_damage',
      damage: 80,
      ko: false,
    });
    bus.emit('UNIT_FELL', {
      unitId: 'player_1',
      x: 100,
      y: 900,
      reason: 'pitfall',
      damage: 1000,
      ko: true,
    });
    expect(quests.getQuestProgress('weekly_pitfall_master')?.current).toBe(0);

    bus.emit('UNIT_FELL', {
      unitId: 'enemy_1',
      attackerId: 'player_1',
      x: 900,
      y: 900,
      reason: 'pitfall',
      damage: 1000,
      ko: true,
    });
    bus.emit('UNIT_FELL', {
      unitId: 'enemy_2',
      attackerId: 'player_1',
      x: 1000,
      y: 890,
      reason: 'lava',
      damage: 1000,
      ko: true,
    });
    expect(quests.getQuestProgress('weekly_pitfall_master')).toMatchObject({
      current: 2,
      completed: true,
    });

    // 5 & 6. MATCH_ENDED -> tracks matches_won (daily=1, weekly=5) and boss_defeats (1 target)
    bus.emit('MATCH_ENDED', {
      winnerTeam: 'alpha',
      turns: 8,
      bossDefeated: true,
      pitfallKills: 2,
    });

    expect(quests.getQuestProgress('daily_first_win')).toMatchObject({
      current: 1,
      completed: true,
    });
    expect(quests.getQuestProgress('weekly_boss_slayer')).toMatchObject({
      current: 1,
      completed: true,
    });
    expect(quests.getQuestProgress('weekly_veteran_wins')).toMatchObject({
      current: 1,
      completed: false,
    });

    // Verify all 6 completed quests emitted QUEST_COMPLETED exactly once
    const completedIds = completedEvents.map((e) => e.questId);
    expect(completedIds).toHaveLength(6);
    expect(new Set(completedIds)).toEqual(
      new Set([
        'daily_damage_dealer',
        'daily_high_angle',
        'daily_elemental_spark',
        'weekly_pitfall_master',
        'daily_first_win',
        'weekly_boss_slayer',
      ]),
    );

    // Uncompleted quest cannot be claimed
    const claimIncomplete = quests.claimQuest('weekly_veteran_wins');
    expect(claimIncomplete.success).toBe(false);
    expect(claimIncomplete.error).toBe('QUEST_NOT_COMPLETED');

    // Claim completed boss slayer quest -> +750 Gold & +700 Battle Pass XP
    const claimBoss = quests.claimQuest('weekly_boss_slayer');
    expect(claimBoss.success).toBe(true);
    expect(claimBoss.rewardGold).toBe(750);
    expect(claimBoss.rewardXp).toBe(700);
    expect(ledger.getBalance('gold')).toBe(750);
    expect(battlePass.getXp()).toBe(700);
    expect(battlePass.getCurrentTier()).toBe(2); // Tier 2 requires 500 XP, Tier 3 requires 900 XP

    // Double-claiming same quest rejected
    const dupClaim = quests.claimQuest('weekly_boss_slayer');
    expect(dupClaim.success).toBe(false);
    expect(dupClaim.error).toBe('QUEST_ALREADY_CLAIMED');
    expect(ledger.getBalance('gold')).toBe(750);
    expect(battlePass.getXp()).toBe(700);

    // Detaching stops further tracking
    detach();
    bus.emit('MATCH_ENDED', {
      winnerTeam: 'alpha',
      turns: 5,
      bossDefeated: false,
      pitfallKills: 0,
    });
    expect(quests.getQuestProgress('weekly_veteran_wins')?.current).toBe(1);
  });
});

describe('ProfileStore — Reactive Subscriptions, Match Settlement & Singleton', () => {
  beforeEach(() => {
    resetProfileStoreSingleton();
  });

  it('settles post-match rewards, updates quests & battle pass, prevents duplicate match settlement, and notifies subscribers', () => {
    const storage = createMemoryStorage();
    const profile = createProfileStore(storage, new TypedEventBus());

    let notifications = 0;
    const unsubscribe = profile.subscribe(() => {
      notifications++;
    });

    // React useSyncExternalStore contract: identical reference when unchanged
    const snapA = profile.getSnapshot();
    const snapB = profile.getSnapshot();
    expect(snapA).toBe(snapB);

    const breakdown = profile.settleMatchRewards(
      {
        won: true,
        damageDealt: 1600,
        pitfallKills: 2,
        elementalReactions: 1,
        highAngleHits: 2,
        bossDefeated: true,
      },
      { matchId: 'raid_001' },
    );

    expect(breakdown.duplicate).toBe(false);
    expect(breakdown.goldEarned).toBeGreaterThan(400);
    expect(breakdown.xpEarned).toBeGreaterThan(350);
    expect(breakdown.battlePass.tiersGained).toBeGreaterThanOrEqual(1);
    expect(breakdown.newlyUnlockedTiers.length).toBe(breakdown.battlePass.tiersGained);
    expect(breakdown.newlyCompletedQuests.length).toBe(6);
    expect(breakdown.newBalances.gold).toBe(STARTER_GOLD_GRANT + breakdown.goldEarned);

    // Batched compound mutation fires cleanly and invalidates cached snapshot
    expect(notifications).toBe(1);
    const snapC = profile.getSnapshot();
    expect(snapC).not.toBe(snapA);
    expect(snapC.balances.gold).toBe(breakdown.newBalances.gold);

    // Settling the same matchId again is strictly idempotent
    const dupBreakdown = profile.settleMatchRewards(
      {
        won: true,
        damageDealt: 1600,
        pitfallKills: 2,
        elementalReactions: 1,
        highAngleHits: 2,
        bossDefeated: true,
      },
      { matchId: 'raid_001' },
    );
    expect(dupBreakdown.duplicate).toBe(true);
    expect(dupBreakdown.goldEarned).toBe(0);
    expect(dupBreakdown.xpEarned).toBe(0);
    expect(profile.getBalance('gold')).toBe(breakdown.newBalances.gold);

    unsubscribe();
  });

  it('exposes a shared singleton via getProfileStore()', () => {
    const a = getProfileStore();
    const b = getProfileStore();
    expect(a).toBe(b);
    expect(a.getBalances()).toEqual({
      gold: STARTER_GOLD_GRANT,
      gems: STARTER_GEMS_GRANT,
    });
  });

  it('supports unbound subscribe/getSnapshot (React useSyncExternalStore), all 6 wardrobe slots, and Tier cosmetic preview on match settlement', async () => {
    const storage = createMemoryStorage();
    const profile = createProfileStore(storage, new TypedEventBus());

    // Unbound destructuring mimics React useSyncExternalStore(profile.subscribe, profile.getSnapshot)
    const { subscribe, getSnapshot } = profile;
    let updates = 0;
    const unsub = subscribe(() => {
      updates++;
    });

    // Top up gems (Emperor Hoard 7000 gems) & buy one item in each remaining category (all 8 wardrobe slots!)
    const session = await profile.startGemCheckout('gems_emperor', 'all_slots_order');
    await profile.completeGemCheckout(session.sessionId, 'confirm');
    profile.ledger.credit({
      itemId: 'test_armory_gold',
      currency: 'gold',
      amount: 2000,
      idempotencyKey: 'test_armory_gold_order',
      reason: 'Test gold for weapon forge',
    });

    expect(profile.purchaseItem('skin_cyber_vanguard').success).toBe(true);
    expect(profile.purchaseItem('wskin_neon_pulse').success).toBe(true);
    expect(profile.purchaseItem('trail_solar_flare').success).toBe(true);
    expect(profile.purchaseItem('exp_cyber_nova').success).toBe(true);
    expect(profile.purchaseItem('emote_crown').success).toBe(true);
    expect(profile.purchaseItem('banner_celestial').success).toBe(true);

    expect(profile.equipCosmetic('skin_cyber_vanguard').success).toBe(true);
    expect(profile.equipCosmetic('wskin_neon_pulse').success).toBe(true);
    expect(profile.equipCosmetic('trail_solar_flare').success).toBe(true);
    expect(profile.equipCosmetic('exp_cyber_nova').success).toBe(true);
    expect(profile.equipCosmetic('emote_crown').success).toBe(true);
    expect(profile.equipCosmetic('banner_celestial').success).toBe(true);

    const snap = getSnapshot();
    expect(snap.loadout).toEqual({
      characterSkinId: 'skin_cyber_vanguard',
      weaponSkinId: 'wskin_neon_pulse',
      trailId: 'trail_solar_flare',
      explosionId: 'exp_cyber_nova',
      emoteIds: ['gg', 'sweat', 'taunt', 'crown'],
      killBannerId: 'banner_celestial',
      courtyardThemeId: 'scene_sunlit_courtyard',
      companionId: 'pet_none',
    });
    expect(updates).toBeGreaterThan(0);

    // Also verify new Medieval expansion slots (Courtyard Scenery + Companion Mascot) & Gold-only Weapon Unlocks!
    expect(profile.purchaseItem('scene_wizard_observatory').success).toBe(true);
    expect(profile.equipCosmetic('scene_wizard_observatory').success).toBe(true);
    expect(profile.purchaseItem('pet_arcane_owl').success).toBe(true);
    expect(profile.equipCosmetic('pet_arcane_owl').success).toBe(true);
    expect(profile.getLoadout().courtyardThemeId).toBe('scene_wizard_observatory');
    expect(profile.getLoadout().companionId).toBe('pet_arcane_owl');

    // Rank I starter weapons start unlocked free; Rank II+ unlock strictly with earned Gold (zero Gems!)
    expect(profile.isWeaponUnlocked('mortar')).toBe(true);
    expect(profile.isWeaponUnlocked('longbow')).toBe(true);
    expect(profile.isWeaponUnlocked('war_sling')).toBe(true);
    expect(profile.isWeaponUnlocked('flintlock_musket')).toBe(false);
    const gemsBeforeForge = profile.getBalance('gems');
    const goldBeforeForge = profile.getBalance('gold');
    const forgeRes = profile.unlockWeapon('flintlock_musket');
    expect(forgeRes.success).toBe(true);
    expect(profile.isWeaponUnlocked('flintlock_musket')).toBe(true);
    expect(profile.getBalance('gold')).toBe(goldBeforeForge - forgeRes.goldSpent);
    expect(profile.getBalance('gems')).toBe(gemsBeforeForge);

    // Advance BP to 1920 XP, then settle a match crossing Tier 5 (2000 XP) to verify newlyUnlockedItems
    profile.addBattlePassXp(1920);
    const breakdown = profile.settleMatchRewards(
      {
        won: true,
        damageDealt: 1000,
        pitfallKills: 1,
        elementalReactions: 0,
        highAngleHits: 1,
        bossDefeated: false,
      },
      { matchId: 'tier5_crossing' },
    );
    expect(breakdown.battlePass.newTier).toBeGreaterThanOrEqual(5);
    expect(breakdown.newlyUnlockedItems.map((i) => i.id)).toContain('exp_frost_shatter');

    unsub();
  });

  it('automatically resets Daily quests at 00:00 UTC & Weekly quests on Monday 00:00 UTC without blocking future claims', () => {
    const storage = createMemoryStorage();
    const ledger = new CurrencyLedger({ storage });
    const battlePass = new BattlePassService({ ledger, storage });
    // Wednesday 2026-06-10 12:00 UTC
    let mockNow = Date.UTC(2026, 5, 10, 12, 0, 0);
    const quests = new QuestService({
      ledger,
      battlePass,
      storage,
      nowProvider: () => mockNow,
    });

    // Complete & claim daily_first_win and weekly_boss_slayer on Wednesday
    quests.recordMatchSummary({
      won: true,
      damageDealt: 1200,
      pitfallKills: 0,
      elementalReactions: 0,
      highAngleHits: 0,
      bossDefeated: true,
    });
    expect(quests.claimQuest('daily_first_win').success).toBe(true);
    expect(quests.claimQuest('weekly_boss_slayer').success).toBe(true);
    // Same-day duplicate claim blocked
    expect(quests.claimQuest('daily_first_win').error).toBe('QUEST_ALREADY_CLAIMED');

    // Advance to Thursday 2026-06-11 00:05 UTC -> Daily resets, Weekly stays claimed!
    mockNow = Date.UTC(2026, 5, 11, 0, 5, 0);
    expect(quests.checkAndResetExpiredQuests(mockNow)).toBe(true);
    expect(quests.getQuestProgress('daily_first_win')).toMatchObject({
      current: 0,
      completed: false,
      claimed: false,
    });
    expect(quests.getQuestProgress('weekly_boss_slayer')).toMatchObject({
      completed: true,
      claimed: true,
    });

    // Re-earning & claiming Daily quest on Day 2 succeeds with new period idempotency key!
    quests.recordMatchSummary({
      won: true,
      damageDealt: 500,
      pitfallKills: 0,
      elementalReactions: 0,
      highAngleHits: 0,
      bossDefeated: false,
    });
    expect(quests.claimQuest('daily_first_win').success).toBe(true);

    // Advance to next Monday 2026-06-15 00:05 UTC -> Both Daily & Weekly reset cleanly!
    mockNow = Date.UTC(2026, 5, 15, 0, 5, 0);
    expect(quests.checkAndResetExpiredQuests(mockNow)).toBe(true);
    expect(quests.getQuestProgress('weekly_boss_slayer')).toMatchObject({
      current: 0,
      completed: false,
      claimed: false,
    });
  });

  it('enforces Economy 2.0 mobile store invariants: Apple/Google SKUs, monotonic bonuses, non-exploitable BP, and Restore Purchases', async () => {
    const storage = createMemoryStorage();
    const profile = createProfileStore(storage, new TypedEventBus());
    const bundles = profile.store.getGemBundles();

    // 1. Complete Apple App Store & Google Play Billing SKU metadata on all 6 bundles
    expect(bundles).toHaveLength(6);
    for (const b of bundles) {
      expect(b.appleProductId).toMatch(/^com\.fortressbattle\.gems\./);
      expect(b.googlePlayProductId).toMatch(/^com\.fortressbattle\.gems\./);
      expect(b.productType).toBe('consumable');
      expect(b.priceUsd).toBeGreaterThanOrEqual(0.99);
    }

    // 2. Strictly monotonic Gems-per-USD across regular packs ($2.99 -> $49.99)
    const regularPacks = bundles.filter((b) => !b.oneTimeOffer);
    for (let i = 1; i < regularPacks.length; i++) {
      const prevRate = (regularPacks[i - 1]!.gems + regularPacks[i - 1]!.bonusGems) / regularPacks[i - 1]!.priceUsd;
      const curRate = (regularPacks[i]!.gems + regularPacks[i]!.bonusGems) / regularPacks[i]!.priceUsd;
      expect(curRate).toBeGreaterThan(prevRate);
    }

    // 3. Battle Pass anti-exploit & Fortnite-style self-funding check
    const tiers = profile.battlePass.getTiers();
    const freeGems = tiers
      .filter((t) => t.freeReward.kind === 'gems')
      .reduce((s, t) => s + (t.freeReward.amount ?? 0), 0);
    const premGems = tiers
      .filter((t) => t.premiumReward.kind === 'gems')
      .reduce((s, t) => s + (t.premiumReward.amount ?? 0), 0);
    const passPrice = profile.battlePass.getPremiumPriceGems();
    // Prevents Day-2 $0 free-roll of Premium Battle Pass
    expect(STARTER_GEMS_GRANT + freeGems).toBeLessThan(passPrice);
    // Completing Tier 20 as Premium owner returns 100% of pass price in Gems (ethical retention)
    expect(freeGems + premGems).toBe(passPrice);

    // 4. Mandatory Restore Purchases works cleanly and verifies prior ledger purchases
    const s = await profile.startGemCheckout('gems_starter', 'restore_test_order');
    await profile.completeGemCheckout(s.sessionId, 'confirm');
    const restoreRes = await profile.restorePurchases();
    expect(restoreRes.success).toBe(true);
    expect(restoreRes.restoredCount).toBe(1);
    expect(restoreRes.restoredItemIds).toContain('gems_starter');
  });

  it('recovers gracefully from corrupted storage payloads without crashing', () => {
    const corruptStorage = createMemoryStorage({
      'fortress_ai:ledger:v1': '{not-valid-json',
      'fortress_ai:profile:v1': 'corrupt!',
      'fortress_ai:battlepass:v1': '[[[',
      'fortress_ai:quests:v1': 'broken',
    });

    const profile = createProfileStore(corruptStorage, new TypedEventBus());
    expect(profile.getBalances()).toEqual({
      gold: STARTER_GOLD_GRANT,
      gems: STARTER_GEMS_GRANT,
    });
    expect(profile.ownsCosmetic('skin_recruit')).toBe(true);
    expect(profile.battlePass.getCurrentTier()).toBe(0);
    expect(profile.quests.getDefinitions()).toHaveLength(9);
  });
});
