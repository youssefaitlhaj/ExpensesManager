type Props = {
  /** Fully "open" (1) or at rest (0). Ignored when `progress` is supplied. */
  open?: boolean
  /** Partial state, 0–1 — lets the pull-to-refresh gesture drive it. */
  progress?: number
  className?: string
}

/**
 * The Expenger logo used as an interactive mark.
 *
 * It's the real artwork rather than a drawn glyph, so the menu button and the
 * pull-to-refresh indicator read as unmistakably the same brand as the
 * sidebar and the app icon. Since a raster can't morph, the "opening" is
 * carried by transform: the wallet tilts and sits small at rest, then swings
 * upright and full-size as it opens — or, during a pull, tracks the gesture
 * frame by frame.
 */
export function LogoMark({ open = false, progress, className = '' }: Props) {
  const t = progress === undefined ? (open ? 1 : 0) : Math.min(1, Math.max(0, progress))

  return (
    <img
      src="/logo.png"
      alt=""
      aria-hidden="true"
      className={className}
      style={{
        transform: `scale(${(0.74 + 0.26 * t).toFixed(3)}) rotate(${((1 - t) * -14).toFixed(1)}deg)`,
        // Only ease when a boolean drives it; a gesture already supplies its
        // own per-frame values and would fight a transition.
        transition:
          progress === undefined ? 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)' : undefined,
      }}
    />
  )
}
