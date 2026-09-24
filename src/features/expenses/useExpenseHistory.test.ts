import { describe, it, expect } from 'vitest'
import { monthlyTotals } from './useExpenseHistory'

const spend = (occurred_on: string, amount_cents: number) => ({ occurred_on, amount_cents })

describe('monthlyTotals', () => {
  it('sums each month from the first expense through the given month', () => {
    expect(
      monthlyTotals(
        [spend('2026-05-03', 1000), spend('2026-05-20', 500), spend('2026-07-02', 250)],
        '2026-07-01',
      ),
    ).toEqual([
      { month: '2026-05-01', cents: 1500 },
      { month: '2026-06-01', cents: 0 },
      { month: '2026-07-01', cents: 250 },
    ])
  })

  it('ignores expenses after the given month and crosses year boundaries', () => {
    expect(
      monthlyTotals([spend('2025-12-31', 100), spend('2026-02-01', 999)], '2026-01-01'),
    ).toEqual([
      { month: '2025-12-01', cents: 100 },
      { month: '2026-01-01', cents: 0 },
    ])
  })

  it('still has a bar for the given month when nothing was spent', () => {
    expect(monthlyTotals([], '2026-07-01')).toEqual([{ month: '2026-07-01', cents: 0 }])
  })
})
