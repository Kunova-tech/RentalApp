import { forwardRef } from 'react'
import { Link, NavLink } from 'react-router'
import { BoxIcon, ChevronLeftIcon, GlobeIcon, LogoutIcon } from './icons'
import { useLanguage } from '../contexts/LanguageContext'
import { LANGUAGES } from '../i18n/translations'
import { NAV_ITEMS } from '../constants/navItems'
import '../styles/Sidebar.css'

// Glass sidebar: brand, main menu, language switch, and the signed-in user.
// Layout state (collapsed / drawer) is owned by AppLayout and applied
// through classes on the page shell.
const Sidebar = forwardRef(function Sidebar({ toggleLabel, onToggle, onNavigate, inert }, ref) {
  const { t, lang, setLang } = useLanguage()

  return (
    <aside ref={ref} id="app-sidebar" className="sidebar" aria-label={t('nav.mainMenu')} inert={inert}>
      <div className="sidebar__brand">
        <span className="sidebar__logo">
          <BoxIcon width={24} height={24} />
        </span>
        <span className="sidebar__name">
          <strong>{t('brand.name')}</strong>
          <span>{t('brand.tagline')}</span>
        </span>
        <button
          type="button"
          className="sidebar__toggle"
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-controls="app-sidebar"
          onClick={onToggle}
        >
          <ChevronLeftIcon width={16} height={16} />
        </button>
      </div>

      <div className="sidebar__label">{t('nav.menu')}</div>
      <nav className="sidebar__nav">
        {NAV_ITEMS.map(({ path, labelKey, Icon }) => (
          <NavLink
            key={path}
            to={path}
            className="sidebar__item"
            data-label={t(labelKey)}
            aria-label={t(labelKey)}
            onClick={onNavigate}
          >
            {/* Blue highlight for the current page, animated in CSS */}
            <span className="sidebar__pill" aria-hidden="true" />
            <Icon />
            <span className="sidebar__text">{t(labelKey)}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar__spacer" />

      {/* Language: a menu-style row with an EN / 中文 toggle, or a globe button in the icon rail */}
      <div className="sidebar__lang">
        <div className="sidebar__lang-row">
          <GlobeIcon />
          <span className="sidebar__text">{t('lang.switch')}</span>
          <div className="sidebar__seg" role="group" aria-label={t('lang.switch')}>
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                className="sidebar__seg-option"
                aria-pressed={lang === l.code}
                onClick={() => setLang(l.code)}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          className="sidebar__item sidebar__lang-compact"
          data-label={t('lang.otherName')}
          aria-label={t('lang.switchToOther')}
          onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
        >
          <GlobeIcon />
        </button>
      </div>

      <div className="sidebar__user">
        <span className="sidebar__avatar" aria-hidden="true">
          {t('user.name').slice(0, 1)}
        </span>
        <span className="sidebar__who">
          <strong>{t('user.name')}</strong>
          <span>{t('user.role')}</span>
        </span>
        <Link to="/login" className="sidebar__logout" aria-label={t('user.logout')} title={t('user.logout')}>
          <LogoutIcon width={20} height={20} />
        </Link>
      </div>
    </aside>
  )
})

export default Sidebar
