import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Card, CardTitle } from '@/components/Card'
import { parseAmount, sumCents } from '@/lib/money'
import { addMonths, monthLabel } from '@/lib/dates'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import { useBudgets, useSetBudget, useCopyBudgets } from './useBudgets'
import { useFunBudget, useSetFunBudget } from './useFunBudget'
import { useMonthDashboard } from '@/features/dashboard/useMonthDashboard'
import { budgetLevel, budgetPercent } from '@/domain/budgetStatus'

const BAR_COLOR = { ok: 'bg-accent', warning: 'bg-warn', over: 'bg-bad', none: 'bg-line-strong' } as const

/** A budget's progress bar: accent while comfortable, amber near the limit, red over it. */
function Bar({ spent, budget, label }: { spent: number; budget: number; label: string }) {
  const level = budgetLevel(spent, budget)
  const pct = Math.round(budgetPercent(spent, budget))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 overflow-hidden rounded-full bg-surface-2"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[level]}`}
        style={{ width: `${Math.min(100, pct)}%` }}
      />
    </div>
  )
}

export function BudgetsPage() {
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { data: dashboard } = useMonthDashboard(month)
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const { data: budgets, isLoading, error } = useBudgets(month)
  const { data: funBudget } = useFunBudget(month)
  const setBudget = useSetBudget()
  const setFunBudget = useSetFunBudget()
  const copyBudgets = useCopyBudgets()

  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [funBudgetDraft, setFunBudgetDraft] = useState('')
  const [funBudgetError, setFunBudgetError] = useState('')

  // Fun-flagged categories are budgeted collectively by the Monthly Fun
  // allowance shown on the dashboard, not by an amount set here per category.
  const budgetableCategories = categories?.filter((c) => !c.is_fun) ?? []

  // Effect deps must be primitives, not the raw arrays: useBudgets/useCategories
  // can return a fresh array reference on every render (e.g. under test mocks,
  // or a query that revalidates without changing content), and depending on
  // those references directly would re-run this effect — and therefore
  // setDrafts — on every single render, looping forever.
  const budgetsSignature = budgets
    ? budgets.map((b) => `${b.category_id}:${b.amount_cents}`).join(',')
    : ''
  const categoriesSignature = budgetableCategories.map((c) => c.id).join(',')

  useEffect(() => {
    if (!budgets || !categories) return
    const next: Record<string, string> = {}
    for (const category of budgetableCategories) {
      const existing = budgets.find((b) => b.category_id === category.id)
      next[category.id] = existing ? (existing.amount_cents / 100).toFixed(2) : ''
    }
    setDrafts(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, budgetsSignature, categoriesSignature])

  useEffect(() => {
    setFunBudgetDraft(funBudget != null ? (funBudget / 100).toFixed(2) : '')
  }, [month, funBudget])

  if (isLoading || !settings || !categories) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">{t('budgets.loadError')}</p>

  const previous = addMonths(month, -1)

  // Archiving a category hides it from this list (it comes from useCategories,
  // which filters to live categories) but does not delete its budget row —
  // there is no "unarchive" yet, so the row is left in place rather than
  // destroyed in case that changes. Excluding fun categories the same way
  // covers a category flagged fun after already having a budget row: the row
  // is left in place but never shown or totaled.
  const budgetableCategoryIds = new Set(budgetableCategories.map((c) => c.id))
  const visibleBudgets = (budgets ?? []).filter((b) => budgetableCategoryIds.has(b.category_id))

  // Budgets save on blur so a whole month can be filled in without hunting for a button.
  const commit = async (categoryId: string) => {
    const raw = drafts[categoryId] ?? ''
    setErrors((e) => ({ ...e, [categoryId]: '' }))

    let cents = 0
    if (raw.trim() !== '') {
      try {
        cents = parseAmount(raw, settings.currency)
      } catch (err) {
        setErrors((e) => ({ ...e, [categoryId]: (err as Error).message }))
        return
      }
    }

    const existing = budgets?.find((b) => b.category_id === categoryId)
    const unchanged = (existing?.amount_cents ?? 0) === cents
    if (unchanged) return

    try {
      await setBudget.mutateAsync({ month, categoryId, amountCents: cents })
    } catch (err) {
      setErrors((e) => ({ ...e, [categoryId]: mapDbError(err) }))
    }
  }

  // Overrides the auto-computed Monthly Fun allowance shown on the
  // dashboard; blank or zero clears the override back to the recommended
  // split, the same "absence means default" convention as per-category
  // budgets above.
  const commitFunBudget = async () => {
    const raw = funBudgetDraft.trim()
    setFunBudgetError('')

    let cents = 0
    if (raw !== '') {
      try {
        cents = parseAmount(raw, settings.currency)
      } catch (err) {
        setFunBudgetError((err as Error).message)
        return
      }
    }

    const unchanged = (funBudget ?? 0) === cents
    if (unchanged) return

    try {
      await setFunBudget.mutateAsync({ month, amountCents: cents })
    } catch (err) {
      setFunBudgetError(mapDbError(err))
    }
  }

  const onCopy = async () => {
    setNotice(null)
    const copied = await copyBudgets.mutateAsync({ from: previous, to: month })
    // `undefined` means the copy is queued offline: the source month is read
    // as part of the write, so there is no count to report until it runs.
    if (copied === undefined) {
      setNotice(t('budgets.copyQueued'))
      return
    }
    setNotice(
      copied === 0
        ? t('budgets.noneCopied', { month: monthLabel(previous, settings.locale) })
        : t('budgets.copiedCount', { count: copied }),
    )
  }

  // Spent so far against each budget, from the same figures Home uses.
  const spentOf = (id: string) => dashboard?.categories.find((c) => c.category_id === id)?.spent_cents ?? 0
  const budgetOf = (id: string) => visibleBudgets.find((b) => b.category_id === id)?.amount_cents ?? 0
  const totalBudgeted = sumCents(visibleBudgets.map((b) => b.amount_cents))
  const spentBudgeted = sumCents(visibleBudgets.map((b) => spentOf(b.category_id)))

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t('budgets.title')} />

      <Card stagger={1}>
        <div>
          <p className="text-[12.5px] font-medium text-muted">{t('budgets.spentOfBudgeted')}</p>
          <p className="mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">
            <Money cents={spentBudgeted} currency={settings.currency} locale={settings.locale} />{' '}
            <span className="text-base font-medium text-muted">
              {t('budgets.of')}{' '}
              <span data-testid="budget-total">
                <Money cents={totalBudgeted} currency={settings.currency} locale={settings.locale} />
              </span>
            </span>
          </p>
        </div>
        <Bar spent={spentBudgeted} budget={totalBudgeted} label={t('budgets.spentOfBudgeted')} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <p className="text-xs text-muted">{t('budgets.perMonthHint')}</p>
          <Button size="sm" variant="secondary" onClick={onCopy} disabled={copyBudgets.isPending}>
            {t('budgets.copyFrom', { month: monthLabel(previous, settings.locale) })}
          </Button>
        </div>
      </Card>

      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}

      <Card stagger={2} className="border-highlight/60">
        <CardTitle>{t('budgets.funBudget')}</CardTitle>
        <p className="text-sm text-muted">{t('budgets.funBudgetHint')}</p>
        {dashboard && (
          <div className="flex flex-col gap-2">
            <p className="text-sm tabular-nums">
              <span className="font-semibold">
                <Money cents={dashboard.fun_spent_cents} currency={settings.currency} locale={settings.locale} />
              </span>{' '}
              <span className="text-muted">{t('budgets.spentOnFun')}</span>
            </p>
            {dashboard.fun_budget_cents ? (
              <Bar spent={dashboard.fun_spent_cents} budget={dashboard.fun_budget_cents} label={t('budgets.funBudget')} />
            ) : null}
          </div>
        )}
        <Input
          label={t('expenses.amount')}
          inputMode="decimal"
          placeholder={t('budgets.recommendedSplit')}
          value={funBudgetDraft}
          error={funBudgetError ? t(funBudgetError as TranslationKey) : undefined}
          onChange={(e) => setFunBudgetDraft(e.target.value)}
          onBlur={commitFunBudget}
        />
      </Card>

      <Card variant="flush">
        <ul className="divide-y divide-line">
          {budgetableCategories.map((category) => (
            <li key={category.id} className="flex flex-col gap-2 px-4 py-3.5">
              <div className="flex items-center gap-3">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: category.color }}
                aria-hidden="true"
              />
              <label htmlFor={`budget-${category.id}`} className="flex-1 text-sm">
                {category.name}
              </label>
              <div className="flex flex-col items-end">
                <input
                  id={`budget-${category.id}`}
                  aria-label={t('budgets.categoryBudget', { name: category.name })}
                  inputMode="decimal"
                  placeholder="—"
                  value={drafts[category.id] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [category.id]: e.target.value }))}
                  onBlur={() => commit(category.id)}
                  className="h-10 w-28 rounded-lg border border-line-strong bg-surface px-3 text-right text-base tabular-nums focus:border-accent-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30"
                />
                {errors[category.id] && (
                  <span role="alert" className="text-xs text-bad">{t(errors[category.id] as TranslationKey)}</span>
                )}
              </div>
              </div>
              {budgetOf(category.id) > 0 && (
                <div className="flex items-center gap-2.5">
                  <div className="flex-1">
                    <Bar
                      spent={spentOf(category.id)}
                      budget={budgetOf(category.id)}
                      label={t('dashboard.categoryBudgetUsage', { name: category.name })}
                    />
                  </div>
                  <span className="w-28 text-right text-xs tabular-nums text-muted">
                    <Money cents={spentOf(category.id)} currency={settings.currency} locale={settings.locale} /> {t('budgets.spent')}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

    </section>
  )
}
