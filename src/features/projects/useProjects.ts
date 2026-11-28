import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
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
function invalidateProjects(client: QueryClient) {
  client.invalidateQueries({ queryKey: projectsKey })
}

export type ProjectInput = {
  name: string
  target_cents: number | null
  started_on: string
  note: string | null
  currency: string | null
}

const createProject = defineMutation<ProjectInput, Project>({
  key: ['projects', 'create'],
  run: async (input, client): Promise<Project> => {
    const householdId = await getHouseholdId(client)
    const { data, error } = await supabase
      .from('projects')
      .insert({ ...input, household_id: householdId })
      .select()
      .single()
    if (error) throw error
    return data as Project
  },
  invalidate: invalidateProjects,
})

const updateProject = defineMutation<ProjectInput & { id: string }>({
  key: ['projects', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('projects').update(changes).eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateProjects,
})

const deleteProject = defineMutation<string>({
  key: ['projects', 'delete'],
  run: async (id) => {
    // The project_expenses foreign key cascades, so the ledger goes with it.
    const { error } = await supabase.from('projects').delete().eq('id', id)
    if (error) throw error
  },
  invalidate: (client, id) => {
    invalidateProjects(client)
    // The cascade already removed the rows server-side; drop the dead
    // ledger cache and refresh the totals the list cards read from.
    client.removeQueries({ queryKey: projectExpensesKey(id) })
    client.invalidateQueries({ queryKey: projectTotalsKey })
  },
})

export const useCreateProject = () => useOfflineMutation(createProject)
export const useUpdateProject = () => useOfflineMutation(updateProject)
export const useDeleteProject = () => useOfflineMutation(deleteProject)
