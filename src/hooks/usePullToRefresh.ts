import { useEffect, useRef, useState } from 'react'

// How far down (in px) the page must be pulled before releasing triggers a
// refresh. 1.5x this is the visual cap, so the indicator stops growing well
// before a real, unbounded drag would look absurd.
export const PULL_THRESHOLD = 70

/**
 * A standalone PWA (installed to a home screen) has no browser chrome, so it
 * loses the OS's native pull-to-refresh gesture along with it. This restores
 * the same affordance: pulling down from the very top of the page calls
 * `onRefresh` once you release past the threshold.
 *
 * Only engages when the page is already scrolled to the top — otherwise this
 * would hijack ordinary downward scrolling anywhere else on the page.
 */
export function usePullToRefresh(onRefresh: () => void) {
  const [distance, setDistance] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startY = useRef<number | null>(null)
  const currentDistance = useRef(0)

  useEffect(() => {
    const onTouchStart = (e: TouchEvent) => {
      if (window.scrollY === 0) {
        startY.current = e.touches[0].clientY
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (startY.current === null) return
      const delta = e.touches[0].clientY - startY.current
      if (delta > 0) {
        const clamped = Math.min(delta, PULL_THRESHOLD * 1.5)
        currentDistance.current = clamped
        setDistance(clamped)
      }
    }

    const onTouchEnd = () => {
      const triggered = currentDistance.current >= PULL_THRESHOLD
      startY.current = null
      currentDistance.current = 0

      if (triggered) {
        // Hold the indicator open at the threshold instead of snapping shut.
        // A reload takes a beat; collapsing first would make the gesture look
        // like it did nothing, then reload for no visible reason.
        setDistance(PULL_THRESHOLD)
        setRefreshing(true)
        onRefresh()
        return
      }

      setDistance(0)
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('touchend', onTouchEnd)

    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
    }
  }, [onRefresh])

  return {
    pulling: distance > 0,
    distance,
    ready: distance >= PULL_THRESHOLD,
    refreshing,
  }
}
