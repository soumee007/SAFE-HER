import React, { createContext, useContext, useMemo } from 'react';
import english from './locales/en.json';
import languageList from './locales/languages.json';

export type LanguageOption = { code: string; name: string; nativeName: string };
export type TranslationCatalog = Record<string, string>;

export const SUPPORTED_LANGUAGES = languageList as LanguageOption[];
const generatedCatalogs = import.meta.glob<TranslationCatalog>('./locales/*.messages.json', {
  eager: true,
  import: 'default',
});

const catalogs: Record<string, TranslationCatalog> = { en: english };
for (const [path, catalog] of Object.entries(generatedCatalogs)) {
  const code = path.split('/').pop()?.replace('.messages.json', '');
  if (code) catalogs[code] = catalog;
}

export const AVAILABLE_LANGUAGES = SUPPORTED_LANGUAGES;
export function hasTranslationCatalog(language: string): boolean {
  return Boolean(catalogs[language] && language !== 'en');
}

export function translate(language: string, key: string): string {
  return catalogs[language]?.[key] ?? english[key as keyof typeof english] ?? key;
}

type I18nContextValue = { language: string; t: (key: string) => string };
const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: (key) => english[key as keyof typeof english] ?? key,
});

export function I18nProvider({ language, children }: { language: string; children: React.ReactNode }) {
  const value = useMemo<I18nContextValue>(() => ({
    language,
    t: (key) => translate(language, key),
  }), [language]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
