// Zero-P2W Cosmetic Store catalog & purchase service.
// Every catalog item is runtime-validated to contain strictly cosmetic fields and ZERO gameplay stats.

import storeConfigJson from '@config/store.json';
import type { TypedEventBus } from '@shared/events';
import type {
  CosmeticCategory,
  CurrencyType,
  GemBundle,
  LedgerTransaction,
  RarityTier,
  StoreItem,
} from '@shared/types';
import type { CurrencyLedger } from './ledger';

export const FORBIDDEN_P2W_STAT_KEYS: readonly string[] = [
  'damage',
  'basedamage',
  'damagebonus',
  'damagemultiplier',
  'hp',
  'maxhp',
  'hpbonus',
  'health',
  'shield',
  'shieldhp',
  'armor',
  'defense',
  'defensebonus',
  'ap',
  'maxap',
  'apcost',
  'apbonus',
  'turndelay',
  'extraturn',
  'power',
  'powerbonus',
  'speed',
  'speedmultiplier',
  'movespeed',
  'crit',
  'critchance',
  'critdamage',
  'attack',
  'attackbonus',
  'windresist',
  'windreduction',
  'blastradius',
  'carveradius',
  'gravityfactor',
  'stats',
  'statbonuses',
  'combatmodifiers',
  'gameplayeffect',
];

const FORBIDDEN_KEY_SET = new Set(FORBIDDEN_P2W_STAT_KEYS);

export const ALLOWED_COSMETIC_ITEM_KEYS: readonly string[] = [
  'id',
  'name',
  'description',
  'category',
  'rarity',
  'currency',
  'price',
  'assetId',
  'featured',
  'previewColor',
  'skinTheme',
  'archetypeTag',
];

const ALLOWED_KEY_SET = new Set(ALLOWED_COSMETIC_ITEM_KEYS);

const VALID_CATEGORIES = new Set<CosmeticCategory>([
  'character_skin',
  'weapon_skin',
  'trail',
  'explosion',
  'emote',
  'kill_banner',
  'courtyard_theme',
  'companion_relic',
]);

const VALID_RARITIES = new Set<RarityTier>(['common', 'rare', 'epic', 'legendary', 'mythic']);
const VALID_CURRENCIES = new Set<CurrencyType>(['gold', 'gems']);

export class ZeroP2WViolationError extends Error {
  readonly itemId: string;
  readonly offendingKey: string;

  constructor(itemId: string, offendingKey: string, detail: string) {
    super(`Zero-P2W violation on store item "${itemId}" (key "${offendingKey}"): ${detail}`);
    this.name = 'ZeroP2WViolationError';
    this.itemId = itemId;
    this.offendingKey = offendingKey;
  }
}

function scanObjectForForbiddenKeys(itemId: string, value: unknown, pathPrefix = ''): void {
  if (typeof value !== 'object' || value === null) return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanObjectForForbiddenKeys(itemId, value[i], `${pathPrefix}[${i}]`);
    }
    return;
  }

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const normalized = key.toLowerCase();
    const fullKey = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (FORBIDDEN_KEY_SET.has(normalized)) {
      throw new ZeroP2WViolationError(
        itemId,
        fullKey,
        'Gameplay stat fields are strictly prohibited in cosmetic store items.',
      );
    }
    if (typeof nested === 'object' && nested !== null) {
      scanObjectForForbiddenKeys(itemId, nested, fullKey);
    }
  }
}

/**
 * Runtime Zero-P2W validator.
 * Throws ZeroP2WViolationError if any gameplay stat key or unapproved field exists on a store item.
 */
export function assertZeroP2WItem(item: unknown): asserts item is StoreItem {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) {
    throw new ZeroP2WViolationError('unknown', '<root>', 'Store item must be a plain object.');
  }

  const record = item as Record<string, unknown>;
  const itemId = typeof record.id === 'string' && record.id.length > 0 ? record.id : 'unknown';

  // 1. Deep scan for forbidden combat / stat keys (case-insensitive)
  scanObjectForForbiddenKeys(itemId, record);

  // 2. Enforce strict cosmetic-only schema allowlist
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEY_SET.has(key)) {
      throw new ZeroP2WViolationError(
        itemId,
        key,
        `Unapproved field "${key}" is not part of the frozen cosmetic StoreItem schema.`,
      );
    }
  }

  // 3. Validate required cosmetic metadata
  if (typeof record.id !== 'string' || record.id.trim().length === 0) {
    throw new ZeroP2WViolationError(itemId, 'id', 'Store item id must be a non-empty string.');
  }
  if (typeof record.name !== 'string' || record.name.trim().length === 0) {
    throw new ZeroP2WViolationError(itemId, 'name', 'Store item name must be a non-empty string.');
  }
  if (!VALID_CATEGORIES.has(record.category as CosmeticCategory)) {
    throw new ZeroP2WViolationError(
      itemId,
      'category',
      `Category "${String(record.category)}" is not a strictly cosmetic category.`,
    );
  }
  if (!VALID_RARITIES.has(record.rarity as RarityTier)) {
    throw new ZeroP2WViolationError(itemId, 'rarity', `Invalid rarity "${String(record.rarity)}".`);
  }
  if (!VALID_CURRENCIES.has(record.currency as CurrencyType)) {
    throw new ZeroP2WViolationError(
      itemId,
      'currency',
      `Invalid currency "${String(record.currency)}".`,
    );
  }
  if (typeof record.price !== 'number' || !Number.isInteger(record.price) || record.price < 0) {
    throw new ZeroP2WViolationError(
      itemId,
      'price',
      'Store item price must be a non-negative integer.',
    );
  }
}

export interface StoreCatalog {
  items: StoreItem[];
  gemBundles: GemBundle[];
}

export interface StoreOwnershipPort {
  hasItem(itemId: string): boolean;
  grantItem(itemId: string): void;
  getOwnedItemIds(): ReadonlySet<string>;
}

export type StorePurchaseError =
  | 'ITEM_NOT_FOUND'
  | 'ALREADY_OWNED'
  | 'INSUFFICIENT_FUNDS'
  | 'LEDGER_ERROR';

export interface StorePurchaseResult {
  success: boolean;
  item?: StoreItem;
  transaction?: LedgerTransaction;
  duplicate?: boolean;
  error?: StorePurchaseError;
  message?: string;
}

export interface StoreServiceOptions {
  ledger: CurrencyLedger;
  ownership?: StoreOwnershipPort;
  eventBus?: TypedEventBus;
  catalog?: StoreCatalog;
  onChange?: () => void;
}

export function loadDefaultStoreCatalog(): StoreCatalog {
  const raw = storeConfigJson as StoreCatalog;
  const items = raw.items.map((item) => {
    const copy = { ...item };
    assertZeroP2WItem(copy);
    return copy;
  });
  const gemBundles = raw.gemBundles.map((bundle) => ({ ...bundle }));
  return { items, gemBundles };
}

function createDefaultOwnershipPort(items: readonly StoreItem[]): StoreOwnershipPort {
  const owned = new Set<string>();
  for (const item of items) {
    if (item.price === 0) {
      owned.add(item.id);
    }
  }
  return {
    hasItem(itemId: string): boolean {
      return owned.has(itemId);
    },
    grantItem(itemId: string): void {
      owned.add(itemId);
    },
    getOwnedItemIds(): ReadonlySet<string> {
      return owned;
    },
  };
}

export class StoreService {
  private readonly ledger: CurrencyLedger;
  private readonly ownership: StoreOwnershipPort;
  private readonly eventBus?: TypedEventBus;
  private readonly onChange?: () => void;
  private readonly items: StoreItem[];
  private readonly itemsById = new Map<string, StoreItem>();
  private readonly gemBundles: GemBundle[];
  private readonly bundlesById = new Map<string, GemBundle>();

  constructor(options: StoreServiceOptions) {
    this.ledger = options.ledger;
    this.eventBus = options.eventBus;
    this.onChange = options.onChange;

    const catalog = options.catalog ?? loadDefaultStoreCatalog();
    this.items = catalog.items.map((item) => {
      const copy = { ...item };
      assertZeroP2WItem(copy);
      return Object.freeze(copy);
    });

    for (const item of this.items) {
      this.itemsById.set(item.id, item);
    }

    this.gemBundles = catalog.gemBundles.map((bundle) => Object.freeze({ ...bundle }));
    for (const bundle of this.gemBundles) {
      this.bundlesById.set(bundle.id, bundle);
    }

    this.ownership = options.ownership ?? createDefaultOwnershipPort(this.items);
  }

  getAllItems(): readonly StoreItem[] {
    return this.items;
  }

  getItemsByCategory(category: CosmeticCategory): StoreItem[] {
    return this.items.filter((item) => item.category === category);
  }

  getFeaturedItems(): StoreItem[] {
    return this.items.filter((item) => item.featured === true);
  }

  getStarterItems(): StoreItem[] {
    return this.items.filter((item) => item.price === 0);
  }

  getItem(itemId: string): StoreItem | undefined {
    return this.itemsById.get(itemId);
  }

  getGemBundles(): readonly GemBundle[] {
    return this.gemBundles;
  }

  getGemBundle(bundleId: string): GemBundle | undefined {
    return this.bundlesById.get(bundleId);
  }

  isOwned(itemId: string): boolean {
    return this.ownership.hasItem(itemId);
  }

  getOwnedItemIds(): string[] {
    return Array.from(this.ownership.getOwnedItemIds());
  }

  canAfford(itemId: string): boolean {
    const item = this.itemsById.get(itemId);
    if (!item) return false;
    if (item.price === 0) return true;
    return this.ledger.getBalance(item.currency) >= item.price;
  }

  /**
   * Purchases a strictly cosmetic item:
   * - Validates item exists & passes Zero-P2W assertion
   * - Rejects duplicate ownership
   * - Debits CurrencyLedger (negative-balance guarded & idempotent)
   * - Unlocks ownership & emits COSMETIC_PURCHASED on TypedEventBus
   */
  purchaseItem(itemId: string, idempotencyKey?: string): StorePurchaseResult {
    const item = this.itemsById.get(itemId);
    if (!item) {
      return {
        success: false,
        error: 'ITEM_NOT_FOUND',
        message: `Store item "${itemId}" was not found.`,
      };
    }

    assertZeroP2WItem(item);

    if (this.ownership.hasItem(item.id)) {
      return {
        success: false,
        item,
        error: 'ALREADY_OWNED',
        message: `You already own "${item.name}".`,
      };
    }

    if (item.price === 0) {
      this.ownership.grantItem(item.id);
      this.eventBus?.emit('COSMETIC_PURCHASED', {
        itemId: item.id,
        currency: item.currency,
        price: 0,
      });
      this.onChange?.();
      return {
        success: true,
        item,
        message: `Unlocked free starter item "${item.name}".`,
      };
    }

    const effectiveKey =
      idempotencyKey && idempotencyKey.trim().length > 0
        ? idempotencyKey.trim()
        : `store:purchase:${item.id}`;

    const debitResult = this.ledger.debit({
      itemId: item.id,
      currency: item.currency,
      amount: item.price,
      idempotencyKey: effectiveKey,
      reason: `Cosmetic store purchase: ${item.name}`,
    });

    if (debitResult.duplicate) {
      // Ensure ownership is reconciled if ledger already recorded the purchase previously.
      this.ownership.grantItem(item.id);
      this.onChange?.();
      return {
        success: false,
        item,
        duplicate: true,
        transaction: debitResult.transaction,
        error: 'ALREADY_OWNED',
        message: `Purchase "${effectiveKey}" was already processed.`,
      };
    }

    if (debitResult.error === 'INSUFFICIENT_FUNDS') {
      return {
        success: false,
        item,
        error: 'INSUFFICIENT_FUNDS',
        message: `Insufficient ${item.currency} to purchase "${item.name}" (need ${item.price}, have ${debitResult.balance}).`,
      };
    }

    if (!debitResult.applied) {
      return {
        success: false,
        item,
        error: 'LEDGER_ERROR',
        message: `Unable to complete purchase (${debitResult.error ?? 'UNKNOWN_ERROR'}).`,
      };
    }

    this.ownership.grantItem(item.id);
    this.eventBus?.emit('COSMETIC_PURCHASED', {
      itemId: item.id,
      currency: item.currency,
      price: item.price,
    });
    this.onChange?.();

    return {
      success: true,
      item,
      transaction: debitResult.transaction,
      message: `Purchased "${item.name}" for ${item.price} ${item.currency}.`,
    };
  }
}
