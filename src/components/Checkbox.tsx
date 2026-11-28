import type { ReactNode } from 'react'

type Props = {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
  disabled?: boolean
}

/**
 * A checkbox drawn in the theme. The real <input> stays in place (invisible,
 * over the box) so it keeps native keyboard, form and screen-reader behaviour;
 * only its look is replaced.
 */
export function Checkbox({ checked, onChange, children, disabled }: Props) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-3 text-base text-ink ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}>
      <span className="relative flex h-5 w-5 shrink-0">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className={`flex h-5 w-5 items-center justify-center rounded-md border transition
                      peer-focus-visible:ring-2 peer-focus-visible:ring-accent-ink/40
                      ${checked ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-surface'}`}
        >
          {checked && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
      </span>
      {children}
    </label>
  )
}
