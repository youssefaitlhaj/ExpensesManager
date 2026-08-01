import { useEffect, useRef, useState } from 'react'

const DURATION = 550

/** Decelerating curve — fast then settling, matching the CSS motion tokens. */
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

/**
 * Animates a number toward `target` on mount and whenever it changes.
 *
 * It starts from zero rather than from `target`, because the figures it drives
 * arrive already-final from the query cache — starting at the target would
 * mean the entrance, the one moment worth animating, never animated at all.
 *
 * Honours `prefers-reduced-motion` directly rather than relying on the global
 * CSS override, since this animates in JavaScript where that CSS can't reach.
 *
 * Money is integer cents throughout this app, so every intermediate value is
 * rounded — a fractional cent must never reach the formatter.
 */
export function useCountUp(target: number): number {
  const [value, setValue] = useState(0)
  const fromRef = useRef(0)
  const frameRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const from = fromRef.current

    if (reduced || from === target) {
      fromRef.current = target
      setValue(target)
      return
    }

    const start = performance.now()

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION)
      setValue(Math.round(from + (target - from) * easeOut(t)))
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick)
      } else {
        fromRef.current = target
      }
    }

    frameRef.current = requestAnimationFrame(tick)
    return () => {
      if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current)
      // Land on the target if interrupted, so the next run starts from truth.
      fromRef.current = target
    }
  }, [target])

  return value
}
