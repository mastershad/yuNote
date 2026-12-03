import React from 'react';
import { Keyboard } from 'react-native';
import { create } from 'zustand';
import TestRenderer, { act } from 'react-test-renderer';
import { BannerAd } from 'react-native-google-mobile-ads';
import { AdBanner } from '../../src/monetization/AdBanner';
import type { MonetizationState } from '../../src/monetization/monetizationStore';
import { getThemePalette } from '../../src/ui/theme';
import { en } from '../../src/i18n/locales/en';
import { getLocales } from 'react-native-localize';

const mockedGetLocales = getLocales as jest.Mock;
const defaultGetLocales = mockedGetLocales.getMockImplementation();

const palette = getThemePalette('light');

function fakeStore(overrides: Partial<MonetizationState> = {}) {
  return create<MonetizationState>(() => ({
    adsRemoved: false,
    purchasePending: false,
    buying: false,
    canRequestAds: true,
    privacyOptionsRequired: false,
    lastError: null,
    loadCached: jest.fn(async () => {}),
    start: jest.fn(async () => {}),
    refresh: jest.fn(async () => {}),
    buyRemoveAds: jest.fn(async () => {}),
    showPrivacyOptions: jest.fn(async () => {}),
    stop: jest.fn(),
    ...overrides,
  }));
}

const keyboardHandlers: Record<string, () => void> = {};

beforeEach(() => {
  mockedGetLocales.mockReturnValue([{ languageCode: 'en', countryCode: 'US', languageTag: 'en-US', isRTL: false }]);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, handler: () => void) => {
    keyboardHandlers[event] = handler;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
});

afterEach(() => {
  jest.restoreAllMocks();
  mockedGetLocales.mockReset();
  if (defaultGetLocales) mockedGetLocales.mockImplementation(defaultGetLocales);
});

async function render(store = fakeStore()) {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<AdBanner store={store} palette={palette} />);
  });
  return tree;
}

const byTestId = (tree: TestRenderer.ReactTestRenderer, testID: string) =>
  tree.root.findAll(node => node.props.testID === testID && typeof node.type === 'string');

const texts = (tree: TestRenderer.ReactTestRenderer) =>
  tree.root.findAll(node => (node.type as unknown) === 'Text').map(node => node.props.children);

describe('AdBanner', () => {
  it('renders the strip and banner when ads are allowed', async () => {
    const tree = await render();
    expect(byTestId(tree, 'ad-banner')).toHaveLength(1);
    expect(byTestId(tree, 'remove-ads')).toHaveLength(1);
    expect(tree.root.findByType(BannerAd).props.size).toBe('LARGE_ANCHORED_ADAPTIVE_BANNER');
  });

  it('renders nothing when ads are removed', async () => {
    const tree = await render(fakeStore({ adsRemoved: true }));
    expect(tree.toJSON()).toBeNull();
  });

  it('renders nothing until consent allows ads', async () => {
    const tree = await render(fakeStore({ canRequestAds: false }));
    expect(tree.toJSON()).toBeNull();
  });

  it('hides while the keyboard is open', async () => {
    const tree = await render();
    await act(async () => keyboardHandlers.keyboardDidShow());
    expect(tree.toJSON()).toBeNull();
    await act(async () => keyboardHandlers.keyboardDidHide());
    expect(byTestId(tree, 'ad-banner')).toHaveLength(1);
  });

  it('collapses after a failed ad load', async () => {
    const tree = await render();
    await act(async () => tree.root.findByType(BannerAd).props.onAdFailedToLoad(new Error('no fill')));
    expect(byTestId(tree, 'ad-banner')).toHaveLength(0);
    expect(byTestId(tree, 'remove-ads')).toHaveLength(1);
  });

  it('remove ads calls buyRemoveAds', async () => {
    const store = fakeStore();
    const tree = await render(store);
    await act(async () => tree.root.findByProps({ testID: 'remove-ads' }).props.onPress());
    expect(store.getState().buyRemoveAds).toHaveBeenCalledTimes(1);
  });

  it('shows privacy settings only when required', async () => {
    expect(byTestId(await render(), 'privacy-options')).toHaveLength(0);
    const store = fakeStore({ privacyOptionsRequired: true });
    const tree = await render(store);
    await act(async () => tree.root.findByProps({ testID: 'privacy-options' }).props.onPress());
    expect(store.getState().showPrivacyOptions).toHaveBeenCalledTimes(1);
  });

  it('shows pending and failure messages', async () => {
    expect(texts(await render(fakeStore({ purchasePending: true })))).toContain(en['ads.purchasePending']);
    expect(texts(await render(fakeStore({ lastError: 'purchase-failed' })))).toContain(en['ads.purchaseFailed']);
  });
});
