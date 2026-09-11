import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation, type MutationDef } from '@/lib/offlineMutations'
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
function invalidateProjectExpenses(client: QueryClient, projectId: string) {
  client.invalidateQueries({ queryKey: projectExpensesKey(projectId) })
  client.invalidateQueries({ queryKey: projectTotalsKey })
}

export type ProjectExpenseInput = {
  label: string
  amount_cents: number
  occurred_on: string
  note: string | null
}

/** The project a write belongs to travels in the variables, not in the key:
 *  a restored mutation is matched on its key alone, so a per-project key
 *  would need a registered default per project id. */
type WithProject<T> = T & { project_id: string }

const createProjectExpense = defineMutation<WithProject<ProjectExpenseInput>>({
  key: ['project-expenses', 'create'],
  run: async ({ project_id, ...input }, client) => {
    const householdId = await getHouseholdId(client)

    // No created_by/created_at — a database trigger force-sets both and
    // overwrites any client value.
    const { error } = await supabase
      .from('project_expenses')
      .insert({ ...input, project_id, household_id: householdId })
    if (error) throw error
  },
  invalidate: (client, { project_id }) => invalidateProjectExpenses(client, project_id),
})

const updateProjectExpense = defineMutation<WithProject<ProjectExpenseInput & { id: string }>>({
  key: ['project-expenses', 'update'],
  run: async ({ id, project_id: _projectId, ...changes }) => {
    const { error } = await supabase.from('project_expenses').update(changes).eq('id', id)
    if (error) throw error
  },
  invalidate: (client, { project_id }) => invalidateProjectExpenses(client, project_id),
})

const deleteProjectExpense = defineMutation<{ id: string; project_id: string }>({
  key: ['project-expenses', 'delete'],
  run: async ({ id }) => {
    const { error } = await supabase.from('project_expenses').delete().eq('id', id)
    if (error) throw error
  },
  invalidate: (client, { project_id }) => invalidateProjectExpenses(client, project_id),
})

/** Binds the project id so callers keep passing just the expense. */
function useProjectScoped<TVars>(def: MutationDef<WithProject<TVars>>, projectId: string) {
  const mutation = useOfflineMutation(def)
  return {
    ...mutation,
    mutate: (vars: TVars) => mutation.mutate({ ...vars, project_id: projectId }),
    mutateAsync: (vars: TVars) => mutation.mutateAsync({ ...vars, project_id: projectId }),
  }
}

export const useCreateProjectExpense = (projectId: string) =>
  useProjectScoped<ProjectExpenseInput>(createProjectExpense, projectId)
export const useUpdateProjectExpense = (projectId: string) =>
  useProjectScoped<ProjectExpenseInput & { id: string }>(updateProjectExpense, projectId)
export const useDeleteProjectExpense = (projectId: string) =>
  useProjectScoped<{ id: string }>(deleteProjectExpense, projectId)
