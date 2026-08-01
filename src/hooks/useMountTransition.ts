import { useEffect, useState } from 'react'

/**
 * Keeps a component mounted through its exit animation.
 *
 * Overlays in this app were `if (!open) return null`, so they vanished
 * instantly — you can animate something in that way, but never out. This
 * holds `mounted` true for `exitMs` after `open` goes false, so the caller
 * can render an exit keyframe before the node actually leaves the tree.
 *
 * Returns `{ mounted, entering }`: render nothing unless `mounted`, and pick
 * the enter or exit animation from `entering`.
 */
export function useMountTransition(open: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(open)

  useEffect(() => {
    if (open) {
      setMounted(true)
      return
    }
    if (!mounted) return

    const timer = window.setTimeout(() => setMounted(false), exitMs)
    return () => window.clearTimeout(timer)
  }, [open, exitMs, mounted])

  return { mounted, entering: open }
}
