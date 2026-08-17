import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { ProjectExpense } from '@/lib/types'

export const projectExpensesKey = (projectId: string) => ['project-expenses', projectId] as const

/** Every project's total in one round trip, for the list page's cards. */
export const projectTotalsKey = ['project-totals'] as const

export function useProjectExpenses(projectId: string | undefined) {
  return useQuery({
    queryKey: projectExpensesKey(projectId ?? ''),
    enabled: Boolean(projectId),
    queryFn: async (): Promise<ProjectExpense[]> => {
      const { data, error } = await supabase
        .from('project_expenses')
        .select('*')
        .eq('project_id', projectId!)
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ProjectExpense[]
    },
  })
}

export type ProjectTotal = { spent_cents: number; count: number }

/**
 * Totals for every project, summed on the client from one narrow query. A
 * dedicated RPC or view would save nothing at this size — a household has a
 * handful of projects with a few dozen rows between them — and would be
 * another piece of SQL to keep in step with the schema.
 */
export function useProjectTotals() {
  return useQuery({
    queryKey: projectTotalsKey,
    queryFn: async (): Promise<Map<string, ProjectTotal>> => {
      const { data, error } = await supabase
        .from('project_expenses')
        .select('project_id, amount_cents')
      if (error) throw error

      const totals = new Map<string, ProjectTotal>()
      for (const row of (data ?? []) as Pick<ProjectExpense, 'project_id' | 'amount_cents'>[]) {
        const current = totals.get(row.project_id) ?? { spent_cents: 0, count: 0 }
        totals.set(row.project_id, {
          spent_cents: current.spent_cents + row.amount_cents,
          count: current.count + 1,
        })
      }
      return totals
    },
  })
}

/**
 * Project spending is independent of the monthly budget, so this invalidates
 * neither ['dashboard'] nor ['savings-balance'] — compare useExpenses, which
 * must invalidate both. The omission is deliberate.
 */
function useInvalidateProjectExpenses(projectId: string) {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: projectExpensesKey(projectId) })
    client.invalidateQueries({ queryKey: projectTotalsKey })
  }
}

export type ProjectExpenseInput = {
  label: string
  amount_cents: number
  occurred_on: string
  note: string | null
}

export function useCreateProjectExpense(projectId: string) {
  const client = useQueryClient()
  const invalidate = useInvalidateProjectExpenses(projectId)
  return useMutation({
    mutationFn: async (input: ProjectExpenseInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by/created_at — a database trigger force-sets both and
      // overwrites any client value.
      const { error } = await supabase
        .from('project_expenses')
        .insert({ ...input, project_id: projectId, household_id: householdId })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateProjectExpense(projectId: string) {
  const invalidate = useInvalidateProjectExpenses(projectId)
  return useMutation({
    mutationFn: async ({ id, ...changes }: ProjectExpenseInput & { id: string }) => {
      const { error } = await supabase.from('project_expenses').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteProjectExpense(projectId: string) {
  const invalidate = useInvalidateProjectExpenses(projectId)
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('project_expenses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
