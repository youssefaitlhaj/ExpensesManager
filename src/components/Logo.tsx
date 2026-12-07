import type { CSSProperties } from 'react'

/**
 * The Expenger wallet, drawn in the active theme's colours: the tile is the
 * accent, the wallet what the theme puts on the accent, the clasp its second
 * colour. Keep in step with brand/generate-icons.py, which draws the same
 * shapes for the home-screen icons.
 */
export function Logo({ title, className = '' }: { title?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect width="100" height="100" rx="22" className="fill-accent" />
      <rect x="26" y="19" width="44" height="18" rx="5" className="fill-steel" />
      <rect x="16" y="29" width="66" height="50" rx="10" className="fill-on-accent" />
      <g className="fill-accent">
        <rect x="27" y="40" width="6" height="28" rx="2" />
        <rect x="27" y="40" width="22" height="6" rx="2" />
        <rect x="27" y="51" width="17" height="6" rx="2" />
        <rect x="27" y="62" width="22" height="6" rx="2" />
      </g>
      <rect x="58" y="43" width="30" height="22" rx="11" className="fill-highlight" />
      <circle cx="70" cy="54" r="4" className="fill-accent" />
    </svg>
  )
}

/**
 * The loading mark: a lowercase e that is also a ring chart, in the theme's
 * accent and second colour. Decorative; callers carry the words.
 */
export function LoadingMark({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="16 16 68 68"
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <line x1="30" y1="50" x2="76" y2="50" strokeWidth="11" className="stroke-highlight" />
      <path d="M76 50 A26 26 0 1 0 68.38 68.38" strokeWidth="12" className="stroke-accent-ink" />
    </svg>
  )
}
