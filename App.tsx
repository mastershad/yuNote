import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  NativeModules,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createAppStores, type AppStores } from './src/app/stores';
import { NotesScreen } from './src/ui/NotesScreen';
import { ListsScreen } from './src/ui/ListsScreen';
import { getThemePalette, type ThemePalette } from './src/ui/theme';
import { LocaleProvider, useTranslation } from './src/i18n';
import { AdBanner } from './src/monetization/AdBanner';

type Tab = 'notes' | 'lists';

export interface AppProps {
  bootstrap?: () => Promise<AppStores>;
}

export default function App(props: AppProps) {
  return (
    <LocaleProvider>
      <AppShell {...props} />
    </LocaleProvider>
  );
}

function AppShell({ bootstrap = createAppStores }: AppProps) {
  const { t } = useTranslation();
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const palette = useMemo(() => getThemePalette(mode), [mode]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [stores, setStores] = useState<AppStores | null>(null);
  // `message: null` = a non-Error rejection; rendered as the localized
  // "unknown error" at display time so the bootstrap effect needn't depend on `t`.
  const [startupError, setStartupError] = useState<{ message: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<Tab>('notes');

  useEffect(() => {
    const systemBars = NativeModules.SystemBars as
      | { setNavigationBarStyle(color: string, darkIcons: boolean): void }
      | undefined;
    systemBars?.setNavigationBarStyle(palette.navigationBar, mode === 'light');
  }, [mode, palette.navigationBar]);

  const retry = useCallback(() => {
    setStartupError(null);
    setStores(null);
    setAttempt(value => value + 1);
  }, []);

  useEffect(() => {
    let active = true;
    let opened: AppStores | null = null;
    bootstrap()
      .then(value => {
        opened = value;
        if (active) {
          setStores(value);
          value.requestSync();
          value.monetization.getState().start().catch(() => {
            // Ads and billing are optional; the notes app works without them.
          });
        } else {
          value.close();
        }
      })
      .catch(error => {
        if (active) {
          setStartupError({ message: error instanceof Error ? error.message : null });
        }
      });

    return () => {
      active = false;
      opened?.close();
    };
  }, [bootstrap, attempt]);

  useEffect(() => {
    if (!stores) return;
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active') return;
      const noteOptions = stores.notes.getState().lastLoadOptions ?? { classId: null, sort: 'date-desc' as const };
      void Promise.all([
        stores.notes.getState().loadNotes(noteOptions),
        stores.lists.getState().loadLists(),
        stores.classes.getState().loadClasses(),
      ]).catch(() => {
        // The next explicit screen action will retry; keep the current local view usable.
      });
      stores.requestSync();
      stores.monetization.getState().refresh().catch(() => {
        // Keep the cached entitlement; the next foreground return retries.
      });
    });
    return () => subscription.remove();
  }, [stores]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={styles.safeArea}>
        <StatusBar
          barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
          backgroundColor={palette.statusBar}
        />
        {!stores && !startupError ? (
          <View style={styles.center} testID="startup-loading">
            <View style={styles.brandMark}><Text style={styles.brandEmoji}>🦝</Text></View>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={styles.muted}>{t('app.loading')}</Text>
          </View>
        ) : null}
        {!stores && startupError ? (
          <View style={styles.center} testID="startup-error">
            <View style={styles.brandMark}><Text style={styles.brandEmoji}>🦝</Text></View>
            <Text style={styles.errorTitle}>{t('app.startupFailed')}</Text>
            <Text style={styles.muted}>{startupError.message ?? t('app.unknownError')}</Text>
            <Pressable testID="startup-retry" onPress={retry} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>{t('app.retry')}</Text>
            </Pressable>
          </View>
        ) : null}
        {stores ? (
          <View style={styles.app}>
            <View style={styles.content}>
              {tab === 'notes' ? (
                <NotesScreen store={stores.notes} classesStore={stores.classes} db={stores.db} palette={palette} />
              ) : (
                <ListsScreen store={stores.lists} palette={palette} />
              )}
            </View>
            <AdBanner store={stores.monetization} palette={palette} />
            <View style={styles.tabBar}>
              <TabButton
                label={t('app.tabNotes')}
                symbol="▤"
                selected={tab === 'notes'}
                onPress={() => setTab('notes')}
                testID="tab-notes"
                palette={palette}
              />
              <TabButton
                label={t('app.tabLists')}
                symbol="✓"
                selected={tab === 'lists'}
                onPress={() => setTab('lists')}
                testID="tab-lists"
                palette={palette}
              />
            </View>
          </View>
        ) : null}
      </View>
    </GestureHandlerRootView>
  );
}

function TabButton(props: {
  label: string;
  symbol: string;
  selected: boolean;
  onPress(): void;
  testID: string;
  palette: ThemePalette;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: props.selected }}
      testID={props.testID}
      onPress={props.onPress}
      style={stylesBase.tabButton}>
      {/* Always a background (transparent when unselected): Android drops
          borderRadius on a background added after mount, so the pill of a
          tab selected later would render square. */}
      <View
        testID={`${props.testID}-icon`}
        style={[stylesBase.tabIcon, { backgroundColor: props.selected ? props.palette.accentSoft : 'transparent' }]}>
        <Text style={{ color: props.selected ? props.palette.accent : props.palette.mutedText, fontSize: 22 }}>
          {props.symbol}
        </Text>
      </View>
      <Text style={{ color: props.selected ? props.palette.accent : props.palette.mutedText, fontWeight: '700' }}>
        {props.label}
      </Text>
    </Pressable>
  );
}

const stylesBase = StyleSheet.create({
  tabButton: { flex: 1, minHeight: 66, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabIcon: { width: 38, height: 30, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

function createStyles(p: ThemePalette) {
  return StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: p.background },
    app: { flex: 1 },
    content: { flex: 1 },
    placeholder: { flex: 1, paddingHorizontal: 24, paddingTop: 28 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 18 },
    brandMark: { width: 92, height: 92, borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: p.accentSoft },
    brandEmoji: { fontSize: 50 },
    eyebrow: { color: p.accent, fontWeight: '900', letterSpacing: 4, fontSize: 13 },
    title: { color: p.text, fontSize: 38, lineHeight: 44, fontWeight: '900', marginTop: 8 },
    errorTitle: { color: p.text, fontSize: 24, fontWeight: '900', textAlign: 'center' },
    muted: { color: p.mutedText, fontSize: 17, lineHeight: 24, textAlign: 'center' },
    primaryButton: { minHeight: 52, paddingHorizontal: 26, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: p.accent },
    primaryButtonText: { color: p.onAccent, fontSize: 16, fontWeight: '800' },
    tabBar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.border, backgroundColor: p.surface, paddingBottom: 4 },
  });
}
