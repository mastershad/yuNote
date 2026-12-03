import appConfig from '../../app.json';

describe('app.json AdMob config', () => {
  it('delays app measurement until consent allows ads', () => {
    // Without this the Mobile Ads SDK starts app measurement and sends
    // user-level data at app start — before UMP, and even for buyers.
    expect(appConfig['react-native-google-mobile-ads']).toMatchObject({ delay_app_measurement_init: true });
  });
});
