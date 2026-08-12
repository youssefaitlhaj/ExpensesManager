import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { en, type TranslationKey } from './en'
import { fr } from './fr'

export type Language = 'en' | 'fr'

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = { en, fr }
const LOCALE_OF: Record<Language, string> = { en: 'en-US', fr: 'fr-FR' }

export const LANGUAGE_STORAGE_KEY = 'expenger-language'

/** `'fr-FR'` / `'fr'` / anything else French-ish -> `'fr'`, else `'en'`. */
export function languageFromLocale(locale: string | undefined | null): Language {
  return locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en'
}

export function localeForLanguage(language: Language): string {
  return LOCALE_OF[language]
}

export function readStoredLanguage(): Language | null {
  if (typeof window === 'undefined') return null
  const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
  return stored === 'en' || stored === 'fr' ? stored : null
}

export function storeLanguage(language: Language): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
}

/** Best-effort default before any explicit choice exists: browser language. */
function detectBrowserLanguage(): Language {
  if (typeof navigator === 'undefined') return 'en'
  return languageFromLocale(navigator.language)
}

// A plural pair is declared as two literal keys (`'x.y_one'`/`'x.y_other'`),
// never a bare `'x.y'` -- but callers pass the bare base plus `{ count }`
// and let `t` pick the suffix. `PluralBase` derives that allowed base type
// from the dictionary itself, so a plural key still can't be typo'd.
type PluralBase<K> = K extends `${infer Base}_one` ? Base : K extends `${infer Base}_other` ? Base : never
export type TranslationArg = TranslationKey | PluralBase<TranslationKey>

export type TFunction = (key: TranslationArg, params?: Record<string, string | number>) => string

function createTranslator(language: Language): TFunction {
  const dictionary = DICTIONARIES[language] as Record<string, string>
  return (key, params) => {
    let resolvedKey: string = key
    if (typeof params?.count === 'number') {
      const pluralKey = `${key}_${new Intl.PluralRules(LOCALE_OF[language]).select(params.count)}`
      if (pluralKey in dictionary) resolvedKey = pluralKey
    }
    const template = dictionary[resolvedKey] ?? dictionary[key] ?? key
    if (!params) return template
    return template.replace(/\{\{(\w+)\}\}/g, (match, name) =>
      name in params ? String(params[name]) : match,
    )
  }
}

type I18nContextValue = { language: Language; t: TFunction; setLanguage: (language: Language) => void }

// A real default value (English), not `undefined` -- so `useTranslation()`
// works with no provider ancestor at all. This is deliberate: none of the
// app's existing tests wrap the component under test in `I18nProvider`, and
// they all expect English, so falling back to it here means this feature
// touches zero existing test files.
const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: createTranslator('en'),
  setLanguage: () => {},
})

/**
 * Resolves the active language -- household `locale` setting if signed in
 * and loaded, else an explicit pre-auth choice (the Login page toggle) or
 * stored preference, else the browser's language, else English -- and
 * provides `t`. The household `locale`, once loaded, always wins over a
 * pre-auth override.
 */
export function I18nProvider({ locale, children }: { locale?: string; children: ReactNode }) {
  const [override, setOverride] = useState<Language | null>(null)

  const language = useMemo<Language>(() => {
    if (locale) return languageFromLocale(locale)
    return override ?? readStoredLanguage() ?? detectBrowserLanguage()
  }, [locale, override])

  // For use before a household exists (the Login page): persists and takes
  // effect immediately, without waiting on a settings mutation.
  const setLanguage = useCallback((next: Language) => {
    storeLanguage(next)
    setOverride(next)
  }, [])

  const value = useMemo<I18nContextValue>(
    () => ({ language, t: createTranslator(language), setLanguage }),
    [language, setLanguage],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useTranslation(): I18nContextValue {
  return useContext(I18nContext)
}

export type { TranslationKey }
