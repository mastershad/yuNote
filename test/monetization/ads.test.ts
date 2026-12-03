import mobileAds, * as gma from 'react-native-google-mobile-ads';
import { AdsConsent, AgeRestrictedTreatment, MaxAdContentRating, TestIds } from 'react-native-google-mobile-ads';
import { bannerUnitId, PRODUCTION_BANNER_UNIT_ID } from '../../src/monetization/adConfig';
import { createGoogleAdsAdapter } from '../../src/monetization/ads';

const mockCalls = (gma as unknown as { __calls: string[] }).__calls;

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
});

describe('adConfig', () => {
  it('uses the Google test banner in development', () => {
    expect(bannerUnitId(true)).toBe(TestIds.ADAPTIVE_BANNER);
  });

  it('uses the production unit in release, or none while it is not configured', () => {
    expect(bannerUnitId(false)).toBe(PRODUCTION_BANNER_UNIT_ID);
  });

  it('keeps the production unit either unset or a real AdMob unit id', () => {
    if (PRODUCTION_BANNER_UNIT_ID !== null) {
      expect(PRODUCTION_BANNER_UNIT_ID).toMatch(/^ca-app-pub-\d+\/\d+$/);
    }
  });
});

describe('createGoogleAdsAdapter', () => {
  it('configures PG content and no child treatment before initializing', async () => {
    await createGoogleAdsAdapter().initialize();
    expect(mobileAds().setRequestConfiguration).toHaveBeenCalledWith({
      maxAdContentRating: MaxAdContentRating.PG,
      ageRestrictedTreatment: AgeRestrictedTreatment.UNSPECIFIED,
    });
    expect(mockCalls).toEqual(['setRequestConfiguration', 'initialize']);
  });

  it('reports what consent allows', async () => {
    (AdsConsent.gatherConsent as jest.Mock).mockResolvedValueOnce({
      status: 'REQUIRED',
      canRequestAds: false,
      isConsentFormAvailable: true,
      privacyOptionsRequirementStatus: 'REQUIRED',
    });
    expect(await createGoogleAdsAdapter().gatherConsent()).toEqual({ canRequestAds: false, privacyOptionsRequired: true });
  });

  it('reports no privacy options when they are not required', async () => {
    expect(await createGoogleAdsAdapter().gatherConsent()).toEqual({ canRequestAds: true, privacyOptionsRequired: false });
  });

  it('falls back to the cached consent info when the update fails', async () => {
    (AdsConsent.gatherConsent as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    (AdsConsent.getConsentInfo as jest.Mock).mockResolvedValueOnce({
      status: 'OBTAINED',
      canRequestAds: true,
      isConsentFormAvailable: true,
      privacyOptionsRequirementStatus: 'REQUIRED',
    });
    expect(await createGoogleAdsAdapter().gatherConsent()).toEqual({ canRequestAds: true, privacyOptionsRequired: true });
  });

  it('opens the privacy options form', async () => {
    await createGoogleAdsAdapter().showPrivacyOptions();
    expect(AdsConsent.showPrivacyOptionsForm).toHaveBeenCalledTimes(1);
  });
});
