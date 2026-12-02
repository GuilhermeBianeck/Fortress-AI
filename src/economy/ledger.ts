// Append-only currency ledger with strict idempotency, negative-balance guard,
// and browser/Node storage persistence. Zero-P2W pure TypeScript.

import type { CurrencyType, LedgerTransaction } from '@shared/types';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface WalletBalances {
  gold: number;
  gems: number;
}

export type LedgerErrorCode =
  | 'INSUFFICIENT_FUNDS'
  | 'INVALID_AMOUNT'
  | 'INVALID_IDEMPOTENCY_KEY';

export interface LedgerRecordInput {
  itemId: string;
  currency: CurrencyType;
  delta: number;
  idempotencyKey: string;
  reason: string;
  timestamp?: number;
}

export interface LedgerCreditInput {
  itemId: string;
  currency: CurrencyType;
  amount: number;
  idempotencyKey: string;
  reason: string;
  timestamp?: number;
}

export interface LedgerDebitInput {
  itemId: string;
  currency: CurrencyType;
  amount: number;
  idempotencyKey: string;
  reason: string;
  timestamp?: number;
}

export interface LedgerRecordResult {
  applied: boolean;
  duplicate: boolean;
  transaction?: LedgerTransaction;
  error?: LedgerErrorCode;
  balance: number;
}

export interface CurrencyLedgerOptions {
  storage?: StorageAdapter;
  storageKey?: string;
  onChange?: () => void;
}

const DEFAULT_LEDGER_STORAGE_KEY = 'fortress_ai:ledger:v1';

/**
 * Creates a pure in-memory StorageAdapter (ideal for Node, headless simulations, and unit tests).
 */
export function createMemoryStorage(initialEntries?: Record<string, string>): StorageAdapter {
  const store = new Map<string, string>(initialEntries ? Object.entries(initialEntries) : []);
  return {
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
    removeItem(key: string): void {
      store.delete(key);
    },
  };
}

/**
 * Returns browser localStorage when available and writable, falling back to an in-memory Map in Node
 * or restricted browser contexts (e.g., private browsing quota errors).
 */
export function createSafeStorage(): StorageAdapter {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      const ls = globalThis.localStorage;
      const probeKey = '__fortress_ai_storage_probe__';
      ls.setItem(probeKey, '1');
      ls.removeItem(probeKey);
      return {
        getItem(key: string): string | null {
          try {
            return ls.getItem(key);
          } catch {
            return null;
          }
        },
        setItem(key: string, value: string): void {
          ls.setItem(key, value);
        },
        removeItem(key: string): void {
          ls.removeItem(key);
        },
      };
    }
  } catch {
    // Fall through to in-memory storage when localStorage is unavailable or throws.
  }

  return createMemoryStorage();
}

function isValidCurrency(value: unknown): value is CurrencyType {
  return value === 'gold' || value === 'gems';
}

function isValidTransaction(raw: unknown): raw is LedgerTransaction {
  if (typeof raw !== 'object' || raw === null) return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.timestamp === 'number' &&
    Number.isFinite(candidate.timestamp) &&
    typeof candidate.itemId === 'string' &&
    isValidCurrency(candidate.currency) &&
    typeof candidate.delta === 'number' &&
    Number.isInteger(candidate.delta) &&
    candidate.delta !== 0 &&
    typeof candidate.idempotencyKey === 'string' &&
    candidate.idempotencyKey.length > 0 &&
    typeof candidate.reason === 'string'
  );
}

/**
 * Append-only currency ledger.
 * Balances are ALWAYS derived by summing the immutable transaction log — never stored as mutable counters.
 */
export class CurrencyLedger {
  private readonly storage: StorageAdapter;
  private readonly storageKey: string;
  private readonly onChange?: () => void;
  private transactions: LedgerTransaction[] = [];
  private idempotencyIndex = new Map<string, LedgerTransaction>();

  constructor(options: CurrencyLedgerOptions = {}) {
    this.storage = options.storage ?? createSafeStorage();
    this.storageKey = options.storageKey ?? DEFAULT_LEDGER_STORAGE_KEY;
    this.onChange = options.onChange;
    this.reload();
  }

  /**
   * Derives current balance for a single currency directly from the append-only log.
   */
  getBalance(currency: CurrencyType): number {
    let total = 0;
    for (const tx of this.transactions) {
      if (tx.currency === currency) {
        total += tx.delta;
      }
    }
    return total;
  }

  /**
   * Derives both Gold and Gem balances directly from the append-only log.
   */
  getBalances(): WalletBalances {
    let gold = 0;
    let gems = 0;
    for (const tx of this.transactions) {
      if (tx.currency === 'gold') {
        gold += tx.delta;
      } else if (tx.currency === 'gems') {
        gems += tx.delta;
      }
    }
    return { gold, gems };
  }

  /**
   * Returns a read-only snapshot of all recorded transactions in append order.
   */
  getTransactions(): readonly LedgerTransaction[] {
    return this.transactions.map((tx) => ({ ...tx }));
  }

  hasIdempotencyKey(idempotencyKey: string): boolean {
    return this.idempotencyIndex.has(idempotencyKey);
  }

  getTransactionByKey(idempotencyKey: string): LedgerTransaction | undefined {
    const found = this.idempotencyIndex.get(idempotencyKey);
    return found ? { ...found } : undefined;
  }

  /**
   * Records a positive credit transaction (amount must be a positive integer).
   */
  credit(input: LedgerCreditInput): LedgerRecordResult {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      return {
        applied: false,
        duplicate: false,
        error: 'INVALID_AMOUNT',
        balance: this.getBalance(input.currency),
      };
    }

    return this.record({
      itemId: input.itemId,
      currency: input.currency,
      delta: input.amount,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      timestamp: input.timestamp,
    });
  }

  /**
   * Records a negative debit transaction (amount must be a positive integer).
   * Rejects without appending if the debit would drop balance below zero.
   */
  debit(input: LedgerDebitInput): LedgerRecordResult {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      return {
        applied: false,
        duplicate: false,
        error: 'INVALID_AMOUNT',
        balance: this.getBalance(input.currency),
      };
    }

    return this.record({
      itemId: input.itemId,
      currency: input.currency,
      delta: -input.amount,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      timestamp: input.timestamp,
    });
  }

  /**
   * Core append-only transaction operation.
   * Enforces:
   * 1. Non-empty idempotencyKey
   * 2. Idempotent deduplication (returns existing transaction without double-applying)
   * 3. Finite non-zero integer delta
   * 4. Negative-balance guard (never allows balance < 0 and never appends a rejected debit)
   */
  record(input: LedgerRecordInput): LedgerRecordResult {
    const key = input.idempotencyKey.trim();
    if (key.length === 0) {
      return {
        applied: false,
        duplicate: false,
        error: 'INVALID_IDEMPOTENCY_KEY',
        balance: this.getBalance(input.currency),
      };
    }

    const existing = this.idempotencyIndex.get(key);
    if (existing) {
      return {
        applied: false,
        duplicate: true,
        transaction: { ...existing },
        balance: this.getBalance(input.currency),
      };
    }

    if (!Number.isInteger(input.delta) || input.delta === 0) {
      return {
        applied: false,
        duplicate: false,
        error: 'INVALID_AMOUNT',
        balance: this.getBalance(input.currency),
      };
    }

    const currentBalance = this.getBalance(input.currency);
    if (input.delta < 0 && currentBalance + input.delta < 0) {
      return {
        applied: false,
        duplicate: false,
        error: 'INSUFFICIENT_FUNDS',
        balance: currentBalance,
      };
    }

    const timestamp = input.timestamp ?? Date.now();
    const sequence = this.transactions.length + 1;
    const transaction: LedgerTransaction = Object.freeze({
      id: `tx_${String(sequence).padStart(6, '0')}_${timestamp}`,
      timestamp,
      itemId: input.itemId,
      currency: input.currency,
      delta: input.delta,
      idempotencyKey: key,
      reason: input.reason,
    });

    this.transactions.push(transaction);
    this.idempotencyIndex.set(key, transaction);
    this.persist();
    this.onChange?.();

    return {
      applied: true,
      duplicate: false,
      transaction: { ...transaction },
      balance: currentBalance + input.delta,
    };
  }

  /**
   * Reloads the full append-only ledger from persistent storage.
   */
  reload(): void {
    const raw = this.storage.getItem(this.storageKey);
    this.transactions = [];
    this.idempotencyIndex.clear();

    if (!raw) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;

      const runningBalance: WalletBalances = { gold: 0, gems: 0 };
      for (const entry of parsed) {
        if (!isValidTransaction(entry)) continue;
        if (this.idempotencyIndex.has(entry.idempotencyKey)) continue;

        // Guard against tampered storage producing negative balances.
        if (runningBalance[entry.currency] + entry.delta < 0) continue;

        const frozen = Object.freeze({ ...entry });
        this.transactions.push(frozen);
        this.idempotencyIndex.set(frozen.idempotencyKey, frozen);
        runningBalance[frozen.currency] += frozen.delta;
      }
    } catch {
      // Ignore malformed JSON in storage and keep a clean empty ledger.
      this.transactions = [];
      this.idempotencyIndex.clear();
    }
  }

  private persist(): void {
    this.storage.setItem(this.storageKey, JSON.stringify(this.transactions));
  }
}
