import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { CalendarIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
import '../styles/DateRangePicker.css'
import '../styles/Filter.css'
import { formatDate } from '../utils/dates'

// Days are YYYY-MM-DD strings in this computer's time zone
export const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export const parseDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const addDays = (key, n) => {
  const d = parseDay(key)
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}
const monday = (key) => addDays(key, -((parseDay(key).getDay() + 6) % 7))

// Quick choices on the left; weeks start on Monday
const PRESETS = ['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth', 'thisYear', 'lastYear']

function calendarPosition(anchor, hasShortcuts) {
  const rect = anchor.getBoundingClientRect()
  const viewport = window.visualViewport
  const margin = 8
  const gap = 6
  const viewLeft = viewport?.offsetLeft ?? 0
  const viewTop = viewport?.offsetTop ?? 0
  const viewWidth = viewport?.width ?? document.documentElement.clientWidth
  const viewHeight = viewport?.height ?? document.documentElement.clientHeight
  const width = Math.max(0, Math.min(hasShortcuts ? 464 : 312, viewWidth - margin * 2))
  let leftEdge = viewLeft + margin
  let rightEdge = viewLeft + viewWidth - margin
  const boundary = anchor.closest('[data-calendar-boundary]')?.getBoundingClientRect()
  if (boundary) {
    const left = Math.max(leftEdge, boundary.left + margin)
    const right = Math.min(rightEdge, boundary.right - margin)
    if (right - left >= width) {
      leftEdge = left
      rightEdge = right
    }
  }
  const alignedLeft = rect.left + width <= rightEdge ? rect.left : rect.right - width
  const below = viewTop + viewHeight - rect.bottom - gap - margin
  const above = rect.top - viewTop - gap - margin
  const opensUp = below < 350 && above > below
  return {
    position: 'fixed', width, left: Math.max(leftEdge, Math.min(alignedLeft, rightEdge - width)),
    top: opensUp ? 'auto' : rect.bottom + gap, right: 'auto',
    bottom: opensUp ? window.innerHeight - rect.top + gap : 'auto',
    zIndex: 1000, maxHeight: Math.max(0, opensUp ? above : below), overflowY: 'auto',
  }
}
export function presetRange(preset, today = dayKey(new Date())) {
  const t = parseDay(today)
  const y = t.getFullYear()
  const m = t.getMonth()
  switch (preset) {
    case 'all': return { from: '', to: today }
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) }
    case 'thisWeek': return { from: monday(today), to: today }
    case 'lastWeek': return { from: addDays(monday(today), -7), to: addDays(monday(today), -1) }
    case 'thisMonth': return { from: dayKey(new Date(y, m, 1)), to: today }
    case 'lastMonth': return { from: dayKey(new Date(y, m - 1, 1)), to: dayKey(new Date(y, m, 0)) }
    case 'thisYear': return { from: dayKey(new Date(y, 0, 1)), to: today }
    case 'lastYear': return { from: dayKey(new Date(y - 1, 0, 1)), to: dayKey(new Date(y - 1, 11, 31)) }
    default: return { from: today, to: today }
  }
}

// A date filter as one pill: opens a panel with quick choices on the left and a
// calendar on the right. Click a start day and an end day for a range, or the
// same day twice for that one day; it applies as soon as the second day is clicked.
// value:    { from, to, preset } (preset is the quick choice used, if any)
// onChange: (value) => void
// max:      last day that can be picked (usually today)
export default function DateRangePicker({ value, onChange, min, max, today = max, allowAll = false, single = false, rangeSelection = false, shortcuts, disabled = false, label: triggerLabel, anchorSelector }) {
  const { t, lang } = useLanguage()
  const locale = lang === 'zh' ? 'zh-MY' : 'en-GB'
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [hover, setHover] = useState('')
  const [month, setMonth] = useState(() => value.to.slice(0, 7))
  const [position, setPosition] = useState(null)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const panelRef = useRef(null)

  const dateText = formatDate
  const rangeText = ({ from, to }) => (from === to ? dateText(from) : `${dateText(from)} – ${dateText(to)}`)
  const label = value.preset ? t(`date.${value.preset}`) : rangeText(value)
  const hasShortcuts = Boolean(shortcuts)

  const show = () => {
    const button = buttonRef.current
    const anchor = (anchorSelector && button.closest(anchorSelector)) || button
    setPosition(calendarPosition(anchor, !single || hasShortcuts))
    setDraft(value)
    setMonth(value.to.slice(0, 7))
    setHover('')
    setOpen(true)
  }
  const close = (focusButton = true) => {
    setOpen(false)
    if (focusButton) buttonRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    panelRef.current?.querySelector('.drp-day[tabindex="0"]')?.focus({ preventScroll: true })
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target) && !panelRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    const onMove = (event) => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return
      const button = buttonRef.current
      if (!button) return
      const anchor = (anchorSelector && button.closest(anchorSelector)) || button
      setPosition(calendarPosition(anchor, !single || hasShortcuts))
    }
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', onMove)
    viewport?.addEventListener('scroll', onMove)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
      viewport?.removeEventListener('resize', onMove)
      viewport?.removeEventListener('scroll', onMove)
    }
  }, [open, single, anchorSelector, hasShortcuts])

  // A quick choice applies straight away
  const pickPreset = (preset) => {
    onChange({ ...presetRange(preset, max), preset })
    close()
  }

  // First click starts the range, second click ends it and applies (the same day again = that one day)
  const pickDay = (key) => {
    if (single && !rangeSelection) {
      onChange({ from: key, to: key })
      close()
      return
    }
    if (!draft.picking) {
      setHover('')
      setDraft({ from: key, to: key, picking: true })
      return
    }
    onChange(key < draft.from ? { from: key, to: draft.from } : { from: draft.from, to: key })
    close()
  }

  // The month shown, Monday first
  const [yy, mm] = month.split('-').map(Number)
  const first = new Date(yy, mm - 1, 1)
  const lead = (first.getDay() + 6) % 7
  const daysInMonth = new Date(yy, mm, 0).getDate()
  // Always 6 weeks, so the calendar keeps the same height and lines up with the quick choices
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => dayKey(new Date(yy, mm - 1, i + 1)))]
  while (cells.length < 42) cells.push(null)
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }))
  const monthTitle = first.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const shiftMonth = (n) => setMonth(dayKey(new Date(yy, mm - 1 + n, 1)).slice(0, 7))
  const canNext = !max || dayKey(new Date(yy, mm, 1)) <= max
  const canPrev = !min || dayKey(new Date(yy, mm - 1, 0)) >= min
  // The one day in the grid reached with Tab (arrow keys move from there)
  const inMonth = (key) => key && key.slice(0, 7) === month
  const focusDay = inMonth(draft.to) ? draft.to : inMonth(max) ? max : cells[lead]

  // While the second day of a range is being chosen, the hovered day previews the end
  const end = draft.picking && hover ? hover : draft.to
  const lo = draft.picking && hover && hover < draft.from ? hover : draft.from
  const hi = single && !rangeSelection ? draft.from : draft.picking && hover && hover < draft.from ? draft.from : end

  const onPanelKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
      return
    }
    // Arrow keys move between days in the calendar
    const day = e.target.dataset?.day
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!day || !step) return
    e.preventDefault()
    const next = addDays(day, step)
    if ((max && next > max) || (min && next < min)) return
    if (next.slice(0, 7) !== month) setMonth(next.slice(0, 7))
    requestAnimationFrame(() => panelRef.current?.querySelector(`[data-day="${next}"]`)?.focus({ preventScroll: true }))
  }

  const panel = open && (
        <div className="drp-panel" style={position} ref={panelRef} role="dialog" aria-label={triggerLabel || t('date.title')} onKeyDown={onPanelKeyDown}>
          {!single && <ul className="drp-presets" aria-label={t('date.quick')}>
            {(allowAll ? ['all', ...PRESETS] : PRESETS).map((p) => (
              <li key={p}>
                <button type="button" aria-pressed={value.preset === p} className={value.preset === p ? 'is-on' : ''}
                  onClick={() => pickPreset(p)}>
                  {t(`date.${p}`)}
                </button>
              </li>
            ))}
          </ul>}

          {shortcuts && <div className="drp-duration">
            <div className="drp-duration__title">{shortcuts.label}</div>
            <ul className="drp-presets" aria-label={shortcuts.label}>
              {shortcuts.options.map((option) => <li key={option.value}>
                <button type="button" disabled={shortcuts.isDisabled(draft.from, option.value)}
                  onClick={() => { shortcuts.onSelect(draft.from, option.value); close() }}>{option.label}</button>
              </li>)}
            </ul>
          </div>}
          <div className="drp-main" style={single ? { width: shortcuts ? undefined : '100%', boxSizing: 'border-box', minWidth: 0 } : undefined}>
            <div className="drp-month">
              <button type="button" className="drp-nav" aria-label={t('date.prevMonth')} disabled={!canPrev} onClick={() => shiftMonth(-1)}>
                <ChevronLeftIcon width={18} height={18} />
              </button>
              <span className="drp-month__title" aria-live="polite">{monthTitle}</span>
              <button type="button" className="drp-nav" aria-label={t('date.nextMonth')} disabled={!canNext} onClick={() => shiftMonth(1)}>
                <ChevronRightIcon width={18} height={18} />
              </button>
            </div>

            <div className="drp-grid" onMouseLeave={() => setHover('')}>
              {weekdays.map((w) => <span key={w} className="drp-weekday" aria-hidden="true">{w}</span>)}
              {cells.map((key, i) => {
                if (!key) return <span key={`x${i}`} />
                const disabled = Boolean((max && key > max) || (min && key < min))
                const start = key === lo
                const stop = key === hi
                const inside = key > lo && key < hi
                const isToday = key === today
                const cls = ['drp-day', start && 'is-start', stop && 'is-end', inside && 'is-in', isToday && 'is-today'].filter(Boolean).join(' ')
                return (
                  <button key={key} type="button" data-day={key} className={cls} disabled={disabled}
                    aria-label={parseDay(key).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                    aria-pressed={start || stop || inside}
                    aria-current={isToday ? 'date' : undefined}
                    tabIndex={key === focusDay ? 0 : -1}
                    onMouseEnter={() => setHover(key)} onClick={() => pickDay(key)}>
                    {Number(key.slice(8))}
                  </button>
                )
              })}
            </div>

            {/* Read out to screen readers only: after the first click, what to do next */}
            <span className="visually-hidden" aria-live="polite">{draft.picking ? t('date.pickEnd') : ''}</span>
          </div>
        </div>
      )

  return (
    <div className={single ? 'calendar-picker' : 'drp'} ref={rootRef}>
      <button ref={buttonRef} type="button" className={single ? 'calendar-picker__trigger' : `drp-trigger${value.preset !== 'all' ? ' drp-trigger--active' : ''}`} disabled={disabled}
        aria-label={single ? triggerLabel || t('date.title') : undefined} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => (open ? close() : show())}>
        <CalendarIcon width={single ? 17 : 16} height={single ? 17 : 16} aria-hidden="true" />
        {!single && <>
          <span className="drp-trigger__label">{label}</span>
          {value.preset && value.preset !== 'all' && <span className="drp-trigger__range">{rangeText(value)}</span>}
          <ChevronDownIcon width={16} height={16} aria-hidden="true" />
        </>}
      </button>
      {open && createPortal(panel, document.body)}
    </div>
  )
}
