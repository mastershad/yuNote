import React from 'react';
import { AppState, Keyboard, StyleSheet } from 'react-native';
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
let appStateHandlers: Array<(state: string) => void> = [];

beforeEach(() => {
  mockedGetLocales.mockReturnValue([{ languageCode: 'en', countryCode: 'US', languageTag: 'en-US', isRTL: false }]);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, handler: () => void) => {
    keyboardHandlers[event] = handler;
    return { remove: jest.fn() };
  }) as unknown as typeof Keyboard.addListener);
  appStateHandlers = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (state: string) => void) => {
    appStateHandlers.push(handler);
    return { remove: jest.fn() };
  }) as unknown as typeof AppState.addEventListener);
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

async function loadAd(tree: TestRenderer.ReactTestRenderer) {
  await act(async () => tree.root.findByType(BannerAd).props.onAdLoaded({ width: 360, height: 90 }));
}

async function renderLoaded(store = fakeStore()) {
  const tree = await render(store);
  await loadAd(tree);
  return tree;
}

describe('AdBanner', () => {
  it('requests the large anchored banner while taking no space before it loads', async () => {
    const tree = await render();
    expect(tree.root.findByType(BannerAd).props.size).toBe('LARGE_ANCHORED_ADAPTIVE_BANNER');
    expect(byTestId(tree, 'remove-ads')).toHaveLength(0);
    const outer = StyleSheet.flatten((tree.toJSON() as TestRenderer.ReactTestRendererJSON).props.style) ?? {};
    expect(outer).not.toHaveProperty('paddingBottom');
    expect(outer).not.toHaveProperty('marginBottom');
    expect(outer).not.toHaveProperty('borderTopWidth');
  });

  it('shows the strip once the ad has loaded', async () => {
    const tree = await renderLoaded();
    expect(byTestId(tree, 'ad-banner')).toHaveLength(1);
    expect(byTestId(tree, 'remove-ads')).toHaveLength(1);
  });

  it('renders nothing when ads are removed', async () => {
    const tree = await render(fakeStore({ adsRemoved: true }));
    expect(tree.toJSON()).toBeNull();
  });

  it('renders nothing until consent allows ads', async () => {
    const tree = await render(fakeStore({ canRequestAds: false }));
    expect(tree.toJSON()).toBeNull();
  });

  it('hides while the keyboard is open and reloads after it closes', async () => {
    const tree = await renderLoaded();
    await act(async () => keyboardHandlers.keyboardDidShow());
    expect(tree.toJSON()).toBeNull();
    await act(async () => keyboardHandlers.keyboardDidHide());
    expect(byTestId(tree, 'ad-banner')).toHaveLength(1);
    expect(byTestId(tree, 'remove-ads')).toHaveLength(0);
  });

  it('collapses after a failed ad load and retries on the next foreground', async () => {
    const tree = await renderLoaded();
    await act(async () => tree.root.findByType(BannerAd).props.onAdFailedToLoad(new Error('no fill')));
    expect(byTestId(tree, 'ad-banner')).toHaveLength(0);
    expect(byTestId(tree, 'remove-ads')).toHaveLength(0);
    await act(async () => appStateHandlers.forEach(handler => handler('active')));
    expect(byTestId(tree, 'ad-banner')).toHaveLength(1);
  });

  it('keeps touch targets from reaching into the ad', async () => {
    const tree = await renderLoaded(fakeStore({ privacyOptionsRequired: true }));
    expect(tree.root.findByProps({ testID: 'remove-ads' }).props.hitSlop).toMatchObject({ bottom: 0 });
    expect(tree.root.findByProps({ testID: 'privacy-options' }).props.hitSlop).toMatchObject({ bottom: 0 });
  });

  it('keeps the links at least 32dp above the ad', async () => {
    const tree = await renderLoaded();
    const [strip] = byTestId(tree, 'ad-strip');
    expect(StyleSheet.flatten(strip.props.style).marginBottom).toBeGreaterThanOrEqual(32);
  });

  it('remove ads calls buyRemoveAds', async () => {
    const store = fakeStore();
    const tree = await renderLoaded(store);
    await act(async () => tree.root.findByProps({ testID: 'remove-ads' }).props.onPress());
    expect(store.getState().buyRemoveAds).toHaveBeenCalledTimes(1);
  });

  it('shows privacy settings only when required', async () => {
    expect(byTestId(await renderLoaded(), 'privacy-options')).toHaveLength(0);
    const store = fakeStore({ privacyOptionsRequired: true });
    const tree = await renderLoaded(store);
    await act(async () => tree.root.findByProps({ testID: 'privacy-options' }).props.onPress());
    expect(store.getState().showPrivacyOptions).toHaveBeenCalledTimes(1);
  });

  it('shows pending and failure messages', async () => {
    expect(texts(await renderLoaded(fakeStore({ purchasePending: true })))).toContain(en['ads.purchasePending']);
    expect(texts(await renderLoaded(fakeStore({ lastError: 'purchase-failed' })))).toContain(en['ads.purchaseFailed']);
  });

  it('gives a purchase message its own untruncated line above the links', async () => {
    const tree = await renderLoaded(fakeStore({ lastError: 'purchase-failed', privacyOptionsRequired: true }));
    const [status] = byTestId(tree, 'ad-status');
    expect(status.props.children).toBe(en['ads.purchaseFailed']);
    expect(status.props.numberOfLines).toBeUndefined();
    const [links] = byTestId(tree, 'ad-links');
    expect(links.findAll(node => node.props.testID === 'ad-status')).toHaveLength(0);
  });

  it('takes no line for the status when there is no message', async () => {
    expect(byTestId(await renderLoaded(), 'ad-status')).toHaveLength(0);
  });
});
