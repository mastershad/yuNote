import {
  ErrorCode,
  acknowledgePurchaseAndroid,
  endConnection,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
} from 'react-native-iap';
import type { StorePurchase } from './entitlement';

// react-native-iap 17.x (OpenIAP) surface used here, checked against the
// installed lib/typescript/src types:
// - initConnection(): Promise<boolean>; endConnection(): Promise<boolean>
// - getAvailablePurchases(): Promise<Purchase[]>
// - requestPurchase({ request: { google: { skus } }, type: 'in-app' }) — result
//   arrives only through purchaseUpdatedListener / purchaseErrorListener
// - acknowledgePurchaseAndroid(purchaseToken: string): Promise<boolean>
//   (non-consumable acknowledge; must happen within 3 days or Play refunds)
// - PurchaseAndroid: productId, purchaseState 'pending'|'purchased'|'unknown',
//   purchaseToken?, isAcknowledgedAndroid?, id
// - PurchaseError.code === ErrorCode.UserCancelled ('user-cancelled')
// Only this file knows those names; the rest of the app speaks StorePurchase.

export interface BillingAdapter {
  connect(): Promise<void>;
  /** Throws when Play cannot answer (offline, billing unavailable). */
  queryPurchases(): Promise<StorePurchase[]>;
  acknowledge(purchase: StorePurchase): Promise<void>;
  /** Only starts the Play flow; the outcome arrives through the listeners. */
  buy(productId: string): Promise<void>;
  onPurchaseUpdated(cb: (purchase: StorePurchase) => void): () => void;
  onPurchaseError(cb: (error: { cancelled: boolean; message: string }) => void): () => void;
  disconnect(): void;
}

export function mapPurchase(raw: unknown): StorePurchase {
  const purchase = (raw ?? {}) as {
    id?: string | null;
    productId?: string | null;
    purchaseState?: string | null;
    purchaseToken?: string | null;
    isAcknowledgedAndroid?: boolean | null;
  };
  const state = purchase.purchaseState === 'purchased' || purchase.purchaseState === 'pending' ? purchase.purchaseState : 'unknown';
  return {
    productId: purchase.productId ?? '',
    state,
    acknowledged: purchase.isAcknowledgedAndroid === true,
    token: purchase.purchaseToken ?? purchase.id ?? '',
  };
}

export function createPlayBillingAdapter(): BillingAdapter {
  return {
    async connect() {
      const connected = await initConnection();
      if (!connected) throw new Error('Google Play Billing is unavailable');
    },
    async queryPurchases() {
      return (await getAvailablePurchases()).map(mapPurchase);
    },
    async acknowledge(purchase) {
      await acknowledgePurchaseAndroid(purchase.token);
    },
    async buy(productId) {
      await requestPurchase({ request: { google: { skus: [productId] } }, type: 'in-app' });
    },
    onPurchaseUpdated(cb) {
      const subscription = purchaseUpdatedListener(raw => cb(mapPurchase(raw)));
      return () => subscription.remove();
    },
    onPurchaseError(cb) {
      const subscription = purchaseErrorListener(error =>
        cb({ cancelled: error.code === ErrorCode.UserCancelled, message: error.message }),
      );
      return () => subscription.remove();
    },
    disconnect() {
      void endConnection().catch(() => {
        /* Nothing to release if the connection never opened. */
      });
    },
  };
}
