import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import type { StoreApi, UseBoundStore } from 'zustand';
import { useTranslation } from '../i18n';
import type { ThemePalette } from '../ui/theme';
import { bannerUnitId } from './adConfig';
import { shouldShowBanner } from './entitlement';
import type { MonetizationState } from './monetizationStore';
import { useKeyboardVisible } from './useKeyboardVisible';

type Store = UseBoundStore<StoreApi<MonetizationState>>;

// Links above the ad may grow their touch area sideways and upwards, never
// down towards the ad (AdMob: no interactive elements that invite accidental clicks).
const LINK_HIT_SLOP = { top: 8, left: 8, right: 8, bottom: 0 };

/**
 * The only ad placement, between the screen content and the tab bar. Mounted
 * only while ads are allowed; the slot inside it owns the ad's load state, so
 * hiding (keyboard, purchase) and showing again starts from a clean load.
 */
export function AdBanner(props: { store: Store; palette: ThemePalette }) {
  const adsRemoved = props.store(s => s.adsRemoved);
  const canRequestAds = props.store(s => s.canRequestAds);
  const keyboardVisible = useKeyboardVisible();
  const unitId = bannerUnitId(__DEV__);

  if (unitId === null || !shouldShowBanner({ adsRemoved, canRequestAds, keyboardVisible, hasUnitId: true })) {
    return null;
  }
  return <AdSlot store={props.store} palette={props.palette} unitId={unitId} />;
}

/**
 * Takes no space until the ad has loaded: BannerAd itself renders 0×0 until
 * then, and the strip, gap and dividers appear only with a loaded ad. A failed
 * load collapses the slot; the next return to the foreground tries again.
 */
function AdSlot(props: { store: Store; palette: ThemePalette; unitId: string }) {
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(props.palette), [props.palette]);
  const privacyOptionsRequired = props.store(s => s.privacyOptionsRequired);
  const purchasePending = props.store(s => s.purchasePending);
  const buying = props.store(s => s.buying);
  const lastError = props.store(s => s.lastError);
  const status = purchasePending ? t('ads.purchasePending') : lastError ? t('ads.purchaseFailed') : null;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failedRef = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || !failedRef.current) return;
      failedRef.current = false;
      setFailed(false);
      setAttempt(value => value + 1);
    });
    return () => subscription.remove();
  }, []);

  if (failed) return null;

  return (
    <View style={loaded ? styles.container : undefined}>
      {loaded ? (
        <View testID="ad-strip" style={styles.strip}>
          {status ? (
            <Text testID="ad-status" style={styles.status}>
              {status}
            </Text>
          ) : null}
          <View testID="ad-links" style={styles.links}>
            {privacyOptionsRequired ? (
              <Pressable
                testID="privacy-options"
                accessibilityRole="button"
                hitSlop={LINK_HIT_SLOP}
                onPress={() => void props.store.getState().showPrivacyOptions()}>
                <Text style={styles.link}>{t('ads.privacySettings')}</Text>
              </Pressable>
            ) : null}
            <Pressable
              testID="remove-ads"
              accessibilityRole="button"
              accessibilityState={{ disabled: buying }}
              disabled={buying}
              hitSlop={LINK_HIT_SLOP}
              onPress={() => void props.store.getState().buyRemoveAds()}>
              <Text style={[styles.link, buying && styles.disabled]}>{t('ads.removeAds')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <View testID="ad-banner" style={styles.banner}>
        <BannerAd
          key={attempt}
          unitId={props.unitId}
          size={BannerAdSize.LARGE_ANCHORED_ADAPTIVE_BANNER}
          onAdLoaded={() => setLoaded(true)}
          onAdFailedToLoad={() => {
            failedRef.current = true;
            setLoaded(false);
            setFailed(true);
          }}
        />
      </View>
    </View>
  );
}

function createStyles(p: ThemePalette) {
  return StyleSheet.create({
    container: {
      backgroundColor: p.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: p.border,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: p.border,
      paddingBottom: 8,
      marginBottom: 12,
    },
    // marginBottom keeps the links well clear of the ad below: on device a tap
    // on "Remove ads" 12dp above the ad once registered as an ad click.
    strip: { paddingHorizontal: 16, paddingTop: 6, marginBottom: 32 },
    // The purchase message gets a full line of its own (never cut off, in any
    // language) and is rendered only while there is something to say.
    status: { color: p.mutedText, fontSize: 13, marginBottom: 6 },
    links: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 16 },
    link: { color: p.accent, fontSize: 13, fontWeight: '700' },
    disabled: { color: p.mutedText },
    banner: { alignItems: 'center' },
  });
}
