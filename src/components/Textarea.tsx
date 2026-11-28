import { forwardRef, type TextareaHTMLAttributes } from 'react'

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string
  error?: string
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean
}

/** `Input`, for text that needs more than one line. Same border, radius, and
 *  focus ring so a textarea never reads as a different control family. */
export const Textarea = forwardRef<HTMLTextAreaElement, Props>(function Textarea(
  { label, error, hideLabel, id, className = '', ...props },
  ref,
) {
  const areaId = id ?? `textarea-${label.toLowerCase().replace(/\s+/g, '-')}`

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={areaId}
        className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}
      >
        {label}
      </label>
      <textarea
        {...props}
        id={areaId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${areaId}-error` : undefined}
        className={`rounded-lg border border-line-strong px-3 py-2.5 text-base
                    focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30 ${className}`}
      />
      {error && (
        <p id={`${areaId}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
})
