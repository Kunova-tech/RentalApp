import { useCallback, useEffect, useMemo, useState } from 'react'
import { LanguageContext } from './LanguageContext'
import { LANGUAGES, translations } from '../i18n/translations'

const STORAGE_KEY = 'rentalapp.lang'

function initialLanguage() {
  const saved = localStorage.getItem(STORAGE_KEY)
  return LANGUAGES.some((l) => l.code === saved) ? saved : 'en'
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(initialLanguage)

  const setLang = useCallback((code) => {
    setLangState(code)
    localStorage.setItem(STORAGE_KEY, code)
  }, [])

  useEffect(() => {
    document.documentElement.lang = LANGUAGES.find((l) => l.code === lang).htmlLang
  }, [lang])

  const value = useMemo(
    () => ({
      lang,
      setLang,
      // t('table.range', { from: 1, to: 8, total: 12 }) fills in {from}, {to}, {total}
      t: (key, vars) => {
        const text = translations[lang][key] ?? translations.en[key] ?? key
        if (!vars || typeof text !== 'string') return text
        return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match))
      },
    }),
    [lang, setLang],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
