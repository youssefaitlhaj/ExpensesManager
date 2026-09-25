import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import { addMonths, monthOf, type MonthKey } from '@/lib/dates'
import type { ExpenseWithCategory } from '@/lib/types'
import { materializeRecurring } from '@/features/recurring/materialize'

export const expensesKey = (month: MonthKey) => ['expenses', month] as const

export function useExpenses(month: MonthKey) {
  return useQuery({
    queryKey: expensesKey(month),
    queryFn: async (): Promise<ExpenseWithCategory[]> => {
      // Like the dashboard: a month opened here first is still complete.
      await materializeRecurring(month)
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

function invalidateExpenses(client: QueryClient) {
  client.invalidateQueries({ queryKey: ['expenses'] })
  client.invalidateQueries({ queryKey: ['dashboard'] })
  client.invalidateQueries({ queryKey: ['savings-balance'] })
}

export type ExpenseInput = {
  category_id: string
  amount_cents: number
  occurred_on: string
  label: string | null
  note: string | null
}

/** Marks a row the device made up while offline, so it can be told apart from
 *  one the database issued. */
const PENDING_ID_PREFIX = 'pending:'

export function isPendingExpense(expense: { id: string }) {
  return expense.id.startsWith(PENDING_ID_PREFIX)
}

/**
 * Patches the month's cached list so an expense added, edited or removed
 * offline shows up at once. The dashboard's totals are computed by a database
 * function and deliberately left alone -- they catch up when the write syncs,
 * and a half-recomputed total would be worse than an unchanged one.
 */
function patchMonth(
  client: QueryClient,
  month: MonthKey,
  patch: (rows: ExpenseWithCategory[]) => ExpenseWithCategory[],
) {
  client.setQueryData<ExpenseWithCategory[]>(expensesKey(month), (rows) =>
    rows ? patch(rows) : rows,
  )
}

function dropFromEveryMonth(client: QueryClient, id: string) {
  for (const query of client.getQueryCache().findAll({ queryKey: ['expenses'] })) {
    client.setQueryData<ExpenseWithCategory[]>(query.queryKey, (rows) =>
      rows?.filter((row) => row.id !== id),
    )
  }
}

const createExpense = defineMutation<ExpenseInput>({
  key: ['expenses', 'create'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)

    // No created_by/created_at — a database trigger force-sets both and
    // overwrites any client value.
    const { error } = await supabase.from('expenses').insert({
      ...input,
      household_id: householdId,
    })
    if (error) throw error
  },
  optimistic: (client, input) => {
    const category = client
      .getQueryData<{ id: string; name: string; color: string }[]>(['categories'])
      ?.find((c) => c.id === input.category_id)

    patchMonth(client, monthOf(input.occurred_on), (rows) => [
      {
        ...input,
        id: `${PENDING_ID_PREFIX}${crypto.randomUUID()}`,
        household_id: '',
        recurring_rule_id: null,
        created_at: new Date().toISOString(),
        category: category ?? null,
      },
      ...rows,
    ])
  },
  invalidate: invalidateExpenses,
})

const updateExpense = defineMutation<ExpenseInput & { id: string }>({
  key: ['expenses', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('expenses').update(changes).eq('id', id)
    if (error) throw error
  },
  optimistic: (client, input) => {
    // Drop it from wherever it currently sits first: editing the date moves a
    // row between months, so patching in place would leave two of it.
    dropFromEveryMonth(client, input.id)

    const category = client
      .getQueryData<{ id: string; name: string; color: string }[]>(['categories'])
      ?.find((c) => c.id === input.category_id)

    patchMonth(client, monthOf(input.occurred_on), (rows) => [
      {
        ...input,
        household_id: '',
        recurring_rule_id: null,
        created_at: new Date().toISOString(),
        category: category ?? null,
      },
      ...rows,
    ])
  },
  invalidate: invalidateExpenses,
  conflict: {
    section: 'expenses',
    server: async ({ id }) => {
      const { data } = await supabase
        .from('expenses')
        .select('label, amount_cents, occurred_on')
        .eq('id', id)
        .maybeSingle()
      return data
    },
    local: ({ label, amount_cents, occurred_on }) => ({ label, amount_cents, occurred_on }),
    caption: (vars, server) =>
      (server?.label as string) ?? vars.label ?? '',
    money: ['amount_cents'],
  },
})

const deleteExpense = defineMutation<string>({
  key: ['expenses', 'delete'],
  run: async (id) => {
    // Deleting a materialized recurring expense fires a DB trigger that
    // writes a row to recurring_dismissals so the expense does not
    // reappear next time recurring materialization runs for that month.
    // That happens automatically — nothing to do here.
    const { error } = await supabase.from('expenses').delete().eq('id', id)
    if (error) throw error
  },
  optimistic: (client, id) => dropFromEveryMonth(client, id),
  invalidate: invalidateExpenses,
})

export const useCreateExpense = () => useOfflineMutation(createExpense)
export const useUpdateExpense = () => useOfflineMutation(updateExpense)
export const useDeleteExpense = () => useOfflineMutation(deleteExpense)
