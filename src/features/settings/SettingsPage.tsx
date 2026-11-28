import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Card, CardTitle } from '@/components/Card'
import { parseAmount, formatMoney } from '@/lib/money'
import { monthLabel } from '@/lib/dates'
import { mapDbError } from '@/lib/dbError'
import { splitRemaining } from '@/domain/savings'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useAuth } from '@/features/auth/AuthProvider'
import {
  useTranslation,
  languageFromLocale,
  localeForLanguage,
  storeLanguage,
  type Language,
  type TranslationKey,
} from '@/lib/i18n'
import { useSettings, useUpdateSettings } from './useSettings'
import { useSalary, useSetSalary } from './useSalary'
import { ImportExportCard } from './ImportExportCard'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'SEK', 'AED']

export function SettingsPage() {
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { user, signOut } = useAuth()

  const { data: settings, isLoading: settingsLoading, error: settingsErr } = useSettings()
  const { data: effectiveSalary, isLoading: salaryLoading, error: salaryErr } = useSalary(month)
  const updateSettings = useUpdateSettings()
  const setSalary = useSetSalary()

  const [salaryInput, setSalaryInput] = useState('')
  const [salaryError, setSalaryError] = useState<string | null>(null)

  const [currency, setCurrency] = useState('USD')
  const [language, setLanguage] = useState<Language>('en')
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
    setLanguage(languageFromLocale(settings.locale))
    setSaveInput(String(settings.save_percent))
    setSalaryRecurring(settings.salary_recurring)
    // Depend on the primitive fields, not the `settings` object itself: a
    // fresh query response (or, in tests, a mock factory) produces a new
    // object identity even when the values are unchanged, which would
    // otherwise reset in-progress edits on every unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.currency, settings?.locale, settings?.save_percent, settings?.salary_recurring])

  if (settingsErr || salaryErr) {
    return <p role="alert" className="text-bad">{t('settings.loadError')}</p>
  }
  if (settingsLoading || salaryLoading || !settings) return <PageSkeleton rows={3} />

  const parsePercent = () => {
    // Order matters: `Number('')` is 0, not NaN, so the blank-check must come
    // before the numeric check — otherwise a cleared field silently validates
    // as a legitimate 0% and would save with no error shown.
    const raw = saveInput.trim()
    if (raw === '') throw new Error('errors.enterPercent')
    const pct = Number(raw)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('errors.enterPercent')
    // The column is an integer; round silently instead of rejecting would
    // change what the user typed without telling them, so reject instead.
    if (!Number.isInteger(pct)) throw new Error('errors.wholeNumber')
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

  // `salaryError`/`saveError` hold translation keys, never English text --
  // translated only where they're rendered.
  const onSaveSalary = async () => {
    setSalaryError(null)
    try {
      const amountCents = parseAmount(salaryInput, currency)
      // The carry-forward switch sits in this card, so this button owns it.
      // It used to be saved only by the preferences card further down, which
      // meant ticking it and pressing Save salary looked like it had worked
      // and changed nothing beyond this one month. It has to land first:
      // useSetSalary reads the persisted flag to decide whether later months
      // inherit the new amount.
      if (salaryRecurring !== settings.salary_recurring) {
        await updateSettings.mutateAsync({ salary_recurring: salaryRecurring })
      }
      await setSalary.mutateAsync({ month, amountCents })
    } catch (err) {
      setSalaryError(err instanceof Error && err.message === 'errors.invalidAmount'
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
        locale: localeForLanguage(language),
        save_percent,
        salary_recurring: salaryRecurring,
      })
      storeLanguage(language)
    } catch (err) {
      setSaveError(err instanceof Error && err.message === 'errors.enterPercent'
        ? err.message
        : mapDbError(err))
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t('settings.title')} />

      <Card stagger={1}>
        <CardTitle>{t('settings.income')}</CardTitle>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={salaryRecurring}
            onChange={(e) => setSalaryRecurring(e.target.checked)}
          />
          {t('settings.sameSalary')}
        </label>
        <p className="-mt-2 text-xs text-muted">{t('settings.sameSalaryHint')}</p>

        <Input
          label={t('settings.salaryFor', { month: monthLabel(month, settings.locale) })}
          inputMode="decimal"
          value={salaryInput}
          error={salaryError ? t(salaryError as TranslationKey) : undefined}
          onChange={(e) => setSalaryInput(e.target.value)}
        />
        {effectiveSalary?.isInherited && effectiveSalary.sourceMonth && (
          <p className="-mt-2 text-xs text-muted">
            {t('settings.carriedForward', { month: monthLabel(effectiveSalary.sourceMonth, settings.locale) })}
          </p>
        )}
        <p className="text-xs text-muted">{t('settings.salaryPerMonthHint')}</p>
        <div>
          <Button onClick={onSaveSalary} disabled={setSalary.isPending || updateSettings.isPending}>
            {t('settings.saveSalary')}
          </Button>
        </div>
      </Card>

      <Card stagger={2}>
        <CardTitle>{t('settings.preferences')}</CardTitle>

        <Select
          id="currency"
          label={t('settings.currency')}
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
        >
          {CURRENCIES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </Select>

        <Select
          id="language"
          label={t('app.language')}
          value={language}
          onChange={(e) => setLanguage(e.target.value as Language)}
        >
          <option value="en">{t('app.languageEnglish')}</option>
          <option value="fr">{t('app.languageFrench')}</option>
        </Select>

        <Input
          label={t('settings.savePercentage')}
          type="number"
          min={0}
          max={100}
          value={saveInput}
          error={saveError ? t(saveError as TranslationKey) : undefined}
          onChange={(e) => setSaveInput(e.target.value)}
        />
        <p className="-mt-2 text-xs text-muted">
          {t('settings.saveHintPrefix')}{' '}
          <span data-testid="fun-percent">{100 - previewPercent}</span>
          {t('settings.saveHintSuffix')}
        </p>

        <div className="flex gap-6 rounded-lg bg-surface-2 px-3 py-2.5 text-sm">
          <span>
            {t('settings.saving')}{' '}
            <span data-testid="save-preview" className="font-medium text-good">
              {formatMoney(preview.saveCents, currency, settings.locale)}
            </span>
          </span>
          <span>
            {t('settings.fun')}{' '}
            <span data-testid="fun-preview" className="font-medium text-accent-ink">
              {formatMoney(preview.funCents, currency, settings.locale)}
            </span>
          </span>
        </div>
        <p className="-mt-1 text-xs text-muted">{t('settings.previewHint')}</p>

        <div>
          <Button onClick={onSaveSettings} disabled={updateSettings.isPending}>
            {t('settings.saveSettings')}
          </Button>
        </div>
      </Card>

      <Card stagger={3} className="gap-2">
        <CardTitle>{t('settings.manage')}</CardTitle>
        <Link to="/categories" className="text-sm text-accent-ink transition hover:text-accent-ink/80">
          {t('nav.categories')}
        </Link>
        <Link to="/recurring" className="text-sm text-accent-ink transition hover:text-accent-ink/80">
          {t('settings.manageRecurring')}
        </Link>
      </Card>

      <ImportExportCard />

      <Card stagger={5}>
        <CardTitle>{t('settings.account')}</CardTitle>
        <p className="text-sm text-muted">{user?.email}</p>
        <div>
          <Button variant="secondary" onClick={signOut}>{t('settings.signOut')}</Button>
        </div>
      </Card>
    </section>
  )
}
