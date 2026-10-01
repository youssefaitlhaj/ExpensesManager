import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { addMonths, monthOf, type MonthKey } from '@/lib/dates'
import { sumCents } from '@/lib/money'
import type { Expense } from '@/lib/types'
import { materializeRecurring } from '@/features/recurring/materialize'

/** Just the columns the month-comparison chart, its filters and the
 *  dashboard's insights read. */
export type HistoryExpense = Pick<
  Expense,
  'id' | 'category_id' | 'amount_cents' | 'occurred_on' | 'label' | 'recurring_rule_id'
>

// Under the 'expenses' prefix on purpose: every expense mutation already
// invalidates ['expenses'], and a delete's optimistic patch filters every
// cached query under it by id, so this list stays in step for free.
export const expenseHistoryKey = (month: MonthKey) => ['expenses', 'history', month] as const

/** Every expense from the first one ever logged through the end of `month`. */
export function useExpenseHistory(month: MonthKey) {
  return useQuery({
    queryKey: expenseHistoryKey(month),
    queryFn: async (): Promise<HistoryExpense[]> => {
      await materializeRecurring(month)
      const { data, error } = await supabase
        .from('expenses')
        .select('id, category_id, amount_cents, occurred_on, label, recurring_rule_id')
        .lt('occurred_on', addMonths(month, 1))
        .order('occurred_on', { ascending: true })
      if (error) throw error
      return (data ?? []) as HistoryExpense[]
    },
  })
}

export type MonthTotal = { month: MonthKey; cents: number }

/**
 * One bar per month, from the earliest month with an expense through `month`.
 * Months with nothing spent still get a zero bar -- a gap in the axis would
 * hide exactly the month worth noticing. Expenses after `month` are ignored.
 */
export function monthlyTotals(expenses: Pick<Expense, 'amount_cents' | 'occurred_on'>[], month: MonthKey): MonthTotal[] {
  const byMonth = new Map<MonthKey, number[]>()
  let first = month
  for (const expense of expenses) {
    const key = monthOf(expense.occurred_on)
    if (key > month) continue
    if (key < first) first = key
    const list = byMonth.get(key)
    if (list) list.push(expense.amount_cents)
    else byMonth.set(key, [expense.amount_cents])
  }

  const totals: MonthTotal[] = []
  for (let key = first; key <= month; key = addMonths(key, 1)) {
    totals.push({ month: key, cents: sumCents(byMonth.get(key) ?? []) })
  }
  return totals
}
