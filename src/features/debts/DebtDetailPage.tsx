import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Sheet } from '@/components/Sheet'
import { formatMoney } from '@/lib/money'
import { useTranslation } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import { remainingCents, repaidCents, useDebt } from './useDebts'
import { DebtForm } from './DebtForm'
import { RepaymentForm } from './RepaymentForm'

/** One person's loan: what's left, its history, and recording repayments. */
export function DebtDetailPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: debt, isLoading } = useDebt(id)
  const { data: settings } = useSettings()
  const [sheet, setSheet] = useState<'edit' | 'repay' | null>(null)

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (!debt) {
    return (
      <section className="flex flex-col gap-4">
        <PageHeader title={t('nav.debts')} backTo="/debts" />
        <p className="text-muted">{t('debts.notFound')}</p>
      </section>
    )
  }

  const money = (cents: number) => formatMoney(cents, debt.currency, settings.locale)
  const left = remainingCents(debt)
  const repaid = repaidCents(debt)
  const settled = left <= 0
  const lent = debt.direction === 'lent'
  const day = (iso: string) =>
    new Intl.DateTimeFormat(settings.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(`${iso}T00:00:00`),
    )

  const headline = lent
    ? settled
      ? t('debts.paidYouBack', { person: debt.person })
      : t('debts.owesYou', { person: debt.person })
    : settled
      ? t('debts.youPaidBack', { person: debt.person })
      : t('debts.youOwePerson', { person: debt.person })

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={debt.person} backTo="/debts" />

      <Card stagger={1}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12.5px] font-medium text-muted">{headline}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${settled ? 'bg-good/10 text-good' : 'bg-surface-2 text-muted'}`}>
            {settled ? t('debts.settled') : t('debts.open')}
          </span>
        </div>
        <p
          data-testid="debt-left"
          className={`text-[34px] font-semibold leading-tight tracking-[-0.03em] tabular-nums ${
            settled ? 'text-ink' : lent ? 'text-good' : 'text-warn-text'
          }`}
        >
          {money(settled ? debt.amount_cents : left)}
        </p>
        <p className="text-[13px] text-muted">
          {settled
            ? t('debts.allPaidBack', { amount: money(debt.amount_cents) })
            : repaid > 0
              ? t('debts.leftOfPaid', { total: money(debt.amount_cents), paid: money(repaid) })
              : t('debts.leftOf', { amount: money(debt.amount_cents) })}{' '}
          · {debt.currency}
        </p>
        <div
          role="progressbar"
          aria-label={t('debts.paidBack')}
          aria-valuenow={Math.round((repaid / debt.amount_cents) * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 overflow-hidden rounded-full bg-surface-2"
        >
          <div className="h-full rounded-full bg-good transition-[width] duration-700" style={{ width: `${Math.min(100, (repaid / debt.amount_cents) * 100)}%` }} />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {!settled && (
            <Button size="sm" onClick={() => setSheet('repay')}>
              {t('debts.recordRepayment')}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => setSheet('edit')}>
            {t('common.edit')}
          </Button>
        </div>
      </Card>

      <h2 className="mx-1 mt-2 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-muted">{t('debts.history')}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface shadow-card">
        <li className="flex min-h-[58px] items-center gap-3 px-4 py-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[15px] font-medium">
              {lent ? t('debts.lentTo', { person: debt.person }) : t('debts.borrowedFrom', { person: debt.person })}
              {debt.note ? ` · ${debt.note}` : ''}
            </span>
            <span className="text-[13px] text-muted">{day(debt.occurred_on)}</span>
          </span>
          <span className="text-[15px] font-semibold tabular-nums">{money(debt.amount_cents)}</span>
        </li>
        {[...debt.debt_repayments]
          .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on))
          .map((r) => (
            <li key={r.id} className="flex min-h-[58px] items-center gap-3 px-4 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-medium">
                  {lent ? t('debts.paidYouBack', { person: debt.person }) : t('debts.youPaidBack', { person: debt.person })}
                </span>
                <span className="text-[13px] text-muted">{day(r.occurred_on)}</span>
              </span>
              <span className="text-[15px] font-semibold tabular-nums text-good">−{money(r.amount_cents)}</span>
            </li>
          ))}
      </ul>

      <Sheet open={sheet === 'edit'} title={t('common.edit')} onClose={() => setSheet(null)}>
        {sheet === 'edit' && <DebtForm debt={debt} onDone={() => setSheet(null)} onDeleted={() => navigate('/debts')} />}
      </Sheet>
      <Sheet open={sheet === 'repay'} title={t('debts.recordRepayment')} onClose={() => setSheet(null)}>
        {sheet === 'repay' && <RepaymentForm debt={debt} locale={settings.locale} onDone={() => setSheet(null)} />}
      </Sheet>
    </section>
  )
}
