export const DEFAULT_SAVE_PERCENT = 60

export type Split = {
  remainingCents: number
  saveCents: number
  funCents: number
}

/**
 * Splits what is left of the salary into a save bucket and a fun bucket.
 *
 * Both are live recommendations over the remainder, not fixed budgets: spending
 * lowers `remaining`, so both buckets shrink with it. Once spending passes the
 * salary there is nothing to allocate and both are zero — `remainingCents` still
 * reports the true (negative) figure so the UI can show the overspend.
 *
 * Fun takes the rounding leftover so the two buckets always sum to the remainder.
 */
export function splitRemaining(
  salaryCents: number,
  spentCents: number,
  savePercent: number,
): Split {
  const remainingCents = salaryCents - spentCents
  if (remainingCents <= 0) return { remainingCents, saveCents: 0, funCents: 0 }

  const pct = Math.min(100, Math.max(0, savePercent))
  const saveCents = Math.round((remainingCents * pct) / 100)

  return { remainingCents, saveCents, funCents: remainingCents - saveCents }
}
