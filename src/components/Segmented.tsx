type Option<T extends string> = { value: T; label: string }

type Props<T extends string> = {
  /** Names the group for screen readers. */
  label: string
  value: T
  onChange: (value: T) => void
  options: Option<T>[]
}

/** A row of mutually exclusive choices, like All / Loans or Light / Dark. */
export function Segmented<T extends string>({ label, value, onChange, options }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-[11px] bg-surface-2 p-[3px]">
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={`h-[38px] flex-1 rounded-lg px-3.5 text-sm font-semibold transition ${
              on ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
