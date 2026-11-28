import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'

const GAP = 6
const MARGIN = 8

type Options = {
  /** Panel width in px, or 'anchor' to match the field it opens from. */
  width: number | 'anchor'
  /** Called when the panel closes by Escape or a click outside. */
  onDismiss?: () => void
}

/**
 * A panel that opens from a field: the date pickers' calendar, a select's
 * option list, the bank picker's suggestions.
 *
 * Fixed to the viewport and portalled to <body>, not the form: these fields
 * live in sheets at the bottom of a phone screen, where "below the field" is
 * off the edge and a scrolling sheet would clip the panel. It flips above the
 * field when there's no room below, follows it on scroll, and closes on a
 * click outside or Escape (caught first, so Escape closes the panel and not
 * the sheet behind it).
 */
export function usePopover(anchor: RefObject<HTMLElement | null>, { width, onDismiss }: Options) {
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect()
      if (!rect) return
      const height = panel.current?.offsetHeight ?? 320
      const w = Math.min(width === 'anchor' ? Math.max(rect.width, 180) : width, window.innerWidth - MARGIN * 2)
      const left = Math.min(Math.max(rect.left, MARGIN), window.innerWidth - w - MARGIN)
      const below = rect.bottom + GAP
      const fitsBelow = below + height <= window.innerHeight - MARGIN
      const above = rect.top - GAP - height
      const top = fitsBelow || above < MARGIN ? Math.min(below, window.innerHeight - height - MARGIN) : above
      setPosition({ top: Math.max(top, MARGIN), left, width: w })
    }
    place()
    // Once more after paint, now that the panel's real height is known.
    const frame = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, width])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return
      setOpen(false)
      dismiss.current?.()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setOpen(false)
      dismiss.current?.()
      anchor.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, anchor])

  const render = (children: ReactNode, props: HTMLAttributes<HTMLDivElement> = {}) =>
    open &&
    createPortal(
      <div
        {...props}
        ref={panel}
        style={{
          position: 'fixed',
          top: position?.top ?? -9999,
          left: position?.left ?? -9999,
          width: position?.width ?? (width === 'anchor' ? undefined : width),
        }}
        className={`z-[60] animate-scale-in rounded-2xl border border-line bg-surface shadow-overlay ${props.className ?? 'p-3'}`}
      >
        {children}
      </div>,
      document.body,
    )

  return { open, setOpen, render }
}
