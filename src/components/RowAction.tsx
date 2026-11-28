import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** `destructive` reddens on hover; everything else is the accent link. */
  tone?: 'default' | 'destructive'
}

/**
 * The Edit / Delete / Archive control at the end of a list row. It was
 * hand-written on five pages, `text-sm` on one and `text-xs` on the rest, so
 * identical rows had visibly different action sizes depending on which page
 * you were on. `text-sm` wins: `text-xs` actions were a small tap target on a
 * phone, which is where these rows are mostly used.
 */
export function RowAction({ tone = 'default', className = '', ...props }: Props) {
  const toneClass =
    tone === 'destructive' ? 'text-muted hover:text-bad' : 'text-accent-ink hover:text-accent-ink/80'

  return (
    <button
      type="button"
      {...props}
      className={`shrink-0 rounded-md px-1 py-0.5 text-sm transition active:scale-[0.97] ${toneClass} ${className}`}
    />
  )
}
