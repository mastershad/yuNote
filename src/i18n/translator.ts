import { getLocales } from 'react-native-localize';
import { isAppLanguageCode, type AppLanguageCode } from './languages';
import { en } from './locales/en';
import { de } from './locales/de';
import { uk } from './locales/uk';
import { ru } from './locales/ru';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { es } from './locales/es';
import { hr } from './locales/hr';
import { cs } from './locales/cs';
import { pl } from './locales/pl';
import { et } from './locales/et';
import { lv } from './locales/lv';

export type TranslationKey = keyof typeof en;
export type Catalog = Record<TranslationKey, string>;
export type TranslationParams = Record<string, string | number>;

/** Keys that exist as `<base>.one` / `.few` / `.many` triples. */
export type PluralKey = TranslationKey extends infer K
  ? K extends `${infer Base}.one`
    ? Base
    : never
  : never;

/**
 * Three buckets cover every language yuNote ships: 'one' is the singular
 * form, 'few' the Slavic/Baltic 2-4-style form, 'many' everything else.
 * Two-form languages (en, de, fr, ...) never return 'few' and just repeat
 * the plural in that slot. Hand-rolled instead of Intl.PluralRules because
 * Hermes on Android doesn't reliably implement PluralRules.
 */
export type PluralCategory = 'one' | 'few' | 'many';

export const CATALOGS: Record<AppLanguageCode, Catalog> = { en, de, uk, ru, fr, it, es, hr, cs, pl, et, lv };

/** First OS-preferred language yuNote supports; English otherwise. Read
 * fresh on every call -- the user can change the phone's language (or,
 * on Android 13+, just yuNote's) while the app is alive. */
export function detectSystemLanguage(): AppLanguageCode {
  for (const locale of getLocales()) {
    const code = locale.languageCode.toLowerCase();
    if (isAppLanguageCode(code)) return code;
  }
  return 'en';
}

export function pluralCategory(language: AppLanguageCode, count: number): PluralCategory {
  const n = Math.abs(Math.trunc(count));
  const mod10 = n % 10;
  const mod100 = n % 100;
  switch (language) {
    case 'ru':
    case 'uk':
    case 'hr':
      if (mod10 === 1 && mod100 !== 11) return 'one';
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
      return 'many';
    case 'pl':
      if (n === 1) return 'one';
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
      return 'many';
    case 'cs':
      if (n === 1) return 'one';
      if (n >= 2 && n <= 4) return 'few';
      return 'many';
    case 'lv':
      // CLDR "zero" (0, 10-20, 30, ...) takes the genitive plural -> 'many';
      // CLDR "other" (2-9, 22-29, ...) takes the nominative plural -> 'few'.
      if (mod10 === 1 && mod100 !== 11) return 'one';
      if (mod10 === 0 || (mod100 >= 11 && mod100 <= 19)) return 'many';
      return 'few';
    case 'fr':
      return n === 0 || n === 1 ? 'one' : 'many';
    default:
      return n === 1 ? 'one' : 'many';
  }
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

export interface Translator {
  language: AppLanguageCode;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  /** `plural('classes.noteCount', 5)` -> "5 notes"; `{count}` is filled in. */
  plural: (key: PluralKey, count: number, params?: TranslationParams) => string;
}

export function createTranslator(language: AppLanguageCode): Translator {
  const catalog = CATALOGS[language];
  const t: Translator['t'] = (key, params) => interpolate(catalog[key], params);
  return {
    language,
    t,
    plural: (key, count, params) =>
      t(`${key}.${pluralCategory(language, count)}` as TranslationKey, { count, ...params }),
  };
}
