import { describe, it, expect } from 'vitest'
import { splitRemaining } from './savings'

/**
 * Pins `splitRemaining` against hand-computed literal expectations.
 *
 * This file and `supabase/tests/split_parity_test.sql` are two halves of one
 * contract: both assert against the SAME literal (remaining, pct) -> (save, fun)
 * table below, computed by hand rather than derived from either implementation.
 * If you change the split formula in one language, update the literals here
 * AND re-derive/update the matching pgTAP assertions in that SQL file — a
 * change to only one side must fail the other's tests.
 *
 * Each expected pair was computed as:
 *   save = round(remaining * pct / 100), fun = remaining - save
 * using "round half away from zero" (what both Postgres round() and
 * JavaScript Math.round() do for positive inputs, which is all that's tested
 * here since the split only ever runs on a positive remainder).
 */
const cases: Array<{ remaining: number; pct: number; save: number; fun: number }> = [
  { remaining: 400_000, pct: 60, save: 240_000, fun: 160_000 },
  { remaining: 300_000, pct: 60, save: 180_000, fun: 120_000 },
  { remaining: 100_001, pct: 33, save: 33_000, fun: 67_001 },
  { remaining: 1, pct: 60, save: 1, fun: 0 },
  { remaining: 1, pct: 50, save: 1, fun: 0 },
  { remaining: 99_999, pct: 1, save: 1_000, fun: 98_999 },
  { remaining: 99_999, pct: 99, save: 98_999, fun: 1_000 },
  { remaining: 7, pct: 50, save: 4, fun: 3 },
  { remaining: 3, pct: 50, save: 2, fun: 1 },
  { remaining: 500_000, pct: 0, save: 0, fun: 500_000 },
  { remaining: 500_000, pct: 100, save: 500_000, fun: 0 },
]

describe('SQL and TypeScript split parity', () => {
  it.each(cases)(
    'splitRemaining($remaining, $pct) is ($save, $fun)',
    ({ remaining, pct, save, fun }) => {
      const ts = splitRemaining(remaining, 0, pct)
      expect(ts.saveCents).toBe(save)
      expect(ts.funCents).toBe(fun)
    },
  )

  it.each(cases)('buckets sum to the remainder for $remaining at $pct percent', ({ remaining, pct }) => {
    const ts = splitRemaining(remaining, 0, pct)
    expect(ts.saveCents + ts.funCents).toBe(remaining)
  })
})
