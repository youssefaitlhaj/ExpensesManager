import { forwardRef, type SelectHTMLAttributes } from 'react'

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  error?: string
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean
}

/**
 * The labelled select. Its markup was copy-pasted in 5 places at 3 different
 * heights (`py-2.5`, `py-2`, `py-1.5`), so the expenses filter sat visibly
 * shorter than every other control on the page. Mirrors `Input` exactly:
 * same border, radius, focus ring, and `text-base` (which also stops iOS
 * zooming the viewport on focus).
 */
export const Select = forwardRef<HTMLSelectElement, Props>(function Select(
  { label, error, hideLabel, id, className = '', children, ...props },
  ref,
) {
  const selectId = id ?? `select-${label.toLowerCase().replace(/\s+/g, '-')}`

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={selectId}
        className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}
      >
        {label}
      </label>
      <select
        {...props}
        id={selectId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${selectId}-error` : undefined}
        className={`rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-base transition
                    focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30 ${className}`}
      >
        {children}
      </select>
      {error && (
        <p id={`${selectId}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
})
