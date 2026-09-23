import { getLocales } from 'react-native-localize';
import { APP_LANGUAGES, CATALOGS, createTranslator, detectSystemLanguage, pluralCategory } from '../../src/i18n';
import { en } from '../../src/i18n/locales/en';

const mockedGetLocales = getLocales as jest.Mock;

function osLanguages(...codes: string[]) {
  mockedGetLocales.mockReturnValue(
    codes.map(code => ({ languageCode: code, countryCode: 'XX', languageTag: `${code}-XX`, isRTL: false })),
  );
}

afterEach(() => mockedGetLocales.mockReset());

describe('detectSystemLanguage', () => {
  it('uses the OS primary language when yuNote supports it', () => {
    osLanguages('de');
    expect(detectSystemLanguage()).toBe('de');
  });

  it('walks the OS preference list until it finds a supported language', () => {
    osLanguages('ja', 'uk', 'en');
    expect(detectSystemLanguage()).toBe('uk');
  });

  it('falls back to English when none of the OS languages is supported', () => {
    osLanguages('ja', 'ko');
    expect(detectSystemLanguage()).toBe('en');
  });

  it('is case-insensitive about the OS language code', () => {
    osLanguages('FR');
    expect(detectSystemLanguage()).toBe('fr');
  });
});

describe('catalogs', () => {
  it('has a catalog for every advertised language', () => {
    expect(Object.keys(CATALOGS).sort()).toEqual(APP_LANGUAGES.map(l => l.code).sort());
  });

  it.each(APP_LANGUAGES.map(l => l.code))('%s translates every key with a non-empty string', code => {
    const catalog = CATALOGS[code];
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(typeof catalog[key]).toBe('string');
      expect(catalog[key].trim()).not.toBe('');
    }
  });

  it.each(APP_LANGUAGES.map(l => l.code))('%s keeps the same {placeholders} as English', code => {
    const catalog = CATALOGS[code];
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect({ key, placeholders: placeholders(catalog[key]) }).toEqual({ key, placeholders: placeholders(en[key]) });
    }
  });
});

describe('createTranslator', () => {
  it('substitutes {placeholders}', () => {
    const { t } = createTranslator('en');
    expect(t('lists.progress', { completed: 2, total: 5 })).toBe('2 of 5 done');
  });

  it('picks Russian plural forms by count', () => {
    const { plural } = createTranslator('ru');
    expect(plural('classes.noteCount', 1)).toBe('1 заметка');
    expect(plural('classes.noteCount', 3)).toBe('3 заметки');
    expect(plural('classes.noteCount', 5)).toBe('5 заметок');
    expect(plural('classes.noteCount', 11)).toBe('11 заметок');
    expect(plural('classes.noteCount', 22)).toBe('22 заметки');
  });

  it('picks English plural forms by count', () => {
    const { plural } = createTranslator('en');
    expect(plural('classes.noteCount', 1)).toBe('1 note');
    expect(plural('classes.noteCount', 2)).toBe('2 notes');
    expect(plural('classes.noteCount', 0)).toBe('0 notes');
  });
});

describe('pluralCategory', () => {
  it.each([
    ['en', 1, 'one'], ['en', 0, 'many'], ['en', 7, 'many'],
    ['fr', 0, 'one'], ['fr', 1, 'one'], ['fr', 2, 'many'],
    ['uk', 21, 'one'], ['uk', 24, 'few'], ['uk', 14, 'many'],
    ['pl', 1, 'one'], ['pl', 22, 'few'], ['pl', 21, 'many'], ['pl', 12, 'many'],
    ['cs', 1, 'one'], ['cs', 4, 'few'], ['cs', 5, 'many'], ['cs', 22, 'many'],
    ['hr', 31, 'one'], ['hr', 33, 'few'], ['hr', 13, 'many'],
    ['lv', 1, 'one'], ['lv', 21, 'one'], ['lv', 11, 'many'], ['lv', 10, 'many'], ['lv', 0, 'many'], ['lv', 2, 'few'],
  ] as const)('%s: %d -> %s', (language, count, expected) => {
    expect(pluralCategory(language, count)).toBe(expected);
  });
});
