import React from 'react';
import { AppState, Text } from 'react-native';
import { create } from 'zustand';
import TestRenderer, { act } from 'react-test-renderer';
import { getLocales } from 'react-native-localize';
import App from '../../App';
import type { AppStores } from '../../src/app/stores';

const mockedGetLocales = getLocales as jest.Mock;
const defaultGetLocales = mockedGetLocales.getMockImplementation();

function phoneLanguage(code: string) {
  mockedGetLocales.mockReturnValue([
    { languageCode: code, countryCode: 'XX', languageTag: `${code}-XX`, isRTL: false },
  ]);
}

function fakeStores(): AppStores {
  const notes = create(() => ({
    notes: [],
    loadNotes: jest.fn().mockResolvedValue(undefined),
    createNote: jest.fn(),
    updateNote: jest.fn(),
    deleteNote: jest.fn(),
  }));
  const lists = create(() => ({
    lists: [],
    itemsByListId: {},
    loadLists: jest.fn().mockResolvedValue(undefined),
    createList: jest.fn(),
    deleteList: jest.fn(),
    loadItems: jest.fn(),
    addItem: jest.fn(),
    toggleItem: jest.fn(),
    removeItem: jest.fn(),
  }));
  const classes = create(() => ({
    classes: [],
    noteCounts: {},
    loadClasses: jest.fn().mockResolvedValue(undefined),
    createClass: jest.fn(),
    deleteClass: jest.fn(),
    renameClass: jest.fn(),
  }));
  const monetization = create(() => ({
    adsRemoved: false,
    purchasePending: false,
    buying: false,
    canRequestAds: false,
    privacyOptionsRequired: false,
    lastError: null,
    loadCached: jest.fn().mockResolvedValue(undefined),
    start: jest.fn().mockResolvedValue(undefined),
    refresh: jest.fn().mockResolvedValue(undefined),
    buyRemoveAds: jest.fn(),
    showPrivacyOptions: jest.fn(),
    stop: jest.fn(),
  }));
  return { notes, lists, classes, monetization, requestSync: jest.fn(), close: jest.fn() } as unknown as AppStores;
}

function visibleText(tree: TestRenderer.ReactTestRenderer): string[] {
  return tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));
}

async function renderApp() {
  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<App bootstrap={async () => fakeStores()} />);
  });
  return tree;
}

afterEach(() => {
  mockedGetLocales.mockReset();
  mockedGetLocales.mockImplementation(defaultGetLocales);
  (AppState.addEventListener as jest.Mock).mockClear();
});

describe('UI language follows the phone', () => {
  it('shows English on an English phone', async () => {
    phoneLanguage('en');
    const text = visibleText(await renderApp());
    expect(text).toEqual(expect.arrayContaining(['Notes', 'Lists', 'Your thoughts, always at hand.']));
  });

  it('shows German on a German phone', async () => {
    phoneLanguage('de');
    const text = visibleText(await renderApp());
    expect(text).toEqual(expect.arrayContaining(['Notizen', 'Listen']));
  });

  it('falls back to English on a phone in an unsupported language', async () => {
    phoneLanguage('ja');
    const text = visibleText(await renderApp());
    expect(text).toEqual(expect.arrayContaining(['Notes', 'Lists']));
  });

  it('switches language when the app returns to the foreground after a system language change', async () => {
    phoneLanguage('en');
    const tree = await renderApp();
    expect(visibleText(tree)).toContain('Notes');

    phoneLanguage('uk');
    const listeners = (AppState.addEventListener as jest.Mock).mock.calls
      .filter(([event]) => event === 'change')
      .map(([, listener]) => listener as (state: string) => void);
    await act(async () => {
      listeners.forEach(listener => listener('active'));
    });

    expect(visibleText(tree)).toEqual(expect.arrayContaining(['Нотатки', 'Списки']));
  });
});
