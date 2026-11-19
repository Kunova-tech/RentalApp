import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { CheckCircleIcon, CloseIcon } from './icons'
import '../styles/Toast.css'

// Short confirmation at the top of the screen; disappears by itself.
// action: { label, onClick } adds a button such as Undo. Then the message stays
// 10 seconds, waits while it is pointed at or focused, and can be closed.
// It never takes the focus; screen readers hear it through the live region.
export default function Toast({ message, onDone, action, duration = action ? 10000 : 3200 }) {
  const { t } = useLanguage()
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (!message || paused) return
    const timer = setTimeout(onDone, duration)
    return () => clearTimeout(timer)
  }, [message, onDone, duration, paused])

  return (
    <div
      className={`toast${message ? ' toast--shown' : ''}${action ? ' toast--action' : ''}`}
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {message && (
        <>
          <CheckCircleIcon width={20} height={20} />
          <span>{message}</span>
          {action && (
            <>
              <button type="button" className="toast__action" onClick={action.onClick}>
                {action.label}
              </button>
              <button type="button" className="toast__close" aria-label={t('form.close')} onClick={onDone}>
                <CloseIcon width={16} height={16} />
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}
