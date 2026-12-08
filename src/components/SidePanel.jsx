import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { CloseIcon } from './icons'
import PanelActions from './PanelActions'
import '../styles/SidePanel.css'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

// Panel that slides in from the right over the page (a bottom sheet on phones).
// Keyboard: focus moves into the panel and stays there; Escape asks to close;
// when it closes, focus goes back to the button that opened it.
// media: shown instead of the blue icon (e.g. a customer's initials);
// subtitle can be text or a small element such as a badge.
export default function SidePanel({
  open,
  title,
  subtitle,
  headerAction,
  icon: Icon,
  media,
  onRequestClose,
  footer,
  actions,
  primaryActionRef,
  children,
  initialFocusRef,
  renderCompanion,
}) {
  const { t } = useLanguage()
  const panelRef = useRef(null)
  const requestClose = () => { if (!actions?.busy) onRequestClose() }

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement
    // The panel is already in the page when this runs, so focus it right away
    const target = initialFocusRef?.current ?? panelRef.current?.querySelector(FOCUSABLE)
    target?.focus()
    return () => opener?.focus?.()
  }, [open, initialFocusRef])

  if (!open) return null

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      requestClose()
      return
    }
    if (e.key !== 'Tab') return
    // Keep Tab inside the panel
    const items = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const closeButton = (
    <button type="button" className="side-panel__close" aria-label={t('form.close')} onClick={requestClose} disabled={actions?.busy}>
      <CloseIcon width={22} height={22} />
    </button>
  )

  const companion = renderCompanion?.(closeButton)
  const content = (
    <>
      <header className="side-panel__head">
        {media ??
          (Icon && (
            <span className="side-panel__icon" aria-hidden="true">
              <Icon width={24} height={24} />
            </span>
          ))}
        <div className="side-panel__titles">
          <h2 id="side-panel-title">{title}</h2>
          {subtitle && <div className="side-panel__subtitle">{subtitle}</div>}
        </div>
        {headerAction}
        {!companion && closeButton}
      </header>
      <div className="side-panel__body">{children}</div>
      {(actions || footer) && <footer className="side-panel__foot">{actions ? <PanelActions {...actions} primaryActionRef={primaryActionRef} /> : footer}</footer>}
    </>
  )

  return createPortal(
    <>
      <div className="side-panel__overlay" onClick={requestClose} />
      <aside
        ref={panelRef}
        className={companion ? 'side-panel side-panel--paired' : 'side-panel'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="side-panel-title"
        onKeyDown={onKeyDown}
      >
        {companion ? <div className="side-panel__main">{content}</div> : content}
        {companion}
      </aside>
    </>,
    document.body,
  )
}
