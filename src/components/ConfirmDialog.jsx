import { useEffect, useRef } from 'react'

// Small "are you sure?" box, e.g. before throwing away typed input.
// The safe choice is focused first; Escape picks it too.
export default function ConfirmDialog({ open, title, text, keepLabel, confirmLabel, onKeep, onConfirm }) {
  const keepRef = useRef(null)
  const confirmRef = useRef(null)

  useEffect(() => {
    if (open) keepRef.current?.focus()
  }, [open])

  if (!open) return null

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onKeep()
    }
    if (e.key === 'Tab') {
      // Only two buttons: Tab moves between them and never leaves the box
      e.preventDefault()
      e.stopPropagation()
      const next = document.activeElement === keepRef.current ? confirmRef.current : keepRef.current
      next?.focus()
    }
  }

  return (
    <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text" onKeyDown={onKeyDown}>
      <div className="confirm-dialog__box">
        <h3 id="confirm-title">{title}</h3>
        <p id="confirm-text">{text}</p>
        <div className="form-actions">
          <button ref={keepRef} type="button" className="btn" onClick={onKeep}>
            {keepLabel}
          </button>
          <button ref={confirmRef} type="button" className="btn btn--danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
