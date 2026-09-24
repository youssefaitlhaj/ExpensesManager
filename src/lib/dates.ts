/**
 * A month is always the ISO date of its first day: '2026-07-01'.
 * Everything is computed in local time — these are calendar months, not instants,
 * so UTC conversion would shift them across boundaries.
 */
export type MonthKey = string

const pad = (n: number) => String(n).padStart(2, '0')

export function toMonthKey(d: Date): MonthKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}

export function currentMonthKey(now: Date = new Date()): MonthKey {
  return toMonthKey(now)
}

function parseMonth(month: MonthKey): { year: number; monthIndex: number } {
  const [year, monthNumber] = month.split('-').map(Number)
  return { year, monthIndex: monthNumber - 1 }
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const { year, monthIndex } = parseMonth(month)
  return toMonthKey(new Date(year, monthIndex + delta, 1))
}

export function daysInMonth(month: MonthKey): number {
  const { year, monthIndex } = parseMonth(month)
  // Day 0 of the next month is the last day of this one.
  return new Date(year, monthIndex + 1, 0).getDate()
}

export function monthLabel(month: MonthKey, locale = 'en-US'): string {
  const { year, monthIndex } = parseMonth(month)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(year, monthIndex, 1),
  )
}

/** The month an ISO date falls in: '2026-07-20' -> '2026-07-01'. */
export function monthOf(isoDate: string): MonthKey {
  return `${isoDate.slice(0, 7)}-01`
}

export function isSameMonth(month: MonthKey, d: Date): boolean {
  return toMonthKey(d) === month
}

export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** A compact axis label: 'Jul', or "Jul '26" when `withYear` is set. */
export function shortMonthLabel(month: MonthKey, locale = 'en-US', withYear = false): string {
  const { year, monthIndex } = parseMonth(month)
  const date = new Date(year, monthIndex, 1)
  const name = new Intl.DateTimeFormat(locale, { month: 'short' }).format(date)
  return withYear ? `${name} '${String(year).slice(2)}` : name
}
