import { useRef, useState, type ChangeEvent } from 'react'
import { Button } from '@/components/Button'
import { Card, CardTitle } from '@/components/Card'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { exportHouseholdData } from './useHouseholdExport'
import { useImportHouseholdData, type ImportSummary } from './useHouseholdImport'

export function ImportExportCard() {
  const { t } = useTranslation()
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
      setImportError('settings.invalidJson')
      return
    }

    try {
      const result = await importData.mutateAsync(payload)
      // `undefined` means the restore is queued offline: the database returns
      // the counts, so there is nothing to summarize until it actually runs.
      if (result === undefined) setImportError('settings.importQueued')
      else setSummary(result)
    } catch (err) {
      setImportError(mapDbError(err))
    }
  }

  return (
    <Card stagger={4}>
      <CardTitle>{t('settings.backup')}</CardTitle>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onExport}>{t('settings.exportJson')}</Button>
        <Button
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={importData.isPending}
        >
          {t('settings.importJson')}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={onFileSelected}
          className="hidden"
        />
      </div>

      <p className="text-xs text-muted">{t('settings.importHint')}</p>

      {exportError && <p role="alert" className="text-sm text-bad">{t(exportError as TranslationKey)}</p>}
      {importError && <p role="alert" className="text-sm text-bad">{t(importError as TranslationKey)}</p>}

      {summary && (
        <ul className="text-xs text-muted">
          <li>{t('settings.summaryCategories', { added: summary.categories_added, skipped: summary.categories_skipped })}</li>
          <li>{t('settings.summaryRecurring', { added: summary.recurring_rules_added, skipped: summary.recurring_rules_skipped })}</li>
          <li>{t('settings.summaryBudgets', { added: summary.budgets_added, skipped: summary.budgets_skipped })}</li>
          <li>{t('settings.summarySalaries', { added: summary.monthly_salaries_added, skipped: summary.monthly_salaries_skipped })}</li>
          <li>{t('settings.summaryExpenses', { added: summary.expenses_added })}</li>
          <li>{t('settings.summarySavingsEntries', { added: summary.savings_entries_added })}</li>
        </ul>
      )}
    </Card>
  )
}
