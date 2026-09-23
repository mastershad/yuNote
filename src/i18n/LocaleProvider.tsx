import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import { createTranslator, detectSystemLanguage, type Translator } from './translator';

const LocaleContext = createContext<Translator | null>(null);

/**
 * Follows the phone's language. Re-checked whenever the app returns to the
 * foreground: changing the system (or Android 13+ per-app) language happens
 * in Settings, i.e. while yuNote is backgrounded, and the JS runtime can
 * outlive the Activity recreation Android does on a locale change, so a
 * one-time detection at startup would go stale.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(detectSystemLanguage);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setLanguage(detectSystemLanguage());
    });
    return () => subscription.remove();
  }, []);

  const translator = useMemo(() => createTranslator(language), [language]);
  return <LocaleContext.Provider value={translator}>{children}</LocaleContext.Provider>;
}

/** Outside a LocaleProvider (screens rendered standalone in tests) this
 * falls back to the current OS language rather than throwing. */
export function useTranslation(): Translator {
  const ctx = useContext(LocaleContext);
  return useMemo(() => ctx ?? createTranslator(detectSystemLanguage()), [ctx]);
}
