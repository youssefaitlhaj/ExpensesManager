import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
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

function useInvalidate() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: categoriesKey })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

async function householdId(): Promise<string> {
  const { data, error } = await supabase.from('household_members').select('household_id').limit(1).single()
  if (error) throw error
  return data.household_id
}

export function useCreateCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { name: string; color: string }) => {
      const { error } = await supabase
        .from('categories')
        .insert({ ...input, household_id: await householdId() })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { id: string; name: string; color: string }) => {
      const { id, ...changes } = input
      const { error } = await supabase.from('categories').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useArchiveCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('categories')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
