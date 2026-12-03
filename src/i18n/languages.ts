/** UI languages yuNote's interface can be shown in -- the same set as the
 * Key Fob app, so the two apps a user pairs never disagree about which
 * languages they speak. Anything else falls back to English. */
export type AppLanguageCode =
  | 'en'
  | 'de'
  | 'uk'
  | 'ru'
  | 'fr'
  | 'it'
  | 'es'
  | 'hr'
  | 'cs'
  | 'pl'
  | 'et'
  | 'lv';

export interface AppLanguageOption {
  code: AppLanguageCode;
  /** In the language's own script. */
  nativeName: string;
}

export const APP_LANGUAGES: AppLanguageOption[] = [
  { code: 'en', nativeName: 'English' },
  { code: 'de', nativeName: 'Deutsch' },
  { code: 'uk', nativeName: 'Українська' },
  { code: 'ru', nativeName: 'Русский' },
  { code: 'fr', nativeName: 'Français' },
  { code: 'it', nativeName: 'Italiano' },
  { code: 'es', nativeName: 'Español' },
  { code: 'hr', nativeName: 'Hrvatski' },
  { code: 'cs', nativeName: 'Čeština' },
  { code: 'pl', nativeName: 'Polski' },
  { code: 'et', nativeName: 'Eesti' },
  { code: 'lv', nativeName: 'Latviešu' },
];

const SUPPORTED_CODES = new Set<string>(APP_LANGUAGES.map(l => l.code));

export function isAppLanguageCode(value: string): value is AppLanguageCode {
  return SUPPORTED_CODES.has(value);
}
