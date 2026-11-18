import { useEffect } from 'react'
import { CheckCircleIcon } from './icons'
import '../css/Toast.css'

// Short confirmation at the top of the screen; disappears by itself.
export default function Toast({ message, onDone, duration = 3200 }) {
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(onDone, duration)
    return () => clearTimeout(timer)
  }, [message, onDone, duration])

  return (
    <div className={`toast${message ? ' toast--shown' : ''}`} role="status" aria-live="polite">
      {message && (
        <>
          <CheckCircleIcon width={20} height={20} />
          <span>{message}</span>
        </>
      )}
    </div>
  )
}
