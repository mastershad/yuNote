const { readFileSync } = require('fs') as { readFileSync(path: string, encoding: string): string };
const { resolve } = require('path') as { resolve(...parts: string[]): string };
export {};

function read(relativePath: string): string {
  return readFileSync(resolve(__dirname, '..', '..', relativePath), 'utf8');
}

describe('Android display contract', () => {
  it('locks MainActivity to portrait', () => {
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain(
      'android:screenOrientation="portrait"',
    );
  });

  it('registers a navigation-bar module that hides with transient swipe reveal', () => {
    const application = read('android/app/src/main/java/com/com.yunote.app/MainApplication.kt');
    const module = read('android/app/src/main/java/com/com.yunote.app/SystemBarsModule.kt');
    expect(application).toContain('add(SystemBarsPackage())');
    expect(module).toContain('hide(WindowInsets.Type.navigationBars())');
    expect(module).toContain('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE');
  });

  it('offers exactly the app UI languages in the Android 13+ per-app language picker', () => {
    const { APP_LANGUAGES } = require('../../src/i18n/languages') as typeof import('../../src/i18n/languages');
    expect(read('android/app/src/main/AndroidManifest.xml')).toContain('android:localeConfig="@xml/locales_config"');
    const declared = [...read('android/app/src/main/res/xml/locales_config.xml').matchAll(/<locale android:name="([^"]+)"/g)].map(m => m[1]);
    expect(declared).toEqual(APP_LANGUAGES.map(l => l.code));
  });
});
