export const languageNames = {
  en: 'English',
  ko: '한국어',
} as const;

export type Language = keyof typeof languageNames;
export type LanguageChoice = 'system' | Language;

const DEFAULT_LANGUAGE: Language = 'en';
// Enable Korean system selection here once the rest of the UI is translated.
export const SYSTEM_LANGUAGES: readonly Language[] = ['en'];

type LanguagePreferences = {
  languages?: readonly string[];
  language?: string;
};

function isLanguage(value: unknown): value is Language {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(languageNames, value)
  );
}

export function isLanguageChoice(value: unknown): value is LanguageChoice {
  return value === 'system' || isLanguage(value);
}

export function resolveLanguage(
  choice: LanguageChoice,
  preferences: LanguagePreferences = {},
  systemLanguages: readonly Language[] = SYSTEM_LANGUAGES,
): Language {
  if (choice !== 'system') return choice;
  const preferred = preferences.languages?.length
    ? preferences.languages
    : [preferences.language ?? ''];
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base) && systemLanguages.includes(base)) return base;
  }
  return DEFAULT_LANGUAGE;
}
