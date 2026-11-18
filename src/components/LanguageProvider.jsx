import { useCallback, useEffect, useMemo, useState } from 'react'
import { LanguageContext } from '../js/context'
import { LANGUAGES, translations } from '../js/translations'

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
      t: (key) => translations[lang][key] ?? translations.en[key] ?? key,
    }),
    [lang, setLang],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
