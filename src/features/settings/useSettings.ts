import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'
import type { HouseholdSettings } from '@/lib/types'

export const settingsKey = ['settings'] as const

export function useSettings(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: settingsKey,
    queryFn: async (): Promise<HouseholdSettings> => {
      const { data, error } = await supabase.from('household_settings').select('*').single()
      if (error) throw error
      return data
    },
    enabled: options?.enabled,
  })
}

// Partial: the income card saves `salary_recurring` on its own, without
// dragging along whatever half-finished edits the preferences card holds.
export type SettingsInput = Partial<{
  currency: string
  locale: string
  save_percent: number
  salary_recurring: boolean
}>

const updateSettings = defineMutation<SettingsInput>({
  key: ['settings', 'update'],
  run: async (input, client) => {
    const householdId = await getHouseholdId(client)

    const { error } = await supabase
      .from('household_settings')
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq('household_id', householdId)
    if (error) throw error
  },
  invalidate: (client) => {
    client.invalidateQueries({ queryKey: settingsKey })
    client.invalidateQueries({ queryKey: ['dashboard'] })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  },
})

export const useUpdateSettings = () => useOfflineMutation(updateSettings)
