import { describe, it, expect } from 'vitest'
import { describeRepeat, monthlyEquivalentCents, nextOccurrence } from './schedule'
import type { RepeatUnit } from '@/lib/types'
import { en } from '@/lib/i18n/en'

const rule = (repeat_unit: RepeatUnit, repeat_every: number, start_date: string, end_month: string | null = null) => ({
  repeat_unit,
  repeat_every,
  start_date,
  end_month,
})

describe('nextOccurrence', () => {
  it('is the start date until it has passed', () => {
    expect(nextOccurrence(rule('month', 1, '2026-10-05'), '2026-09-25')).toBe('2026-10-05')
    expect(nextOccurrence(rule('day', 10, '2026-09-25'), '2026-09-25')).toBe('2026-09-25')
  })

  it('steps months from the start month, clamping short months', () => {
    expect(nextOccurrence(rule('month', 3, '2026-01-31'), '2026-02-01')).toBe('2026-04-30')
    expect(nextOccurrence(rule('month', 3, '2026-01-31'), '2026-04-30')).toBe('2026-04-30')
    expect(nextOccurrence(rule('month', 1, '2026-01-10'), '2026-09-25')).toBe('2026-10-10')
    expect(nextOccurrence(rule('month', 1, '2026-01-31'), '2026-02-15')).toBe('2026-02-28')
  })

  it('steps years, landing 29 Feb on the 28th when there is none', () => {
    expect(nextOccurrence(rule('year', 1, '2024-02-29'), '2026-01-01')).toBe('2026-02-28')
    expect(nextOccurrence(rule('year', 2, '2025-03-01'), '2025-03-02')).toBe('2027-03-01')
  })

  it('steps days and weeks from the start date', () => {
    expect(nextOccurrence(rule('day', 10, '2026-01-25'), '2026-02-05')).toBe('2026-02-14')
    expect(nextOccurrence(rule('week', 2, '2026-03-02'), '2026-03-17')).toBe('2026-03-30')
  })

  it('counts days across a DST change without drifting', () => {
    expect(nextOccurrence(rule('day', 1, '2026-03-25'), '2026-03-30')).toBe('2026-03-30')
  })

  it('has none once the rule has ended', () => {
    expect(nextOccurrence(rule('month', 1, '2026-01-10', '2026-09-01'), '2026-09-25')).toBeNull()
  })
})

describe('monthlyEquivalentCents', () => {
  it('spreads a charge over the months it covers', () => {
    expect(monthlyEquivalentCents({ repeat_unit: 'month', repeat_every: 1, amount_cents: 80000 })).toBe(80000)
    expect(monthlyEquivalentCents({ repeat_unit: 'month', repeat_every: 3, amount_cents: 30000 })).toBe(10000)
    expect(monthlyEquivalentCents({ repeat_unit: 'year', repeat_every: 1, amount_cents: 120000 })).toBe(10000)
    expect(monthlyEquivalentCents({ repeat_unit: 'week', repeat_every: 1, amount_cents: 1000 })).toBe(4348)
  })
})

describe('describeRepeat', () => {
  const t = (key: string, params?: Record<string, string | number>) => {
    const dict = en as Record<string, string>
    const k = params?.count !== undefined ? `${key}_${params.count === 1 ? 'one' : 'other'}` : key
    return (dict[k] ?? dict[key]).replace('{{count}}', String(params?.count))
  }

  it('names a single period and counts several', () => {
    expect(describeRepeat({ repeat_unit: 'month', repeat_every: 1 }, t)).toBe('Monthly')
    expect(describeRepeat({ repeat_unit: 'month', repeat_every: 3 }, t)).toBe('Every 3 months')
    expect(describeRepeat({ repeat_unit: 'day', repeat_every: 10 }, t)).toBe('Every 10 days')
  })
})
