import React from 'react';
import { create } from 'zustand';
import TestRenderer, { act } from 'react-test-renderer';
import { AppState, StyleSheet } from 'react-native';
import App from '../../App';
import type { AppStores } from '../../src/app/stores';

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
  return { notes, lists, classes, monetization, requestSync:jest.fn(), close: jest.fn() } as unknown as AppStores;
}

describe('App shell', () => {
  it('boots local stores and switches between Notes and Lists', async () => {
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<App bootstrap={async () => fakeStores()} />);
    });

    expect(tree.root.findByProps({ testID: 'notes-screen' })).toBeTruthy();

    await act(async () => {
      tree.root.findByProps({ testID: 'tab-lists' }).props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'lists-screen' })).toBeTruthy();
  });

  it('gives every tab pill a background from the first render', async () => {
    // Android (Fabric) drops borderRadius on a background added after mount:
    // a pill that only gets its colour when selected renders square.
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<App bootstrap={async () => fakeStores()} />);
    });
    const pillBackground = (id: string) =>
      StyleSheet.flatten(tree.root.findAll(node => node.props.testID === id)[0].props.style).backgroundColor;

    expect(pillBackground('tab-lists-icon')).toBe('transparent');
    const selected = pillBackground('tab-notes-icon');
    expect(selected).not.toBe('transparent');

    await act(async () => {
      tree.root.findAll(node => node.props.testID === 'tab-lists')[0].props.onPress();
    });
    expect(pillBackground('tab-lists-icon')).toBe(selected);
    expect(pillBackground('tab-notes-icon')).toBe('transparent');
  });

  it('offers retry when local storage initialization fails', async () => {
    const bootstrap = jest
      .fn()
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce(fakeStores());

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<App bootstrap={bootstrap} />);
    });

    expect(tree.root.findByProps({ testID: 'startup-error' })).toBeTruthy();

    await act(async () => {
      tree.root.findByProps({ testID: 'startup-retry' }).props.onPress();
    });

    expect(tree.root.findByProps({ testID: 'notes-screen' })).toBeTruthy();
    expect(bootstrap).toHaveBeenCalledTimes(2);
  });

  it('renders the shell when monetization start rejects', async () => {
    const stores = fakeStores();
    (stores.monetization.getState().start as jest.Mock).mockRejectedValueOnce(new Error('billing exploded'));
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<App bootstrap={async () => stores} />);
    });
    expect(stores.monetization.getState().start).toHaveBeenCalledTimes(1);
    await act(async () => {
      tree.root.findByProps({ testID: 'tab-lists' }).props.onPress();
    });
    expect(tree.root.findByProps({ testID: 'lists-screen' })).toBeTruthy();
  });

  it('re-checks purchases when the app returns to the foreground', async () => {
    const stores = fakeStores();
    const listeners: Array<(state: string) => void> = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, cb: (state: string) => void) => {
      listeners.push(cb);
      return { remove: jest.fn() };
    }) as unknown as typeof AppState.addEventListener);
    await act(async () => {
      TestRenderer.create(<App bootstrap={async () => stores} />);
    });
    await act(async () => listeners.forEach(cb => cb('active')));
    expect(stores.monetization.getState().refresh).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });

  it('requests a non-blocking journal flush after bootstrap',async()=>{
    const stores=fakeStores();
    await act(async()=>{TestRenderer.create(<App bootstrap={async()=>stores}/>);});
    expect(stores.requestSync).toHaveBeenCalledTimes(1);
  });
});

