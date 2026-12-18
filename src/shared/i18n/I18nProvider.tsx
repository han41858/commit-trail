import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  resolveLanguage,
  type Language,
  type LanguageChoice,
} from './language';
import { translate, type TranslationArgs } from './messages';

type I18nValue = {
  language: Language;
  t: (...args: TranslationArgs) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

function readSystemLanguage() {
  return resolveLanguage('system', navigator);
}

function subscribeToLanguage(change: () => void) {
  window.addEventListener('languagechange', change);
  return () => window.removeEventListener('languagechange', change);
}

export function I18nProvider({
  choice,
  children,
}: {
  choice: LanguageChoice;
  children: ReactNode;
}) {
  const systemLanguage = useSyncExternalStore(
    subscribeToLanguage,
    readSystemLanguage,
  );
  const language = choice === 'system' ? systemLanguage : choice;
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const value = useMemo<I18nValue>(
    () => ({ language, t: (...args) => translate(language, ...args) }),
    [language],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n requires an I18nProvider');
  return value;
}
