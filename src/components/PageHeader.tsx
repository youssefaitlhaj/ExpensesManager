import type { ReactNode } from 'react'

type Props = {
  title: string
  /** A line under the title — usually the page's running total. */
  subtitle?: ReactNode
  /** The page's primary control, opposite the title. */
  action?: ReactNode
}

/**
 * Every page's heading row. They were each hand-built before, which is how
 * `<h1>` ended up at `text-lg` — the same tier as a card's body text — and how
 * the subtitle sometimes sat inside the flex row and sometimes beside it.
 *
 * `items-start` rather than `items-center`: with a subtitle present, centring
 * pushes the action button down to the block's middle instead of aligning it
 * with the title it belongs to.
 */
export function PageHeader({ title, subtitle, action }: Props) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}
