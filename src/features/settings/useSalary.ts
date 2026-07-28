import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { MonthKey } from '@/lib/dates'

export const salaryKey = (month: MonthKey) => ['salary', month] as const

export function useSalary(month: MonthKey) {
  return useQuery({
    queryKey: salaryKey(month),
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from('monthly_salaries')
        .select('amount_cents')
        .eq('month', month)
        .maybeSingle()
      if (error) throw error
      return data?.amount_cents ?? 0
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
