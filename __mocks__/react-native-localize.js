/**
 * Manual mock: react-native-localize's native module doesn't exist under
 * plain Jest. Defaults to Russian so the existing UI tests (written against
 * the Russian copy) keep describing a Russian-locale phone; tests that care
 * about other languages override getLocales per test.
 */
module.exports = {
  __esModule: true,
  getLocales: jest.fn(() => [
    { languageCode: 'ru', scriptCode: undefined, countryCode: 'RU', languageTag: 'ru-RU', isRTL: false },
  ]),
};
