// Barrel exports for Fortress Battle Zero-P2W Economy & Ethical Monetization module.

export {
  CurrencyLedger,
  createMemoryStorage,
  createSafeStorage,
  type CurrencyLedgerOptions,
  type LedgerCreditInput,
  type LedgerDebitInput,
  type LedgerErrorCode,
  type LedgerRecordInput,
  type LedgerRecordResult,
  type StorageAdapter,
  type WalletBalances,
} from './ledger';

export {
  MockCheckoutProvider,
  NativeStoreBillingProvider,
  detectBillingPlatform,
  type BillingPlatform,
  type CheckoutOutcome,
  type CheckoutResult,
  type CheckoutSession,
  type MockCheckoutProviderOptions,
  type NativeBillingBridge,
  type PaymentProvider,
  type RestorePurchasesResult,
} from './paymentProvider';

export {
  fetchLocalizedStoreProducts,
  getCachedLocalizedStorePrices,
  getCapacitorPlatform,
  identifyRevenueCatUser,
  initializeNativeMobileShell,
  isCapacitorNativeApp,
  triggerNativeHaptic,
  type LocalizedStorePrice,
} from './revenueCatBridge';

export {
  ALLOWED_COSMETIC_ITEM_KEYS,
  FORBIDDEN_P2W_STAT_KEYS,
  StoreService,
  ZeroP2WViolationError,
  assertZeroP2WItem,
  loadDefaultStoreCatalog,
  type StoreCatalog,
  type StoreOwnershipPort,
  type StorePurchaseError,
  type StorePurchaseResult,
  type StoreServiceOptions,
} from './store';

export {
  BattlePassService,
  loadDefaultBattlePassConfig,
  type AddXpResult,
  type BattlePassConfig,
  type BattlePassRewardItem,
  type BattlePassState,
  type BattlePassTrack,
  type ClaimBattlePassError,
  type ClaimBattlePassResult,
  type ClaimableBattlePassEntry,
  type DuplicateCosmeticCompensation,
  type BattlePassServiceOptions,
  type UnlockPremiumError,
  type UnlockPremiumResult,
} from './battlePass';

export {
  QuestService,
  getQuestResetTimers,
  getUtcDailyPeriodKey,
  getUtcWeeklyPeriodKey,
  loadDefaultQuestDefinitions,
  type ClaimQuestError,
  type MatchQuestSummary,
  type QuestClaimResult,
  type QuestMetric,
  type QuestResetTimers,
  type QuestServiceOptions,
  type QuestWithProgress,
} from './quests';

export {
  ProfileStore,
  STARTER_GEMS_GRANT,
  STARTER_GOLD_GRANT,
  STARTER_GRANT_ID,
  createProfileStore,
  getProfileStore,
  resetProfileStoreSingleton,
  type EquipCosmeticError,
  type EquipCosmeticResult,
  type MatchResultInput,
  type MatchRewardBreakdown,
  type ProfileListener,
  type ProfileSnapshot,
  type ProfileStoreOptions,
  type RewardComponentBreakdown,
  type SettleMatchOptions,
} from './profileStore';
