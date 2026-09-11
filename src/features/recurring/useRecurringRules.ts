import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { RecurringRule } from '@/lib/types'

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
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
  is_loan: boolean
}

function useInvalidateRules() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: recurringKey })
    client.invalidateQueries({ queryKey: ['expenses'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

export function useCreateRule() {
  const client = useQueryClient()
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async (input: RuleInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by/created_at — a database trigger force-sets both.
      const { error } = await supabase
        .from('recurring_rules')
        .insert({ ...input, household_id: householdId })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

/**
 * Updating a rule also rewrites the expenses it already generated for this
 * month and the months ahead -- done by a database trigger (0016), not here,
 * so it holds for every path that edits a rule. Earlier months keep what was
 * actually spent, which is why `['expenses']` is invalidated wholesale.
 */
export function useUpdateRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async ({ id, ...changes }: RuleInput & { id: string }) => {
      const { error } = await supabase.from('recurring_rules').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recurring_rules').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
