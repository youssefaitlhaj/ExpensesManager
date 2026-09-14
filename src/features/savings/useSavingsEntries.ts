import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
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

function invalidateSavings(client: QueryClient) {
  client.invalidateQueries({ queryKey: savingsEntriesKey })
  client.invalidateQueries({ queryKey: ['savings-balance'] })
}

const createSavingsEntry = defineMutation<SavingsEntryInput>({
  key: ['savings-entries', 'create'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)

    // No created_by/created_at — a database trigger force-sets both and
    // overwrites any client value.
    const { error } = await supabase.from('savings_entries').insert({
      ...input,
      household_id: householdId,
    })
    if (error) throw error
  },
  invalidate: invalidateSavings,
})

const updateSavingsEntry = defineMutation<SavingsEntryInput & { id: string }>({
  key: ['savings-entries', 'update'],
  run: async ({ id, ...changes }) => {
    const { error } = await supabase.from('savings_entries').update(changes).eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateSavings,
  conflict: {
    section: 'savings',
    server: async ({ id }) => {
      const { data } = await supabase
        .from('savings_entries')
        .select('note, amount_cents, occurred_on')
        .eq('id', id)
        .maybeSingle()
      return data
    },
    local: ({ note, amount_cents, occurred_on }) => ({ note, amount_cents, occurred_on }),
    caption: (vars, server) => (server?.note as string) ?? vars.note ?? vars.occurred_on,
    money: ['amount_cents'],
  },
})

const deleteSavingsEntry = defineMutation<string>({
  key: ['savings-entries', 'delete'],
  run: async (id) => {
    const { error } = await supabase.from('savings_entries').delete().eq('id', id)
    if (error) throw error
  },
  invalidate: invalidateSavings,
})

export const useCreateSavingsEntry = () => useOfflineMutation(createSavingsEntry)
export const useUpdateSavingsEntry = () => useOfflineMutation(updateSavingsEntry)
export const useDeleteSavingsEntry = () => useOfflineMutation(deleteSavingsEntry)
