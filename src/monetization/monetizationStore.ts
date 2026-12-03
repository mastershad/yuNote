import { create, type StoreApi, type UseBoundStore } from 'zustand';
import type { OpSqliteDb } from '../db/connection';
import { getAdsRemoved, setAdsRemoved } from '../data/appSettings';
import type { AdsAdapter } from './ads';
import type { BillingAdapter } from './billing';
import { REMOVE_ADS_PRODUCT_ID, resolveEntitlement, type PurchaseQuery, type StorePurchase } from './entitlement';

export interface MonetizationState {
  adsRemoved: boolean;
  purchasePending: boolean;
  buying: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  lastError: 'purchase-failed' | null;
  /** Reads only the local cache; called before the first frame so buyers never see a banner flash. */
  loadCached(): Promise<void>;
  /** Billing connect + listeners + refresh; then, unless ads were removed, consent and the ads SDK. */
  start(): Promise<void>;
  /** Re-checks purchases with Play (launch and every return to foreground). */
  refresh(): Promise<void>;
  buyRemoveAds(): Promise<void>;
  showPrivacyOptions(): Promise<void>;
  stop(): void;
}

/**
 * Nothing here may throw into the app: ads and billing are optional extras
 * on top of an offline notes app, so every adapter failure degrades to
 * "no ads" / "keep the cached entitlement".
 */
export function createMonetizationStore(deps: {
  db: OpSqliteDb;
  billing: BillingAdapter;
  ads: AdsAdapter;
  /** False when this build has no ad unit (release before the AdMob id is set): no consent form, no SDK. */
  adsAvailable?: boolean;
  now?: () => string;
}): UseBoundStore<StoreApi<MonetizationState>> {
  const { db, billing, ads } = deps;
  const adsAvailable = deps.adsAvailable ?? true;
  const now = deps.now ?? (() => new Date().toISOString());
  let unsubscribers: Array<() => void> = [];
  let adsStarted: Promise<void> | null = null;

  return create<MonetizationState>((set, get) => {
    const persist = async (adsRemoved: boolean) => {
      try {
        await setAdsRemoved(db, adsRemoved, now());
      } catch {
        /* The in-memory state is still right; the next refresh writes it again. */
      }
    };

    const acknowledgeAll = async (purchases: StorePurchase[]) => {
      for (const purchase of purchases) {
        try {
          await billing.acknowledge(purchase);
        } catch {
          /* Still unacknowledged in Play: the next refresh retries (Play allows 3 days). */
        }
      }
    };

    // Consent and the Mobile Ads SDK start once per app run, only for users
    // who have not removed ads. Until that succeeds (offline start, UMP error,
    // consent not given yet) every refresh — i.e. every foreground — retries.
    const ensureAds = () => {
      if (!adsAvailable || get().adsRemoved) return Promise.resolve();
      if (adsStarted) return adsStarted;
      adsStarted = (async () => {
        try {
          const consent = await ads.gatherConsent();
          set({ privacyOptionsRequired: consent.privacyOptionsRequired });
          if (!consent.canRequestAds) {
            adsStarted = null;
            return;
          }
          await ads.initialize();
          set({ canRequestAds: true });
        } catch {
          set({ canRequestAds: false });
          adsStarted = null;
        }
      })();
      return adsStarted;
    };

    const handlePurchaseUpdated = async (purchase: StorePurchase) => {
      if (purchase.productId !== REMOVE_ADS_PRODUCT_ID) return;
      if (purchase.state === 'pending') {
        set({ purchasePending: true, buying: false });
        return;
      }
      if (purchase.state !== 'purchased') return;
      set({ adsRemoved: true, purchasePending: false, buying: false, lastError: null });
      await persist(true);
      if (!purchase.acknowledged) await acknowledgeAll([purchase]);
    };

    return {
      adsRemoved: false,
      purchasePending: false,
      buying: false,
      canRequestAds: false,
      privacyOptionsRequired: false,
      lastError: null,

      async loadCached() {
        try {
          set({ adsRemoved: await getAdsRemoved(db) });
        } catch {
          /* No cache readable: behave as a fresh install until Play answers. */
        }
      },

      async start() {
        if (unsubscribers.length === 0) {
          unsubscribers = [
            billing.onPurchaseUpdated(purchase => void handlePurchaseUpdated(purchase)),
            billing.onPurchaseError(error => set({ buying: false, lastError: error.cancelled ? null : 'purchase-failed' })),
          ];
        }
        try {
          await billing.connect();
        } catch {
          /* Play Billing unavailable: refresh below falls back to the cache. */
        }
        // refresh() also starts consent and the ads SDK when ads are not removed.
        await get().refresh();
      },

      async refresh() {
        let query: PurchaseQuery;
        try {
          query = { ok: true, purchases: await billing.queryPurchases() };
        } catch {
          query = { ok: false };
        }
        const decision = resolveEntitlement(get().adsRemoved, query);
        // Back from the Play sheet (or any foreground return): a flow that
        // never reported back is over from the user's point of view.
        set({ adsRemoved: decision.adsRemoved, purchasePending: decision.pending, buying: false });
        if (query.ok) await persist(decision.adsRemoved);
        await acknowledgeAll(decision.toAcknowledge);
        if (!decision.adsRemoved && unsubscribers.length > 0) await ensureAds();
      },

      async buyRemoveAds() {
        if (get().buying || get().adsRemoved) return;
        set({ buying: true, lastError: null });
        try {
          await billing.buy(REMOVE_ADS_PRODUCT_ID);
        } catch {
          set({ buying: false, lastError: 'purchase-failed' });
        }
      },

      async showPrivacyOptions() {
        try {
          await ads.showPrivacyOptions();
        } catch {
          /* Form unavailable right now; the entry point stays visible to retry. */
        }
      },

      stop() {
        unsubscribers.forEach(unsubscribe => unsubscribe());
        unsubscribers = [];
        billing.disconnect();
      },
    };
  });
}
