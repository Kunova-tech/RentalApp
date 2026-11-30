import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClockIcon } from './icons'
import '../styles/HoverTip.css'

// A small white bubble above the text, shown the moment the pointer is on it,
// e.g. the time behind a date in a table.
// The bubble is drawn on top of the page so table edges never cut it off.
// Screen readers get the tip as part of the text instead.
// `cut`: the child is a one-line cell cut with "…"; the bubble shows only when
// the text is really cut, and holds the full text.
export default function HoverTip({ tip, icon = 'clock', multiline = false, cut = false, children }) {
  const ref = useRef(null)
  const [pos, setPos] = useState(null)

  const show = () => {
    const clipped = ref.current.firstElementChild
    if (cut && clipped && clipped.scrollWidth <= clipped.clientWidth) return
    const r = ref.current.getBoundingClientRect()
    const x = r.left + r.width / 2
    setPos({ x: multiline ? Math.max(156, Math.min(window.innerWidth - 156, x)) : x, y: r.top })
  }
  const hide = () => setPos(null)

  // Scrolling or resizing moves the text away from the bubble, so it closes
  useEffect(() => {
    if (!pos) return
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [pos])

  if (!tip) return children

  return (
    <>
      <span ref={ref} className={`hover-tip${cut ? ' hover-tip--cut' : ''}`} onMouseEnter={show} onMouseLeave={hide}
        onFocus={show} onBlur={hide} onKeyDown={(event) => { if (event.key === 'Escape') hide() }}>
        {children}
        {!cut && <span className="visually-hidden">{`, ${tip}`}</span>}
      </span>
      {pos &&
        createPortal(
          <span className={`hover-tip__bubble${multiline ? ' hover-tip__bubble--multiline' : ''}`} aria-hidden="true" style={{ left: pos.x, top: pos.y }}>
            {icon === 'clock' && <ClockIcon width={14} height={14} />}
            {tip}
          </span>,
          document.body,
        )}
    </>
  )
}
