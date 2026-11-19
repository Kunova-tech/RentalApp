import { useEffect, useRef } from 'react'

// Small "are you sure?" box, e.g. before throwing away typed input or deleting.
// The safe choice is focused first; Escape picks it too (Enter never confirms by accident).
// icon: shown in a red tile above the title; confirmIcon: shown in the red button;
// children: what is affected (e.g. the customer being deleted), shown under the text.
export default function ConfirmDialog({
  open,
  title,
  text,
  keepLabel,
  confirmLabel,
  onKeep,
  onConfirm,
  icon: Icon,
  confirmIcon: ConfirmIcon,
  children,
  busy = false,
}) {
  const keepRef = useRef(null)
  const confirmRef = useRef(null)

  useEffect(() => {
    if (open) keepRef.current?.focus()
  }, [open])

  if (!open) return null

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      if (!busy) onKeep()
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
    <div
      className="confirm-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onKeyDown={onKeyDown}
    >
      <div className="confirm-dialog__box">
        {Icon && (
          <span className="confirm-dialog__icon" aria-hidden="true">
            <Icon width={22} height={22} />
          </span>
        )}
        <h3 id="confirm-title">{title}</h3>
        <p id="confirm-text">{text}</p>
        {children && <div className="confirm-dialog__item">{children}</div>}
        <div className="form-actions">
          <button ref={keepRef} type="button" className="btn" onClick={onKeep} disabled={busy}>
            {keepLabel}
          </button>
          {/* With an icon (e.g. deleting) the red button is solid; otherwise soft (e.g. discard typing) */}
          <button
            ref={confirmRef}
            type="button"
            className={`btn btn--danger${Icon ? ' btn--danger-solid' : ''}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {ConfirmIcon && <ConfirmIcon width={17} height={17} />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
