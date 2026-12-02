import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { MoreIcon } from './icons'

// "⋯" menu at the end of a table row.
// items: [{ label, onSelect, danger }] — danger items (e.g. Delete) are kept
// apart at the bottom so they are never clicked by accident.
export default function RowMenu({ label, items }) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const rootRef = useRef(null)
  const listRef = useRef(null)
  const buttonRef = useRef(null)

  const safe = items.filter((i) => !i.danger)
  const danger = items.filter((i) => i.danger)

  // Open upwards when the menu would be cut off at the bottom of the
  // scrolling table (or the window)
  useLayoutEffect(() => {
    if (!open || !listRef.current) return
    const list = listRef.current.getBoundingClientRect()
    const box = rootRef.current.closest('.data-table-wrap')?.getBoundingClientRect()
    const bottom = Math.min(box?.bottom ?? window.innerHeight, window.innerHeight)
    setUp(list.bottom > bottom)
  }, [open])

  useEffect(() => {
    if (!open) return
    rootRef.current?.querySelector('[role="menuitem"]')?.focus()
    const onClick = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    setUp(false)
    setOpen((v) => !v)
  }

  const choose = (item) => {
    if (item.disabled) return
    setOpen(false)
    buttonRef.current?.focus()
    item.onSelect?.()
  }

  const renderItem = (item) => (
    <button
      key={item.label}
      type="button"
      role="menuitem"
      className={`row-menu__item${item.danger ? ' row-menu__item--danger' : ''}${item.disabled && item.disabledReason ? ' row-menu__item--with-reason' : ''}`}
      aria-disabled={item.disabled || undefined}
      onClick={() => choose(item)}
    >
      {item.label}
      {item.disabled && item.disabledReason && <small>{item.disabledReason}</small>}
    </button>
  )

  return (
    <div className="row-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="row-menu__button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={toggle}
      >
        <MoreIcon width={20} height={20} />
      </button>
      {open && (
        <div ref={listRef} className={`row-menu__list${up ? ' row-menu__list--up' : ''}`} role="menu">
          {safe.map(renderItem)}
          {danger.length > 0 && <hr />}
          {danger.map(renderItem)}
        </div>
      )}
    </div>
  )
}
