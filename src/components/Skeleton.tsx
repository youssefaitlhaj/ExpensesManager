import { Card } from './Card'
import { useTranslation } from '@/lib/i18n'

/**
 * A shimmering placeholder block. The shimmer is an overlay sweep rather than
 * an opacity pulse, so it reads as "loading" rather than "disabled".
 */
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative block overflow-hidden rounded-md bg-slate-200/70 ${className}`}
    >
      <span className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent" />
    </span>
  )
}

/**
 * Page-level loading state. Replaces the seven identical
 * `<p className="text-muted">Loading…</p>` early-returns, each of which
 * removed the page's own heading and action button while it loaded — so
 * every navigation collapsed the layout and then popped it back.
 *
 * `label` is announced to screen readers; the blocks themselves are hidden
 * from them, since a shimmer conveys nothing without sight.
 */
export function PageSkeleton({ rows = 3, label }: { rows?: number; label?: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <span role="status" className="sr-only">
        {label ?? t('common.loading')}
      </span>
      <Skeleton className="h-7 w-40" />
      {Array.from({ length: rows }, (_, i) => (
        <Card key={i}>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </Card>
      ))}
    </div>
  )
}
