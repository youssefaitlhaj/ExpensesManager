import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { Project } from '@/lib/types'
import { projectExpensesKey, projectTotalsKey } from './useProjectExpenses'

export const projectsKey = ['projects'] as const

export function useProjects() {
  return useQuery({
    queryKey: projectsKey,
    queryFn: async (): Promise<Project[]> => {
      const { data, error } = await supabase
        .from('projects')
        .select('*')
        .order('started_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as Project[]
    },
  })
}

/**
 * A single project. Reads from the list rather than fetching one row: the list
 * is small, already cached by the time you navigate in from it, and this way
 * the detail page shows no second spinner. A direct load of /projects/:id
 * fetches the list, which costs the same as fetching the one row.
 */
export function useProject(id: string | undefined) {
  const { data, ...rest } = useProjects()
  return { ...rest, data: data?.find((project) => project.id === id) }
}

/**
 * Projects are deliberately absent from the dashboard, savings, and forecast
 * queries, so — unlike useExpenses — nothing here invalidates ['dashboard'] or
 * ['savings-balance']. That omission is the feature; do not "fix" it.
 */
function useInvalidateProjects() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: projectsKey })
  }
}

export type ProjectInput = {
  name: string
  target_cents: number | null
  started_on: string
  note: string | null
}

export function useCreateProject() {
  const client = useQueryClient()
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: async (input: ProjectInput): Promise<Project> => {
      const householdId = await getHouseholdId(client)
      const { data, error } = await supabase
        .from('projects')
        .insert({ ...input, household_id: householdId })
        .select()
        .single()
      if (error) throw error
      return data as Project
    },
    onSuccess: invalidate,
  })
}

export function useUpdateProject() {
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: async ({ id, ...changes }: ProjectInput & { id: string }) => {
      const { error } = await supabase.from('projects').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteProject() {
  const client = useQueryClient()
  const invalidate = useInvalidateProjects()
  return useMutation({
    mutationFn: async (id: string) => {
      // The project_expenses foreign key cascades, so the ledger goes with it.
      const { error } = await supabase.from('projects').delete().eq('id', id)
      if (error) throw error
      return id
    },
    onSuccess: (id) => {
      invalidate()
      // The cascade already removed the rows server-side; drop the dead
      // ledger cache and refresh the totals the list cards read from.
      client.removeQueries({ queryKey: projectExpensesKey(id) })
      client.invalidateQueries({ queryKey: projectTotalsKey })
    },
  })
}
