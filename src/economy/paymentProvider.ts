// Payment provider abstraction & safe deterministic MockCheckoutProvider.
// Designed so production Stripe / Paddle / App Store SDK adapters can swap in cleanly.

import type { GemBundle, LedgerTransaction } from '@shared/types';
import type { CurrencyLedger } from './ledger';

export type CheckoutOutcome = 'confirm' | 'cancel' | 'fail';

export type CheckoutStatus = 'pending' | 'confirmed' | 'cancelled' | 'failed';

export interface CheckoutSession {
  sessionId: string;
  provider: string;
  bundle: GemBundle;
  totalGems: number;
  amountUsd: number;
  idempotencyKey: string;
  status: CheckoutStatus;
  createdAt: number;
  completedAt?: number;
}

export interface CheckoutResult {
  sessionId: string;
  status: CheckoutStatus;
  grantedGems: number;
  duplicate: boolean;
  bundle?: GemBundle;
  transaction?: LedgerTransaction;
  message?: string;
  error?: string;
}

export interface PaymentProvider {
  readonly providerName: string;
  startCheckout(bundle: GemBundle, idempotencyKey?: string): Promise<CheckoutSession>;
  completeCheckout(sessionId: string, outcome: CheckoutOutcome): Promise<CheckoutResult>;
  getSession(sessionId: string): CheckoutSession | undefined;
}

export interface MockCheckoutProviderOptions {
  ledger: CurrencyLedger;
  onCheckoutCompleted?: (result: CheckoutResult) => void;
}

/**
 * Local mock payment gateway for development, E2E verification, and player demos.
 * Supports confirm (credits gems + bonusGems via append-only ledger), cancel (0 gems),
 * and simulated payment failure (0 gems + clean error).
 * Strictly idempotent on both checkout idempotencyKey and ledger key `checkout:${sessionId}`.
 */
export class MockCheckoutProvider implements PaymentProvider {
  readonly providerName = 'mock_checkout';

  private readonly ledger: CurrencyLedger;
  private readonly onCheckoutCompleted?: (result: CheckoutResult) => void;
  private readonly sessions = new Map<string, CheckoutSession>();
  private readonly keyToSessionId = new Map<string, string>();
  private sequence = 0;

  constructor(ledgerOrOptions: CurrencyLedger | MockCheckoutProviderOptions) {
    if ('ledger' in ledgerOrOptions) {
      this.ledger = ledgerOrOptions.ledger;
      this.onCheckoutCompleted = ledgerOrOptions.onCheckoutCompleted;
    } else {
      this.ledger = ledgerOrOptions;
    }
  }

  async startCheckout(bundle: GemBundle, idempotencyKey?: string): Promise<CheckoutSession> {
    const totalGems = bundle.gems + bundle.bonusGems;
    if (!Number.isInteger(bundle.gems) || !Number.isInteger(bundle.bonusGems) || totalGems <= 0) {
      throw new Error(`Invalid gem bundle "${bundle.id}": total gems must be a positive integer.`);
    }

    const normalizedKey = idempotencyKey?.trim();
    const effectiveKey =
      normalizedKey && normalizedKey.length > 0
        ? normalizedKey
        : `mock_${Date.now()}_${++this.sequence}`;

    const existingSessionId = this.keyToSessionId.get(effectiveKey);
    if (existingSessionId) {
      const existing = this.sessions.get(existingSessionId);
      if (existing) {
        return { ...existing, bundle: { ...existing.bundle } };
      }
    }

    // Deterministic sessionId derived from idempotencyKey ensures replays across reloads
    // hit the exact same `checkout:${sessionId}` ledger idempotency key.
    const sessionId = `sess_${effectiveKey}`;
    const ledgerKey = `checkout:${sessionId}`;
    const alreadySettledTx = this.ledger.getTransactionByKey(ledgerKey);

    const session: CheckoutSession = {
      sessionId,
      provider: this.providerName,
      bundle: { ...bundle },
      totalGems,
      amountUsd: bundle.priceUsd,
      idempotencyKey: effectiveKey,
      status: alreadySettledTx ? 'confirmed' : 'pending',
      createdAt: alreadySettledTx ? alreadySettledTx.timestamp : Date.now(),
      completedAt: alreadySettledTx?.timestamp,
    };

    this.sessions.set(sessionId, session);
    this.keyToSessionId.set(effectiveKey, sessionId);

    return { ...session, bundle: { ...session.bundle } };
  }

  async completeCheckout(sessionId: string, outcome: CheckoutOutcome): Promise<CheckoutResult> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      return {
        sessionId,
        status: 'failed',
        grantedGems: 0,
        duplicate: false,
        error: `Unknown checkout session: ${sessionId}`,
      };
    }

    const ledgerKey = `checkout:${session.sessionId}`;

    if (outcome === 'confirm') {
      if (session.status === 'cancelled' || session.status === 'failed') {
        return {
          sessionId: session.sessionId,
          status: session.status,
          grantedGems: 0,
          duplicate: false,
          bundle: { ...session.bundle },
          error: `Cannot confirm checkout session because it is already ${session.status}.`,
        };
      }

      const creditResult = this.ledger.credit({
        itemId: session.bundle.id,
        currency: 'gems',
        amount: session.totalGems,
        idempotencyKey: ledgerKey,
        reason: `Gem bundle checkout: ${session.bundle.name} ($${session.amountUsd.toFixed(2)})`,
      });

      session.status = 'confirmed';
      session.completedAt = session.completedAt ?? creditResult.transaction?.timestamp ?? Date.now();

      if (creditResult.duplicate) {
        return {
          sessionId: session.sessionId,
          status: 'confirmed',
          grantedGems: 0,
          duplicate: true,
          bundle: { ...session.bundle },
          transaction: creditResult.transaction,
          message: 'Checkout already confirmed; duplicate grant prevented.',
        };
      }

      if (!creditResult.applied) {
        session.status = 'failed';
        return {
          sessionId: session.sessionId,
          status: 'failed',
          grantedGems: 0,
          duplicate: false,
          bundle: { ...session.bundle },
          error: `Ledger rejected gem grant (${creditResult.error ?? 'UNKNOWN_ERROR'}).`,
        };
      }

      const result: CheckoutResult = {
        sessionId: session.sessionId,
        status: 'confirmed',
        grantedGems: session.totalGems,
        duplicate: false,
        bundle: { ...session.bundle },
        transaction: creditResult.transaction,
        message: `Granted ${session.totalGems} Gems (${session.bundle.gems} + ${session.bundle.bonusGems} bonus).`,
      };
      this.onCheckoutCompleted?.(result);
      return result;
    }

    if (session.status === 'confirmed') {
      return {
        sessionId: session.sessionId,
        status: 'confirmed',
        grantedGems: 0,
        duplicate: true,
        bundle: { ...session.bundle },
        transaction: this.ledger.getTransactionByKey(ledgerKey),
        error: 'Checkout session was already confirmed.',
      };
    }

    if (outcome === 'cancel') {
      session.status = 'cancelled';
      session.completedAt = session.completedAt ?? Date.now();
      const result: CheckoutResult = {
        sessionId: session.sessionId,
        status: 'cancelled',
        grantedGems: 0,
        duplicate: false,
        bundle: { ...session.bundle },
        message: 'Checkout cancelled. No gems granted and no charge made.',
      };
      this.onCheckoutCompleted?.(result);
      return result;
    }

    // outcome === 'fail'
    session.status = 'failed';
    session.completedAt = session.completedAt ?? Date.now();
    const result: CheckoutResult = {
      sessionId: session.sessionId,
      status: 'failed',
      grantedGems: 0,
      duplicate: false,
      bundle: { ...session.bundle },
      error: 'Simulated payment authorization failed. No charge was made.',
    };
    this.onCheckoutCompleted?.(result);
    return result;
  }

  getSession(sessionId: string): CheckoutSession | undefined {
    const session = this.sessions.get(sessionId);
    return session ? { ...session, bundle: { ...session.bundle } } : undefined;
  }
}
