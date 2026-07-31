import { useRef, useState, type ChangeEvent } from 'react'
import { Button } from '@/components/Button'
import { mapDbError } from '@/lib/dbError'
import { exportHouseholdData } from './useHouseholdExport'
import { useImportHouseholdData, type ImportSummary } from './useHouseholdImport'

export function ImportExportCard() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importData = useImportHouseholdData()
  const [importError, setImportError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)

  const onExport = async () => {
    setExportError(null)
    try {
      await exportHouseholdData()
    } catch (err) {
      setExportError(mapDbError(err))
    }
  }

  const onFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setImportError(null)
    setSummary(null)

    let payload: unknown
    try {
      payload = JSON.parse(await file.text())
    } catch {
      setImportError('That file is not valid JSON.')
      return
    }

    try {
      const result = await importData.mutateAsync(payload)
      setSummary(result)
    } catch (err) {
      setImportError(mapDbError(err))
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Backup</h2>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onExport}>Export as JSON</Button>
        <Button
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={importData.isPending}
        >
          Import from JSON
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={onFileSelected}
          className="hidden"
        />
      </div>

      <p className="text-xs text-muted">
        Importing adds anything new from the file and skips categories, recurring rules, budgets,
        and salaries that already match what you have. Expenses have no way to detect a duplicate,
        so importing the same backup twice adds its expenses twice.
      </p>

      {exportError && <p role="alert" className="text-sm text-bad">{exportError}</p>}
      {importError && <p role="alert" className="text-sm text-bad">{importError}</p>}

      {summary && (
        <ul className="text-xs text-muted">
          <li>{summary.categories_added} categories added, {summary.categories_skipped} already existed</li>
          <li>{summary.recurring_rules_added} recurring rules added, {summary.recurring_rules_skipped} already existed</li>
          <li>{summary.budgets_added} budgets added, {summary.budgets_skipped} already existed</li>
          <li>{summary.monthly_salaries_added} monthly salaries added, {summary.monthly_salaries_skipped} already existed</li>
          <li>{summary.expenses_added} expenses added</li>
          <li>{summary.savings_entries_added} savings entries added</li>
        </ul>
      )}
    </div>
  )
}
