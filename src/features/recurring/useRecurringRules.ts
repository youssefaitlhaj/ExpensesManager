import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { RecurringRule, RepeatUnit } from '@/lib/types'

export const recurringKey = ['recurring'] as const

export function useRecurringRules() {
  return useQuery({
    queryKey: recurringKey,
    queryFn: async (): Promise<RecurringRule[]> => {
      const { data, error } = await supabase
        .from('recurring_rules')
        .select('*')
        .order('day_of_month')
      if (error) throw error
      return data ?? []
    },
  })
}

export type RuleInput = {
  category_id: string
  label: string
  amount_cents: number
  repeat_unit: RepeatUnit
  repeat_every: number
  start_date: string
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
  is_loan: boolean
}

function invalidateRules(client: QueryClient) {
  client.invalidateQueries({ queryKey: recurringKey })
  client.invalidateQueries({ queryKey: ['expenses'] })
  client.invalidateQueries({ queryKey: ['dashboard'] })
  client.invalidateQueries({ queryKey: ['savings-balance'] })
}

const createRule = defineMutation<RuleInput>({
  key: ['recurring', 'create'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)

    // No created_by/created_at — a database trigger force-sets both.
    const { error } = await supabase
      .from('recurring_rules')
      .insert({ ...input, household_id: householdId })
    if (error) throw error
  },
  invalidate: invalidateRules,
})

/**
 * Updating a rule also rewrites the expenses it already generated for this
 * month and the months ahead -- regenerating them outright when the schedule
 * changed -- done by a database trigger (0016, 0017), not here,
 * so it holds for every path that edits a rule. Earlier months keep what was
 * actually spent, which is why `['expenses']` is invalidated wholesale.
 */
const updateRule = defineMutation<RuleInput & { id: string }>({
  key: ['recurring', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('recurring_rules').update(changes).eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateRules,
  conflict: {
    section: 'recurring',
    server: async ({ id }) => {
      const { data } = await supabase
        .from('recurring_rules')
        .select('label, amount_cents, day_of_month')
        .eq('id', id)
        .maybeSingle()
      return data
    },
    local: ({ label, amount_cents, day_of_month }) => ({ label, amount_cents, day_of_month }),
    caption: (vars, server) => (server?.label as string) ?? vars.label,
    money: ['amount_cents'],
  },
})

const deleteRule = defineMutation<string>({
  key: ['recurring', 'delete'],
  run: async (id) => {
    const { error } = await supabase.from('recurring_rules').delete().eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateRules,
})

export const useCreateRule = () => useOfflineMutation(createRule)
export const useUpdateRule = () => useOfflineMutation(updateRule)
export const useDeleteRule = () => useOfflineMutation(deleteRule)
