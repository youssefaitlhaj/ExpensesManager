import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { SavingsEntry } from '@/lib/types'

export const savingsEntriesKey = ['savings-entries'] as const

export function useSavingsEntries() {
  return useQuery({
    queryKey: savingsEntriesKey,
    queryFn: async (): Promise<SavingsEntry[]> => {
      const { data, error } = await supabase
        .from('savings_entries')
        .select('*')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export type SavingsEntryInput = {
  occurred_on: string
  amount_cents: number
  note: string | null
}

function useInvalidateSavings() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: savingsEntriesKey })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

export function useCreateSavingsEntry() {
  const client = useQueryClient()
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async (input: SavingsEntryInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by/created_at — a database trigger force-sets both and
      // overwrites any client value.
      const { error } = await supabase.from('savings_entries').insert({
        ...input,
        household_id: householdId,
      })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateSavingsEntry() {
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async ({ id, ...changes }: SavingsEntryInput & { id: string }) => {
      const { error } = await supabase.from('savings_entries').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteSavingsEntry() {
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('savings_entries').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
