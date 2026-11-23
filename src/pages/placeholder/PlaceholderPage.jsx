import { useLocation } from 'react-router'
import { useLanguage } from '../../contexts/LanguageContext'
import { NAV_ITEMS } from '../../constants/navItems'
import '../../styles/PlaceholderPage.css'

// Stand-in for menu pages that haven't been designed yet.
export default function PlaceholderPage() {
  const { t } = useLanguage()
  const { pathname } = useLocation()
  const item = NAV_ITEMS.find((i) => pathname.startsWith(i.path))
  const Icon = item?.Icon

  return (
    <section className="placeholder">
      {Icon && (
        <span className="placeholder__icon" aria-hidden="true">
          <Icon width={34} height={34} />
        </span>
      )}
      <p className="placeholder__text">{t('page.soon')}</p>
    </section>
  )
}
