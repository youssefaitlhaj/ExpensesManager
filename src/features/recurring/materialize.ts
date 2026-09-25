import { supabase } from '@/lib/supabase'
import { addMonths, currentMonthKey, type MonthKey } from '@/lib/dates'

/**
 * Writes a month's recurring charges into `expenses`, so everything that
 * reads expenses sees them. Idempotent -- the database skips a charge that
 * exists or was dismissed -- so every reader of a month can call it first.
 */
export async function materializeRecurring(month: MonthKey): Promise<void> {
  const { error } = await supabase.rpc('ensure_recurring_materialized', { p_month: month })
  if (error) throw error
}

/** How far back a rule save fills in. Older months fill in when visited. */
const MAX_BACKFILL_MONTHS = 24

/**
 * Fills in every month from `from` through the current one. A rule dated in
 * the past would otherwise leave those months empty until each was opened --
 * and the month-by-month chart and the savings balance read all of them.
 */
export async function materializeThroughNow(from: MonthKey): Promise<void> {
  const now = currentMonthKey()
  const earliest = addMonths(now, -(MAX_BACKFILL_MONTHS - 1))
  const months: MonthKey[] = []
  for (let m = from < earliest ? earliest : from; m <= now; m = addMonths(m, 1)) months.push(m)
  await Promise.all(months.map(materializeRecurring))
}
