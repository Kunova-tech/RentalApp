import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ClockIcon } from './icons'
import '../styles/HoverTip.css'

const selector = '[data-tooltip]'
const tooltipTarget = (node) => node instanceof Element ? node.closest(selector) : null

// A single portal keeps tooltips clear of scrollable tables, side panels and dialogs.
export function TooltipLayer() {
  const bubbleRef = useRef(null)
  const [anchor, setAnchor] = useState(null)
  const [text, setText] = useState('')

  useEffect(() => {
    const show = (target) => {
      if (!target?.dataset.tooltip) return
      if (target.hasAttribute('data-tooltip-overflow') && target.scrollWidth <= target.clientWidth) return
      setText(target.dataset.tooltip)
      setAnchor(target)
    }
    const hide = () => setAnchor(null)
    const onPointerOver = (event) => {
      const target = tooltipTarget(event.target)
      if (event.pointerType !== 'touch' && target !== tooltipTarget(event.relatedTarget)) show(target)
    }
    const onPointerOut = (event) => {
      const target = tooltipTarget(event.target)
      if (target !== tooltipTarget(event.relatedTarget)) setAnchor((active) => active === target ? null : active)
    }
    const onFocusIn = (event) => {
      if (event.target.matches?.(':focus-visible')) show(tooltipTarget(event.target))
    }
    const onKeyDown = (event) => { if (event.key === 'Escape') hide() }

    document.addEventListener('pointerover', onPointerOver, true)
    document.addEventListener('pointerout', onPointerOut, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', hide)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('pointerover', onPointerOver, true)
      document.removeEventListener('pointerout', onPointerOut, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [])

  useEffect(() => {
    if (!anchor) return
    const observer = new MutationObserver(() => {
      if (anchor.isConnected && anchor.dataset.tooltip) setText(anchor.dataset.tooltip)
      else setAnchor(null)
    })
    observer.observe(document.body, { childList: true, subtree: true })
    observer.observe(anchor, { attributes: true, attributeFilter: ['data-tooltip'] })
    return () => observer.disconnect()
  }, [anchor])

  useLayoutEffect(() => {
    const bubble = bubbleRef.current
    if (!anchor || !bubble) return
    const target = anchor.getBoundingClientRect()
    const bounds = bubble.getBoundingClientRect()
    const center = target.left + target.width / 2
    const cell = anchor.closest('td, th')
    const { textAlign = 'center', direction = 'ltr' } = cell ? getComputedStyle(cell) : {}
    const alignLeft = textAlign === 'left' || (textAlign === 'start' && direction === 'ltr') || (textAlign === 'end' && direction === 'rtl')
    const alignRight = textAlign === 'right' || (textAlign === 'end' && direction === 'ltr') || (textAlign === 'start' && direction === 'rtl')
    const preferredLeft = alignLeft ? target.left : alignRight ? target.right - bounds.width : center - bounds.width / 2
    const arrowInset = Math.min(14, target.width / 2)
    const arrowTarget = alignLeft ? target.left + arrowInset : alignRight ? target.right - arrowInset : center
    const left = Math.max(8, Math.min(window.innerWidth - bounds.width - 8, preferredLeft))
    const below = target.top < bounds.height + 16
    bubble.style.left = `${left}px`
    bubble.style.top = `${below ? target.bottom + 8 : target.top - bounds.height - 8}px`
    bubble.style.setProperty('--tooltip-arrow', `${Math.min(bounds.width - 10, Math.max(10, arrowTarget - left))}px`)
    bubble.dataset.placement = below ? 'below' : 'above'
    bubble.style.visibility = 'visible'
  }, [anchor, text])

  if (!anchor) return null
  return createPortal(
    <span ref={bubbleRef} className="hover-tip__bubble" aria-hidden="true">
      {anchor.hasAttribute('data-tooltip-clock') && <ClockIcon width={13} height={13} />}
      <span>{text}</span>
    </span>,
    document.body,
  )
}

export default function HoverTip({ tip, children }) {
  if (!tip) return children
  return (
    <span className="hover-tip" data-tooltip={tip} data-tooltip-clock="" tabIndex={0}>
      {children}
      <span className="visually-hidden">{`, ${tip}`}</span>
    </span>
  )
}
