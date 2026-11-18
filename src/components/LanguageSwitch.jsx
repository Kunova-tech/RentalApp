import { useLanguage } from '../js/context'
import { LANGUAGES } from '../js/translations'
import '../css/LanguageSwitch.css'

export default function LanguageSwitch({ className = '' }) {
  const { lang, setLang, t } = useLanguage()

  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={t('lang.switch')}>
      {LANGUAGES.map((l) => (
        <button
          key={l.code}
          type="button"
          className="lang-switch__option"
          aria-pressed={lang === l.code}
          onClick={() => setLang(l.code)}
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
