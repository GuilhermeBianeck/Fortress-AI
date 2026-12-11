// Native Capacitor 6 + RevenueCat (StoreKit 2 on iOS & Google Play Billing on Android) Bridge.
// Safe to import in Web & Node/Vitest environments: all native plugins no-op cleanly outside Capacitor.

import { Capacitor } from '@capacitor/core';
import type { GemBundle } from '@shared/types';
import type { NativeBillingBridge } from './paymentProvider';

export interface LocalizedStorePrice {
  bundleId: string;
  productId: string;
  priceString: string;
  price: number;
  currencyCode: string;
  title: string;
}

let revenueCatConfigured = false;
let cachedProductsBySku = new Map<string, unknown>();
let cachedLocalizedPrices: Record<string, LocalizedStorePrice> = {};

/** Returns true strictly inside a compiled native iOS or Android Capacitor app binary. */
export function isCapacitorNativeApp(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getCapacitorPlatform(): 'ios' | 'android' | 'web' {
  try {
    if (!isCapacitorNativeApp()) return 'web';
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

function getRevenueCatApiKey(platform: 'ios' | 'android'): string {
  const env = import.meta.env as Record<string, string | undefined>;
  if (platform === 'ios') {
    return (env.VITE_REVENUECAT_APPLE_API_KEY ?? '').trim();
  }
  return (env.VITE_REVENUECAT_GOOGLE_API_KEY ?? '').trim();
}

/**
 * Configures native Capacitor UI chrome (StatusBar, SplashScreen, Android Back button)
 * and boots RevenueCat (StoreKit 2 / Google Play Billing) when running inside iOS or Android.
 */
export async function initializeNativeMobileShell(
  bundles: readonly GemBundle[],
  initialAccountId?: string | null,
): Promise<void> {
  const platform = getCapacitorPlatform();
  if (platform === 'web') return;

  // 1. Configure safe native StatusBar & SplashScreen cleanly
  try {
    const [{ StatusBar, Style }, { SplashScreen }] = await Promise.all([
      import('@capacitor/status-bar'),
      import('@capacitor/splash-screen'),
    ]);
    await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    if (platform === 'android') {
      await StatusBar.setBackgroundColor({ color: '#071326' }).catch(() => {});
    }
    await SplashScreen.hide().catch(() => {});
  } catch {
    // Non-fatal if plugin is unavailable in browser preview
  }

  // 2. Configure RevenueCat SDK (StoreKit 2 on iOS, Play Billing Library on Android)
  await configureRevenueCatAndBridge(platform, bundles, initialAccountId);
}

async function configureRevenueCatAndBridge(
  platform: 'ios' | 'android',
  bundles: readonly GemBundle[],
  appUserID?: string | null,
): Promise<void> {
  const apiKey = getRevenueCatApiKey(platform);
  const billingPlatform = platform === 'ios' ? 'ios_app_store' : 'google_play';

  // Always install the native billing bridge so native builds NEVER fall back to web/sandbox checkout
  const w = window as unknown as { __FORTRESS_NATIVE_BILLING__?: NativeBillingBridge };

  if (apiKey) {
    try {
      const { Purchases, LOG_LEVEL } = await import('@revenuecat/purchases-capacitor');
      if (import.meta.env.DEV) {
        await Purchases.setLogLevel({ level: LOG_LEVEL.DEBUG }).catch(() => {});
      }
      await Purchases.configure({
        apiKey,
        appUserID: appUserID ?? undefined,
      });
      revenueCatConfigured = true;
      await fetchLocalizedStoreProducts(bundles);
    } catch (err) {
      console.warn('[RevenueCat] Failed to configure native purchases SDK:', err);
    }
  }

  w.__FORTRESS_NATIVE_BILLING__ = {
    platform: billingPlatform,
    purchaseProduct: async (productId: string) => {
      if (!revenueCatConfigured) {
        return {
          status: 'failed',
          error:
            platform === 'ios'
              ? 'App Store purchases are initializing. Please configure VITE_REVENUECAT_APPLE_API_KEY and sign in with a StoreKit account.'
              : 'Google Play Billing is initializing. Please configure VITE_REVENUECAT_GOOGLE_API_KEY and sign in with a Play Store account.',
        };
      }
      try {
        const { Purchases, PRODUCT_CATEGORY } = await import('@revenuecat/purchases-capacitor');
        let storeProduct = cachedProductsBySku.get(productId);
        if (!storeProduct) {
          const { products } = await Purchases.getProducts({
            productIdentifiers: [productId],
            type: PRODUCT_CATEGORY.NON_SUBSCRIPTION,
          });
          storeProduct = products.find((p) => p.identifier === productId);
          if (storeProduct) {
            cachedProductsBySku.set(productId, storeProduct);
          }
        }
        if (!storeProduct) {
          return {
            status: 'failed',
            error: `Store product "${productId}" is not yet active in ${platform === 'ios' ? 'App Store Connect' : 'Google Play Console'}.`,
          };
        }

        const purchaseRes = await Purchases.purchaseStoreProduct({
          product: storeProduct as Parameters<typeof Purchases.purchaseStoreProduct>[0]['product'],
        });

        const txId =
          purchaseRes.transaction?.transactionIdentifier ||
          `${platform}_${productId}_${Date.now()}`;

        return {
          status: 'confirmed',
          transactionId: txId,
          receiptToken: txId,
        };
      } catch (err: unknown) {
        const e = err as { userCancelled?: boolean; code?: string | number; message?: string };
        if (e?.userCancelled || String(e?.code) === '1' || String(e?.code) === 'PURCHASE_CANCELLED_ERROR') {
          return { status: 'cancelled' };
        }
        return {
          status: 'failed',
          error: e?.message || 'In-app purchase could not be completed.',
        };
      }
    },
    restorePurchases: async () => {
      if (!revenueCatConfigured) {
        return { restoredProductIds: [] };
      }
      try {
        const { Purchases } = await import('@revenuecat/purchases-capacitor');
        const { customerInfo } = await Purchases.restorePurchases();
        const nonSubIds = (customerInfo.nonSubscriptionTransactions ?? []).map(
          (t) => t.productIdentifier,
        );
        const activeEntitlements = Object.values(customerInfo.entitlements?.active ?? {}).map(
          (ent) => ent.productIdentifier,
        );
        const unique = Array.from(new Set([...nonSubIds, ...activeEntitlements]));
        return { restoredProductIds: unique };
      } catch {
        return { restoredProductIds: [] };
      }
    },
  };
}

/**
 * Links the logged-in Fortress Battle accountId to RevenueCat so webhooks credit
 * the exact server-side SQLite wallet and restore entitlements cross-device.
 */
export async function identifyRevenueCatUser(accountId: string | null): Promise<void> {
  if (!revenueCatConfigured || !isCapacitorNativeApp()) return;
  try {
    const { Purchases } = await import('@revenuecat/purchases-capacitor');
    if (accountId && accountId.trim().length > 0) {
      await Purchases.logIn({ appUserID: accountId.trim() });
    } else {
      await Purchases.logOut();
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Fetches localized currency prices directly from Apple StoreKit 2 / Google Play Billing
 * via RevenueCat (mandatory for App Store & Google Play international price display).
 */
export async function fetchLocalizedStoreProducts(
  bundles: readonly GemBundle[],
): Promise<Record<string, LocalizedStorePrice>> {
  const platform = getCapacitorPlatform();
  if (platform === 'web' || !revenueCatConfigured) {
    return cachedLocalizedPrices;
  }

  try {
    const { Purchases, PRODUCT_CATEGORY } = await import('@revenuecat/purchases-capacitor');
    const skuToBundle = new Map<string, GemBundle>();
    const skus: string[] = [];
    for (const b of bundles) {
      const sku = platform === 'ios' ? b.appleProductId : b.googlePlayProductId;
      if (sku) {
        skus.push(sku);
        skuToBundle.set(sku, b);
      }
    }
    if (skus.length === 0) return cachedLocalizedPrices;

    const { products } = await Purchases.getProducts({
      productIdentifiers: skus,
      type: PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    });

    const map: Record<string, LocalizedStorePrice> = {};
    for (const p of products) {
      cachedProductsBySku.set(p.identifier, p);
      const bundle = skuToBundle.get(p.identifier);
      if (bundle) {
        map[bundle.id] = {
          bundleId: bundle.id,
          productId: p.identifier,
          priceString: p.priceString,
          price: p.price,
          currencyCode: p.currencyCode,
          title: p.title,
        };
      }
    }
    cachedLocalizedPrices = map;
    return map;
  } catch {
    return cachedLocalizedPrices;
  }
}

export function getCachedLocalizedStorePrices(): Record<string, LocalizedStorePrice> {
  return cachedLocalizedPrices;
}

/** Light tactical haptic tap on native iOS/Android (no-op on Web). */
export async function triggerNativeHaptic(style: 'light' | 'medium' | 'heavy' = 'light'): Promise<void> {
  if (!isCapacitorNativeApp()) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    const map = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy,
    };
    await Haptics.impact({ style: map[style] });
  } catch {
    // Non-fatal
  }
}
