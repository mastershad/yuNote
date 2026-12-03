import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openMigratedDatabase, type OpSqliteDb } from '../../src/db/connection';
import { getAdsRemoved, setAdsRemoved } from '../../src/data/appSettings';
import type { BillingAdapter } from '../../src/monetization/billing';
import type { AdsAdapter } from '../../src/monetization/ads';
import type { StorePurchase } from '../../src/monetization/entitlement';
import { createMonetizationStore } from '../../src/monetization/monetizationStore';

const NOW = '2026-12-03T12:00:00.000Z';

function purchase(state: StorePurchase['state'], acknowledged: boolean, productId = 'remove_ads'): StorePurchase {
  return { productId, state, acknowledged, token: `${productId}-${state}` };
}

function fakeBilling() {
  let updated: ((p: StorePurchase) => void) | undefined;
  let failed: ((e: { cancelled: boolean; message: string }) => void) | undefined;
  const billing = {
    connect: jest.fn(async () => {}),
    queryPurchases: jest.fn(async (): Promise<StorePurchase[]> => []),
    acknowledge: jest.fn(async () => {}),
    buy: jest.fn(() => new Promise<void>(() => {})), // the Play sheet stays open
    onPurchaseUpdated: jest.fn((cb: (p: StorePurchase) => void) => {
      updated = cb;
      return () => {
        updated = undefined;
      };
    }),
    onPurchaseError: jest.fn((cb: (e: { cancelled: boolean; message: string }) => void) => {
      failed = cb;
      return () => {
        failed = undefined;
      };
    }),
    disconnect: jest.fn(),
  };
  return {
    billing: billing as jest.Mocked<BillingAdapter> & typeof billing,
    emitUpdated: (p: StorePurchase) => updated?.(p),
    emitError: (e: { cancelled: boolean; message: string }) => failed?.(e),
  };
}

function fakeAds() {
  return {
    gatherConsent: jest.fn(async () => ({ canRequestAds: true, privacyOptionsRequired: false })),
    initialize: jest.fn(async () => {}),
    showPrivacyOptions: jest.fn(async () => {}),
  } satisfies AdsAdapter;
}

const flush = () => new Promise(resolve => setImmediate(resolve));

describe('monetization store', () => {
  let dir: string;
  let db: OpSqliteDb;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'yunote-monetization-'));
    db = await openMigratedDatabase({ name: 'test.sqlite', location: dir });
  });

  afterEach(() => {
    try {
      db?.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function make(billing = fakeBilling().billing, ads = fakeAds(), adsAvailable = true) {
    return createMonetizationStore({ db, billing, ads, adsAvailable, now: () => NOW });
  }

  it('loadCached reads the stored flag', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    const ads = fakeAds();
    const store = make(billing, ads);
    await store.getState().loadCached();
    expect(store.getState().adsRemoved).toBe(true);
    expect(billing.connect).not.toHaveBeenCalled();
    expect(ads.gatherConsent).not.toHaveBeenCalled();
  });

  it('keeps the cached entitlement when Play is unreachable', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    billing.queryPurchases.mockRejectedValue(new Error('offline'));
    const store = make(billing);
    await store.getState().loadCached();
    await store.getState().start();
    expect(store.getState().adsRemoved).toBe(true);
    expect(await getAdsRemoved(db)).toBe(true);
  });

  it('grants and acknowledges a purchase found on refresh', async () => {
    const { billing } = fakeBilling();
    billing.queryPurchases.mockResolvedValue([purchase('purchased', false)]);
    const store = make(billing);
    await store.getState().refresh();
    expect(store.getState().adsRemoved).toBe(true);
    expect(billing.acknowledge).toHaveBeenCalledTimes(1);
    expect(await getAdsRemoved(db)).toBe(true);
  });

  it('revokes after a refund', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    const store = make(billing);
    await store.getState().loadCached();
    await store.getState().refresh();
    expect(store.getState().adsRemoved).toBe(false);
    expect(await getAdsRemoved(db)).toBe(false);
  });

  it('marks a pending purchase without granting', async () => {
    const { billing } = fakeBilling();
    billing.queryPurchases.mockResolvedValue([purchase('pending', false)]);
    const store = make(billing);
    await store.getState().refresh();
    expect(store.getState()).toMatchObject({ purchasePending: true, adsRemoved: false });
    expect(billing.acknowledge).not.toHaveBeenCalled();
  });

  it('grants from the purchase-updated listener', async () => {
    const { billing, emitUpdated } = fakeBilling();
    const store = make(billing);
    await store.getState().start();
    emitUpdated(purchase('purchased', false));
    await flush();
    expect(store.getState().adsRemoved).toBe(true);
    expect(billing.acknowledge).toHaveBeenCalledTimes(1);
    expect(await getAdsRemoved(db)).toBe(true);
  });

  it('ignores listener events for other products', async () => {
    const { billing, emitUpdated } = fakeBilling();
    const store = make(billing);
    await store.getState().start();
    emitUpdated(purchase('purchased', false, 'other'));
    await flush();
    expect(store.getState().adsRemoved).toBe(false);
    expect(billing.acknowledge).not.toHaveBeenCalled();
  });

  it('user cancel is not an error', async () => {
    const { billing, emitError } = fakeBilling();
    const store = make(billing);
    await store.getState().start();
    void store.getState().buyRemoveAds();
    emitError({ cancelled: true, message: 'cancelled' });
    expect(store.getState()).toMatchObject({ lastError: null, buying: false });
    void store.getState().buyRemoveAds();
    emitError({ cancelled: false, message: 'boom' });
    expect(store.getState()).toMatchObject({ lastError: 'purchase-failed', buying: false });
  });

  it('starts only one purchase flow at a time', async () => {
    const { billing } = fakeBilling();
    const store = make(billing);
    await store.getState().start();
    void store.getState().buyRemoveAds();
    void store.getState().buyRemoveAds();
    expect(billing.buy).toHaveBeenCalledTimes(1);
    expect(billing.buy).toHaveBeenCalledWith('remove_ads');
  });

  it('reports a purchase that could not start', async () => {
    const { billing } = fakeBilling();
    billing.buy.mockRejectedValueOnce(new Error('not prepared'));
    const store = make(billing);
    await store.getState().buyRemoveAds();
    expect(store.getState()).toMatchObject({ lastError: 'purchase-failed', buying: false });
  });

  it('skips consent and ads SDK when already purchased', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    billing.queryPurchases.mockResolvedValue([purchase('purchased', true)]);
    const ads = fakeAds();
    const store = make(billing, ads);
    await store.getState().loadCached();
    await store.getState().start();
    expect(ads.gatherConsent).not.toHaveBeenCalled();
    expect(ads.initialize).not.toHaveBeenCalled();
  });

  it('initializes ads only after consent allows', async () => {
    const denied = fakeAds();
    denied.gatherConsent.mockResolvedValue({ canRequestAds: false, privacyOptionsRequired: true });
    const deniedStore = make(fakeBilling().billing, denied);
    await deniedStore.getState().start();
    expect(denied.initialize).not.toHaveBeenCalled();
    expect(deniedStore.getState()).toMatchObject({ canRequestAds: false, privacyOptionsRequired: true });

    const allowed = fakeAds();
    const allowedStore = make(fakeBilling().billing, allowed);
    await allowedStore.getState().start();
    expect(allowed.initialize).toHaveBeenCalledTimes(1);
    expect(allowedStore.getState().canRequestAds).toBe(true);
  });

  it('treats a consent failure as no ads', async () => {
    const ads = fakeAds();
    ads.gatherConsent.mockRejectedValue(new Error('no Play services'));
    const store = make(fakeBilling().billing, ads);
    await expect(store.getState().start()).resolves.toBeUndefined();
    expect(store.getState().canRequestAds).toBe(false);
    expect(ads.initialize).not.toHaveBeenCalled();
  });

  it('keeps ads off when the SDK fails to initialize', async () => {
    const ads = fakeAds();
    ads.initialize.mockRejectedValue(new Error('init failed'));
    const store = make(fakeBilling().billing, ads);
    await expect(store.getState().start()).resolves.toBeUndefined();
    expect(store.getState().canRequestAds).toBe(false);
  });

  it('retries consent on the next refresh after a failure', async () => {
    const ads = fakeAds();
    ads.gatherConsent.mockRejectedValueOnce(new Error('offline'));
    const store = make(fakeBilling().billing, ads);
    await store.getState().start();
    expect(ads.initialize).not.toHaveBeenCalled();
    await store.getState().refresh();
    expect(ads.gatherConsent).toHaveBeenCalledTimes(2);
    expect(ads.initialize).toHaveBeenCalledTimes(1);
    expect(store.getState().canRequestAds).toBe(true);
  });

  it('starts the ads SDK only once after it succeeded', async () => {
    const ads = fakeAds();
    const store = make(fakeBilling().billing, ads);
    await store.getState().start();
    await store.getState().refresh();
    expect(ads.gatherConsent).toHaveBeenCalledTimes(1);
    expect(ads.initialize).toHaveBeenCalledTimes(1);
  });

  it('skips consent and the ads SDK when no ad unit is configured', async () => {
    const ads = fakeAds();
    const store = make(fakeBilling().billing, ads, false);
    await store.getState().start();
    await store.getState().refresh();
    expect(ads.gatherConsent).not.toHaveBeenCalled();
    expect(ads.initialize).not.toHaveBeenCalled();
    expect(store.getState().canRequestAds).toBe(false);
  });

  it('survives a billing connect failure', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    billing.connect.mockRejectedValue(new Error('billing unavailable'));
    billing.queryPurchases.mockRejectedValue(new Error('not connected'));
    const ads = fakeAds();
    const store = make(billing, ads);
    await store.getState().loadCached();
    await expect(store.getState().start()).resolves.toBeUndefined();
    expect(store.getState().adsRemoved).toBe(true);
    expect(await getAdsRemoved(db)).toBe(true);
  });

  it('requests consent after a billing connect failure when ads are not removed', async () => {
    const { billing } = fakeBilling();
    billing.connect.mockRejectedValue(new Error('billing unavailable'));
    const ads = fakeAds();
    const store = make(billing, ads);
    await store.getState().start();
    expect(ads.gatherConsent).toHaveBeenCalledTimes(1);
  });

  it('starts ads once a refresh revokes the purchase', async () => {
    await setAdsRemoved(db, true, NOW);
    const { billing } = fakeBilling();
    billing.queryPurchases.mockResolvedValueOnce([purchase('purchased', true)]).mockResolvedValueOnce([]);
    const ads = fakeAds();
    const store = make(billing, ads);
    await store.getState().loadCached();
    await store.getState().start();
    expect(ads.gatherConsent).not.toHaveBeenCalled();
    await store.getState().refresh();
    expect(ads.gatherConsent).toHaveBeenCalledTimes(1);
    expect(ads.initialize).toHaveBeenCalledTimes(1);
  });

  it('opens privacy options without throwing', async () => {
    const ads = fakeAds();
    ads.showPrivacyOptions.mockRejectedValue(new Error('form unavailable'));
    const store = make(fakeBilling().billing, ads);
    await expect(store.getState().showPrivacyOptions()).resolves.toBeUndefined();
    expect(ads.showPrivacyOptions).toHaveBeenCalledTimes(1);
  });

  it('stop removes listeners and disconnects', async () => {
    const { billing, emitUpdated } = fakeBilling();
    const store = make(billing);
    await store.getState().start();
    store.getState().stop();
    emitUpdated(purchase('purchased', false));
    await flush();
    expect(store.getState().adsRemoved).toBe(false);
    expect(billing.disconnect).toHaveBeenCalledTimes(1);
  });
});
