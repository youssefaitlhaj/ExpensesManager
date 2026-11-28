import { Link } from 'react-router-dom'
import { Money } from '@/components/Money'
import { Card, CardTitle } from '@/components/Card'
import { monthLabel, type MonthKey } from '@/lib/dates'
import { useTranslation } from '@/lib/i18n'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'

type Props = {
  month: MonthKey
  currency: string
  locale: string
}

export function SavingsBalanceCard({ month, currency, locale }: Props) {
  const { t } = useTranslation()
  const { data: balance, isLoading } = useSavingsBalance(month)

  if (isLoading || !balance) return null

  return (
    <Card stagger={3}>
      <CardTitle
        action={
          <Link
            to={`/savings?month=${month}`}
            className="text-xs font-medium text-accent-ink transition hover:text-accent-ink/80"
          >
            {t('settings.manage')}
          </Link>
        }
      >
        {t('dashboard.savingsBalance')}
      </CardTitle>

      <p data-testid="dash-balance-total" className="text-3xl font-semibold tabular-nums text-good">
        <Money cents={balance.total_cents} currency={currency} locale={locale} animate />
      </p>

      <div className="flex gap-6 text-xs text-muted">
        <span>
          {t('dashboard.accrued')}{' '}
          <span className="font-medium text-ink">
            <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
          </span>
        </span>
        <span>
          {t('dashboard.manual')}{' '}
          <span className="font-medium text-ink">
            <Money cents={balance.manual_cents} currency={currency} locale={locale} />
          </span>
        </span>
      </div>

      {balance.current_month_cents > 0 && (
        <p className="text-xs text-muted">
          {t('dashboard.includesPrefix')}{' '}
          <Money
            cents={balance.current_month_cents}
            currency={currency}
            locale={locale}
            className="font-medium text-ink"
          />{' '}
          {t('dashboard.includesSuffix', { month: monthLabel(month, locale) })}
        </p>
      )}
    </Card>
  )
}
