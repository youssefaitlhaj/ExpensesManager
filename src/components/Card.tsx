import type { ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** `stack` pads the card and stacks children; `flush` leaves it unpadded
   *  for list containers that manage their own row padding. */
  variant?: 'stack' | 'flush'
  /** Entrance stagger position, 1-6. Omit for no animation. */
  stagger?: 1 | 2 | 3 | 4 | 5 | 6
  className?: string
}

const STAGGER = ['', 'stagger-1', 'stagger-2', 'stagger-3', 'stagger-4', 'stagger-5', 'stagger-6']

/**
 * The single card treatment. Before this existed the string
 * `rounded-xl border border-slate-200 bg-white p-4` was retyped in 17 places
 * across 4 diverging variants (gap-2 / gap-3 / gap-4 / no flex at all), which
 * is why card spacing drifted between pages.
 */
export function Card({ children, variant = 'stack', stagger, className = '' }: Props) {
  const base = 'rounded-xl border border-slate-200 bg-white shadow-card'
  const shape = variant === 'stack' ? 'flex flex-col gap-3 p-4' : 'overflow-hidden'
  const motion = stagger ? `animate-rise-in ${STAGGER[stagger]}` : ''

  return <section className={`${base} ${shape} ${motion} ${className}`}>{children}</section>
}

/**
 * A card's heading row. Optional `action` sits opposite the title — the
 * pattern the savings card already used and every other card wanted.
 */
export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="text-base font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  )
}

/**
 * The small uppercase label above a figure. Used in 7 places with slightly
 * different class strings before this.
 */
export function CardLabel({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <p title={title} className="text-xs uppercase tracking-wide text-muted">
      {children}
    </p>
  )
}
