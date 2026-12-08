import { useLayoutEffect, useRef, useState } from 'react'

const MARGIN = 8

export function useAnchoredPopup(open, triggerRef, panelRef, {
  anchorSelector, boundarySelector, width: preferredWidth, minWidth = 0, maxHeight, gap,
}) {
  const originRef = useRef(null)
  const [position, setPosition] = useState(null)

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const origin = originRef.current
    const anchor = (anchorSelector && trigger.closest(anchorSelector)) || trigger
    const boundary = boundarySelector && anchor.closest(boundarySelector)
    const viewport = window.visualViewport
    let frame = 0

    const measure = () => {
      frame = 0
      const rect = anchor.getBoundingClientRect()
      const base = origin.getBoundingClientRect()
      const viewLeft = viewport?.offsetLeft ?? 0
      const viewTop = viewport?.offsetTop ?? 0
      const viewRight = viewLeft + (viewport?.width ?? document.documentElement.clientWidth)
      const viewBottom = viewTop + (viewport?.height ?? document.documentElement.clientHeight)
      const width = Math.max(0, Math.min(preferredWidth ?? Math.max(minWidth, rect.width), viewRight - viewLeft - 2 * MARGIN))
      let leftEdge = viewLeft + MARGIN
      let rightEdge = viewRight - MARGIN
      if (boundary) {
        const bounds = boundary.getBoundingClientRect()
        const left = Math.max(leftEdge, bounds.left + MARGIN)
        const right = Math.min(rightEdge, bounds.right - MARGIN)
        if (right - left >= width) {
          leftEdge = left
          rightEdge = right
        }
      }
      const alignedLeft = rect.left + width <= rightEdge ? rect.left : rect.right - width
      const above = rect.top - viewTop - gap - MARGIN
      const below = viewBottom - rect.bottom - gap - MARGIN
      const up = below < maxHeight && above > below
      // Both rectangles use the same coordinates, including when Safari pans the visual viewport.
      setPosition({
        position: 'absolute', right: 'auto', width,
        left: Math.max(leftEdge, Math.min(alignedLeft, rightEdge - width)) - base.left,
        top: up ? 'auto' : rect.bottom - base.top + gap,
        bottom: up ? base.top - rect.top + gap : 'auto',
        maxHeight: Math.max(0, Math.min(maxHeight, up ? above : below)),
        visibility: rect.width && rect.height && rect.bottom > viewTop && rect.top < viewBottom &&
          rect.right > viewLeft && rect.left < viewRight ? 'visible' : 'hidden',
      })
    }
    const schedule = (event) => {
      if (event?.target instanceof Node && panelRef.current?.contains(event.target)) return
      if (!frame) frame = requestAnimationFrame(measure)
    }

    measure()
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    viewport?.addEventListener('resize', schedule)
    const observer = new ResizeObserver(() => schedule())
    observer.observe(anchor)
    if (boundary) observer.observe(boundary)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      viewport?.removeEventListener('resize', schedule)
    }
  }, [open, triggerRef, panelRef, anchorSelector, boundarySelector, preferredWidth, minWidth, maxHeight, gap])

  return { originRef, position: position ?? { visibility: 'hidden' } }
}
