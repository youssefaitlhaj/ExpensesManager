import { supabase } from '@/lib/supabase'
import { todayISO } from '@/lib/dates'

// `projects` precedes `project_expenses` so a reader of the file sees a project
// before the rows that reference it. Note that import_household_data does not
// restore either table: export exists so a backup is complete, but re-importing
// projects would need old-id -> new-id remapping that no other table requires.
// `debts` / `debt_repayments` (lent & borrowed) are exported on the same terms.
const TABLES = ['categories', 'recurring_rules', 'budgets', 'monthly_salaries', 'savings_entries', 'expenses', 'projects', 'project_expenses', 'debts', 'debt_repayments'] as const

/**
 * Every query here is scoped to the caller's own household by RLS — no
 * explicit household_id filter is needed client-side. Rows keep their
 * original ids/household_id in the file; import discards and remaps both.
 */
export async function exportHouseholdData(): Promise<void> {
  const [settingsRes, ...tableResults] = await Promise.all([
    supabase.from('household_settings').select('currency, locale, save_percent, salary_recurring').single(),
    ...TABLES.map((table) => supabase.from(table).select('*')),
  ])

  if (settingsRes.error) throw settingsRes.error
  for (const result of tableResults) {
    if (result.error) throw result.error
  }

  const payload: Record<string, unknown> = {
    version: 1,
    exported_at: new Date().toISOString(),
    household_settings: settingsRes.data,
  }
  TABLES.forEach((table, i) => {
    payload[table] = tableResults[i].data
  })

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `expenses-manager-backup-${todayISO()}.json`
  link.click()
  URL.revokeObjectURL(url)
}
