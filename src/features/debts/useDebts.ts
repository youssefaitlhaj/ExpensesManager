import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { DebtWithRepayments } from '@/lib/types'

export const debtsKey = ['debts'] as const

/**
 * Money lent and borrowed, each with its repayments. Nothing here touches
 * ['dashboard'], ['expenses'], ['budgets'] or ['savings-balance']: these
 * entries are kept out of every figure and chart on purpose.
 */
export function useDebts() {
  return useQuery({
    queryKey: debtsKey,
    queryFn: async (): Promise<DebtWithRepayments[]> => {
      const { data, error } = await supabase
        .from('debts')
        .select('*, debt_repayments(*)')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as DebtWithRepayments[]
    },
  })
}

export function useDebt(id: string | undefined) {
  const { data, ...rest } = useDebts()
  return { ...rest, data: data?.find((d) => d.id === id) }
}

export function repaidCents(debt: DebtWithRepayments) {
  return debt.debt_repayments.reduce((sum, r) => sum + r.amount_cents, 0)
}

export function remainingCents(debt: DebtWithRepayments) {
  return debt.amount_cents - repaidCents(debt)
}

export type DebtInput = {
  direction: 'lent' | 'borrowed'
  person: string
  amount_cents: number
  currency: string
  occurred_on: string
  note: string | null
}

function invalidate(client: QueryClient) {
  client.invalidateQueries({ queryKey: debtsKey })
}

function patch(client: QueryClient, change: (list: DebtWithRepayments[]) => DebtWithRepayments[]) {
  client.setQueryData<DebtWithRepayments[]>(debtsKey, (list) => (list ? change(list) : list))
}

// Ids are made here, not by the database, so a debt added offline can be
// opened, repaid and edited before it has reached the server.
const createDebt = defineMutation<DebtInput & { id: string }>({
  key: ['debts', 'create'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)
    const { error } = await supabase.from('debts').insert({ ...input, household_id: householdId })
    if (error) throw error
  },
  optimistic: (client, input) =>
    patch(client, (list) => [
      { ...input, household_id: '', created_at: new Date().toISOString(), debt_repayments: [] },
      ...list,
    ]),
  invalidate,
})

const updateDebt = defineMutation<DebtInput & { id: string }>({
  key: ['debts', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('debts').update(changes).eq('id', id)
    if (error) throw error
  },
  optimistic: (client, input) => patch(client, (list) => list.map((d) => (d.id === input.id ? { ...d, ...input } : d))),
  invalidate,
})

const deleteDebt = defineMutation<string>({
  key: ['debts', 'delete'],
  run: async (id) => {
    const { error } = await supabase.from('debts').delete().eq('id', id)
    if (error) throw error
  },
  optimistic: (client, id) => patch(client, (list) => list.filter((d) => d.id !== id)),
  invalidate,
})

export type RepaymentInput = { id: string; debt_id: string; amount_cents: number; occurred_on: string }

const addRepayment = defineMutation<RepaymentInput>({
  key: ['debts', 'repay'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)
    const { error } = await supabase.from('debt_repayments').insert({ ...input, household_id: householdId })
    if (error) throw error
  },
  optimistic: (client, input) =>
    patch(client, (list) =>
      list.map((d) =>
        d.id === input.debt_id
          ? {
              ...d,
              debt_repayments: [
                ...d.debt_repayments,
                { ...input, household_id: '', created_at: new Date().toISOString() },
              ],
            }
          : d,
      ),
    ),
  invalidate,
})

export const useCreateDebt = () => useOfflineMutation(createDebt)
export const useUpdateDebt = () => useOfflineMutation(updateDebt)
export const useDeleteDebt = () => useOfflineMutation(deleteDebt)
export const useAddRepayment = () => useOfflineMutation(addRepayment)
