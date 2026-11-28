import { forwardRef, type InputHTMLAttributes } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean
}

export const Input = forwardRef<HTMLInputElement, Props>(function Input(
  { label, error, hideLabel, id, className = '', ...props },
  ref,
) {
  const inputId = id ?? `input-${label.toLowerCase().replace(/\s+/g, '-')}`

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}
      >
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${inputId}-error` : undefined}
        className={`rounded-lg border border-line-strong px-3 py-2.5 text-base
                    focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30 ${className}`}
      />
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
})
