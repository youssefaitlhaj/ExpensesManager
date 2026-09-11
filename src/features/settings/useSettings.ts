import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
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

export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    // Partial: the income card saves `salary_recurring` on its own, without
    // dragging along whatever half-finished edits the preferences card holds.
    mutationFn: async (input: Partial<{
      currency: string
      locale: string
      save_percent: number
      salary_recurring: boolean
    }>) => {
      const householdId = await getHouseholdId(client)

      const { error } = await supabase
        .from('household_settings')
        .update({ ...input, updated_at: new Date().toISOString() })
        .eq('household_id', householdId)
      if (error) throw error
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: settingsKey })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['savings-balance'] })
    },
  })
}
