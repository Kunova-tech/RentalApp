import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { ChevronDownIcon } from './icons'

// "Rows per page" picker in the table footer. A styled list that opens
// upwards (the footer sits at the bottom of the card).
// `null` in options/value is the "-" choice: nothing picked, so the table
// uses its standard page size (`defaultSize`).
// Keyboard: ↑ ↓ to move, Enter/Space to choose, Escape to close.
export default function PageSizeSelect({ value, options, defaultSize, onChange }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector('[aria-selected="true"]')?.focus()
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const choose = (size) => {
    onChange(size)
    setOpen(false)
    buttonRef.current?.focus()
  }

  const onListKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      setOpen(false)
      buttonRef.current?.focus()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...listRef.current.querySelectorAll('[role="option"]')]
    const i = items.indexOf(document.activeElement)
    const next = e.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0)
    items[next]?.focus()
  }

  return (
    <div className={`size-select${open ? ' size-select--open' : ''}`} ref={rootRef}>
      <span className="size-select__label" id="rows-per-page-label">
        {t('table.rowsPerPage')}
      </span>
      {/* Button and list share this box, so the list is exactly as wide as the button */}
      <div className="size-select__control">
        <button
          ref={buttonRef}
          type="button"
          className="size-select__button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby="rows-per-page-label rows-per-page-value"
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
            }
          }}
        >
          <span id="rows-per-page-value">{value ?? '-'}</span>
          <ChevronDownIcon width={16} height={16} />
        </button>

        {open && (
          <ul
            className="size-select__menu"
            role="listbox"
            ref={listRef}
            aria-labelledby="rows-per-page-label"
            onKeyDown={onListKeyDown}
          >
            {options.map((size) => (
              <li
                key={size ?? 'default'}
                role="option"
                tabIndex={-1}
                aria-selected={size === value}
                aria-label={size === null ? t('table.rowsDefault', { size: defaultSize }) : undefined}
                className="size-select__option"
                onClick={() => choose(size)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    choose(size)
                  }
                }}
              >
                {size === null ? (
                  <span className="size-select__num">-</span>
                ) : (
                  <>
                    <span className="size-select__num">{size}</span>
                    <span className="size-select__unit">{t('table.rowsUnit')}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
