import { describe, it, expect } from 'vitest'
import {
  toMonthKey,
  currentMonthKey,
  addMonths,
  daysInMonth,
  monthLabel,
  isSameMonth,
  todayISO,
} from './dates'

describe('toMonthKey', () => {
  it('returns the first day of the month', () => {
    expect(toMonthKey(new Date(2026, 6, 26))).toBe('2026-07-01')
  })

  it('zero-pads single-digit months', () => {
    expect(toMonthKey(new Date(2026, 0, 5))).toBe('2026-01-01')
  })
})

describe('currentMonthKey', () => {
  it('uses the supplied date', () => {
    expect(currentMonthKey(new Date(2026, 11, 31))).toBe('2026-12-01')
  })
})

describe('addMonths', () => {
  it('moves forward within a year', () => {
    expect(addMonths('2026-07-01', 1)).toBe('2026-08-01')
  })

  it('rolls over the year boundary going forward', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
  })

  it('rolls over the year boundary going backward', () => {
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01')
  })

  it('handles multi-month jumps', () => {
    expect(addMonths('2026-07-01', -7)).toBe('2025-12-01')
  })
})

describe('daysInMonth', () => {
  it('counts a 31-day month', () => {
    expect(daysInMonth('2026-07-01')).toBe(31)
  })

  it('counts a 30-day month', () => {
    expect(daysInMonth('2026-06-01')).toBe(30)
  })

  it('counts a non-leap February', () => {
    expect(daysInMonth('2026-02-01')).toBe(28)
  })

  it('counts a leap February', () => {
    expect(daysInMonth('2028-02-01')).toBe(29)
  })
})

describe('monthLabel', () => {
  it('renders a human-readable label', () => {
    expect(monthLabel('2026-07-01', 'en-US')).toBe('July 2026')
  })
})

describe('isSameMonth', () => {
  it('is true within the month', () => {
    expect(isSameMonth('2026-07-01', new Date(2026, 6, 26))).toBe(true)
  })

  it('is false in another month', () => {
    expect(isSameMonth('2026-07-01', new Date(2026, 7, 1))).toBe(false)
  })
})

describe('todayISO', () => {
  it('formats a local date without timezone drift', () => {
    expect(todayISO(new Date(2026, 6, 5))).toBe('2026-07-05')
  })
})
