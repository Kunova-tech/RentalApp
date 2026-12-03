import { forwardRef, useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { useAuth } from '../contexts/AuthContext'
import { BoxIcon, ChevronDownIcon, ChevronLeftIcon, GlobeIcon, LogoutIcon } from './icons'
import { useLanguage } from '../contexts/LanguageContext'
import { LANGUAGES } from '../i18n/translations'
import { NAV_ITEMS } from '../constants/navItems'
import { canAccess, DEFAULT_ROLE_ID } from '../utils/permissions'
import '../styles/Sidebar.css'

// Glass sidebar: brand, main menu, language switch, and the signed-in user.
// Layout state (collapsed / drawer) is owned by AppLayout and applied
// through classes on the page shell.
const Sidebar = forwardRef(function Sidebar({ toggleLabel, onToggle, onNavigate, inert, rail }, ref) {
  const { t, lang, setLang } = useLanguage()
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const items = NAV_ITEMS.flatMap((item) => {
    if (!item.children) return canAccess(user, item.module) ? [item] : []
    const children = item.children.filter((child) => canAccess(user, child.module))
    return children.length ? [{ ...item, children }] : []
  })
  const roleName = user?.role === 'super_admin' ? t('employee.superAdmin')
    : (user?.roleId !== DEFAULT_ROLE_ID && user?.roleName) || t('employee.employee')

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
          data-tooltip={toggleLabel}
          aria-controls="app-sidebar"
          onClick={onToggle}
        >
          <ChevronLeftIcon width={16} height={16} />
        </button>
      </div>

      <div className="sidebar__label">{t('nav.menu')}</div>
      <nav className="sidebar__nav">
        {items.map((item) => item.children
          ? <NavGroup key={item.path} item={item} rail={rail} pathname={pathname} onNavigate={onNavigate} />
          : <MenuLink key={item.path} path={item.path} label={t(item.labelKey)} Icon={item.Icon} onNavigate={onNavigate} tooltip={rail} />)}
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
          data-tooltip={t('lang.otherName')}
          aria-label={t('lang.switchToOther')}
          onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
        >
          <GlobeIcon />
        </button>
      </div>

      <div className="sidebar__user">
        <span className="sidebar__avatar" aria-hidden="true">
          {user?.name.slice(0, 1) || 'R'}
        </span>
        <span className="sidebar__who">
          <strong>{user?.name || t('brand.name')}</strong>
          <span>{roleName}</span>
        </span>
        <button type="button" onClick={async () => { try { await logout() } catch { window.alert(t('employee.logoutError')) } }} className="sidebar__logout" aria-label={t('user.logout')} data-tooltip={t('user.logout')}>
          <LogoutIcon width={20} height={20} />
        </button>
      </div>
    </aside>
  )
})

// One menu row that opens a page. It is highlighted while that page is showing,
// or, when `current` is given, whenever `current` is true (used for a group in the icon rail).
function MenuLink({ path, label, Icon, onNavigate, current, tooltip, className = 'sidebar__item' }) {
  const body = <>
    {/* Blue highlight for the current page, animated in CSS */}
    <span className="sidebar__pill" aria-hidden="true" />
    {Icon && <Icon />}
    <span className="sidebar__text">{label}</span>
  </>
  const props = { to: path, className, 'data-tooltip': tooltip ? label : undefined, 'aria-label': label, onClick: onNavigate }
  return current === undefined
    ? <NavLink {...props}>{body}</NavLink>
    : <Link {...props} aria-current={current ? 'page' : undefined}>{body}</Link>
}

// A group such as Report: the row opens and closes its pages underneath.
// It starts open while one of its pages is showing. In the icon rail there is
// no room for the pages, so the icon opens the first one instead.
function NavGroup({ item, rail, pathname, onNavigate }) {
  const { t } = useLanguage()
  const inside = item.children.some((child) => pathname.startsWith(child.path))
  const [open, setOpen] = useState(inside)
  // Arriving on one of its pages (from a link or the address bar) opens the group
  useEffect(() => {
    if (inside) setOpen(true)
  }, [inside])
  const label = t(item.labelKey)
  const listId = `nav-group-${item.path.slice(1)}`

  if (rail) {
    return <MenuLink path={item.children[0].path} label={label} Icon={item.Icon} onNavigate={onNavigate} current={inside} tooltip />
  }

  return (
    <div className={`sidebar__group${open ? ' is-open' : ''}${inside ? ' is-inside' : ''}`}>
      <button type="button" className="sidebar__item sidebar__group-toggle" aria-expanded={open} aria-controls={listId}
        onClick={() => setOpen((v) => !v)}>
        <item.Icon />
        <span className="sidebar__text">{label}</span>
        <ChevronDownIcon className="sidebar__chevron" aria-hidden="true" />
      </button>
      {open && (
        <div id={listId} className="sidebar__sub">
          {item.children.map((child) => (
            <MenuLink key={child.path} path={child.path} label={t(child.labelKey)} onNavigate={onNavigate}
              className="sidebar__item sidebar__subitem" />
          ))}
        </div>
      )}
    </div>
  )
}

export default Sidebar
