import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Segmented } from '@/components/Segmented'
import { Sheet } from '@/components/Sheet'
import { formatMoney, formatPerCurrency } from '@/lib/money'
import { useTranslation } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import type { DebtWithRepayments } from '@/lib/types'
import { remainingCents, useDebts } from './useDebts'
import { DebtForm } from './DebtForm'

/**
 * Lent & borrowed: what people owe you and what you owe them. Totals are per
 * currency and never converted, and none of it reaches budgets, charts or any
 * statistic elsewhere in the app.
 */
export function DebtsPage() {
  const { t } = useTranslation()
  const { data: debts, isLoading, error } = useDebts()
  const { data: settings } = useSettings()
  const [adding, setAdding] = useState(false)
  const [params, setParams] = useSearchParams()
  const show: 'open' | 'settled' = params.get('show') === 'settled' ? 'settled' : 'open'

  if (isLoading || !settings) return <PageSkeleton rows={3} />
  if (error) return <p role="alert" className="text-bad">{t('debts.loadError')}</p>

  const all = debts ?? []
  const open = all.filter((d) => remainingCents(d) > 0)
  const settled = all.filter((d) => remainingCents(d) <= 0)
  const owed = new Map<string, number>()
  const owe = new Map<string, number>()
  for (const d of open) {
    const target = d.direction === 'lent' ? owed : owe
    target.set(d.currency, (target.get(d.currency) ?? 0) + remainingCents(d))
  }
  const owedPeople = new Set(open.filter((d) => d.direction === 'lent').map((d) => d.person)).size
  const owePeople = new Set(open.filter((d) => d.direction === 'borrowed').map((d) => d.person)).size
  const shown = show === 'settled' ? settled : open

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('nav.debts')}
        action={
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            {t('recurring.add')}
          </Button>
        }
      />

      <Card stagger={1} className="!grid grid-cols-2 gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[12.5px] font-medium text-muted">{t('debts.owedToYou')}</span>
          <span data-testid="owed-to-you" className="text-xl font-semibold tracking-tight tabular-nums text-good">
            {formatPerCurrency(owed, settings.currency, settings.locale)}
          </span>
          <span className="text-[13px] text-muted">
            {owedPeople === 0 ? t('debts.nobodyOwesYou') : t('debts.people', { count: owedPeople })}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[12.5px] font-medium text-muted">{t('debts.youOwe')}</span>
          <span data-testid="you-owe" className="text-xl font-semibold tracking-tight tabular-nums text-warn-text">
            {formatPerCurrency(owe, settings.currency, settings.locale)}
          </span>
          <span className="text-[13px] text-muted">
            {owePeople === 0 ? t('debts.youOweNobody') : t('debts.toPeople', { count: owePeople })}
          </span>
        </div>
        <p className="col-span-2 border-t border-line pt-3 text-xs text-muted">{t('debts.keptApart')}</p>
      </Card>

      <Segmented
        label={t('recurring.show')}
        value={show}
        onChange={(next) => setParams(next === 'settled' ? { show: 'settled' } : {}, { replace: true })}
        options={[
          { value: 'open', label: `${t('debts.open')} · ${open.length}` },
          { value: 'settled', label: `${t('debts.settled')} · ${settled.length}` },
        ]}
      />

      {shown.length === 0 ? (
        <EmptyState
          title={show === 'settled' ? t('debts.noneSettled') : t('debts.allSquare')}
          description={show === 'settled' ? t('debts.noneSettledHint') : t('debts.allSquareHint')}
          action={show === 'open' ? <Button onClick={() => setAdding(true)}>{t('debts.add')}</Button> : undefined}
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface shadow-card">
          {shown.map((d) => (
            <DebtRow key={d.id} debt={d} locale={settings.locale} />
          ))}
        </ul>
      )}

      <Sheet open={adding} title={t('debts.add')} onClose={() => setAdding(false)}>
        {adding && <DebtForm onDone={() => setAdding(false)} />}
      </Sheet>
    </section>
  )
}

function DebtRow({ debt, locale }: { debt: DebtWithRepayments; locale: string }) {
  const { t } = useTranslation()
  const left = remainingCents(debt)
  const settled = left <= 0
  const lent = debt.direction === 'lent'
  const tone = settled ? 'text-muted' : lent ? 'text-good' : 'text-warn-text'
  const tile = settled ? 'bg-surface-2 text-muted' : lent ? 'bg-good/10 text-good' : 'bg-warn/15 text-warn-text'
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(new Date(`${debt.occurred_on}T00:00:00`))

  return (
    <li>
      <Link to={`/debts/${debt.id}`} className="flex min-h-[64px] items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
        <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-sm font-semibold ${tile}`}>
          {debt.person.charAt(0).toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-medium">{debt.person}</span>
          <span className="truncate text-[13px] text-muted">
            {[lent ? t('debts.youLent') : t('debts.youBorrowed'), debt.note, date].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="flex flex-col items-end gap-0.5">
          <span className={`text-[15px] font-semibold tabular-nums ${tone}`}>
            {formatMoney(settled ? debt.amount_cents : left, debt.currency, locale)}
          </span>
          <span className="text-xs text-muted">
            {settled
              ? t('debts.settled')
              : left < debt.amount_cents
                ? t('debts.leftOf', { amount: formatMoney(debt.amount_cents, debt.currency, locale) })
                : lent
                  ? t('debts.owedToYouShort')
                  : t('debts.youOweShort')}
          </span>
        </span>
      </Link>
    </li>
  )
}
