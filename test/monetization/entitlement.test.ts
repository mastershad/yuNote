import {
  resolveEntitlement,
  shouldShowBanner,
  type StorePurchase,
} from '../../src/monetization/entitlement';

function p(state: StorePurchase['state'], acknowledged: boolean, productId = 'remove_ads'): StorePurchase {
  return { productId, state, acknowledged, token: `${productId}-${state}` };
}

describe('resolveEntitlement', () => {
  it('keeps the cached value when the query failed', () => {
    expect(resolveEntitlement(true, { ok: false })).toEqual({ adsRemoved: true, pending: false, toAcknowledge: [] });
    expect(resolveEntitlement(false, { ok: false })).toEqual({ adsRemoved: false, pending: false, toAcknowledge: [] });
  });

  it('grants on a purchased remove_ads', () => {
    expect(resolveEntitlement(false, { ok: true, purchases: [p('purchased', true)] })).toEqual({
      adsRemoved: true,
      pending: false,
      toAcknowledge: [],
    });
  });

  it('asks to acknowledge an unacknowledged purchase', () => {
    const purchase = p('purchased', false);
    expect(resolveEntitlement(false, { ok: true, purchases: [purchase] })).toEqual({
      adsRemoved: true,
      pending: false,
      toAcknowledge: [purchase],
    });
  });

  it('does not grant or acknowledge a pending purchase', () => {
    expect(resolveEntitlement(false, { ok: true, purchases: [p('pending', false)] })).toEqual({
      adsRemoved: false,
      pending: true,
      toAcknowledge: [],
    });
  });

  it('revokes when Play answers without the purchase', () => {
    expect(resolveEntitlement(true, { ok: true, purchases: [] }).adsRemoved).toBe(false);
  });

  it('ignores purchases of other products', () => {
    expect(resolveEntitlement(false, { ok: true, purchases: [p('purchased', false, 'other')] })).toEqual({
      adsRemoved: false,
      pending: false,
      toAcknowledge: [],
    });
  });
});

describe('shouldShowBanner', () => {
  const allowed = { adsRemoved: false, canRequestAds: true, keyboardVisible: false, hasUnitId: true };

  it('shows only when every condition allows it', () => {
    expect(shouldShowBanner(allowed)).toBe(true);
  });

  it.each([
    ['ads were removed', { adsRemoved: true }],
    ['consent does not allow ads', { canRequestAds: false }],
    ['the keyboard is open', { keyboardVisible: true }],
    ['there is no ad unit id', { hasUnitId: false }],
  ])('hides when %s', (_label, override) => {
    expect(shouldShowBanner({ ...allowed, ...override })).toBe(false);
  });
});
