import { addMonths, daysInMonth, monthOf, type MonthKey } from '@/lib/dates'
import type { TFunction } from '@/lib/i18n'
import type { RecurringRule } from '@/lib/types'

type Schedule = Pick<RecurringRule, 'repeat_unit' | 'repeat_every' | 'start_date' | 'end_month'>

const MS_PER_DAY = 86_400_000

// Calendar dates, compared as UTC midnights so a DST shift can't make a
// "day" 23 or 25 hours long.
function toUtc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Day `day` of `month`, or its last day when the month is shorter. */
function clampedDay(month: MonthKey, day: number): string {
  return `${month.slice(0, 8)}${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`
}

function monthsBetween(from: MonthKey, to: MonthKey): number {
  const [fy, fm] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  return (ty - fy) * 12 + (tm - fm)
}

/**
 * The first charge on or after `onOrAfter`, or null once the rule has ended.
 * Mirrors the database's recurring_occurrences: months and years land on the
 * start date's day (clamped), days and weeks step from the start date.
 */
export function nextOccurrence(rule: Schedule, onOrAfter: string): string | null {
  let next: string

  if (onOrAfter <= rule.start_date) {
    next = rule.start_date
  } else if (rule.repeat_unit === 'day' || rule.repeat_unit === 'week') {
    const step = rule.repeat_every * (rule.repeat_unit === 'week' ? 7 : 1)
    const days = (toUtc(onOrAfter) - toUtc(rule.start_date)) / MS_PER_DAY
    next = fromUtc(toUtc(rule.start_date) + Math.ceil(days / step) * step * MS_PER_DAY)
  } else {
    const step = rule.repeat_every * (rule.repeat_unit === 'year' ? 12 : 1)
    const startMonth = monthOf(rule.start_date)
    const day = Number(rule.start_date.slice(8, 10))
    let periods = Math.ceil(monthsBetween(startMonth, monthOf(onOrAfter)) / step)
    next = clampedDay(addMonths(startMonth, periods * step), day)
    if (next < onOrAfter) {
      periods += 1
      next = clampedDay(addMonths(startMonth, periods * step), day)
    }
  }

  if (rule.end_month && monthOf(next) > rule.end_month) return null
  return next
}

/** Average days in a month over the Gregorian 400-year cycle. */
const DAYS_PER_MONTH = 365.2425 / 12

/**
 * What a rule costs per month on average: a quarterly 300 is 100 a month,
 * a weekly 10 is about 43.48. Monthly rules come out at exactly their amount.
 */
export function monthlyEquivalentCents(
  rule: Pick<RecurringRule, 'repeat_unit' | 'repeat_every' | 'amount_cents'>,
): number {
  const perMonth = {
    day: DAYS_PER_MONTH / rule.repeat_every,
    week: DAYS_PER_MONTH / 7 / rule.repeat_every,
    month: 1 / rule.repeat_every,
    year: 1 / 12 / rule.repeat_every,
  }[rule.repeat_unit]
  return Math.round(rule.amount_cents * perMonth)
}

/** "Monthly", "Every 3 months", "Every 10 days", "Weekly"... */
export function describeRepeat(rule: Pick<RecurringRule, 'repeat_unit' | 'repeat_every'>, t: TFunction): string {
  if (rule.repeat_every === 1) return t(`recurring.every1.${rule.repeat_unit}`)
  return t(`recurring.everyN.${rule.repeat_unit}`, { count: rule.repeat_every })
}

/**
 * The rule list's one-line schedule: "Every 3 months · next Jan 5". The next
 * date is left out for a paused or ended rule, which has none.
 */
export function scheduleSummary(rule: RecurringRule, t: TFunction, dateLocale: string, today: string): string {
  const repeat = describeRepeat(rule, t)
  const next = rule.is_active ? nextOccurrence(rule, today) : null
  if (!next) return repeat

  const [y, m, d] = next.split('-').map(Number)
  const date = new Intl.DateTimeFormat(dateLocale, {
    day: 'numeric',
    month: 'short',
    // The year only once it isn't this one.
    ...(next.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  }).format(new Date(y, m - 1, d))
  return `${repeat} · ${t('recurring.next', { date })}`
}
