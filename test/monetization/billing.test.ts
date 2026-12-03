import * as iap from 'react-native-iap';
import { createPlayBillingAdapter, mapPurchase } from '../../src/monetization/billing';

const mockIap = iap as unknown as {
  requestPurchase: jest.Mock;
  acknowledgePurchaseAndroid: jest.Mock;
  initConnection: jest.Mock;
  getAvailablePurchases: jest.Mock;
  __emitPurchaseUpdated(p: unknown): void;
  __emitPurchaseError(e: unknown): void;
  __resetListeners(): void;
};

function androidPurchase(overrides: Record<string, unknown> = {}) {
  return {
    id: 'GPA.1',
    productId: 'remove_ads',
    purchaseState: 'purchased',
    purchaseToken: 't1',
    isAcknowledgedAndroid: true,
    platform: 'android',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockIap.__resetListeners();
});

describe('mapPurchase', () => {
  it('maps a purchased, acknowledged Android purchase', () => {
    expect(mapPurchase(androidPurchase())).toEqual({
      productId: 'remove_ads',
      state: 'purchased',
      acknowledged: true,
      token: 't1',
    });
  });

  it('maps a pending purchase', () => {
    expect(mapPurchase(androidPurchase({ purchaseState: 'pending', isAcknowledgedAndroid: null }))).toMatchObject({
      state: 'pending',
      acknowledged: false,
    });
  });

  it("maps an unknown state to 'unknown'", () => {
    expect(mapPurchase(androidPurchase({ purchaseState: 'something-new' })).state).toBe('unknown');
  });

  it('falls back to the purchase id when the token is missing', () => {
    expect(mapPurchase(androidPurchase({ purchaseToken: null })).token).toBe('GPA.1');
  });
});

describe('createPlayBillingAdapter', () => {
  it('launches an in-app purchase for exactly the requested sku', async () => {
    await createPlayBillingAdapter().buy('remove_ads');
    expect(mockIap.requestPurchase).toHaveBeenCalledTimes(1);
    expect(mockIap.requestPurchase).toHaveBeenCalledWith({
      request: { google: { skus: ['remove_ads'] } },
      type: 'in-app',
    });
  });

  it('acknowledges by purchase token', async () => {
    await createPlayBillingAdapter().acknowledge({ productId: 'remove_ads', state: 'purchased', acknowledged: false, token: 't9' });
    expect(mockIap.acknowledgePurchaseAndroid).toHaveBeenCalledWith('t9');
  });

  it('rejects connect when billing is unavailable', async () => {
    mockIap.initConnection.mockResolvedValueOnce(false);
    await expect(createPlayBillingAdapter().connect()).rejects.toThrow();
  });

  it('maps queried purchases', async () => {
    mockIap.getAvailablePurchases.mockResolvedValueOnce([androidPurchase({ isAcknowledgedAndroid: false })]);
    expect(await createPlayBillingAdapter().queryPurchases()).toEqual([
      { productId: 'remove_ads', state: 'purchased', acknowledged: false, token: 't1' },
    ]);
  });

  it('delivers purchase updates as StorePurchase and stops after unsubscribe', () => {
    const cb = jest.fn();
    const off = createPlayBillingAdapter().onPurchaseUpdated(cb);
    mockIap.__emitPurchaseUpdated(androidPurchase());
    expect(cb).toHaveBeenCalledWith({ productId: 'remove_ads', state: 'purchased', acknowledged: true, token: 't1' });
    off();
    mockIap.__emitPurchaseUpdated(androidPurchase());
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('reports a user cancel as cancelled', () => {
    const cb = jest.fn();
    createPlayBillingAdapter().onPurchaseError(cb);
    mockIap.__emitPurchaseError({ code: 'user-cancelled', message: 'cancelled' });
    mockIap.__emitPurchaseError({ code: 'unknown', message: 'boom' });
    expect(cb).toHaveBeenNthCalledWith(1, { cancelled: true, message: 'cancelled' });
    expect(cb).toHaveBeenNthCalledWith(2, { cancelled: false, message: 'boom' });
  });
});
