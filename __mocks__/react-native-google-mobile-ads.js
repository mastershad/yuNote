// Jest stand-in for react-native-google-mobile-ads (no native AdMob SDK under
// Node). Only the surface src/monetization uses. `BannerAd` is a host
// component named 'BannerAd' so tests can find it and call its props.
const React = require('react');

const calls = [];
const mobileAdsInstance = {
  setRequestConfiguration: jest.fn(async () => {
    calls.push('setRequestConfiguration');
  }),
  initialize: jest.fn(async () => {
    calls.push('initialize');
    return [];
  }),
};

const consentInfo = {
  status: 'OBTAINED',
  canRequestAds: true,
  isConsentFormAvailable: true,
  privacyOptionsRequirementStatus: 'NOT_REQUIRED',
};

function BannerAd(props) {
  return React.createElement('BannerAd', props);
}

module.exports = {
  __esModule: true,
  default: () => mobileAdsInstance,
  MobileAds: () => mobileAdsInstance,
  BannerAd,
  BannerAdSize: {
    ANCHORED_ADAPTIVE_BANNER: 'ANCHORED_ADAPTIVE_BANNER',
    LARGE_ANCHORED_ADAPTIVE_BANNER: 'LARGE_ANCHORED_ADAPTIVE_BANNER',
  },
  TestIds: { ADAPTIVE_BANNER: 'ca-app-pub-3940256099942544/9214589741', BANNER: 'ca-app-pub-3940256099942544/6300978111' },
  MaxAdContentRating: { G: 'G', PG: 'PG', T: 'T', MA: 'MA' },
  AgeRestrictedTreatment: { CHILD: 'child', TEEN: 'teen', UNSPECIFIED: 'unspecified' },
  AdsConsentPrivacyOptionsRequirementStatus: { UNKNOWN: 'UNKNOWN', REQUIRED: 'REQUIRED', NOT_REQUIRED: 'NOT_REQUIRED' },
  AdsConsent: {
    gatherConsent: jest.fn(async () => ({ ...consentInfo })),
    getConsentInfo: jest.fn(async () => ({ ...consentInfo })),
    showPrivacyOptionsForm: jest.fn(async () => ({ ...consentInfo })),
  },
  __calls: calls,
};
