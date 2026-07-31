import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type ImportSummary = {
  categories_added: number
  categories_skipped: number
  recurring_rules_added: number
  recurring_rules_skipped: number
  budgets_added: number
  budgets_skipped: number
  monthly_salaries_added: number
  monthly_salaries_skipped: number
  expenses_added: number
  savings_entries_added: number
  settings_updated: boolean
}

export function useImportHouseholdData() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: unknown): Promise<ImportSummary> => {
      const { data, error } = await supabase.rpc('import_household_data', { payload })
      if (error) throw error
      return data as ImportSummary
    },
    onSuccess: () => {
      // A restored backup can touch every table this app reads from, so
      // clear everything rather than invalidating each key individually.
      client.invalidateQueries()
    },
  })
}
