// Unified reactive ProfileStore facade combining CurrencyLedger, StoreService,
// BattlePassService, QuestService, MockCheckoutProvider, owned cosmetics, and CosmeticLoadout.
// Compatible with React 18 useSyncExternalStore & useEffect, and pure Node/Vitest tests.

import { TypedEventBus } from '@shared/events';
import { getAllWeapons, getWeaponConfig } from '@core/configLoader';
import {
  DEFAULT_COSMETIC_LOADOUT,
  type BattlePassReward,
  type CosmeticLoadout,
  type CurrencyType,
  type EmoteId,
  type GemBundle,
  type LedgerTransaction,
  type QuestDefinition,
  type StoreItem,
  type TeamId,
  type WeaponId,
} from '@shared/types';
import {
  BattlePassService,
  type AddXpResult,
  type BattlePassState,
  type BattlePassTrack,
  type ClaimBattlePassResult,
  type UnlockPremiumResult,
} from './battlePass';
import {
  CurrencyLedger,
  createSafeStorage,
  type StorageAdapter,
  type WalletBalances,
} from './ledger';
import {
  MockCheckoutProvider,
  NativeStoreBillingProvider,
  type CheckoutOutcome,
  type CheckoutResult,
  type CheckoutSession,
  type NativeBillingBridge,
  type PaymentProvider,
  type RestorePurchasesResult,
} from './paymentProvider';
import {
  QuestService,
  type QuestClaimResult,
  type QuestWithProgress,
} from './quests';
import {
  StoreService,
  assertZeroP2WItem,
  type StoreOwnershipPort,
  type StorePurchaseResult,
} from './store';

export const STARTER_GRANT_ID = 'starter_grant_v1';
export const STARTER_GOLD_GRANT = 500;
export const STARTER_GEMS_GRANT = 150;

const DEFAULT_PROFILE_STORAGE_KEY = 'fortress_ai:profile:v1';

const VALID_EMOTE_IDS = new Set<EmoteId>([
  'gg',
  'boom',
  'sweat',
  'taunt',
  'crown',
  'freeze',
  'bullseye',
  'tavern',
  'jester',
]);
const STARTER_FREE_EMOTES: readonly EmoteId[] = ['gg', 'sweat', 'taunt'];

export type UnlockWeaponError = 'WEAPON_NOT_FOUND' | 'ALREADY_UNLOCKED' | 'INSUFFICIENT_FUNDS' | 'LEDGER_ERROR';

export interface UnlockWeaponResult {
  success: boolean;
  weaponId: WeaponId;
  goldSpent: number;
  error?: UnlockWeaponError;
  message?: string;
}

export type ProfileListener = () => void;

export type EquipCosmeticError = 'ITEM_NOT_FOUND' | 'NOT_OWNED' | 'INVALID_EMOTE';

export interface EquipCosmeticResult {
  success: boolean;
  item?: StoreItem;
  loadout: CosmeticLoadout;
  error?: EquipCosmeticError;
  message?: string;
}

export interface MatchResultInput {
  won: boolean;
  damageDealt: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  bossDefeated: boolean;
}

export interface SettleMatchOptions {
  matchId?: string;
  /** Set false if quests were already updated live via attachEventBus during this match. Defaults to true. */
  applyQuestProgress?: boolean;
}

export interface RewardComponentBreakdown {
  baseMatch: number;
  victoryBonus: number;
  damageBonus: number;
  pitfallBonus: number;
  elementalBonus: number;
  highAngleBonus: number;
  bossBonus: number;
}

export interface MatchRewardBreakdown {
  matchId: string;
  duplicate: boolean;
  won: boolean;
  goldEarned: number;
  xpEarned: number;
  goldBreakdown: RewardComponentBreakdown;
  xpBreakdown: RewardComponentBreakdown;
  battlePass: AddXpResult;
  newlyUnlockedTiers: BattlePassReward[];
  newlyUnlockedItems: StoreItem[];
  newlyCompletedQuests: QuestDefinition[];
  claimableBattlePassRewards: number;
  claimableQuestsCount: number;
  newBalances: WalletBalances;
}

export interface ProfileSnapshot {
  version: number;
  balances: WalletBalances;
  ownedCosmeticIds: readonly string[];
  unlockedWeaponIds: readonly WeaponId[];
  loadout: Readonly<CosmeticLoadout>;
  battlePass: BattlePassState;
  quests: readonly QuestWithProgress[];
  transactions: readonly LedgerTransaction[];
  claimableBattlePassCount: number;
  claimableQuestsCount: number;
  matchesPlayed: number;
}

export interface ProfileStoreOptions {
  storage?: StorageAdapter;
  eventBus?: TypedEventBus;
  paymentProvider?: PaymentProvider;
  storagePrefix?: string;
}

interface PersistedProfileData {
  ownedCosmeticIds: string[];
  unlockedWeaponIds?: WeaponId[];
  loadout: CosmeticLoadout;
}

function createInitialLoadout(): CosmeticLoadout {
  return {
    characterSkinId: DEFAULT_COSMETIC_LOADOUT.characterSkinId,
    weaponSkinId: DEFAULT_COSMETIC_LOADOUT.weaponSkinId,
    trailId: DEFAULT_COSMETIC_LOADOUT.trailId,
    explosionId: DEFAULT_COSMETIC_LOADOUT.explosionId,
    emoteIds: [...STARTER_FREE_EMOTES],
    killBannerId: DEFAULT_COSMETIC_LOADOUT.killBannerId,
    courtyardThemeId: DEFAULT_COSMETIC_LOADOUT.courtyardThemeId,
    companionId: DEFAULT_COSMETIC_LOADOUT.companionId,
  };
}

function parseEmoteIdFromItemId(itemId: string): EmoteId | null {
  const candidate = itemId.replace(/^emote_/, '') as EmoteId;
  return VALID_EMOTE_IDS.has(candidate) ? candidate : null;
}

export class ProfileStore {
  readonly ledger: CurrencyLedger;
  readonly store: StoreService;
  readonly battlePass: BattlePassService;
  readonly quests: QuestService;
  private _paymentProvider: PaymentProvider;
  private readonly hasCustomPaymentProvider: boolean;
  readonly eventBus: TypedEventBus;

  get paymentProvider(): PaymentProvider {
    return this._paymentProvider;
  }

  private readonly storage: StorageAdapter;
  private readonly profileStorageKey: string;
  private readonly listeners = new Set<ProfileListener>();

  private ownedCosmeticIds = new Set<string>();
  private unlockedWeaponIds = new Set<WeaponId>();
  private loadout: CosmeticLoadout = createInitialLoadout();
  private version = 0;
  private cachedSnapshot: ProfileSnapshot | null = null;
  private initialized = false;
  private batchDepth = 0;
  private pendingNotify = false;
  private matchSeq = 0;

  constructor(options: ProfileStoreOptions = {}) {
    this.storage = options.storage ?? createSafeStorage();
    this.eventBus = options.eventBus ?? new TypedEventBus();
    const prefix = options.storagePrefix;
    this.profileStorageKey = prefix ? `${prefix}:profile:v1` : DEFAULT_PROFILE_STORAGE_KEY;

    const onSubServiceChange = (): void => {
      this.notifyChange();
    };

    this.ledger = new CurrencyLedger({
      storage: this.storage,
      storageKey: prefix ? `${prefix}:ledger:v1` : undefined,
      onChange: onSubServiceChange,
    });

    const ownershipPort: StoreOwnershipPort = {
      hasItem: (itemId: string) => this.ownedCosmeticIds.has(itemId),
      grantItem: (itemId: string) => {
        this.grantCosmeticInternal(itemId, false);
      },
      getOwnedItemIds: () => this.ownedCosmeticIds,
    };

    this.store = new StoreService({
      ledger: this.ledger,
      ownership: ownershipPort,
      eventBus: this.eventBus,
      onChange: onSubServiceChange,
    });

    this.battlePass = new BattlePassService({
      ledger: this.ledger,
      storage: this.storage,
      storageKey: prefix ? `${prefix}:battlepass:v1` : undefined,
      hasCosmetic: (itemId: string) => this.ownedCosmeticIds.has(itemId),
      getDuplicateCosmeticCompensation: (itemId: string) => {
        const item = this.store.getItem(itemId);
        if (!item || item.price <= 0) return null;
        const minFloor = item.currency === 'gems' ? 50 : 100;
        const rawHalf = Math.round(item.price * 0.5);
        const amount = Math.max(minFloor, Math.round(rawHalf / 5) * 5);
        return { currency: item.currency, amount };
      },
      onUnlockCosmetic: (itemId: string) => {
        this.grantCosmeticInternal(itemId, false);
      },
      onChange: onSubServiceChange,
    });

    this.quests = new QuestService({
      ledger: this.ledger,
      battlePass: this.battlePass,
      eventBus: this.eventBus,
      storage: this.storage,
      storageKey: prefix ? `${prefix}:quests:v1` : undefined,
      onChange: onSubServiceChange,
    });

    this.hasCustomPaymentProvider = Boolean(options.paymentProvider);
    const nativeBridge =
      typeof window !== 'undefined'
        ? (window as unknown as { __FORTRESS_NATIVE_BILLING__?: NativeBillingBridge })
            .__FORTRESS_NATIVE_BILLING__
        : undefined;
    this._paymentProvider =
      options.paymentProvider ??
      (nativeBridge
        ? new NativeStoreBillingProvider(nativeBridge, this.ledger)
        : new MockCheckoutProvider({
            ledger: this.ledger,
            onCheckoutCompleted: () => {
              this.notifyChange();
            },
          }));

    this.loadPersistedProfile();
    this.seedStarterItems();
    this.applyStarterWalletGrant();
    this.reconcileLoadoutWithOwnership();
    this.persistProfile();

    this.initialized = true;
    this.cachedSnapshot = null;
  }

  // ============================================================================
  // WALLET & LEDGER
  // ============================================================================

  getBalances(): WalletBalances {
    return this.ledger.getBalances();
  }

  getBalance(currency: CurrencyType): number {
    return this.ledger.getBalance(currency);
  }

  getTransactions(): readonly LedgerTransaction[] {
    return this.ledger.getTransactions();
  }

  // ============================================================================
  // OWNERSHIP & WARDROBE LOADOUT
  // ============================================================================

  getOwnedCosmeticIds(): string[] {
    return Array.from(this.ownedCosmeticIds);
  }

  ownsCosmetic(itemId: string): boolean {
    return this.ownedCosmeticIds.has(itemId);
  }

  getUnlockedWeaponIds(): WeaponId[] {
    return Array.from(this.unlockedWeaponIds);
  }

  isWeaponUnlocked(weaponId: WeaponId): boolean {
    return this.unlockedWeaponIds.has(weaponId);
  }

  /**
   * Unlocks a medieval weapon strictly with earned Gold (ZERO Gems allowed — Zero-P2W!).
   */
  unlockWeapon(weaponId: WeaponId, idempotencyKey?: string): UnlockWeaponResult {
    return this.runBatched(() => {
      let weaponCfg;
      try {
        weaponCfg = getWeaponConfig(weaponId);
      } catch {
        return {
          success: false,
          weaponId,
          goldSpent: 0,
          error: 'WEAPON_NOT_FOUND' as const,
          message: `Weapon "${weaponId}" does not exist.`,
        };
      }

      if (this.unlockedWeaponIds.has(weaponId)) {
        return {
          success: false,
          weaponId,
          goldSpent: 0,
          error: 'ALREADY_UNLOCKED' as const,
          message: `"${weaponCfg.name}" is already forged in your Armory.`,
        };
      }

      const goldCost = Math.max(0, Math.floor(weaponCfg.unlockGold ?? 0));
      if (goldCost === 0) {
        this.unlockedWeaponIds.add(weaponId);
        this.persistProfile();
        this.notifyChange();
        return {
          success: true,
          weaponId,
          goldSpent: 0,
          message: `Unlocked starter weapon "${weaponCfg.name}".`,
        };
      }

      const key =
        idempotencyKey && idempotencyKey.trim().length > 0
          ? idempotencyKey.trim()
          : `armory:unlock:${weaponId}`;
      const debit = this.ledger.debit({
        itemId: `weapon:${weaponId}`,
        currency: 'gold',
        amount: goldCost,
        idempotencyKey: key,
        reason: `Armory weapon forge: ${weaponCfg.name}`,
      });

      if (debit.duplicate) {
        this.unlockedWeaponIds.add(weaponId);
        this.persistProfile();
        this.notifyChange();
        return {
          success: false,
          weaponId,
          goldSpent: 0,
          error: 'ALREADY_UNLOCKED' as const,
          message: `"${weaponCfg.name}" was already unlocked.`,
        };
      }

      if (debit.error === 'INSUFFICIENT_FUNDS') {
        return {
          success: false,
          weaponId,
          goldSpent: 0,
          error: 'INSUFFICIENT_FUNDS' as const,
          message: `Need ${goldCost} Gold to forge "${weaponCfg.name}" (have ${debit.balance} Gold).`,
        };
      }

      if (!debit.applied) {
        return {
          success: false,
          weaponId,
          goldSpent: 0,
          error: 'LEDGER_ERROR' as const,
          message: `Could not unlock "${weaponCfg.name}".`,
        };
      }

      this.unlockedWeaponIds.add(weaponId);
      this.persistProfile();
      this.notifyChange();
      return {
        success: true,
        weaponId,
        goldSpent: goldCost,
        message: `Forged "${weaponCfg.name}" for ${goldCost} Gold!`,
      };
    });
  }

  grantCosmetic(itemId: string): boolean {
    return this.grantCosmeticInternal(itemId, true);
  }

  getLoadout(): CosmeticLoadout {
    return {
      ...this.loadout,
      emoteIds: [...this.loadout.emoteIds],
    };
  }

  isEquipped(itemId: string): boolean {
    if (!this.ownedCosmeticIds.has(itemId)) return false;
    const item = this.store.getItem(itemId);
    if (!item) return false;

    switch (item.category) {
      case 'character_skin':
        return this.loadout.characterSkinId === item.id;
      case 'weapon_skin':
        return this.loadout.weaponSkinId === item.id;
      case 'trail':
        return this.loadout.trailId === item.id;
      case 'explosion':
        return this.loadout.explosionId === item.id;
      case 'kill_banner':
        return this.loadout.killBannerId === item.id;
      case 'courtyard_theme':
        return (this.loadout.courtyardThemeId ?? DEFAULT_COSMETIC_LOADOUT.courtyardThemeId) === item.id;
      case 'companion_relic':
        return (this.loadout.companionId ?? DEFAULT_COSMETIC_LOADOUT.companionId) === item.id;
      case 'emote': {
        const emoteId = parseEmoteIdFromItemId(item.id);
        return emoteId !== null && this.loadout.emoteIds.includes(emoteId);
      }
    }
  }

  /**
   * Equips a cosmetic item into the player's active CosmeticLoadout.
   * Strictly validates item existence and ownership before mutating loadout.
   */
  equipCosmetic(itemId: string): EquipCosmeticResult {
    const item = this.store.getItem(itemId);
    if (!item) {
      return {
        success: false,
        loadout: this.getLoadout(),
        error: 'ITEM_NOT_FOUND',
        message: `Cosmetic "${itemId}" does not exist.`,
      };
    }

    if (!this.ownedCosmeticIds.has(item.id)) {
      return {
        success: false,
        item,
        loadout: this.getLoadout(),
        error: 'NOT_OWNED',
        message: `You must own "${item.name}" before equipping it.`,
      };
    }

    switch (item.category) {
      case 'character_skin':
        this.loadout.characterSkinId = item.id;
        break;
      case 'weapon_skin':
        this.loadout.weaponSkinId = item.id;
        break;
      case 'trail':
        this.loadout.trailId = item.id;
        break;
      case 'explosion':
        this.loadout.explosionId = item.id;
        break;
      case 'kill_banner':
        this.loadout.killBannerId = item.id;
        break;
      case 'courtyard_theme':
        this.loadout.courtyardThemeId = item.id;
        break;
      case 'companion_relic':
        this.loadout.companionId = item.id;
        break;
      case 'emote': {
        const emoteId = parseEmoteIdFromItemId(item.id);
        if (!emoteId) {
          return {
            success: false,
            item,
            loadout: this.getLoadout(),
            error: 'INVALID_EMOTE',
            message: `Invalid emote identifier "${item.id}".`,
          };
        }
        if (!this.loadout.emoteIds.includes(emoteId)) {
          this.loadout.emoteIds = [...this.loadout.emoteIds, emoteId];
        }
        break;
      }
    }

    this.persistProfile();
    this.notifyChange();

    return {
      success: true,
      item,
      loadout: this.getLoadout(),
      message: `Equipped "${item.name}".`,
    };
  }

  // ============================================================================
  // STORE & GEM CHECKOUT
  // ============================================================================

  purchaseItem(itemId: string, idempotencyKey?: string): StorePurchaseResult {
    return this.runBatched(() => this.store.purchaseItem(itemId, idempotencyKey));
  }

  async startGemCheckout(bundleId: string, idempotencyKey?: string): Promise<CheckoutSession> {
    const bundle = this.store.getGemBundle(bundleId);
    if (!bundle) {
      throw new Error(`Unknown gem bundle: "${bundleId}"`);
    }
    return this.paymentProvider.startCheckout(bundle, idempotencyKey);
  }

  async startGemBundleCheckout(
    bundle: GemBundle,
    idempotencyKey?: string,
  ): Promise<CheckoutSession> {
    return this.paymentProvider.startCheckout(bundle, idempotencyKey);
  }

  async completeGemCheckout(
    sessionId: string,
    outcome: CheckoutOutcome,
  ): Promise<CheckoutResult> {
    const result = await this.paymentProvider.completeCheckout(sessionId, outcome);
    this.notifyChange();
    return result;
  }

  /**
   * Switches from default web provider to NativeStoreBillingProvider once Capacitor / RevenueCat
   * finishes installing `window.__FORTRESS_NATIVE_BILLING__` during native app startup.
   */
  refreshNativeBillingProvider(): void {
    if (this.hasCustomPaymentProvider || typeof window === 'undefined') return;
    const nativeBridge = (
      window as unknown as { __FORTRESS_NATIVE_BILLING__?: NativeBillingBridge }
    ).__FORTRESS_NATIVE_BILLING__;
    if (nativeBridge && !(this._paymentProvider instanceof NativeStoreBillingProvider)) {
      this._paymentProvider = new NativeStoreBillingProvider(nativeBridge, this.ledger);
      this.notifyChange();
    }
  }

  /**
   * Restores previous store purchases (mandatory for Apple App Store Guideline 3.1.1 & Google Play Billing)
   * and reconciles all owned cosmetics, Armory unlocks, and Battle Pass entitlements from the ledger.
   */
  async restorePurchases(): Promise<RestorePurchasesResult> {
    const providerResult: RestorePurchasesResult = this.paymentProvider.restorePurchases
      ? await this.paymentProvider.restorePurchases()
      : {
          success: true,
          provider: this.paymentProvider.providerName,
          restoredCount: 0,
          restoredItemIds: [],
          message: 'Account inventory and entitlements reconciled from ledger.',
        };
    this.runBatched(() => {
      this.seedStarterItems();
      this.reconcileLoadoutWithOwnership();
      this.persistProfile();
    });
    return providerResult;
  }

  // ============================================================================
  // BATTLE PASS & QUESTS
  // ============================================================================

  addBattlePassXp(amount: number): AddXpResult {
    return this.battlePass.addXp(amount);
  }

  unlockPremiumBattlePass(idempotencyKey?: string): UnlockPremiumResult {
    return this.runBatched(() => this.battlePass.unlockPremium(idempotencyKey));
  }

  claimBattlePassReward(tier: number, track: BattlePassTrack): ClaimBattlePassResult {
    return this.runBatched(() => this.battlePass.claimReward(tier, track));
  }

  claimQuest(questId: string): QuestClaimResult {
    return this.runBatched(() => this.quests.claimQuest(questId));
  }

  attachEventBus(
    playerUnitIdsProvider: () => Set<string>,
    playerTeam: TeamId = 'alpha',
    bus: TypedEventBus = this.eventBus,
  ): () => void {
    return this.quests.attachEventBus(bus, playerUnitIdsProvider, playerTeam);
  }

  // ============================================================================
  // POST-MATCH REWARD SETTLEMENT
  // ============================================================================

  /**
   * Settles post-match rewards: awards Gold + Battle Pass XP, updates quest progress,
   * and returns a detailed MatchRewardBreakdown for the Post-Match Summary modal.
   */
  settleMatchRewards(
    result: MatchResultInput,
    options: SettleMatchOptions = {},
  ): MatchRewardBreakdown {
    return this.runBatched(() => {
      const matchId =
        options.matchId && options.matchId.trim().length > 0
          ? options.matchId.trim()
          : `match_${Date.now()}_${++this.matchSeq}`;
      const ledgerKey = `match:reward:${matchId}`;

      const sanitizedDamage = Math.max(0, Math.floor(result.damageDealt));
      const sanitizedPitfalls = Math.max(0, Math.floor(result.pitfallKills));
      const sanitizedReactions = Math.max(0, Math.floor(result.elementalReactions));
      const sanitizedHighAngles = Math.max(0, Math.floor(result.highAngleHits));

      if (this.ledger.hasIdempotencyKey(ledgerKey)) {
        const currentTier = this.battlePass.getCurrentTier();
        const currentXp = this.battlePass.getXp();
        const zeroBreakdown: RewardComponentBreakdown = {
          baseMatch: 0,
          victoryBonus: 0,
          damageBonus: 0,
          pitfallBonus: 0,
          elementalBonus: 0,
          highAngleBonus: 0,
          bossBonus: 0,
        };
        return {
          matchId,
          duplicate: true,
          won: result.won,
          goldEarned: 0,
          xpEarned: 0,
          goldBreakdown: zeroBreakdown,
          xpBreakdown: { ...zeroBreakdown },
          battlePass: {
            previousTier: currentTier,
            newTier: currentTier,
            tiersGained: 0,
            previousXp: currentXp,
            newXp: currentXp,
            xpAdded: 0,
          },
          newlyUnlockedTiers: [],
          newlyUnlockedItems: [],
          newlyCompletedQuests: [],
          claimableBattlePassRewards: this.battlePass.getClaimableRewards().length,
          claimableQuestsCount: this.quests.getClaimableQuests().length,
          newBalances: this.ledger.getBalances(),
        };
      }

      const goldBreakdown: RewardComponentBreakdown = {
        baseMatch: 60,
        victoryBonus: result.won ? 100 : 0,
        damageBonus: Math.min(120, Math.floor(sanitizedDamage / 30)),
        pitfallBonus: sanitizedPitfalls * 40,
        elementalBonus: sanitizedReactions * 25,
        highAngleBonus: sanitizedHighAngles * 20,
        bossBonus: result.bossDefeated ? 220 : 0,
      };

      const xpBreakdown: RewardComponentBreakdown = {
        baseMatch: 50,
        victoryBonus: result.won ? 80 : 0,
        damageBonus: Math.min(100, Math.floor(sanitizedDamage / 35)),
        pitfallBonus: sanitizedPitfalls * 35,
        elementalBonus: sanitizedReactions * 20,
        highAngleBonus: sanitizedHighAngles * 15,
        bossBonus: result.bossDefeated ? 180 : 0,
      };

      const goldEarned =
        goldBreakdown.baseMatch +
        goldBreakdown.victoryBonus +
        goldBreakdown.damageBonus +
        goldBreakdown.pitfallBonus +
        goldBreakdown.elementalBonus +
        goldBreakdown.highAngleBonus +
        goldBreakdown.bossBonus;

      const xpEarned =
        xpBreakdown.baseMatch +
        xpBreakdown.victoryBonus +
        xpBreakdown.damageBonus +
        xpBreakdown.pitfallBonus +
        xpBreakdown.elementalBonus +
        xpBreakdown.highAngleBonus +
        xpBreakdown.bossBonus;

      this.ledger.credit({
        itemId: 'match_reward',
        currency: 'gold',
        amount: goldEarned,
        idempotencyKey: ledgerKey,
        reason: result.won ? `Match victory reward (${matchId})` : `Match completion reward (${matchId})`,
      });

      const bpResult = this.battlePass.addXp(xpEarned);

      const newlyUnlockedTiers = this.battlePass
        .getTiers()
        .filter((t) => t.tier > bpResult.previousTier && t.tier <= bpResult.newTier);

      const newlyUnlockedItems: StoreItem[] = [];
      const seenItemIds = new Set<string>();
      const premiumUnlocked = this.battlePass.isPremiumUnlocked();
      for (const tierDef of newlyUnlockedTiers) {
        if (tierDef.freeReward.kind === 'cosmetic' && tierDef.freeReward.itemId) {
          const item = this.store.getItem(tierDef.freeReward.itemId);
          if (item && !seenItemIds.has(item.id)) {
            seenItemIds.add(item.id);
            newlyUnlockedItems.push(item);
          }
        }
        if (
          premiumUnlocked &&
          tierDef.premiumReward.kind === 'cosmetic' &&
          tierDef.premiumReward.itemId
        ) {
          const item = this.store.getItem(tierDef.premiumReward.itemId);
          if (item && !seenItemIds.has(item.id)) {
            seenItemIds.add(item.id);
            newlyUnlockedItems.push(item);
          }
        }
      }

      const applyQuestProgress = options.applyQuestProgress !== false;
      const newlyCompletedQuests = applyQuestProgress
        ? this.quests.recordMatchSummary({
            won: result.won,
            damageDealt: sanitizedDamage,
            pitfallKills: sanitizedPitfalls,
            elementalReactions: sanitizedReactions,
            highAngleHits: sanitizedHighAngles,
            bossDefeated: result.bossDefeated,
          })
        : [];

      return {
        matchId,
        duplicate: false,
        won: result.won,
        goldEarned,
        xpEarned,
        goldBreakdown,
        xpBreakdown,
        battlePass: bpResult,
        newlyUnlockedTiers,
        newlyUnlockedItems,
        newlyCompletedQuests,
        claimableBattlePassRewards: this.battlePass.getClaimableRewards().length,
        claimableQuestsCount: this.quests.getClaimableQuests().length,
        newBalances: this.ledger.getBalances(),
      };
    });
  }

  // ============================================================================
  // REACTIVE SUBSCRIPTION (React useSyncExternalStore / useEffect)
  // ============================================================================

  subscribe = (listener: ProfileListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Returns a stable cached immutable snapshot reference until state mutates.
   * Safe to pass directly into React 18's `useSyncExternalStore(store.subscribe, store.getSnapshot)`.
   */
  getSnapshot = (): ProfileSnapshot => {
    if (this.cachedSnapshot) {
      return this.cachedSnapshot;
    }

    const claimableBp = this.battlePass.getClaimableRewards().length;
    const claimableQuests = this.quests.getClaimableQuests().length;
    const matchesPlayed = this.getMatchesPlayed();

    const snapshot: ProfileSnapshot = Object.freeze({
      version: this.version,
      balances: Object.freeze(this.ledger.getBalances()),
      ownedCosmeticIds: Object.freeze(Array.from(this.ownedCosmeticIds)),
      unlockedWeaponIds: Object.freeze(Array.from(this.unlockedWeaponIds)),
      loadout: Object.freeze({
        ...this.loadout,
        emoteIds: [...this.loadout.emoteIds],
      }),
      battlePass: this.battlePass.getState(),
      quests: Object.freeze(this.quests.getQuestsWithProgress()),
      transactions: this.ledger.getTransactions(),
      claimableBattlePassCount: claimableBp,
      claimableQuestsCount: claimableQuests,
      matchesPlayed,
    });

    this.cachedSnapshot = snapshot;
    return snapshot;
  };

  /**
   * Returns total settled local/PvE matches persisted in the append-only ledger.
   */
  getMatchesPlayed(): number {
    let count = 0;
    for (const tx of this.ledger.getTransactions()) {
      if (tx.itemId === 'match_reward' && tx.delta > 0) {
        count++;
      }
    }
    return count;
  }

  // ============================================================================
  // INTERNAL HELPERS
  // ============================================================================

  private grantCosmeticInternal(itemId: string, notify: boolean): boolean {
    const item = this.store.getItem(itemId);
    if (!item) return false;
    assertZeroP2WItem(item);

    const added = !this.ownedCosmeticIds.has(item.id);
    if (added) {
      this.ownedCosmeticIds.add(item.id);
      this.persistProfile();
      if (notify) {
        this.notifyChange();
      }
    }
    return added;
  }

  private seedStarterItems(): void {
    for (const starter of this.store.getStarterItems()) {
      this.ownedCosmeticIds.add(starter.id);
    }

    // Seed all Rank I (0 Gold) starter weapons + reconcile any Armory Gold unlocks from ledger
    for (const weapon of getAllWeapons()) {
      if ((weapon.unlockGold ?? 0) === 0) {
        this.unlockedWeaponIds.add(weapon.id);
      }
    }

    // Reconcile any store purchases or weapon unlocks already present in the append-only ledger.
    for (const tx of this.ledger.getTransactions()) {
      if (tx.delta < 0 && tx.idempotencyKey.startsWith('store:purchase:')) {
        if (this.store.getItem(tx.itemId)) {
          this.ownedCosmeticIds.add(tx.itemId);
        }
      }
      if (tx.delta < 0 && tx.idempotencyKey.startsWith('armory:unlock:')) {
        const wId = tx.itemId.replace(/^weapon:/, '') as WeaponId;
        if (getAllWeapons().some((w) => w.id === wId)) {
          this.unlockedWeaponIds.add(wId);
        }
      }
    }

    // Reconcile any previously claimed Battle Pass cosmetics so profile ownership stays consistent.
    const bpState = this.battlePass.getState();
    const claimedFreeSet = new Set(bpState.claimedFreeTiers);
    const claimedPremiumSet = new Set(bpState.claimedPremiumTiers);
    for (const tierDef of this.battlePass.getTiers()) {
      if (
        claimedFreeSet.has(tierDef.tier) &&
        tierDef.freeReward.kind === 'cosmetic' &&
        tierDef.freeReward.itemId &&
        this.store.getItem(tierDef.freeReward.itemId)
      ) {
        this.ownedCosmeticIds.add(tierDef.freeReward.itemId);
      }
      if (
        claimedPremiumSet.has(tierDef.tier) &&
        tierDef.premiumReward.kind === 'cosmetic' &&
        tierDef.premiumReward.itemId &&
        this.store.getItem(tierDef.premiumReward.itemId)
      ) {
        this.ownedCosmeticIds.add(tierDef.premiumReward.itemId);
      }
    }
  }

  private applyStarterWalletGrant(): void {
    this.ledger.credit({
      itemId: STARTER_GRANT_ID,
      currency: 'gold',
      amount: STARTER_GOLD_GRANT,
      idempotencyKey: `${STARTER_GRANT_ID}:gold`,
      reason: 'Welcome starter Gold grant',
    });

    this.ledger.credit({
      itemId: STARTER_GRANT_ID,
      currency: 'gems',
      amount: STARTER_GEMS_GRANT,
      idempotencyKey: `${STARTER_GRANT_ID}:gems`,
      reason: 'Welcome starter Gems grant',
    });
  }

  private reconcileLoadoutWithOwnership(): void {
    if (!this.ownedCosmeticIds.has(this.loadout.characterSkinId)) {
      this.loadout.characterSkinId = DEFAULT_COSMETIC_LOADOUT.characterSkinId;
    }
    if (!this.ownedCosmeticIds.has(this.loadout.weaponSkinId)) {
      this.loadout.weaponSkinId = DEFAULT_COSMETIC_LOADOUT.weaponSkinId;
    }
    if (!this.ownedCosmeticIds.has(this.loadout.trailId)) {
      this.loadout.trailId = DEFAULT_COSMETIC_LOADOUT.trailId;
    }
    if (!this.ownedCosmeticIds.has(this.loadout.explosionId)) {
      this.loadout.explosionId = DEFAULT_COSMETIC_LOADOUT.explosionId;
    }
    if (!this.ownedCosmeticIds.has(this.loadout.killBannerId)) {
      this.loadout.killBannerId = DEFAULT_COSMETIC_LOADOUT.killBannerId;
    }
    if (
      !this.loadout.courtyardThemeId ||
      !this.ownedCosmeticIds.has(this.loadout.courtyardThemeId)
    ) {
      this.loadout.courtyardThemeId = DEFAULT_COSMETIC_LOADOUT.courtyardThemeId;
    }
    if (!this.loadout.companionId || !this.ownedCosmeticIds.has(this.loadout.companionId)) {
      this.loadout.companionId = DEFAULT_COSMETIC_LOADOUT.companionId;
    }

    const sanitizedEmotes: EmoteId[] = [];
    for (const emote of this.loadout.emoteIds) {
      if (!VALID_EMOTE_IDS.has(emote)) continue;
      const storeItem = this.store.getItem(`emote_${emote}`);
      if (storeItem && !this.ownedCosmeticIds.has(storeItem.id)) continue;
      if (!sanitizedEmotes.includes(emote)) {
        sanitizedEmotes.push(emote);
      }
    }
    if (sanitizedEmotes.length === 0) {
      sanitizedEmotes.push(...STARTER_FREE_EMOTES);
    }
    this.loadout.emoteIds = sanitizedEmotes;
  }

  private loadPersistedProfile(): void {
    this.ownedCosmeticIds.clear();
    this.unlockedWeaponIds.clear();
    this.loadout = createInitialLoadout();

    const raw = this.storage.getItem(this.profileStorageKey);
    if (!raw) return;

    try {
      const parsed = JSON.parse(raw) as Partial<PersistedProfileData>;
      if (Array.isArray(parsed.ownedCosmeticIds)) {
        for (const id of parsed.ownedCosmeticIds) {
          if (typeof id === 'string' && this.store.getItem(id)) {
            this.ownedCosmeticIds.add(id);
          }
        }
      }

      if (Array.isArray(parsed.unlockedWeaponIds)) {
        const validIds = new Set(getAllWeapons().map((w) => w.id));
        for (const wId of parsed.unlockedWeaponIds) {
          if (typeof wId === 'string' && validIds.has(wId as WeaponId)) {
            this.unlockedWeaponIds.add(wId as WeaponId);
          }
        }
      }

      if (parsed.loadout && typeof parsed.loadout === 'object') {
        const l = parsed.loadout;
        this.loadout = {
          characterSkinId:
            typeof l.characterSkinId === 'string'
              ? l.characterSkinId
              : DEFAULT_COSMETIC_LOADOUT.characterSkinId,
          weaponSkinId:
            typeof l.weaponSkinId === 'string'
              ? l.weaponSkinId
              : DEFAULT_COSMETIC_LOADOUT.weaponSkinId,
          trailId:
            typeof l.trailId === 'string' ? l.trailId : DEFAULT_COSMETIC_LOADOUT.trailId,
          explosionId:
            typeof l.explosionId === 'string'
              ? l.explosionId
              : DEFAULT_COSMETIC_LOADOUT.explosionId,
          emoteIds: Array.isArray(l.emoteIds)
            ? l.emoteIds.filter((e): e is EmoteId => VALID_EMOTE_IDS.has(e as EmoteId))
            : [...STARTER_FREE_EMOTES],
          killBannerId:
            typeof l.killBannerId === 'string'
              ? l.killBannerId
              : DEFAULT_COSMETIC_LOADOUT.killBannerId,
          courtyardThemeId:
            typeof l.courtyardThemeId === 'string'
              ? l.courtyardThemeId
              : DEFAULT_COSMETIC_LOADOUT.courtyardThemeId,
          companionId:
            typeof l.companionId === 'string'
              ? l.companionId
              : DEFAULT_COSMETIC_LOADOUT.companionId,
        };
      }
    } catch {
      // Ignore corrupt profile storage and initialize cleanly.
    }
  }

  private persistProfile(): void {
    const payload: PersistedProfileData = {
      ownedCosmeticIds: Array.from(this.ownedCosmeticIds),
      unlockedWeaponIds: Array.from(this.unlockedWeaponIds),
      loadout: this.getLoadout(),
    };
    this.storage.setItem(this.profileStorageKey, JSON.stringify(payload));
  }

  private runBatched<T>(fn: () => T): T {
    this.batchDepth++;
    try {
      return fn();
    } finally {
      this.batchDepth--;
      if (this.batchDepth === 0 && this.pendingNotify) {
        this.pendingNotify = false;
        this.notifyChange();
      }
    }
  }

  private notifyChange(): void {
    if (!this.initialized) return;
    if (this.batchDepth > 0) {
      this.pendingNotify = true;
      return;
    }
    this.version++;
    this.cachedSnapshot = null;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}

let singletonProfileStore: ProfileStore | null = null;

/**
 * Factory for creating an isolated ProfileStore (ideal for tests and multi-profile scenarios).
 */
export function createProfileStore(
  storage?: StorageAdapter,
  eventBus?: TypedEventBus,
  paymentProvider?: PaymentProvider,
): ProfileStore {
  return new ProfileStore({
    storage: storage ?? createSafeStorage(),
    eventBus: eventBus ?? new TypedEventBus(),
    paymentProvider,
  });
}

/**
 * Returns the shared application ProfileStore singleton (browser localStorage or Node in-memory fallback).
 */
export function getProfileStore(): ProfileStore {
  if (!singletonProfileStore) {
    singletonProfileStore = createProfileStore();
  }
  return singletonProfileStore;
}

/**
 * Resets the singleton instance (primarily for clean test teardown).
 */
export function resetProfileStoreSingleton(): void {
  singletonProfileStore = null;
}
