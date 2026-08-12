import { describe, it, expect } from 'vitest'
import { computeBurnRate } from './burnRate'

const base = {
  month: '2026-07-01',
  salaryCents: 1_000_000,
  savePercent: 60,
}

const july10 = new Date(2026, 6, 10)

describe('computeBurnRate — current month', () => {
  const result = computeBurnRate({ ...base, today: july10, spentCents: 100_000 })

  it('reports the phase as current', () => {
    expect(result.phase).toBe('current')
  })

  it('counts elapsed and remaining days inclusive of today', () => {
    expect(result.daysInMonth).toBe(31)
    expect(result.daysElapsed).toBe(10)
    expect(result.daysRemaining).toBe(21)
  })

  it('computes daily burn from days elapsed', () => {
    expect(result.dailyBurnCents).toBe(10_000)
  })

  it('projects the month total from the daily burn', () => {
    expect(result.projectedTotalCents).toBe(310_000)
  })

  it('spreads the fun bucket over the remaining days', () => {
    // remaining 900_000 → fun is 40% = 360_000, over 21 remaining days
    expect(result.funCents).toBe(360_000)
    expect(result.safePerDayCents).toBe(17_142)
  })

  it('is not over pace when the projection stays within the salary', () => {
    expect(result.isOverPace).toBe(false)
  })

  it('is over pace when the projection exceeds the salary', () => {
    const over = computeBurnRate({ ...base, today: july10, spentCents: 400_000 })
    expect(over.projectedTotalCents).toBe(1_240_000)
    expect(over.isOverPace).toBe(true)
  })

  it('clamps safe-per-day at zero once spending passes the salary', () => {
    const blown = computeBurnRate({ ...base, today: july10, spentCents: 1_100_000 })
    expect(blown.funCents).toBe(0)
    expect(blown.safePerDayCents).toBe(0)
    expect(blown.isOverPace).toBe(true)
  })

  it('handles the last day of the month without dividing by zero', () => {
    const lastDay = computeBurnRate({
      ...base,
      today: new Date(2026, 6, 31),
      spentCents: 310_000,
    })
    expect(lastDay.daysRemaining).toBe(0)
    expect(lastDay.safePerDayCents).toBe(0)
    expect(Number.isFinite(lastDay.dailyBurnCents)).toBe(true)
  })

  it('gives a safe-per-day of zero when everything goes to saving', () => {
    const allSave = computeBurnRate({
      ...base,
      savePercent: 100,
      today: july10,
      spentCents: 100_000,
    })
    expect(allSave.funCents).toBe(0)
    expect(allSave.safePerDayCents).toBe(0)
  })

  it('uses funCentsOverride for the split instead of recomputing from spentCents', () => {
    const result = computeBurnRate({
      ...base,
      today: july10,
      spentCents: 100_000,
      funCentsOverride: 210_000,
    })
    // Without the override this would be 360_000 (see the earlier test) —
    // the override wins, and safePerDayCents is spread from it.
    expect(result.funCents).toBe(210_000)
    expect(result.safePerDayCents).toBe(Math.floor(210_000 / 21))
  })
})

describe('computeBurnRate — past month', () => {
  const result = computeBurnRate({
    ...base,
    month: '2026-06-01',
    today: july10,
    spentCents: 600_000,
  })

  it('reports the phase as past', () => {
    expect(result.phase).toBe('past')
  })

  it('treats the whole month as elapsed', () => {
    expect(result.daysElapsed).toBe(30)
    expect(result.daysRemaining).toBe(0)
  })

  it('reports the actual total as the projection', () => {
    expect(result.projectedTotalCents).toBe(600_000)
  })

  it('offers no safe-per-day figure', () => {
    expect(result.safePerDayCents).toBe(0)
  })

  it('is not over pace when the month finished within the salary', () => {
    expect(result.isOverPace).toBe(false)
  })

  it('is over pace when the month finished in the red', () => {
    const blown = computeBurnRate({
      ...base,
      month: '2026-06-01',
      today: july10,
      spentCents: 1_100_000,
    })
    expect(blown.isOverPace).toBe(true)
  })
})

describe('computeBurnRate — future month', () => {
  const result = computeBurnRate({
    ...base,
    month: '2026-09-01',
    today: july10,
    spentCents: 0,
  })

  it('reports the phase as future', () => {
    expect(result.phase).toBe('future')
  })

  it('has no elapsed days', () => {
    expect(result.daysElapsed).toBe(0)
    expect(result.daysRemaining).toBe(30)
  })

  it('has no burn and no projection', () => {
    expect(result.dailyBurnCents).toBe(0)
    expect(result.projectedTotalCents).toBe(0)
    expect(result.isOverPace).toBe(false)
  })

  it('spreads the whole fun bucket across every day', () => {
    expect(result.funCents).toBe(400_000)
    expect(result.safePerDayCents).toBe(Math.floor(400_000 / 30))
  })
})

describe('computeBurnRate — no salary set', () => {
  it('reports a zero fun bucket rather than a negative figure', () => {
    const result = computeBurnRate({
      month: '2026-07-01',
      today: july10,
      salaryCents: 0,
      savePercent: 60,
      spentCents: 50_000,
    })
    expect(result.funCents).toBe(0)
    expect(result.safePerDayCents).toBe(0)
    expect(result.isOverPace).toBe(true)
  })
})
