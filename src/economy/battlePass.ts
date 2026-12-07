// Seasonal Battle Pass progression, premium unlock, and reward claiming service.
// Zero-P2W: rewards are strictly Gold, Gems, and verified Cosmetics.

import battlePassConfigJson from '@config/battlepass.json';
import type { BattlePassReward, CurrencyType, LedgerTransaction } from '@shared/types';
import { createSafeStorage, type CurrencyLedger, type StorageAdapter } from './ledger';

export type BattlePassTrack = 'free' | 'premium';

export type BattlePassRewardItem = BattlePassReward['freeReward'];

export interface BattlePassConfig {
  seasonId: string;
  seasonName: string;
  premiumPriceGems: number;
  tiers: BattlePassReward[];
}

export interface BattlePassState {
  seasonId: string;
  seasonName: string;
  xp: number;
  currentTier: number;
  maxTier: number;
  currentTierXpFloor: number;
  nextTierXp: number;
  progressToNextTier: number;
  premiumUnlocked: boolean;
  premiumPriceGems: number;
  claimedFreeTiers: number[];
  claimedPremiumTiers: number[];
}

export interface AddXpResult {
  previousTier: number;
  newTier: number;
  tiersGained: number;
  previousXp: number;
  newXp: number;
  xpAdded: number;
}

export type UnlockPremiumError = 'ALREADY_UNLOCKED' | 'INSUFFICIENT_FUNDS' | 'LEDGER_ERROR';

export interface DuplicateCosmeticCompensation {
  currency: CurrencyType;
  amount: number;
}

export interface UnlockPremiumResult {
  success: boolean;
  alreadyUnlocked?: boolean;
  unlockedRetroactiveCount?: number;
  transaction?: LedgerTransaction;
  error?: UnlockPremiumError;
  message?: string;
}

export type ClaimBattlePassError =
  | 'INVALID_TIER'
  | 'TIER_NOT_REACHED'
  | 'PREMIUM_REQUIRED'
  | 'ALREADY_CLAIMED'
  | 'INVALID_REWARD'
  | 'LEDGER_ERROR';

export interface ClaimBattlePassResult {
  success: boolean;
  tier?: number;
  track?: BattlePassTrack;
  reward?: BattlePassRewardItem;
  transaction?: LedgerTransaction;
  unlockedItemId?: string;
  duplicateCompensation?: DuplicateCosmeticCompensation;
  error?: ClaimBattlePassError;
  message?: string;
}

export interface ClaimableBattlePassEntry {
  tier: number;
  track: BattlePassTrack;
  reward: BattlePassRewardItem;
}

export interface BattlePassServiceOptions {
  ledger: CurrencyLedger;
  storage?: StorageAdapter;
  storageKey?: string;
  config?: BattlePassConfig;
  hasCosmetic?: (itemId: string) => boolean;
  getDuplicateCosmeticCompensation?: (itemId: string) => DuplicateCosmeticCompensation | null;
  onUnlockCosmetic?: (itemId: string) => void;
  onChange?: () => void;
}

interface PersistedBattlePassData {
  seasonId: string;
  xp: number;
  premiumUnlocked: boolean;
  claimedFreeTiers: number[];
  claimedPremiumTiers: number[];
}

const DEFAULT_BP_STORAGE_KEY = 'fortress_ai:battlepass:v1';

export function loadDefaultBattlePassConfig(): BattlePassConfig {
  const raw = battlePassConfigJson as BattlePassConfig;
  const tiers = raw.tiers
    .map((t) => ({
      tier: t.tier,
      xpRequired: t.xpRequired,
      freeReward: { ...t.freeReward },
      premiumReward: { ...t.premiumReward },
    }))
    .sort((a, b) => a.tier - b.tier);

  return {
    seasonId: raw.seasonId,
    seasonName: raw.seasonName,
    premiumPriceGems: raw.premiumPriceGems,
    tiers,
  };
}

export class BattlePassService {
  private readonly ledger: CurrencyLedger;
  private readonly storage: StorageAdapter;
  private readonly storageKey: string;
  private readonly config: BattlePassConfig;
  private readonly tiersByNumber = new Map<number, BattlePassReward>();
  private readonly hasCosmetic?: (itemId: string) => boolean;
  private readonly resolveDuplicateCompensation?: (
    itemId: string,
  ) => DuplicateCosmeticCompensation | null;
  private readonly onUnlockCosmetic?: (itemId: string) => void;
  private readonly onChange?: () => void;

  private xp = 0;
  private premiumUnlocked = false;
  private claimedFreeTiers = new Set<number>();
  private claimedPremiumTiers = new Set<number>();

  constructor(options: BattlePassServiceOptions) {
    this.ledger = options.ledger;
    this.storage = options.storage ?? createSafeStorage();
    this.storageKey = options.storageKey ?? DEFAULT_BP_STORAGE_KEY;
    this.config = options.config ?? loadDefaultBattlePassConfig();
    this.hasCosmetic = options.hasCosmetic;
    this.resolveDuplicateCompensation = options.getDuplicateCosmeticCompensation;
    this.onUnlockCosmetic = options.onUnlockCosmetic;
    this.onChange = options.onChange;

    for (const tierDef of this.config.tiers) {
      this.tiersByNumber.set(tierDef.tier, tierDef);
    }

    this.reload();
  }

  getSeasonId(): string {
    return this.config.seasonId;
  }

  getSeasonName(): string {
    return this.config.seasonName;
  }

  getPremiumPriceGems(): number {
    return this.config.premiumPriceGems;
  }

  getTiers(): readonly BattlePassReward[] {
    return this.config.tiers;
  }

  getMaxTier(): number {
    return this.config.tiers.length > 0
      ? this.config.tiers[this.config.tiers.length - 1].tier
      : 0;
  }

  getXp(): number {
    return this.xp;
  }

  isPremiumUnlocked(): boolean {
    return this.premiumUnlocked;
  }

  getDuplicateCosmeticCompensation(itemId: string): DuplicateCosmeticCompensation | null {
    const compensation = this.resolveDuplicateCompensation?.(itemId) ?? null;
    if (!compensation || !Number.isInteger(compensation.amount) || compensation.amount <= 0) {
      return null;
    }
    return { ...compensation };
  }

  computeTierForXp(xp: number): number {
    let tier = 0;
    for (const entry of this.config.tiers) {
      if (xp >= entry.xpRequired) {
        tier = entry.tier;
      } else {
        break;
      }
    }
    return tier;
  }

  getCurrentTier(): number {
    return this.computeTierForXp(this.xp);
  }

  getState(): BattlePassState {
    const currentTier = this.getCurrentTier();
    const maxTier = this.getMaxTier();
    const currentTierDef = this.tiersByNumber.get(currentTier);
    const nextTierDef = this.tiersByNumber.get(currentTier + 1);

    const currentTierXpFloor = currentTierDef ? currentTierDef.xpRequired : 0;
    const nextTierXp = nextTierDef ? nextTierDef.xpRequired : currentTierXpFloor;

    let progressToNextTier = 1;
    if (nextTierDef) {
      const span = Math.max(1, nextTierXp - currentTierXpFloor);
      progressToNextTier = Math.max(0, Math.min(1, (this.xp - currentTierXpFloor) / span));
    }

    return {
      seasonId: this.config.seasonId,
      seasonName: this.config.seasonName,
      xp: this.xp,
      currentTier,
      maxTier,
      currentTierXpFloor,
      nextTierXp,
      progressToNextTier,
      premiumUnlocked: this.premiumUnlocked,
      premiumPriceGems: this.config.premiumPriceGems,
      claimedFreeTiers: Array.from(this.claimedFreeTiers).sort((a, b) => a - b),
      claimedPremiumTiers: Array.from(this.claimedPremiumTiers).sort((a, b) => a - b),
    };
  }

  isRewardClaimed(tier: number, track: BattlePassTrack): boolean {
    return track === 'free'
      ? this.claimedFreeTiers.has(tier)
      : this.claimedPremiumTiers.has(tier);
  }

  canClaimReward(tier: number, track: BattlePassTrack): boolean {
    if (!this.tiersByNumber.has(tier)) return false;
    if (this.getCurrentTier() < tier) return false;
    if (track === 'premium' && !this.premiumUnlocked) return false;
    return !this.isRewardClaimed(tier, track);
  }

  getClaimableRewards(): ClaimableBattlePassEntry[] {
    const currentTier = this.getCurrentTier();
    const claimable: ClaimableBattlePassEntry[] = [];

    for (const entry of this.config.tiers) {
      if (entry.tier > currentTier) break;
      if (!this.claimedFreeTiers.has(entry.tier)) {
        claimable.push({ tier: entry.tier, track: 'free', reward: { ...entry.freeReward } });
      }
      if (this.premiumUnlocked && !this.claimedPremiumTiers.has(entry.tier)) {
        claimable.push({ tier: entry.tier, track: 'premium', reward: { ...entry.premiumReward } });
      }
    }

    return claimable;
  }

  /**
   * Adds Battle Pass XP and returns tier progression delta.
   */
  addXp(amount: number): AddXpResult {
    const previousXp = this.xp;
    const previousTier = this.computeTierForXp(previousXp);

    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        previousTier,
        newTier: previousTier,
        tiersGained: 0,
        previousXp,
        newXp: previousXp,
        xpAdded: 0,
      };
    }

    const xpAdded = Math.floor(amount);
    if (xpAdded <= 0) {
      return {
        previousTier,
        newTier: previousTier,
        tiersGained: 0,
        previousXp,
        newXp: previousXp,
        xpAdded: 0,
      };
    }

    this.xp += xpAdded;
    const newTier = this.computeTierForXp(this.xp);
    const tiersGained = Math.max(0, newTier - previousTier);

    this.persist();
    this.onChange?.();

    return {
      previousTier,
      newTier,
      tiersGained,
      previousXp,
      newXp: this.xp,
      xpAdded,
    };
  }

  /**
   * Unlocks the Premium Battle Pass track by debiting `premiumPriceGems` from the ledger.
   */
  unlockPremium(idempotencyKey?: string): UnlockPremiumResult {
    if (this.premiumUnlocked) {
      return {
        success: false,
        alreadyUnlocked: true,
        error: 'ALREADY_UNLOCKED',
        message: `${this.config.seasonName} Premium Pass is already unlocked.`,
      };
    }

    const effectiveKey =
      idempotencyKey && idempotencyKey.trim().length > 0
        ? idempotencyKey.trim()
        : `battlepass:premium:${this.config.seasonId}`;

    const debitResult = this.ledger.debit({
      itemId: `battlepass_premium_${this.config.seasonId}`,
      currency: 'gems',
      amount: this.config.premiumPriceGems,
      idempotencyKey: effectiveKey,
      reason: `Unlock ${this.config.seasonName} Premium Battle Pass`,
    });

    if (debitResult.error === 'INSUFFICIENT_FUNDS') {
      return {
        success: false,
        error: 'INSUFFICIENT_FUNDS',
        message: `Need ${this.config.premiumPriceGems} Gems to unlock Premium Pass (have ${debitResult.balance}).`,
      };
    }

    if (!debitResult.applied && !debitResult.duplicate) {
      return {
        success: false,
        error: 'LEDGER_ERROR',
        message: `Unable to unlock Premium Pass (${debitResult.error ?? 'UNKNOWN_ERROR'}).`,
      };
    }

    this.premiumUnlocked = true;
    this.persist();
    this.onChange?.();

    const unlockedRetroactiveCount = this.getClaimableRewards().filter(
      (entry) => entry.track === 'premium',
    ).length;

    const message =
      unlockedRetroactiveCount > 0
        ? `Unlocked ${this.config.seasonName} Premium Battle Pass! ${unlockedRetroactiveCount} previous Premium reward${unlockedRetroactiveCount === 1 ? ' is' : 's are'} now ready to claim.`
        : `Unlocked ${this.config.seasonName} Premium Battle Pass! Earn XP to unlock and claim Premium rewards.`;

    return {
      success: true,
      unlockedRetroactiveCount,
      transaction: debitResult.transaction,
      message,
    };
  }

  /**
   * Claims a Free or Premium reward for a reached tier.
   * Grants Gold/Gems via CurrencyLedger (idempotent) or unlocks a cosmetic via callback.
   */
  claimReward(tier: number, track: BattlePassTrack): ClaimBattlePassResult {
    const tierDef = this.tiersByNumber.get(tier);
    if (!tierDef) {
      return {
        success: false,
        error: 'INVALID_TIER',
        message: `Battle Pass tier ${tier} does not exist.`,
      };
    }

    if (this.getCurrentTier() < tier) {
      return {
        success: false,
        error: 'TIER_NOT_REACHED',
        message: `Reach Tier ${tier} (${tierDef.xpRequired} XP) before claiming this reward.`,
      };
    }

    if (track === 'premium' && !this.premiumUnlocked) {
      return {
        success: false,
        error: 'PREMIUM_REQUIRED',
        message: 'Unlock the Premium Battle Pass to claim Premium track rewards.',
      };
    }

    if (this.isRewardClaimed(tier, track)) {
      return {
        success: false,
        error: 'ALREADY_CLAIMED',
        message: `Tier ${tier} (${track}) reward has already been claimed.`,
      };
    }

    const reward = track === 'free' ? tierDef.freeReward : tierDef.premiumReward;
    const claimedSet = track === 'free' ? this.claimedFreeTiers : this.claimedPremiumTiers;

    if (reward.kind === 'gold' || reward.kind === 'gems') {
      const amount = reward.amount ?? 0;
      if (!Number.isInteger(amount) || amount <= 0) {
        return {
          success: false,
          error: 'INVALID_REWARD',
          message: `Invalid currency amount on Tier ${tier} (${track}).`,
        };
      }

      const creditResult = this.ledger.credit({
        itemId: `bp_${this.config.seasonId}_tier_${tier}_${track}`,
        currency: reward.kind,
        amount,
        idempotencyKey: `bp:${this.config.seasonId}:tier_${tier}:${track}`,
        reason: `Battle Pass Tier ${tier} (${track}): ${reward.label}`,
      });

      if (!creditResult.applied && !creditResult.duplicate) {
        return {
          success: false,
          error: 'LEDGER_ERROR',
          message: `Failed to credit Battle Pass reward (${creditResult.error ?? 'UNKNOWN_ERROR'}).`,
        };
      }

      claimedSet.add(tier);
      this.persist();
      this.onChange?.();

      return {
        success: true,
        tier,
        track,
        reward: { ...reward },
        transaction: creditResult.transaction,
        message: `Claimed ${reward.label}!`,
      };
    }

    if (reward.kind === 'cosmetic') {
      if (!reward.itemId) {
        return {
          success: false,
          error: 'INVALID_REWARD',
          message: `Missing cosmetic itemId on Tier ${tier} (${track}).`,
        };
      }

      const alreadyOwned = Boolean(this.hasCosmetic?.(reward.itemId));
      if (alreadyOwned) {
        const compensation = this.getDuplicateCosmeticCompensation(reward.itemId);
        if (compensation) {
          const creditResult = this.ledger.credit({
            itemId: `bp_${this.config.seasonId}_tier_${tier}_${track}_dup`,
            currency: compensation.currency,
            amount: compensation.amount,
            idempotencyKey: `bp:${this.config.seasonId}:tier_${tier}:${track}:dup`,
            reason: `Battle Pass Tier ${tier} (${track}) duplicate cosmetic refund: ${reward.label}`,
          });

          if (!creditResult.applied && !creditResult.duplicate) {
            return {
              success: false,
              error: 'LEDGER_ERROR',
              message: `Failed to credit duplicate Battle Pass refund (${creditResult.error ?? 'UNKNOWN_ERROR'}).`,
            };
          }

          claimedSet.add(tier);
          this.persist();
          this.onChange?.();

          const currencyLabel = compensation.currency === 'gems' ? 'Gems' : 'Gold';
          return {
            success: true,
            tier,
            track,
            reward: { ...reward },
            unlockedItemId: reward.itemId,
            duplicateCompensation: compensation,
            transaction: creditResult.transaction,
            message: `Already owned ${reward.label} — refunded +${compensation.amount.toLocaleString()} ${currencyLabel}!`,
          };
        }

        claimedSet.add(tier);
        this.persist();
        this.onChange?.();

        return {
          success: true,
          tier,
          track,
          reward: { ...reward },
          unlockedItemId: reward.itemId,
          message: `${reward.label} is already in your Wardrobe!`,
        };
      }

      this.onUnlockCosmetic?.(reward.itemId);
      claimedSet.add(tier);
      this.persist();
      this.onChange?.();

      return {
        success: true,
        tier,
        track,
        reward: { ...reward },
        unlockedItemId: reward.itemId,
        message: `Unlocked ${reward.label}!`,
      };
    }

    return {
      success: false,
      error: 'INVALID_REWARD',
      message: `Unsupported reward kind on Tier ${tier} (${track}).`,
    };
  }

  reload(): void {
    this.xp = 0;
    this.premiumUnlocked = false;
    this.claimedFreeTiers.clear();
    this.claimedPremiumTiers.clear();

    const raw = this.storage.getItem(this.storageKey);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<PersistedBattlePassData>;
        if (!parsed.seasonId || parsed.seasonId === this.config.seasonId) {
          if (typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) && parsed.xp >= 0) {
            this.xp = Math.floor(parsed.xp);
          }
          if (typeof parsed.premiumUnlocked === 'boolean') {
            this.premiumUnlocked = parsed.premiumUnlocked;
          }
          if (Array.isArray(parsed.claimedFreeTiers)) {
            for (const t of parsed.claimedFreeTiers) {
              if (typeof t === 'number' && this.tiersByNumber.has(t)) {
                this.claimedFreeTiers.add(t);
              }
            }
          }
          if (Array.isArray(parsed.claimedPremiumTiers)) {
            for (const t of parsed.claimedPremiumTiers) {
              if (typeof t === 'number' && this.tiersByNumber.has(t)) {
                this.claimedPremiumTiers.add(t);
              }
            }
          }
        }
      } catch {
        // Ignore corrupt persisted state and start fresh.
      }
    }

    // Reconcile paid Premium Pass from the append-only ledger if local BP state was ever reset.
    if (
      !this.premiumUnlocked &&
      this.ledger.hasIdempotencyKey(`battlepass:premium:${this.config.seasonId}`)
    ) {
      this.premiumUnlocked = true;
      this.persist();
    }
  }

  private persist(): void {
    const payload: PersistedBattlePassData = {
      seasonId: this.config.seasonId,
      xp: this.xp,
      premiumUnlocked: this.premiumUnlocked,
      claimedFreeTiers: Array.from(this.claimedFreeTiers).sort((a, b) => a - b),
      claimedPremiumTiers: Array.from(this.claimedPremiumTiers).sort((a, b) => a - b),
    };
    this.storage.setItem(this.storageKey, JSON.stringify(payload));
  }
}
