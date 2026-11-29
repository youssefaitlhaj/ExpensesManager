import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card } from '@/components/Card'
import { Money } from '@/components/Money'
import { Segmented } from '@/components/Segmented'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { sumCents } from '@/lib/money'
import { LoansPage } from '@/features/loans/LoansPage'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import { currentMonthKey, monthLabel, todayISO } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import type { RecurringRule } from '@/lib/types'
import { useRecurringRules, useDeleteRule } from './useRecurringRules'
import { RecurringForm } from './RecurringForm'
import { monthlyEquivalentCents, scheduleSummary } from './schedule'

/** The bank filter's value for rules with no bank; no bank name is empty. */
const NO_BANK = '\u0000none'

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })
/** Banks A–Z, with "No bank" last. */
const byBank = (a: string, b: string, noBank: string) => (a === noBank ? 1 : b === noBank ? -1 : byText(a, b))

/** Rules bucketed by `keyOf`, buckets ordered by `compare`, rules A–Z inside each. */
function groupBy(rules: RecurringRule[], keyOf: (r: RecurringRule) => string, compare: (a: string, b: string) => number) {
  const buckets = new Map<string, RecurringRule[]>()
  for (const r of rules) buckets.set(keyOf(r), [...(buckets.get(keyOf(r)) ?? []), r])
  return [...buckets]
    .sort(([a], [b]) => compare(a, b))
    .map(([key, list]) => ({ key, rules: list.sort((a, b) => byText(a.label, b.label)) }))
}

export function RecurringPage() {
  const { t, language } = useTranslation()
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)
  const [search, setSearch] = useState('')
  const [bankFilter, setBankFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [sort, setSort] = useState<'name' | 'category' | 'bank'>('name')

  const [params, setParams] = useSearchParams()
  const show: 'all' | 'loans' = params.get('show') === 'loans' ? 'loans' : 'all'
  const setShow = (next: 'all' | 'loans') =>
    setParams((p) => {
      const out = new URLSearchParams(p)
      if (next === 'loans') out.set('show', 'loans')
      else out.delete('show')
      return out
    }, { replace: true })

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">{t('recurring.loadError')}</p>

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? t('recurring.unknown')
  const bankOf = (rule: RecurringRule) => rule.bank ?? t('recurring.noBank')
  const all = rules ?? []
  const banks = [...new Set(all.map((r) => r.bank).filter((b): b is string => !!b))].sort(byText)
  const hasUnbanked = all.some((r) => !r.bank)

  const needle = search.trim().toLowerCase()
  const visible = all.filter(
    (r) =>
      (!needle || r.label.toLowerCase().includes(needle)) &&
      (!bankFilter || (bankFilter === NO_BANK ? !r.bank : r.bank === bankFilter)) &&
      (!categoryFilter || r.category_id === categoryFilter),
  )
  const filtering = needle !== '' || bankFilter !== '' || categoryFilter !== ''
  // Non-monthly rules count at their monthly average, as Loans does.
  const monthlyOf = (list: RecurringRule[]) => sumCents(list.filter((r) => r.is_active).map(monthlyEquivalentCents))
  const monthlyTotal = monthlyOf(visible)
  const bankTotals = groupBy(visible, bankOf, (a, b) => byBank(a, b, t('recurring.noBank')))
  const groups =
    sort === 'name'
      ? [{ key: '', rules: [...visible].sort((a, b) => byText(a.label, b.label)) }]
      : sort === 'bank'
        ? bankTotals
        : groupBy(visible, (r) => nameOf(r.category_id), byText)
  const money = (cents: number) => <Money cents={cents} currency={settings.currency} locale={settings.locale} />

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('recurring.pageTitle')}
        action={
          show === 'all' && (
            <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
              {t('recurring.add')}
            </Button>
          )
        }
      />

      {/* Loans are recurring rules flagged as loans, so they live here, one
          switch away, rather than on a page of their own. */}
      <Segmented
        label={t('recurring.show')}
        value={show}
        onChange={setShow}
        options={[
          { value: 'all', label: `${t('recurring.all')} · ${rules?.length ?? 0}` },
          { value: 'loans', label: `${t('loans.title')} · ${rules?.filter((r) => r.is_loan).length ?? 0}` },
        ]}
      />

      {show === 'loans' ? (
        <LoansPage embedded />
      ) : rules?.length === 0 ? (
        <EmptyState
          title={t('recurring.noRules')}
          description={t('recurring.noRulesDescription')}
          action={<Button onClick={() => setEditing('new')}>{t('recurring.addRule')}</Button>}
        />
      ) : (
        <>
        <Card stagger={1}>
          <p className="text-[12.5px] font-medium text-muted">{t('recurring.total')}</p>
          <p data-testid="recurring-total" className="text-[30px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">
            {money(monthlyTotal)}
            <span className="text-[15px] font-medium text-muted"> {t('recurring.perMonth')}</span>
          </p>
          <p className="text-[13px] text-muted">{t('recurring.totalHint')}</p>
          {/* A filtered view answers "how much leaves each account for this?". */}
          {filtering && bankTotals.length > 1 && (
            <div className="mt-1 border-t border-line pt-2">
              <p className="text-[12.5px] font-medium text-muted">{t('recurring.byBank')}</p>
              <ul data-testid="recurring-bank-totals" className="flex flex-col gap-1 text-sm">
                {bankTotals.map((g) => (
                  <li key={g.key} className="flex justify-between gap-3">
                    <span className="truncate">{g.key}</span>
                    <span className="tabular-nums">{money(monthlyOf(g.rules))}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <div className="flex flex-col gap-2">
          <Input
            type="search"
            label={t('recurring.searchLabel')}
            hideLabel
            placeholder={t('recurring.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="flex gap-2">
            {banks.length > 0 && (
              <div className="min-w-0 flex-1">
                <Select
                  label={t('recurring.filterByBank')}
                  hideLabel
                  value={bankFilter}
                  onChange={setBankFilter}
                  className="w-full"
                  options={[
                    { value: '', label: t('recurring.allBanks') },
                    ...banks.map((b) => ({ value: b, label: b })),
                    ...(hasUnbanked ? [{ value: NO_BANK, label: t('recurring.noBank') }] : []),
                  ]}
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <Select
                label={t('recurring.filterByCategory')}
                hideLabel
                value={categoryFilter}
                onChange={setCategoryFilter}
                className="w-full"
                options={[
                  { value: '', label: t('recurring.allCategories') },
                  ...(categories ?? []).map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
          </div>
          <Segmented
            label={t('recurring.sortBy')}
            value={sort}
            onChange={setSort}
            options={[
              { value: 'name', label: t('recurring.sortName') },
              { value: 'category', label: t('recurring.sortCategory') },
              { value: 'bank', label: t('recurring.sortBank') },
            ]}
          />
        </div>

        {visible.length === 0 ? (
          <EmptyState title={t('recurring.noMatches')} description={t('recurring.noMatchesDescription')} />
        ) : (
          groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-1.5">
              {group.key && (
                <h3 className="flex justify-between gap-3 px-1 text-[12.5px] font-medium text-muted">
                  <span className="truncate">{group.key}</span>
                  <span className="tabular-nums">
                    {money(monthlyOf(group.rules))} {t('recurring.perMonth')}
                  </span>
                </h3>
              )}
              <Card variant="flush">
                <ul className="divide-y divide-line">
                  {group.rules.map((rule) => (
                    <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">
                          {rule.label}
                          {!rule.is_active && <span className="ml-2 text-xs text-muted">{t('recurring.paused')}</span>}
                        </p>
                        <p className="text-xs text-muted">
                          {nameOf(rule.category_id)} · {rule.bank && <>{rule.bank} · </>}
                          {scheduleSummary(rule, t, localeForLanguage(language), todayISO())}
                          {rule.end_month && (
                            <span className={rule.end_month < currentMonthKey() ? 'text-bad' : ''}>
                              {' '}
                              · {rule.end_month < currentMonthKey() ? t('recurring.ended') : t('recurring.ends')}{' '}
                              {monthLabel(rule.end_month, settings.locale)}
                            </span>
                          )}
                        </p>
                      </div>
                      <Money
                        cents={rule.amount_cents}
                        currency={settings.currency}
                        locale={settings.locale}
                        className="text-sm font-medium tabular-nums"
                      />
                      <RowAction onClick={() => setEditing(rule)}>{t('common.edit')}</RowAction>
                      <RowAction tone="destructive" onClick={() => setPendingDelete(rule)}>
                        {t('common.delete')}
                      </RowAction>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          ))
        )}
        </>
      )}

      <p className="text-xs text-muted">{t('recurring.deleteHint')}</p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? t('recurring.newRule') : t('recurring.editRule')}
        onClose={() => setEditing(null)}
      >
        <RecurringForm rule={editing && editing !== 'new' ? editing : undefined} onDone={() => setEditing(null)} />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('recurring.deleteConfirmTitle')}
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={settings.currency} locale={settings.locale} />.{' '}
              {t('recurring.deleteConfirmDescription')}
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
