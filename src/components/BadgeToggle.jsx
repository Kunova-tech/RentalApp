import { useState } from 'react'
import { SwapIcon } from './icons'

// A status badge in a table cell that switches with one click,
// e.g. Condition: click "● New" and it becomes "● Used" (and back again).
// options: [{ value, label, badge }] — badge is the colour class, e.g. 'badge--green'
// label: what the button is for, read out by screen readers ("Condition of TES-G45-001")
// switchTo: hover text for the next choice, e.g. (next) => "Change to Used"
export default function BadgeToggle({ value, options, onChange, label, switchTo, disabled = false }) {
  const [flips, setFlips] = useState(0)
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  const current = options[index]

  if (!onChange) {
    return <span className={`badge badge--dot ${current.badge}`}>{current.label}</span>
  }

  const next = options[(index + 1) % options.length]

  return (
    <button
      type="button"
      disabled={disabled}
      // Two class names take turns so the small "pop" replays on every switch
      // without rebuilding the button (which would lose keyboard focus)
      className={`badge badge--dot badge-toggle${flips ? ` badge-toggle--pop${flips % 2}` : ''} ${current.badge}`}
      aria-label={`${label}: ${current.label}`}
      aria-description={switchTo(next.label)}
      data-tooltip={switchTo(next.label)}
      onClick={() => {
        setFlips((n) => n + 1)
        onChange(next.value)
      }}
    >
      {current.label}
      <SwapIcon width={12} height={12} />
    </button>
  )
}
