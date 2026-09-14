import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { MonthKey } from '@/lib/dates'

export const salaryKey = (month: MonthKey) => ['salary', month] as const

export type EffectiveSalary = {
  amountCents: number
  isInherited: boolean
  sourceMonth: MonthKey | null
}

/**
 * The salary this month resolves to: its own explicit entry if one exists,
 * otherwise (when carry-forward is on) the most recent earlier month's
 * entry, otherwise zero. See effective_salary_for_month in
 * supabase/migrations/0007_salary_recurring.sql for the exact rule.
 */
export function useSalary(month: MonthKey) {
  return useQuery({
    queryKey: salaryKey(month),
    queryFn: async (): Promise<EffectiveSalary> => {
      const { data, error } = await supabase.rpc('effective_salary_for_month', { p_month: month })
      if (error) throw error
      return {
        amountCents: data.amount_cents,
        isInherited: data.is_inherited,
        sourceMonth: data.source_month,
      }
    },
  })
}

/**
 * Writes a month's salary, and — when carry-forward is on — makes it the
 * amount every later month resolves to as well.
 *
 * A raise entered for one month is a change to the salary going forward, not a
 * one-month exception: leaving explicit rows on later months would silently
 * keep them on the old amount. Dropping those rows lets
 * effective_salary_for_month inherit the new figure for every upcoming month,
 * while past months keep exactly what was recorded.
 *
 * With carry-forward off, later months are each entered by hand and stand on
 * their own, so nothing beyond `month` is touched.
 */
const setSalary = defineMutation<{ month: MonthKey; amountCents: number }>({
  key: ['salary', 'set'],
  run: async ({ month, amountCents }, client) => {
    const householdId = await getHouseholdId(client)

    const { error } = await supabase.from('monthly_salaries').upsert(
      {
        household_id: householdId,
        month,
        amount_cents: amountCents,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'household_id,month' },
    )
    if (error) throw error

    const { data: settings, error: settingsErr } = await supabase
      .from('household_settings')
      .select('salary_recurring')
      .eq('household_id', householdId)
      .single()
    if (settingsErr) throw settingsErr
    if (!settings.salary_recurring) return

    const { error: clearErr } = await supabase
      .from('monthly_salaries')
      .delete()
      .eq('household_id', householdId)
      .gt('month', month)
    if (clearErr) throw clearErr
  },
  // Later months can inherit the new amount, so every cached salary month is
  // stale, not just the edited one.
  invalidate: (client) => {
    client.invalidateQueries({ queryKey: ['salary'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  },
  conflict: {
    section: 'salary',
    server: async ({ month }) => {
      const { data } = await supabase
        .from('monthly_salaries')
        .select('amount_cents')
        .eq('month', month)
        .maybeSingle()
      return data
    },
    local: ({ amountCents }) => ({ amount_cents: amountCents }),
    caption: ({ month }) => month,
    money: ['amount_cents'],
  },
})

export const useSetSalary = () => useOfflineMutation(setSalary)
