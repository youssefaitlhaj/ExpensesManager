import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { addMonths, type MonthKey } from '@/lib/dates'
import type { ExpenseWithCategory } from '@/lib/types'

export const expensesKey = (month: MonthKey) => ['expenses', month] as const

export function useExpenses(month: MonthKey) {
  return useQuery({
    queryKey: expensesKey(month),
    queryFn: async (): Promise<ExpenseWithCategory[]> => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, category:categories(id, name, color)')
        .gte('occurred_on', month)
        .lt('occurred_on', addMonths(month, 1))
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ExpenseWithCategory[]
    },
  })
}

function useInvalidateExpenses() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ['expenses'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

export type ExpenseInput = {
  category_id: string
  amount_cents: number
  occurred_on: string
  label: string | null
  note: string | null
}

export function useCreateExpense() {
  const client = useQueryClient()
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async (input: ExpenseInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by/created_at — a database trigger force-sets both and
      // overwrites any client value.
      const { error } = await supabase.from('expenses').insert({
        ...input,
        household_id: householdId,
      })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateExpense() {
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async ({ id, ...changes }: ExpenseInput & { id: string }) => {
      const { error } = await supabase.from('expenses').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteExpense() {
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async (id: string) => {
      // Deleting a materialized recurring expense fires a DB trigger that
      // writes a row to recurring_dismissals so the expense does not
      // reappear next time recurring materialization runs for that month.
      // That happens automatically — nothing to do here.
      const { error } = await supabase.from('expenses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
