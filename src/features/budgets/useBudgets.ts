import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { Budget } from '@/lib/types'
import type { MonthKey } from '@/lib/dates'

export const budgetsKey = (month: MonthKey) => ['budgets', month] as const

export function useBudgets(month: MonthKey) {
  return useQuery({
    queryKey: budgetsKey(month),
    queryFn: async (): Promise<Budget[]> => {
      const { data, error } = await supabase.from('budgets').select('*').eq('month', month)
      if (error) throw error
      return data ?? []
    },
  })
}

function useInvalidateBudgets() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ['budgets'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    // Any mutation invalidating ['dashboard'] must also invalidate
    // ['savings-balance'] — the accrued savings figure is derived from the
    // same spend/budget data.
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

export function useSetBudget() {
  const client = useQueryClient()
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: async ({
      month,
      categoryId,
      amountCents,
    }: {
      month: MonthKey
      categoryId: string
      amountCents: number
    }) => {
      // A zero budget is the absence of a budget, not a cap of zero.
      if (amountCents === 0) {
        const { error } = await supabase
          .from('budgets')
          .delete()
          .eq('month', month)
          .eq('category_id', categoryId)
        if (error) throw error
        return
      }

      const { error } = await supabase.from('budgets').upsert(
        {
          household_id: await getHouseholdId(client),
          category_id: categoryId,
          month,
          amount_cents: amountCents,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'household_id,category_id,month' },
      )
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useCopyBudgets() {
  const client = useQueryClient()
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: async ({ from, to }: { from: MonthKey; to: MonthKey }): Promise<number> => {
      const { data: source, error: readError } = await supabase
        .from('budgets')
        .select('category_id, amount_cents')
        .eq('month', from)
      if (readError) throw readError
      if (!source || source.length === 0) return 0

      const hid = await getHouseholdId(client)
      const { error } = await supabase.from('budgets').upsert(
        source.map((row) => ({
          household_id: hid,
          category_id: row.category_id,
          month: to,
          amount_cents: row.amount_cents,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'household_id,category_id,month' },
      )
      if (error) throw error
      return source.length
    },
    onSuccess: invalidate,
  })
}
