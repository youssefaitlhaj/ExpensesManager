import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount, formatMoney } from '@/lib/money'
import { monthLabel } from '@/lib/dates'
import { mapDbError } from '@/lib/dbError'
import { splitRemaining } from '@/domain/savings'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSettings, useUpdateSettings } from './useSettings'
import { useSalary, useSetSalary } from './useSalary'
import { ImportExportCard } from './ImportExportCard'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'SEK', 'AED']

export function SettingsPage() {
  const { month } = useMonthParam()
  const { user, signOut } = useAuth()

  const { data: settings, isLoading: settingsLoading, error: settingsErr } = useSettings()
  const { data: effectiveSalary, isLoading: salaryLoading, error: salaryErr } = useSalary(month)
  const updateSettings = useUpdateSettings()
  const setSalary = useSetSalary()

  const [salaryInput, setSalaryInput] = useState('')
  const [salaryError, setSalaryError] = useState<string | null>(null)

  const [currency, setCurrency] = useState('USD')
  const [saveInput, setSaveInput] = useState('60')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [salaryRecurring, setSalaryRecurring] = useState(false)

  useEffect(() => {
    if (effectiveSalary !== undefined) {
      setSalaryInput((effectiveSalary.amountCents / 100).toFixed(2))
    }
    // Depend on the primitive amountCents, not the `effectiveSalary` object
    // itself: a fresh query response (or, in tests, a mock factory) produces
    // a new object identity even when the value is unchanged, which would
    // otherwise reset in-progress edits on every unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSalary?.amountCents])

  useEffect(() => {
    if (!settings) return
    setCurrency(settings.currency)
    setSaveInput(String(settings.save_percent))
    setSalaryRecurring(settings.salary_recurring)
    // Depend on the primitive fields, not the `settings` object itself: a
    // fresh query response (or, in tests, a mock factory) produces a new
    // object identity even when the values are unchanged, which would
    // otherwise reset in-progress edits on every unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.currency, settings?.save_percent, settings?.salary_recurring])

  if (settingsErr || salaryErr) {
    return <p role="alert" className="text-bad">Could not load settings.</p>
  }
  if (settingsLoading || salaryLoading || !settings) return <p className="text-muted">Loading…</p>

  const parsePercent = () => {
    // Order matters: `Number('')` is 0, not NaN, so the blank-check must come
    // before the numeric check — otherwise a cleared field silently validates
    // as a legitimate 0% and would save with no error shown.
    const raw = saveInput.trim()
    if (raw === '') throw new Error('Enter 0 to 100')
    const pct = Number(raw)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('Enter 0 to 100')
    // The column is an integer; round silently instead of rejecting would
    // change what the user typed without telling them, so reject instead.
    if (!Number.isInteger(pct)) throw new Error('Use a whole number')
    return pct
  }

  // The preview uses the salary alone — settings has no expense figure, and the
  // dashboard is where the live, spend-adjusted split lives.
  let previewPercent = settings.save_percent
  try {
    previewPercent = parsePercent()
  } catch {
    /* keep the last valid percentage while the field is mid-edit */
  }
  const preview = splitRemaining(effectiveSalary?.amountCents ?? 0, 0, previewPercent)

  const onSaveSalary = async () => {
    setSalaryError(null)
    try {
      const amountCents = parseAmount(salaryInput, currency)
      await setSalary.mutateAsync({ month, amountCents })
    } catch (err) {
      setSalaryError(err instanceof Error && err.message === 'Enter a valid amount'
        ? err.message
        : mapDbError(err))
    }
  }

  const onSaveSettings = async () => {
    setSaveError(null)
    try {
      const save_percent = parsePercent()
      await updateSettings.mutateAsync({
        currency,
        locale: settings.locale,
        save_percent,
        salary_recurring: salaryRecurring,
      })
    } catch (err) {
      setSaveError(err instanceof Error && err.message === 'Enter 0 to 100'
        ? err.message
        : mapDbError(err))
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">Settings</h1>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Income</h2>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={salaryRecurring}
            onChange={(e) => setSalaryRecurring(e.target.checked)}
          />
          Same salary for all months
        </label>
        <p className="-mt-2 text-xs text-muted">
          When checked, a month with no salary entered yet uses the most recent month's amount
          automatically, and the dashboard updates on its own. Entering an amount for a specific
          month (a raise, say) always applies from that month onward — nothing already recorded
          changes. This is saved with the settings below.
        </p>

        <Input
          label={`Salary for ${monthLabel(month)}`}
          inputMode="decimal"
          value={salaryInput}
          error={salaryError ?? undefined}
          onChange={(e) => setSalaryInput(e.target.value)}
        />
        {effectiveSalary?.isInherited && effectiveSalary.sourceMonth && (
          <p className="-mt-2 text-xs text-muted">
            Carried forward from {monthLabel(effectiveSalary.sourceMonth)}. Saving here sets this
            month's own amount and becomes what later months inherit from.
          </p>
        )}
        <p className="text-xs text-muted">Salary is set per month, so a raise only affects months after it.</p>
        <div>
          <Button onClick={onSaveSalary} disabled={setSalary.isPending}>
            Save salary
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Preferences</h2>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="currency" className="text-sm font-medium">Currency</label>
          <select
            id="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2.5"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
        </div>

        <Input
          label="Save percentage"
          type="number"
          min={0}
          max={100}
          value={saveInput}
          error={saveError ?? undefined}
          onChange={(e) => setSaveInput(e.target.value)}
        />
        <p className="-mt-2 text-xs text-muted">
          Of whatever is left each month, this share is earmarked for saving. Fun money gets the
          remaining <span data-testid="fun-percent">{100 - previewPercent}</span>%.
        </p>

        <div className="flex gap-6 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
          <span>
            Saving{' '}
            <span data-testid="save-preview" className="font-medium text-good">
              {formatMoney(preview.saveCents, currency, settings.locale)}
            </span>
          </span>
          <span>
            Fun{' '}
            <span data-testid="fun-preview" className="font-medium text-accent">
              {formatMoney(preview.funCents, currency, settings.locale)}
            </span>
          </span>
        </div>
        <p className="-mt-1 text-xs text-muted">
          Based on this month's salary before any spending. The dashboard shows the live split.
        </p>

        <div>
          <Button onClick={onSaveSettings} disabled={updateSettings.isPending}>
            Save settings
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Manage</h2>
        <Link to="/categories" className="text-sm text-accent">Categories</Link>
        <Link to="/recurring" className="text-sm text-accent">Recurring expenses</Link>
      </div>

      <ImportExportCard />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Account</h2>
        <p className="text-sm text-muted">{user?.email}</p>
        <div>
          <Button variant="secondary" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    </section>
  )
}
