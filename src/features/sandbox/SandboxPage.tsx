import { useEffect, useState, type FormEvent } from 'react'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { Input } from '@/components/Input'
import { Button } from '@/components/Button'
import { RowAction } from '@/components/RowAction'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { parseAmount, sumCents } from '@/lib/money'
import { currentMonthKey } from '@/lib/dates'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { projectSavings } from '@/domain/projection'
import { useSettings } from '@/features/settings/useSettings'
import { useSalary } from '@/features/settings/useSalary'
import { useCategories } from '@/features/categories/useCategories'
import { useBudgets } from '@/features/budgets/useBudgets'

type SandboxItem = { id: string; label: string; amountCents: number }

const toMajorUnits = (cents: number) => (cents / 100).toFixed(2)

// Loose on purpose, same idiom the old Forecast what-if sandbox used: this is
// a live preview, not a form that submits, so an invalid or partial keystroke
// just holds the figure at zero rather than blocking input with an error.
const toCents = (input: string) => {
  const value = Number(input)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : 0
}

/**
 * The simulator: try expenses that don't exist yet and see the month change.
 * Shown inside Forecast as "Try a scenario" (`embedded`, no heading of its own).
 */
export function SandboxPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const month = currentMonthKey()
  const { data: settings, isLoading: settingsLoading } = useSettings()
  const { data: salary, isLoading: salaryLoading } = useSalary(month)
  const { data: categories, isLoading: categoriesLoading } = useCategories()
  const { data: budgets, isLoading: budgetsLoading, error } = useBudgets(month)

  const [items, setItems] = useState<SandboxItem[]>([])
  const [labelInput, setLabelInput] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [formError, setFormError] = useState<string | undefined>()
  const [months, setMonths] = useState(12)

  // Salary, and the save percent/amount pair, all seed once from the
  // household's real numbers (mirrors the pattern the old Forecast sandbox
  // used for its own inputs), then the user is free to diverge from them.
  // None of these are ever written back to the real salary or settings.
  const [salaryInput, setSalaryInput] = useState('')
  const [savePercentInput, setSavePercentInput] = useState('')
  const [saveAmountInput, setSaveAmountInput] = useState('')
  const [seeded, setSeeded] = useState(false)

  useEffect(() => {
    if (seeded || !settings || !salary) return
    setSalaryInput(toMajorUnits(salary.amountCents))
    setSavePercentInput(String(settings.save_percent))
    setSaveAmountInput(toMajorUnits(Math.round((salary.amountCents * settings.save_percent) / 100)))
    setSeeded(true)
  }, [seeded, settings, salary])

  const sumExpensesCents = sumCents(items.map((item) => item.amountCents))
  const remainingCents = toCents(salaryInput) - sumExpensesCents
  const canOverrideSave = remainingCents > 0

  // Keeps the amount field tracking "percent of remaining" as salary or the
  // expense list changes, so editing either still moves Savings the way it
  // did before this field became independently editable -- only an edit to
  // the amount field itself (below) breaks that live tracking, by updating
  // the percent to match instead.
  useEffect(() => {
    if (!seeded) return
    const pct = Math.max(0, Number(savePercentInput) || 0)
    const cents = canOverrideSave ? Math.round((remainingCents * pct) / 100) : 0
    setSaveAmountInput(toMajorUnits(cents))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingCents])

  const loading =
    settingsLoading || salaryLoading || categoriesLoading || budgetsLoading || !settings || !salary
  if (loading) return <PageSkeleton rows={3} />
  if (error) return <p role="alert" className="text-bad">{t('sandbox.loadError')}</p>

  const { currency, locale } = settings

  const addItem = (e: FormEvent) => {
    e.preventDefault()
    const label = labelInput.trim()
    if (!label) {
      setFormError('errors.enterLabel')
      return
    }
    try {
      const amountCents = parseAmount(amountInput, currency)
      setItems((prev) => [...prev, { id: crypto.randomUUID(), label, amountCents }])
      setLabelInput('')
      setAmountInput('')
      setFormError(undefined)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'errors.invalidAmount')
    }
  }

  const removeItem = (id: string) => setItems((prev) => prev.filter((item) => item.id !== id))

  // Seeds the list from this month's real budgeted (non-fun) categories, so
  // you can start from your actual budget and layer hypotheticals on top.
  // Appends rather than replaces -- clicking twice duplicates rows, which is
  // fine since each row is individually removable.
  const copyBudget = () => {
    const copied = (categories ?? [])
      .filter((c) => !c.is_fun)
      .flatMap((c) => {
        const budget = (budgets ?? []).find((b) => b.category_id === c.id)
        if (!budget || budget.amount_cents <= 0) return []
        return [{ id: crypto.randomUUID(), label: c.name, amountCents: budget.amount_cents }]
      })
    if (copied.length > 0) setItems((prev) => [...prev, ...copied])
  }

  // Once spending passes the salary there is nothing left to allocate --
  // same "both zero" convention domain/savings.ts's splitRemaining uses.
  const saveCents = canOverrideSave ? toCents(saveAmountInput) : 0
  const funCents = canOverrideSave ? remainingCents - saveCents : 0

  // Typing a percent recomputes the amount to match; typing an amount
  // recomputes the percent to match -- always two views of the same number.
  // Neither is clamped to the other's usual 0-100%/0-remaining bounds: going
  // past them (saving more than what's left) is a valid thing to explore
  // here, and shows up as a negative Fun figure below.
  const onSavePercentChange = (value: string) => {
    setSavePercentInput(value)
    const pct = Math.max(0, Number(value) || 0)
    const cents = canOverrideSave ? Math.round((remainingCents * pct) / 100) : 0
    setSaveAmountInput(toMajorUnits(cents))
  }

  const onSaveAmountChange = (value: string) => {
    setSaveAmountInput(value)
    const cents = toCents(value)
    const pct = canOverrideSave ? Math.round((cents / remainingCents) * 100) : 0
    setSavePercentInput(String(pct))
  }

  // Anchored at zero rather than a real balance -- this page is about what
  // the hypothetical split itself adds up to, not a real running total.
  const saveAfterMonths = projectSavings(0, saveCents, months)
  const funAfterMonths = projectSavings(0, funCents, months)

  return (
    <section className="flex flex-col gap-4">
      {embedded ? (
        <p className="px-0.5 text-sm text-muted">{t('sandbox.subtitle')}</p>
      ) : (
        <PageHeader title={t('sandbox.title')} subtitle={t('sandbox.subtitle')} />
      )}

      <Card stagger={1}>
        <CardTitle
          action={
            <Button variant="secondary" size="sm" type="button" onClick={copyBudget}>
              {t('sandbox.copyBudget')}
            </Button>
          }
        >
          {t('sandbox.addExpense')}
        </CardTitle>
        <form onSubmit={addItem} noValidate className="grid grid-cols-2 gap-4 sm:grid-cols-3 sm:items-end">
          <Input
            label={t('sandbox.label')}
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
          />
          <Input
            label={t('sandbox.amount')}
            inputMode="decimal"
            error={formError ? t(formError as TranslationKey) : undefined}
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
          />
          <Button type="submit">{t('common.add')}</Button>
        </form>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          title={t('sandbox.noExpenses')}
          description={t('sandbox.noExpensesDescription')}
          action={
            <Button variant="secondary" size="sm" type="button" onClick={copyBudget}>
              {t('sandbox.copyBudget')}
            </Button>
          }
        />
      ) : (
        <Card variant="flush" stagger={2}>
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <p className="min-w-0 flex-1 truncate text-sm">{item.label}</p>
                <Money cents={item.amountCents} currency={currency} locale={locale} className="text-sm font-medium tabular-nums" />
                <RowAction tone="destructive" aria-label={t('sandbox.removeItem', { name: item.label })} onClick={() => removeItem(item.id)}>
                  {t('common.remove')}
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card stagger={3}>
        <CardTitle>{t('sandbox.summary')}</CardTitle>

        <div className="flex items-baseline justify-between gap-3">
          <CardLabel>{t('sandbox.salary')}</CardLabel>
          <p data-testid="sandbox-salary" className="text-lg font-semibold tabular-nums">
            <Money cents={toCents(salaryInput)} currency={currency} locale={locale} />
          </p>
        </div>
        <Input
          label={t('sandbox.salary')}
          inputMode="decimal"
          value={salaryInput}
          onChange={(e) => setSalaryInput(e.target.value)}
        />

        <div className="grid grid-cols-2 gap-4 border-t border-line pt-3 sm:grid-cols-3">
          <div>
            <CardLabel>{t('sandbox.expenses')}</CardLabel>
            <p data-testid="sandbox-expenses" className="text-lg font-semibold tabular-nums">
              <Money cents={sumExpensesCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.remaining')}</CardLabel>
            <p data-testid="sandbox-remaining" className="text-lg font-semibold tabular-nums">
              <Money cents={remainingCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.fun')}</CardLabel>
            <p data-testid="sandbox-fun" className="text-lg font-semibold tabular-nums text-accent-ink">
              <Money cents={funCents} currency={currency} locale={locale} />
            </p>
          </div>
        </div>

        <div className="border-t border-line pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <CardLabel>{t('sandbox.savings')}</CardLabel>
            <p data-testid="sandbox-save" className="text-lg font-semibold tabular-nums text-good">
              <Money cents={saveCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            <Input
              label={t('sandbox.savePercent')}
              type="number"
              min={0}
              value={savePercentInput}
              disabled={!canOverrideSave}
              onChange={(e) => onSavePercentChange(e.target.value)}
            />
            <Input
              label={t('sandbox.saveAmount')}
              inputMode="decimal"
              value={saveAmountInput}
              disabled={!canOverrideSave}
              onChange={(e) => onSaveAmountChange(e.target.value)}
            />
          </div>
        </div>
      </Card>

      <Card stagger={4}>
        <CardTitle>{t('sandbox.afterXMonths')}</CardTitle>

        <MonthsSlider id="sandbox-months" months={months} onChange={setMonths} />

        <div className="grid grid-cols-2 gap-4 border-t border-line pt-3">
          <div>
            <CardLabel>{t('sandbox.savings')}</CardLabel>
            <p data-testid="sandbox-save-after" className="text-lg font-semibold tabular-nums text-good">
              <Money
                cents={saveAfterMonths[saveAfterMonths.length - 1].balanceCents}
                currency={currency}
                locale={locale}
              />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.fun')}</CardLabel>
            <p data-testid="sandbox-fun-after" className="text-lg font-semibold tabular-nums text-accent-ink">
              <Money
                cents={funAfterMonths[funAfterMonths.length - 1].balanceCents}
                currency={currency}
                locale={locale}
              />
            </p>
          </div>
        </div>
      </Card>
    </section>
  )
}
