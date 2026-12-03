import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import type { StoreApi, UseBoundStore } from 'zustand';
import { useTranslation } from '../i18n';
import type { ThemePalette } from '../ui/theme';
import { bannerUnitId } from './adConfig';
import { shouldShowBanner } from './entitlement';
import type { MonetizationState } from './monetizationStore';
import { useKeyboardVisible } from './useKeyboardVisible';

/**
 * The only ad placement: a strip with "Remove ads" (and the UMP privacy
 * entry point when required), the anchored banner under it, and a gap plus
 * divider before the tab bar so a tab tap never lands on the ad.
 */
export function AdBanner(props: { store: UseBoundStore<StoreApi<MonetizationState>>; palette: ThemePalette }) {
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(props.palette), [props.palette]);
  const adsRemoved = props.store(s => s.adsRemoved);
  const canRequestAds = props.store(s => s.canRequestAds);
  const privacyOptionsRequired = props.store(s => s.privacyOptionsRequired);
  const purchasePending = props.store(s => s.purchasePending);
  const buying = props.store(s => s.buying);
  const lastError = props.store(s => s.lastError);
  const keyboardVisible = useKeyboardVisible();
  const [loadFailed, setLoadFailed] = useState(false);
  const unitId = bannerUnitId(__DEV__);

  if (!shouldShowBanner({ adsRemoved, canRequestAds, keyboardVisible, hasUnitId: unitId !== null })) {
    return null;
  }

  return (
    <View style={styles.container}>
      <View style={styles.strip}>
        <Text style={styles.status} numberOfLines={1}>
          {purchasePending ? t('ads.purchasePending') : lastError ? t('ads.purchaseFailed') : ''}
        </Text>
        {privacyOptionsRequired ? (
          <Pressable testID="privacy-options" accessibilityRole="button" hitSlop={8} onPress={() => void props.store.getState().showPrivacyOptions()}>
            <Text style={styles.link}>{t('ads.privacySettings')}</Text>
          </Pressable>
        ) : null}
        <Pressable
          testID="remove-ads"
          accessibilityRole="button"
          accessibilityState={{ disabled: buying }}
          disabled={buying}
          hitSlop={8}
          onPress={() => void props.store.getState().buyRemoveAds()}>
          <Text style={[styles.link, buying && styles.disabled]}>{t('ads.removeAds')}</Text>
        </Pressable>
      </View>
      {loadFailed ? null : (
        <View testID="ad-banner" style={styles.banner}>
          <BannerAd
            unitId={unitId as string}
            size={BannerAdSize.LARGE_ANCHORED_ADAPTIVE_BANNER}
            onAdFailedToLoad={() => setLoadFailed(true)}
          />
        </View>
      )}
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
      marginBottom: 8,
    },
    strip: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 6 },
    status: { flex: 1, color: p.mutedText, fontSize: 13 },
    link: { color: p.accent, fontSize: 13, fontWeight: '700' },
    disabled: { color: p.mutedText },
    banner: { alignItems: 'center' },
  });
}
