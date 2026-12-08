import { useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../contexts/AuthContext'
import AuroraBackground from '../components/AuroraBackground'
import { MenuIcon } from '../components/icons'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useLanguage } from '../contexts/LanguageContext'
import { NAV_PAGES } from '../constants/navItems'
import Sidebar from '../components/Sidebar'
import { canAccess } from '../utils/permissions'
import '../styles/AppLayout.css'

const COLLAPSED_KEY = 'rentalapp.sidebarCollapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

// Page frame for everything after login: sidebar on the left, top bar and
// the current page on the right.
//   Desktop: full sidebar; the round button collapses it to icons (remembered).
//   Tablet:  icons only by default; the round button expands it for a while.
//   Phone:   hidden; the ☰ button slides it in as a drawer.
export default function AppLayout() {
  const { user, loading } = useAuth()
  const { t } = useLanguage()
  const { pathname } = useLocation()
  const isTablet = useMediaQuery('(max-width: 1024px)')
  const isPhone = useMediaQuery('(max-width: 640px)')

  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [tabletExpanded, setTabletExpanded] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const menuButtonRef = useRef(null)
  const sidebarRef = useRef(null)

  const rail = !isPhone && (isTablet ? !tabletExpanded : collapsed)
  const current = NAV_PAGES.find((item) => pathname.startsWith(item.path))
  const title = current ? t(current.labelKey) : ''

  useEffect(() => {
    document.title = title ? `${title} · ${t('login.title')}` : t('login.title')
  }, [title, t])

  const toggleSidebar = () => {
    if (isTablet) {
      setTabletExpanded((v) => !v)
      return
    }
    setCollapsed((v) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, v ? '0' : '1')
      } catch {
        // Storage can be blocked; the choice just won't be remembered.
      }
      return !v
    })
  }

  const openDrawer = () => {
    setDrawerOpen(true)
    // Move focus into the drawer once it is on screen
    requestAnimationFrame(() => sidebarRef.current?.querySelector('a')?.focus())
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    menuButtonRef.current?.focus()
  }

  // Escape closes the phone drawer
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') closeDrawer()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const className = ['app', rail && 'app--rail', isPhone && drawerOpen && 'app--drawer-open']
    .filter(Boolean)
    .join(' ')

  if (loading) return <div role="status">{t('employee.loading')}</div>
  if (!user) return <Navigate to="/login" replace />
  const canOpen = !current || canAccess(user, current.module)
  const firstAllowed = !canOpen && NAV_PAGES.find((page) => canAccess(user, page.module))
  if (firstAllowed) return <Navigate to={firstAllowed.path} replace />
  return (
    <div className={className}>
      <AuroraBackground fixed />

      {isPhone && drawerOpen && <div className="app__scrim" onClick={closeDrawer} />}

      <Sidebar
        ref={sidebarRef}
        toggleLabel={rail ? t('nav.expand') : t('nav.collapse')}
        onToggle={toggleSidebar}
        rail={rail}
        onNavigate={() => isPhone && setDrawerOpen(false)}
        inert={isPhone && !drawerOpen}
      />

      <div className="app__main">
        <header className="app__topbar">
          <button
            ref={menuButtonRef}
            type="button"
            className="app__icon-btn app__menu-btn"
            aria-label={t('nav.open')}
            aria-controls="app-sidebar"
            aria-expanded={drawerOpen}
            onClick={openDrawer}
          >
            <MenuIcon />
          </button>

          {/* Shown on phones next to ☰; on larger screens it stays hidden
              but is still read out by screen readers */}
          <h1 className="app__title">{title}</h1>
        </header>

        <main className="app__content">
          {canOpen ? <Outlet /> : <p role="status">{t('roles.noAccess')}</p>}
        </main>
      </div>
    </div>
  )
}
