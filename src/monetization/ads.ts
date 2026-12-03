import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  AgeRestrictedTreatment,
  MaxAdContentRating,
} from 'react-native-google-mobile-ads';

export interface ConsentResult {
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}

export interface AdsAdapter {
  /** UMP: refresh consent info and show the consent form when required. */
  gatherConsent(): Promise<ConsentResult>;
  /** Request configuration first, then the Mobile Ads SDK. */
  initialize(): Promise<void>;
  showPrivacyOptions(): Promise<void>;
}

export function createGoogleAdsAdapter(): AdsAdapter {
  return {
    async gatherConsent() {
      const info = await AdsConsent.gatherConsent();
      return {
        canRequestAds: info.canRequestAds,
        privacyOptionsRequired:
          info.privacyOptionsRequirementStatus === AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
      };
    },
    async initialize() {
      // ageRestrictedTreatment replaces the deprecated tagForChildDirectedTreatment /
      // tagForUnderAgeOfConsent flags: yuNote is not directed at children.
      await mobileAds().setRequestConfiguration({
        maxAdContentRating: MaxAdContentRating.PG,
        ageRestrictedTreatment: AgeRestrictedTreatment.UNSPECIFIED,
      });
      await mobileAds().initialize();
    },
    async showPrivacyOptions() {
      await AdsConsent.showPrivacyOptionsForm();
    },
  };
}
