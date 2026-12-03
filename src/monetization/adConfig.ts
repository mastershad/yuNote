import { TestIds } from 'react-native-google-mobile-ads';

/**
 * Real AdMob banner unit id (`ca-app-pub-…/…`), from AdMob → Apps → yuNote →
 * Ad units. Not a secret. While it is `null`, release builds show no banner at
 * all, so a build can never ship with Google's test ads by accident.
 * See docs/RELEASE.md, "Реклама и покупка".
 */
export const PRODUCTION_BANNER_UNIT_ID: string | null = null;

export function bannerUnitId(isDev: boolean): string | null {
  return isDev ? TestIds.ADAPTIVE_BANNER : PRODUCTION_BANNER_UNIT_ID;
}
