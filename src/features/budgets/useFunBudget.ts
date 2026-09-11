import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { MonthKey } from '@/lib/dates'

export const funBudgetKey = (month: MonthKey) => ['fun-budget', month] as const

/**
 * The household's manual override for this month's Fun allowance, or null
 * if they haven't set one (in which case the dashboard falls back to the
 * auto-computed recommendation, fun_cents).
 */
export function useFunBudget(month: MonthKey) {
  return useQuery({
    queryKey: funBudgetKey(month),
    queryFn: async (): Promise<number | null> => {
      const { data, error } = await supabase
        .from('fun_budgets')
        .select('amount_cents')
        .eq('month', month)
        .maybeSingle()
      if (error) throw error
      return data?.amount_cents ?? null
    },
  })
}

const setFunBudget = defineMutation<{ month: MonthKey; amountCents: number }>({
  key: ['fun-budget', 'set'],
  run: async ({ month, amountCents }, client) => {
    // A zero fun budget is the absence of an override, not a cap of zero.
    if (amountCents === 0) {
      const { error } = await supabase.from('fun_budgets').delete().eq('month', month)
      if (error) throw error
      return
    }

    const { error } = await supabase.from('fun_budgets').upsert(
      {
        household_id: await getHouseholdId(client),
        month,
        amount_cents: amountCents,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'household_id,month' },
    )
    if (error) throw error
  },
  invalidate: (client, { month }) => {
    client.invalidateQueries({ queryKey: funBudgetKey(month) })
    client.invalidateQueries({ queryKey: ['dashboard'] })
  },
})

export const useSetFunBudget = () => useOfflineMutation(setFunBudget)
