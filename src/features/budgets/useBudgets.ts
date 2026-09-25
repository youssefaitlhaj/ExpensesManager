import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { Budget, DashboardPayload } from '@/lib/types'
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

function invalidateBudgets(client: QueryClient) {
  client.invalidateQueries({ queryKey: ['budgets'] })
  client.invalidateQueries({ queryKey: ['dashboard'] })
  // Any mutation invalidating ['dashboard'] must also invalidate
  // ['savings-balance'] — the accrued savings figure is derived from the
  // same spend/budget data.
  client.invalidateQueries({ queryKey: ['savings-balance'] })
}

/**
 * A budget is a plain stored figure, not a total the database derives, so it
 * can be shown the moment it is typed: in the month's list and in the
 * dashboard's budget bars. Spending, remaining and savings are left to the
 * refetch once the write lands.
 */
function patchBudget(client: QueryClient, month: MonthKey, categoryId: string, amountCents: number) {
  client.setQueryData<Budget[]>(budgetsKey(month), (rows) => {
    if (!rows) return rows
    const others = rows.filter((row) => row.category_id !== categoryId)
    if (amountCents === 0) return others
    const existing = rows.find((row) => row.category_id === categoryId)
    return [
      ...others,
      existing
        ? { ...existing, amount_cents: amountCents }
        : { id: `pending:${categoryId}`, household_id: '', category_id: categoryId, month, amount_cents: amountCents },
    ]
  })
  client.setQueryData<DashboardPayload>(['dashboard', month], (data) =>
    data && {
      ...data,
      categories: data.categories.map((c) =>
        c.category_id === categoryId ? { ...c, budget_cents: amountCents === 0 ? null : amountCents } : c,
      ),
    },
  )
}

const setBudget = defineMutation<{ month: MonthKey; categoryId: string; amountCents: number }>({
  key: ['budgets', 'set'],
  run: async ({ month, categoryId, amountCents }, client) => {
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
  optimistic: (client, { month, categoryId, amountCents }) =>
    patchBudget(client, month, categoryId, amountCents),
  invalidate: invalidateBudgets,
  conflict: {
    section: 'budgets',
    server: async ({ month, categoryId }) => {
      const { data } = await supabase
        .from('budgets')
        .select('amount_cents')
        .eq('month', month)
        .eq('category_id', categoryId)
        .maybeSingle()
      return data
    },
    local: ({ amountCents }) => ({ amount_cents: amountCents }),
    caption: ({ categoryId }, _server, client) => {
      const categories = client.getQueryData<{ id: string; name: string }[]>(['categories'])
      return categories?.find((category) => category.id === categoryId)?.name ?? ''
    },
    money: ['amount_cents'],
  },
})

const copyBudgets = defineMutation<{ from: MonthKey; to: MonthKey }, number>({
  key: ['budgets', 'copy'],
  run: async ({ from, to }, client): Promise<number> => {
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
  invalidate: invalidateBudgets,
})

export const useSetBudget = () => useOfflineMutation(setBudget)
export const useCopyBudgets = () => useOfflineMutation(copyBudgets)
