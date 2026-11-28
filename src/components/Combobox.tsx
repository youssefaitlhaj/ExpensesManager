import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { usePopover } from './popover'

type Props = {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  /** Saved values to choose from. */
  suggestions: string[]
  placeholder?: string
  /** Shown under the list when what's typed matches no suggestion. */
  newHint?: (typed: string) => ReactNode
  /** Label of the option that clears the field; omitted, there is none. */
  clearLabel?: string
  id?: string
  maxLength?: number
}

/**
 * A text field with a themed list of saved values under it: pick one, or type
 * something new. Replaces <datalist>, whose list the browser draws in the
 * operating system's style and can't be themed.
 *
 * Typing narrows the list (case-insensitive). The arrow keys move through it,
 * Enter picks, Escape closes. A typed value that matches a saved one apart
 * from case is shown as that one, so the caller can reuse the saved spelling.
 */
export function Combobox({
  label,
  value,
  onChange,
  suggestions,
  placeholder,
  newHint,
  clearLabel,
  id,
  maxLength,
}: Props) {
  const autoId = useId()
  const inputId = id ?? `combo-${autoId}`
  const listId = `${inputId}-list`
  const field = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState(-1)
  const { open, setOpen, render } = usePopover(field, { width: 'anchor' })

  const typed = value.trim()
  const lower = typed.toLowerCase()
  const exact = suggestions.find((s) => s.toLowerCase() === lower)
  const shown = !typed || exact ? suggestions : suggestions.filter((s) => s.toLowerCase().includes(lower))
  const isNew = typed !== '' && !exact
  const hasList = shown.length > 0 || isNew || (clearLabel && typed !== '')

  const pick = (next: string) => {
    onChange(next)
    setOpen(false)
    input.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) setOpen(true)
      setActive((a) => Math.min(a + 1, shown.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && open && active >= 0 && shown[active]) {
      e.preventDefault()
      pick(shown[active])
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div ref={field} className="relative">
        <input
          ref={input}
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && Boolean(hasList)}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            setActive(-1)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={`h-11 w-full rounded-lg border bg-surface pl-3 pr-11 text-base text-ink transition
                      focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30
                      ${open ? 'border-accent-ink' : 'border-line-strong'}`}
        />
        <button
          type="button"
          // A mouse shortcut only; the field itself opens the list for
          // keyboard and screen-reader users.
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen(!open)
            input.current?.focus()
          }}
          className="absolute right-0.5 top-0.5 flex h-10 w-10 items-center justify-center rounded-lg text-muted"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
      {hasList &&
        render(
          <div className="flex max-h-64 flex-col overflow-y-auto">
            <ul id={listId} role="listbox" aria-label={typeof label === 'string' ? label : undefined}>
              {shown.map((s, i) => {
                const isOn = s.toLowerCase() === lower
                return (
                  <li
                    key={s}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={isOn}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(s)}
                    onMouseEnter={() => setActive(i)}
                    className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-base
                                ${isOn ? 'bg-accent-soft font-semibold text-accent-ink' : i === active ? 'bg-surface-2 text-ink' : 'text-ink'}`}
                  >
                    <span className="truncate">{s}</span>
                    {isOn && (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </li>
                )
              })}
            </ul>
            {isNew && newHint && (
              <p className="flex items-center gap-2 px-3 py-2.5 text-sm text-muted">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="shrink-0">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <span>{newHint(typed)}</span>
              </p>
            )}
            {clearLabel && typed !== '' && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick('')}
                className="flex min-h-11 items-center rounded-lg px-3 text-left text-base text-muted hover:bg-surface-2"
              >
                {clearLabel}
              </button>
            )}
          </div>,
          { className: 'p-1' },
        )}
    </div>
  )
}
