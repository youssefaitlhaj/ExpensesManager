import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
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

export function useSetSalary() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ month, amountCents }: { month: MonthKey; amountCents: number }) => {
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
    },
    onSuccess: (_data, { month }) => {
      client.invalidateQueries({ queryKey: salaryKey(month) })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['savings-balance'] })
    },
  })
}
