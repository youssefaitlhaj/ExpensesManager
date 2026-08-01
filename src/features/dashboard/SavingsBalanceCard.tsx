import { Link } from 'react-router-dom'
import { Money } from '@/components/Money'
import { Card, CardTitle } from '@/components/Card'
import { monthLabel, type MonthKey } from '@/lib/dates'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'

type Props = {
  month: MonthKey
  currency: string
  locale: string
}

export function SavingsBalanceCard({ month, currency, locale }: Props) {
  const { data: balance, isLoading } = useSavingsBalance(month)

  if (isLoading || !balance) return null

  return (
    <Card stagger={3}>
      <CardTitle
        action={
          <Link
            to={`/savings?month=${month}`}
            className="text-xs font-medium text-accent transition hover:text-accent-soft"
          >
            Manage
          </Link>
        }
      >
        Savings balance
      </CardTitle>

      <p data-testid="dash-balance-total" className="text-3xl font-semibold tabular-nums text-good">
        <Money cents={balance.total_cents} currency={currency} locale={locale} animate />
      </p>

      <div className="flex gap-6 text-xs text-muted">
        <span>
          Accrued{' '}
          <span className="font-medium text-ink">
            <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
          </span>
        </span>
        <span>
          Manual{' '}
          <span className="font-medium text-ink">
            <Money cents={balance.manual_cents} currency={currency} locale={locale} />
          </span>
        </span>
      </div>

      {balance.current_month_cents > 0 && (
        <p className="text-xs text-muted">
          Includes{' '}
          <Money
            cents={balance.current_month_cents}
            currency={currency}
            locale={locale}
            className="font-medium text-ink"
          />{' '}
          from {monthLabel(month, locale)} — still moving as you spend.
        </p>
      )}
    </Card>
  )
}
