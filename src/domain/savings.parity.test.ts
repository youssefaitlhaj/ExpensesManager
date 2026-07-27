import { describe, it, expect } from 'vitest'
import { splitRemaining } from './savings'

/**
 * Mirrors the SQL in supabase/migrations/0004_rpc.sql:
 *   save = round(remaining * pct / 100.0), fun = remaining - save
 * Postgres round() and Math.round() both round half away from zero on positive
 * values, and the split only runs on a positive remainder — so these agree.
 */
function sqlSplit(remaining: number, pct: number) {
  if (remaining <= 0) return { save: 0, fun: 0 }
  const save = Math.round((remaining * pct) / 100)
  return { save, fun: remaining - save }
}

describe('SQL and TypeScript split parity', () => {
  const cases: Array<[number, number]> = [
    [400_000, 60], [300_000, 60], [100_001, 33], [1, 60], [1, 50],
    [99_999, 1], [99_999, 99], [7, 50], [3, 50], [500_000, 0], [500_000, 100],
  ]

  it.each(cases)('agrees for remaining=%i pct=%i', (remaining, pct) => {
    const ts = splitRemaining(remaining, 0, pct)
    const sql = sqlSplit(remaining, pct)
    expect(ts.saveCents).toBe(sql.save)
    expect(ts.funCents).toBe(sql.fun)
  })

  it.each(cases)('buckets sum to the remainder for %i at %i percent', (remaining) => {
    const ts = splitRemaining(remaining, 0, 60)
    expect(ts.saveCents + ts.funCents).toBe(remaining)
  })
})
