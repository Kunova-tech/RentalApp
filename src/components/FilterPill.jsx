import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { CheckIcon, ChevronDownIcon, CloseIcon } from './icons'
import '../styles/Filter.css'

// One filter as a pill button ("Type ▾"). Opens a small list where several
// options can be ticked; once something is chosen the pill turns blue,
// shows the choice ("Type: Company") and gets an × to clear it.
// options: [{ value, label, count }] — count = customers that option would show
export default function FilterPill({ icon: Icon, label, options, selected, onChange }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)

  const active = selected.length > 0
  const chosen = options.filter((o) => selected.includes(o.value))
  const valueText =
    chosen.length === 1 ? chosen[0].label : chosen.length > 1 ? t('filter.selected', { count: chosen.length }) : ''

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector('[role="checkbox"]')?.focus()
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const toggle = (value) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value])

  // Escape closes; arrow keys move between options
  const onListKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...listRef.current.querySelectorAll('[role="checkbox"]')]
    const i = items.indexOf(document.activeElement)
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
    items[next]?.focus()
  }

  return (
    <div className={`filter-pill${active ? ' filter-pill--active' : ''}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="filter-pill__main"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon width={16} height={16} />
        <span>
          {label}
          {valueText && (
            <>
              : <strong>{valueText}</strong>
            </>
          )}
        </span>
        {!active && <ChevronDownIcon width={16} height={16} />}
      </button>
      {active && (
        <button
          type="button"
          className="filter-pill__clear"
          aria-label={t('filter.clearOne', { name: label })}
          onClick={() => {
            onChange([])
            setOpen(false)
          }}
        >
          <CloseIcon width={14} height={14} />
        </button>
      )}

      {open && (
        <div className="filter-pill__menu" ref={listRef} role="group" aria-label={label} onKeyDown={onListKeyDown}>
          <div className="filter-pill__title">{label}</div>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="checkbox"
              aria-checked={selected.includes(o.value)}
              className="filter-pill__option"
              onClick={() => toggle(o.value)}
            >
              <span className="filter-pill__box" aria-hidden="true">
                <CheckIcon width={13} height={13} />
              </span>
              {o.label}
              <span className="filter-pill__count">{o.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
