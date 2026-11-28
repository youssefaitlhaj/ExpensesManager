import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { usePopover } from './popover'

export type SelectOption = { value: string; label: string; disabled?: boolean }

type Props = {
  label: string
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  /** Shown when `value` matches no option, e.g. "Select…". */
  placeholder?: string
  error?: string
  /** Hide the label visually but keep it for screen readers. */
  hideLabel?: boolean
  id?: string
  disabled?: boolean
  className?: string
}

/**
 * The app's dropdown. A native <select> opens the operating system's own
 * list, which ignores the colour theme (and on a phone is a grey wheel), so
 * this draws its own: a button that opens a themed listbox.
 *
 * It follows the ARIA "select-only combobox" pattern. Focus stays on the
 * button; the arrow keys, Home and End move through the options, Enter or
 * Space picks one, typing jumps to the first option starting with those
 * letters, and Escape or Tab closes it.
 */
export function Select({
  label,
  value,
  onChange,
  options,
  placeholder,
  error,
  hideLabel,
  id,
  disabled,
  className = '',
}: Props) {
  const autoId = useId()
  const triggerId = id ?? `select-${autoId}`
  const listId = `${triggerId}-list`
  const trigger = useRef<HTMLButtonElement>(null)
  const [active, setActive] = useState(-1)
  const typed = useRef({ text: '', at: 0 })
  const { open, setOpen, render } = usePopover(trigger, { width: 'anchor' })

  const selectedIndex = options.findIndex((o) => o.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null

  const enabledFrom = (start: number, step: 1 | -1) => {
    for (let i = start; i >= 0 && i < options.length; i += step) if (!options[i].disabled) return i
    return -1
  }

  const openList = (at = selectedIndex) => {
    setActive(at >= 0 ? at : enabledFrom(0, 1))
    setOpen(true)
  }

  const choose = (index: number) => {
    const option = options[index]
    if (!option || option.disabled) return
    onChange(option.value)
    setOpen(false)
    trigger.current?.focus()
  }

  const typeAhead = (key: string) => {
    const now = Date.now()
    typed.current = { text: now - typed.current.at < 700 ? typed.current.text + key.toLowerCase() : key.toLowerCase(), at: now }
    const match = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typed.current.text))
    if (match < 0) return
    if (open) setActive(match)
    else onChange(options[match].value)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        openList()
      } else if (e.key.length === 1 && /\S/.test(e.key)) {
        typeAhead(e.key)
      }
      return
    }
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault()
        const next = enabledFrom(active + 1, 1)
        if (next >= 0) setActive(next)
        break
      }
      case 'ArrowUp': {
        e.preventDefault()
        const prev = enabledFrom(active - 1, -1)
        if (prev >= 0) setActive(prev)
        break
      }
      case 'Home':
        e.preventDefault()
        setActive(enabledFrom(0, 1))
        break
      case 'End':
        e.preventDefault()
        setActive(enabledFrom(options.length - 1, -1))
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        choose(active)
        break
      case 'Tab':
        setOpen(false)
        break
      default:
        if (e.key.length === 1 && /\S/.test(e.key)) typeAhead(e.key)
    }
  }

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={triggerId} className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}>
        {label}
      </label>
      <button
        ref={trigger}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${triggerId}-error` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={`flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-surface px-3 text-left text-base transition
                    focus:outline-none focus-visible:border-accent-ink focus-visible:ring-2 focus-visible:ring-accent-ink/30
                    disabled:cursor-not-allowed disabled:opacity-50
                    ${open ? 'border-accent-ink ring-2 ring-accent-ink/30' : error ? 'border-bad' : 'border-line-strong'}`}
      >
        <span className={`truncate ${selected ? 'text-ink' : 'text-muted'}`}>{selected?.label ?? placeholder ?? ''}</span>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {error && (
        <p id={`${triggerId}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      {render(
        <ul id={listId} role="listbox" aria-label={label} className="flex max-h-64 flex-col overflow-y-auto">
          {options.map((option, i) => {
            const isSelected = option.value === value
            return (
              <li
                key={option.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                // Keep focus on the button while the mouse is down; pick on
                // click, so a finger scrolling the list doesn't pick.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-base
                            ${option.disabled ? 'cursor-not-allowed opacity-40' : ''}
                            ${isSelected ? 'font-semibold text-accent-ink' : 'text-ink'}
                            ${i === active ? (isSelected ? 'bg-accent-soft' : 'bg-surface-2') : isSelected ? 'bg-accent-soft' : ''}`}
              >
                <span className="truncate">{option.label}</span>
                {isSelected && (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </li>
            )
          })}
        </ul>,
        { className: 'p-1' },
      )}
    </div>
  )
}
