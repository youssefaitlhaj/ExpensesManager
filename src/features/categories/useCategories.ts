import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { Category } from '@/lib/types'

export const categoriesKey = ['categories'] as const

export function useCategories() {
  return useQuery({
    queryKey: categoriesKey,
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .is('archived_at', null)
        .order('name')
      if (error) throw error
      return data ?? []
    },
  })
}

function invalidateCategories(client: QueryClient) {
  client.invalidateQueries({ queryKey: categoriesKey })
  client.invalidateQueries({ queryKey: ['dashboard'] })
  client.invalidateQueries({ queryKey: ['savings-balance'] })
}

type CategoryInput = { name: string; color: string; is_fun: boolean }

const createCategory = defineMutation<CategoryInput>({
  key: ['categories', 'create'],
  run: async (input, client) => {
    const { error } = await supabase
      .from('categories')
      .insert({ ...input, household_id: await getHouseholdId(client) })
    if (error) throw error
  },
  invalidate: invalidateCategories,
})

const updateCategory = defineMutation<CategoryInput & { id: string }>({
  key: ['categories', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('categories').update(changes).eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateCategories,
})

const archiveCategory = defineMutation<string>({
  key: ['categories', 'archive'],
  run: async (id) => {
    const { error } = await supabase
      .from('categories')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateCategories,
})

export const useCreateCategory = () => useOfflineMutation(createCategory)
export const useUpdateCategory = () => useOfflineMutation(updateCategory)
export const useArchiveCategory = () => useOfflineMutation(archiveCategory)
