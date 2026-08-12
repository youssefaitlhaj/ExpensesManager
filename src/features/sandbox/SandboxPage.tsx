import { useState, type FormEvent } from 'react'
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
import { splitRemaining } from '@/domain/savings'
import { projectSavings } from '@/domain/projection'
import { useSettings } from '@/features/settings/useSettings'
import { useSalary } from '@/features/settings/useSalary'
import { useCategories } from '@/features/categories/useCategories'
import { useBudgets } from '@/features/budgets/useBudgets'

type SandboxItem = { id: string; label: string; amountCents: number }

export function SandboxPage() {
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

  const sumExpensesCents = sumCents(items.map((item) => item.amountCents))
  const split = splitRemaining(salary.amountCents, sumExpensesCents, settings.save_percent)

  // Anchored at zero rather than a real balance -- this page is about what
  // the hypothetical split itself adds up to, not a real running total.
  const saveAfterMonths = projectSavings(0, split.saveCents, months)
  const funAfterMonths = projectSavings(0, split.funCents, months)

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t('sandbox.title')} subtitle={t('sandbox.subtitle')} />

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
          <ul className="divide-y divide-slate-200">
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
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <CardLabel>{t('sandbox.salary')}</CardLabel>
            <p data-testid="sandbox-salary" className="text-lg font-semibold tabular-nums">
              <Money cents={salary.amountCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.expenses')}</CardLabel>
            <p data-testid="sandbox-expenses" className="text-lg font-semibold tabular-nums">
              <Money cents={sumExpensesCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.remaining')}</CardLabel>
            <p data-testid="sandbox-remaining" className="text-lg font-semibold tabular-nums">
              <Money cents={split.remainingCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.savings')}</CardLabel>
            <p data-testid="sandbox-save" className="text-lg font-semibold tabular-nums text-good">
              <Money cents={split.saveCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>{t('sandbox.fun')}</CardLabel>
            <p data-testid="sandbox-fun" className="text-lg font-semibold tabular-nums text-accent">
              <Money cents={split.funCents} currency={currency} locale={locale} />
            </p>
          </div>
        </div>
      </Card>

      <Card stagger={4}>
        <CardTitle>{t('sandbox.afterXMonths')}</CardTitle>

        <MonthsSlider id="sandbox-months" months={months} onChange={setMonths} />

        <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-3">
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
            <p data-testid="sandbox-fun-after" className="text-lg font-semibold tabular-nums text-accent">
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
