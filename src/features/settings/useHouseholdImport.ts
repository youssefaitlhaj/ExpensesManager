import { supabase } from '@/lib/supabase'
import { defineMutation, useOfflineMutation } from '@/lib/offlineMutations'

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

const importHouseholdData = defineMutation<unknown, ImportSummary>({
  key: ['household', 'import'],
  run: async (payload): Promise<ImportSummary> => {
    const { data, error } = await supabase.rpc('import_household_data', { payload })
    if (error) throw error
    return data as ImportSummary
  },
  // A restored backup can touch every table this app reads from, so
  // clear everything rather than invalidating each key individually.
  invalidate: (client) => {
    client.invalidateQueries()
  },
})

export const useImportHouseholdData = () => useOfflineMutation(importHouseholdData)
