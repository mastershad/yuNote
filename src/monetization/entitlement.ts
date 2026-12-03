/** Google Play one-time (non-consumable) product that removes the ads. */
export const REMOVE_ADS_PRODUCT_ID = 'remove_ads';

export interface StorePurchase {
  productId: string;
  state: 'purchased' | 'pending' | 'unknown';
  acknowledged: boolean;
  token: string;
}

/** `ok: false` = Play could not answer (offline, billing unavailable). */
export type PurchaseQuery = { ok: true; purchases: StorePurchase[] } | { ok: false };

export interface EntitlementDecision {
  adsRemoved: boolean;
  pending: boolean;
  toAcknowledge: StorePurchase[];
}

/**
 * Play is the source of truth whenever it answers; the cached flag only
 * stands in for it when it doesn't, so a buyer never sees ads offline and a
 * refunded purchase is revoked on the next successful check.
 */
export function resolveEntitlement(cached: boolean, query: PurchaseQuery): EntitlementDecision {
  if (!query.ok) {
    return { adsRemoved: cached, pending: false, toAcknowledge: [] };
  }
  const own = query.purchases.filter(purchase => purchase.productId === REMOVE_ADS_PRODUCT_ID);
  const purchased = own.filter(purchase => purchase.state === 'purchased');
  return {
    adsRemoved: purchased.length > 0,
    pending: purchased.length === 0 && own.some(purchase => purchase.state === 'pending'),
    toAcknowledge: purchased.filter(purchase => !purchase.acknowledged),
  };
}

export function shouldShowBanner(s: {
  adsRemoved: boolean;
  canRequestAds: boolean;
  keyboardVisible: boolean;
  hasUnitId: boolean;
}): boolean {
  return !s.adsRemoved && s.canRequestAds && !s.keyboardVisible && s.hasUnitId;
}
