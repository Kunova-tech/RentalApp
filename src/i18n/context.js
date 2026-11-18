import { createContext, useContext } from 'react'

export const LanguageContext = createContext(null)

// const { lang, setLang, t } = useLanguage()
// t('login.title') → text in the current language
export function useLanguage() {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage must be used inside <LanguageProvider>')
  return value
}
