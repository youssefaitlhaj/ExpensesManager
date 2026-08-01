type Props = {
  /** Fully open (1) or closed (0). Ignored when `progress` is supplied. */
  open?: boolean
  /** Partial open, 0–1 — lets the pull-to-refresh gesture drive the flap. */
  progress?: number
  className?: string
}

/**
 * A wallet that opens: cards rise out of the billfold as it opens, and slide
 * back down behind it as it closes.
 *
 * Purpose-drawn rather than reusing the logo PNG — that artwork is a detailed
 * 3D render which turns to mush below ~40px and cannot animate. This is a flat
 * glyph built from two shapes so it stays legible at 24px and can be driven by
 * a gesture.
 *
 * The reveal is painter's-order, not a clip: the cards are drawn *before* the
 * body, so translating them down tucks them behind it with no mask needed.
 * Everything inherits `currentColor`, so it works on navy chrome and on light
 * surfaces without a variant.
 */
export function WalletIcon({ open = false, progress, className = '' }: Props) {
  const t = progress === undefined ? (open ? 1 : 0) : Math.min(1, Math.max(0, progress))

  // Travel far enough to clear the body's top edge when closed.
  const lift = 7 * (1 - t)

  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g
        style={{
          transform: `translateY(${lift}px)`,
          opacity: 0.35 + 0.65 * t,
          // Only transition when a boolean drives it; a gesture already
          // supplies its own frame-by-frame values.
          transition: progress === undefined ? 'transform 260ms cubic-bezier(0.16,1,0.3,1), opacity 200ms ease-out' : undefined,
        }}
      >
        <rect x="7.5" y="1.6" width="12" height="8" rx="1.6" fill="currentColor" opacity="0.55" />
        <rect x="5" y="3.4" width="12" height="7" rx="1.6" fill="currentColor" opacity="0.8" />
      </g>

      <rect x="2.5" y="7.6" width="19" height="14" rx="3.2" fill="currentColor" />
      {/* Clasp — a knock-out notch on the right, echoing the real logo. */}
      <circle cx="17.4" cy="14.6" r="1.7" fill="#000" opacity="0.28" />
    </svg>
  )
}
