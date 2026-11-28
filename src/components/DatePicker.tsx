import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { addMonths, daysInMonth, monthOf, todayISO, currentMonthKey, type MonthKey } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'

/*
 * The browser's own date and month inputs looked different in every browser,
 * none of them like this app, and stepping to another year meant clicking a
 * month arrow twelve times. These replace them: one calendar in the app's
 * colors, where the title jumps to a month grid and from there to a grid of
 * years.
 */

type View = 'days' | 'months' | 'years'

const pad = (n: number) => String(n).padStart(2, '0')
const isoOf = (y: number, monthIndex: number, d: number) => `${y}-${pad(monthIndex + 1)}-${pad(d)}`
const parts = (iso: string) => iso.split('-').map(Number) as [number, number, number]
const asDate = (iso: string) => {
  const [y, m, d] = parts(iso)
  return new Date(y, m - 1, d)
}

/** Shifts a date by whole days, in calendar terms (DST can't bend it). */
function addDays(iso: string, days: number): string {
  const [y, m, d] = parts(iso)
  const shifted = new Date(Date.UTC(y, m - 1, d + days))
  return shifted.toISOString().slice(0, 10)
}

/** Same day `months` later, clamped to the target month's length. */
function addMonthsToDate(iso: string, months: number): string {
  const month = addMonths(monthOf(iso), months)
  const day = Math.min(parts(iso)[2], daysInMonth(month))
  return `${month.slice(0, 8)}${pad(day)}`
}

/** Sunday-first in English, Monday-first in French, as each locale expects. */
function weekStart(locale: string): 0 | 1 {
  return locale.startsWith('en-US') ? 0 : 1
}

// ---------------------------------------------------------------------------
// Popover: positioning, outside clicks, Escape
// ---------------------------------------------------------------------------

const PANEL_WIDTH = 296
const GAP = 6
const MARGIN = 8

function usePopover(anchor: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  // Fixed to the viewport, not the form: pickers live in sheets that sit at
  // the bottom of a phone screen, where "below the field" is off the edge.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null)
      return
    }
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect()
      if (!rect) return
      const height = panel.current?.offsetHeight ?? 360
      const width = Math.min(PANEL_WIDTH, window.innerWidth - MARGIN * 2)
      const left = Math.min(Math.max(rect.left, MARGIN), window.innerWidth - width - MARGIN)
      const below = rect.bottom + GAP
      const fitsBelow = below + height <= window.innerHeight - MARGIN
      const above = rect.top - GAP - height
      const top = fitsBelow || above < MARGIN ? Math.min(below, window.innerHeight - height - MARGIN) : above
      setPosition({ top: Math.max(top, MARGIN), left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node
      if (panel.current?.contains(target) || anchor.current?.contains(target)) return
      setOpen(false)
    }
    // Capture phase, and stopped there: Escape closes the calendar only, not
    // the sheet it was opened from (which listens on the window too).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      setOpen(false)
      anchor.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, anchor])

  const render = (label: string, children: ReactNode) =>
    open &&
    createPortal(
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        style={{
          position: 'fixed',
          top: position?.top ?? -9999,
          left: position?.left ?? -9999,
          width: `min(${PANEL_WIDTH}px, calc(100vw - ${MARGIN * 2}px))`,
        }}
        className="z-[60] animate-scale-in rounded-2xl border border-line bg-surface p-3 shadow-overlay"
      >
        {children}
      </div>,
      document.body,
    )

  return { open, setOpen, render }
}

// ---------------------------------------------------------------------------
// Pieces shared by both pickers
// ---------------------------------------------------------------------------

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-lg leading-none text-muted transition hover:bg-surface-2 hover:text-ink"
    >
      {children}
    </button>
  )
}

function Header({
  title,
  titleLabel,
  onTitle,
  prev,
  next,
}: {
  title: string
  titleLabel?: string
  onTitle?: () => void
  prev: { label: string; onClick: () => void }
  next: { label: string; onClick: () => void }
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-1">
      <NavButton {...prev}>‹</NavButton>
      {onTitle ? (
        <button
          type="button"
          aria-label={titleLabel}
          onClick={onTitle}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold capitalize tracking-tight text-ink transition hover:bg-surface-2"
        >
          {title}
          <span aria-hidden="true" className="text-xs text-muted">▾</span>
        </button>
      ) : (
        <span className="px-2 py-1 text-sm font-semibold capitalize tracking-tight">{title}</span>
      )}
      <NavButton {...next}>›</NavButton>
    </div>
  )
}

/** A 3×4 grid of choices: months of a year, or a page of years. */
function ChoiceGrid({
  items,
}: {
  items: { key: string; label: string; ariaLabel: string; selected: boolean; current: boolean; onSelect: () => void }[]
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-label={item.ariaLabel}
          aria-pressed={item.selected}
          onClick={item.onSelect}
          className={`rounded-lg py-2.5 text-sm capitalize transition ${
            item.selected
              ? 'bg-accent font-medium text-on-accent shadow-card'
              : item.current
                ? 'font-medium text-accent-ink ring-1 ring-inset ring-highlight hover:bg-surface-2'
                : 'text-ink hover:bg-surface-2'
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function MonthsView({
  year,
  locale,
  selected,
  onYear,
  onPick,
  onTitle,
}: {
  year: number
  locale: string
  selected: MonthKey | ''
  onYear: (year: number) => void
  onPick: (month: MonthKey) => void
  onTitle: () => void
}) {
  const { t } = useTranslation()
  const now = currentMonthKey()
  const short = new Intl.DateTimeFormat(locale, { month: 'short' })
  const long = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })

  return (
    <>
      <Header
        title={String(year)}
        titleLabel={t('datePicker.chooseYear')}
        onTitle={onTitle}
        prev={{ label: t('datePicker.previousYear'), onClick: () => onYear(year - 1) }}
        next={{ label: t('datePicker.nextYear'), onClick: () => onYear(year + 1) }}
      />
      <ChoiceGrid
        items={Array.from({ length: 12 }, (_, i) => {
          const key = isoOf(year, i, 1)
          return {
            key,
            label: short.format(new Date(year, i, 1)).replace('.', ''),
            ariaLabel: long.format(new Date(year, i, 1)),
            selected: key === selected,
            current: key === now,
            onSelect: () => onPick(key),
          }
        })}
      />
    </>
  )
}

function YearsView({
  year,
  selectedYear,
  onPick,
}: {
  year: number
  selectedYear: number | null
  onPick: (year: number) => void
}) {
  const { t } = useTranslation()
  // Pages of twelve, aligned so a page never shifts under the cursor.
  const [first, setFirst] = useState(year - (((year % 12) + 12) % 12))
  const thisYear = new Date().getFullYear()

  return (
    <>
      <Header
        title={`${first} – ${first + 11}`}
        prev={{ label: t('datePicker.previousYears'), onClick: () => setFirst(first - 12) }}
        next={{ label: t('datePicker.nextYears'), onClick: () => setFirst(first + 12) }}
      />
      <ChoiceGrid
        items={Array.from({ length: 12 }, (_, i) => {
          const y = first + i
          return {
            key: String(y),
            label: String(y),
            ariaLabel: String(y),
            selected: y === selectedYear,
            current: y === thisYear,
            onSelect: () => onPick(y),
          }
        })}
      />
    </>
  )
}

function Footer({ children }: { children: ReactNode }) {
  return <div className="mt-3 flex items-center justify-between border-t border-line pt-2">{children}</div>
}

function FooterButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-accent-ink transition hover:bg-surface-2"
    >
      {children}
    </button>
  )
}

const CalendarIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4 shrink-0 text-muted">
    <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
    <path d="M3 8.5h14M7 2.5v4M13 2.5v4" strokeLinecap="round" />
  </svg>
)

function Trigger({
  id,
  triggerRef,
  open,
  value,
  display,
  placeholder,
  error,
  onClick,
}: {
  id: string
  triggerRef: RefObject<HTMLButtonElement | null>
  open: boolean
  value: string
  display: string
  placeholder: string
  error?: string
  onClick: () => void
}) {
  return (
    <button
      ref={triggerRef}
      id={id}
      type="button"
      data-value={value}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-invalid={error ? true : undefined}
      aria-errormessage={error ? `${id}-error` : undefined}
      onClick={onClick}
      className={`flex items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-2.5 text-left text-base transition
                  focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30
                  ${open ? 'border-accent-ink ring-2 ring-accent-ink/30' : 'border-line-strong hover:border-line-strong'}`}
    >
      <span className={value ? 'text-ink' : 'text-muted'}>{value ? display : placeholder}</span>
      <CalendarIcon />
    </button>
  )
}

function Field({
  id,
  label,
  hideLabel,
  error,
  children,
}: {
  id: string
  label: string
  hideLabel?: boolean
  error?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-sm font-medium text-ink'}>
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// DatePicker
// ---------------------------------------------------------------------------

type DatePickerProps = {
  label: string
  /** 'YYYY-MM-DD', or '' for none. */
  value: string
  onChange: (value: string) => void
  error?: string
  /** Adds a Clear button; without it a date, once set, can only be changed. */
  optional?: boolean
}

export function DatePicker({ label, value, onChange, error, optional }: DatePickerProps) {
  const { t, language } = useTranslation()
  const locale = localeForLanguage(language)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const { open, setOpen, render } = usePopover(trigger)

  const today = todayISO()
  const [view, setView] = useState<View>('days')
  // The day keyboard focus sits on; the calendar shows its month.
  const [focus, setFocus] = useState(value || today)
  const grid = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)

  const openPicker = () => {
    setFocus(value || today)
    setView('days')
    moveFocus.current = true
    setOpen(!open)
  }

  useEffect(() => {
    if (!open || view !== 'days' || !moveFocus.current) return
    moveFocus.current = false
    grid.current?.querySelector<HTMLButtonElement>(`[data-date="${focus}"]`)?.focus()
  }, [open, view, focus])

  const pick = (iso: string) => {
    onChange(iso)
    setOpen(false)
    trigger.current?.focus()
  }

  const step = (iso: string) => {
    moveFocus.current = true
    setFocus(iso)
  }

  const onGridKey = (e: ReactKeyboardEvent) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focus, -1),
      ArrowRight: () => addDays(focus, 1),
      ArrowUp: () => addDays(focus, -7),
      ArrowDown: () => addDays(focus, 7),
      PageUp: () => addMonthsToDate(focus, e.shiftKey ? -12 : -1),
      PageDown: () => addMonthsToDate(focus, e.shiftKey ? 12 : 1),
      Home: () => addDays(focus, -((asDate(focus).getDay() - weekStart(locale) + 7) % 7)),
      End: () => addDays(focus, 6 - ((asDate(focus).getDay() - weekStart(locale) + 7) % 7)),
    }
    const move = moves[e.key]
    if (!move) return
    e.preventDefault()
    step(move())
  }

  const shown = monthOf(focus)
  const [year, monthNumber] = parts(shown)
  const monthTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(asDate(shown))
  const full = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  // Six rows always, so the panel doesn't change height month to month.
  const lead = (asDate(shown).getDay() - weekStart(locale) + 7) % 7
  const firstCell = addDays(shown, -lead)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(firstCell, i))
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(asDate(cells[i])),
  )
  const weekdayNames = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(asDate(cells[i])),
  )

  return (
    <Field id={id} label={label} error={error}>
      <Trigger
        id={id}
        triggerRef={trigger}
        open={open}
        value={value}
        display={value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(asDate(value)) : ''}
        placeholder={t('datePicker.pickDate')}
        error={error}
        onClick={openPicker}
      />
      {render(
        label,
        <>
          {view === 'days' && (
            <>
              <Header
                title={monthTitle}
                titleLabel={t('datePicker.chooseMonth')}
                onTitle={() => setView('months')}
                prev={{ label: t('app.previousMonth'), onClick: () => setFocus(addMonthsToDate(focus, -1)) }}
                next={{ label: t('app.nextMonth'), onClick: () => setFocus(addMonthsToDate(focus, 1)) }}
              />
              <div ref={grid} role="grid" aria-label={monthTitle} onKeyDown={onGridKey}>
                <div role="row" className="mb-1 grid grid-cols-7">
                  {weekdays.map((day, i) => (
                    <span
                      key={i}
                      role="columnheader"
                      aria-label={weekdayNames[i]}
                      className="py-1 text-center text-xs font-medium uppercase text-muted"
                    >
                      {day}
                    </span>
                  ))}
                </div>
                {Array.from({ length: 6 }, (_, row) => (
                  <div key={row} role="row" className="grid grid-cols-7 gap-y-0.5">
                    {cells.slice(row * 7, row * 7 + 7).map((iso) => {
                      const inMonth = monthOf(iso) === shown
                      const selected = iso === value
                      const isToday = iso === today
                      return (
                        <div key={iso} role="gridcell" aria-selected={selected} className="flex justify-center">
                          <button
                            type="button"
                            data-date={iso}
                            tabIndex={iso === focus ? 0 : -1}
                            aria-label={full.format(asDate(iso))}
                            aria-current={isToday ? 'date' : undefined}
                            onClick={() => pick(iso)}
                            className={`flex h-9 w-9 items-center justify-center rounded-full text-sm tabular-nums transition
                                        focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink ${
                                          selected
                                            ? 'bg-accent font-semibold text-on-accent shadow-card'
                                            : isToday
                                              ? 'font-semibold text-accent-ink ring-1 ring-inset ring-highlight hover:bg-surface-2'
                                              : inMonth
                                                ? 'text-ink hover:bg-surface-2'
                                                : 'text-line-strong hover:bg-surface-2 hover:text-muted'
                                        }`}
                          >
                            {parts(iso)[2]}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
          {view === 'months' && (
            <MonthsView
              year={year}
              locale={locale}
              selected={value ? monthOf(value) : ''}
              onYear={(y) => setFocus(`${y}-${pad(monthNumber)}-01`)}
              onTitle={() => setView('years')}
              onPick={(month) => {
                setFocus(`${month.slice(0, 8)}${pad(Math.min(parts(focus)[2], daysInMonth(month)))}`)
                moveFocus.current = true
                setView('days')
              }}
            />
          )}
          {view === 'years' && (
            <YearsView
              year={year}
              selectedYear={value ? parts(value)[0] : null}
              onPick={(y) => {
                setFocus(`${y}-${pad(monthNumber)}-01`)
                setView('months')
              }}
            />
          )}
          <Footer>
            <FooterButton onClick={() => pick(today)}>{t('datePicker.today')}</FooterButton>
            {optional && value && (
              <FooterButton
                onClick={() => {
                  onChange('')
                  setOpen(false)
                  trigger.current?.focus()
                }}
              >
                {t('datePicker.clear')}
              </FooterButton>
            )}
          </Footer>
        </>,
      )}
    </Field>
  )
}

// ---------------------------------------------------------------------------
// MonthPicker
// ---------------------------------------------------------------------------

type MonthPickerProps = {
  label: string
  /** A MonthKey ('YYYY-MM-01'), or '' for none. */
  value: MonthKey | ''
  onChange: (value: MonthKey | '') => void
  error?: string
  optional?: boolean
  hideLabel?: boolean
  /** Replaces the input-style trigger, e.g. with the header's month title. */
  renderTrigger?: (props: {
    ref: RefObject<HTMLButtonElement | null>
    id: string
    open: boolean
    toggle: () => void
  }) => ReactNode
}

export function MonthPicker({ label, value, onChange, error, optional, hideLabel, renderTrigger }: MonthPickerProps) {
  const { t, language } = useTranslation()
  const locale = localeForLanguage(language)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const { open, setOpen, render } = usePopover(trigger)
  const [view, setView] = useState<Exclude<View, 'days'>>('months')
  const [year, setYear] = useState(parts(value || currentMonthKey())[0])

  const toggle = () => {
    setYear(parts(value || currentMonthKey())[0])
    setView('months')
    setOpen(!open)
  }

  const pick = (month: MonthKey | '') => {
    onChange(month)
    setOpen(false)
    trigger.current?.focus()
  }

  const panel = render(
    label,
    <>
      {view === 'months' ? (
        <MonthsView
          year={year}
          locale={locale}
          selected={value}
          onYear={setYear}
          onTitle={() => setView('years')}
          onPick={pick}
        />
      ) : (
        <YearsView
          year={year}
          selectedYear={value ? parts(value)[0] : null}
          onPick={(y) => {
            setYear(y)
            setView('months')
          }}
        />
      )}
      <Footer>
        <FooterButton onClick={() => pick(currentMonthKey())}>{t('datePicker.thisMonth')}</FooterButton>
        {optional && value && <FooterButton onClick={() => pick('')}>{t('datePicker.clear')}</FooterButton>}
      </Footer>
    </>,
  )

  if (renderTrigger) {
    return (
      <>
        {renderTrigger({ ref: trigger, id, open, toggle })}
        {panel}
      </>
    )
  }

  return (
    <Field id={id} label={label} hideLabel={hideLabel} error={error}>
      <Trigger
        id={id}
        triggerRef={trigger}
        open={open}
        value={value}
        display={value ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(asDate(value)) : ''}
        placeholder={t('datePicker.pickMonth')}
        error={error}
        onClick={toggle}
      />
      {panel}
    </Field>
  )
}
