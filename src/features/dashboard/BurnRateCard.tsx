import { Money } from '@/components/Money'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { computeBurnRate } from '@/domain/burnRate'
import type { DashboardPayload } from '@/lib/types'

export function BurnRateCard({ data, today = new Date() }: { data: DashboardPayload; today?: Date }) {
  const { currency, locale } = data

  const burn = computeBurnRate({
    month: data.month,
    today,
    salaryCents: data.salary_cents,
    spentCents: data.spent_cents,
    savePercent: data.save_percent,
    // Keeps "Safe per day" consistent with the dashboard's own Monthly Fun
    // figure, which anticipates budgeted-but-unspent essential categories
    // rather than recomputing a split from actual spend alone.
    funCentsOverride: data.fun_cents,
  })

  return (
    <Card stagger={2}>
      <CardTitle>Pace</CardTitle>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <CardLabel>Per day so far</CardLabel>
          <p data-testid="daily-burn" className="text-base font-semibold tabular-nums">
            <Money cents={burn.dailyBurnCents} currency={currency} locale={locale} />
          </p>
        </div>

        {burn.phase !== 'past' && (
          <div>
            <CardLabel title="Your fun money spread over the days left">Safe per day</CardLabel>
            <p
              data-testid="safe-per-day"
              className={`text-base font-semibold tabular-nums ${
                burn.safePerDayCents === 0 ? 'text-bad' : 'text-good'
              }`}
            >
              <Money cents={burn.safePerDayCents} currency={currency} locale={locale} />
            </p>
          </div>
        )}

        {burn.phase !== 'future' && (
          <div>
            <CardLabel>{burn.phase === 'past' ? 'Month total' : 'Projected'}</CardLabel>
            <p
              data-testid="projected"
              className={`text-base font-semibold tabular-nums ${burn.isOverPace ? 'text-bad' : 'text-ink'}`}
            >
              <Money cents={burn.projectedTotalCents} currency={currency} locale={locale} />
            </p>
          </div>
        )}

        <div>
          <CardLabel>Days left</CardLabel>
          <p data-testid="days-remaining" className="text-base font-semibold tabular-nums">
            {burn.daysRemaining}
          </p>
        </div>
      </div>

      {burn.isOverPace && (
        <p role="status" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          At this pace you finish the month over budget by{' '}
          <Money
            cents={burn.projectedTotalCents - data.salary_cents}
            currency={currency}
            locale={locale}
            className="font-medium"
          />
          , leaving nothing to save.
        </p>
      )}
    </Card>
  )
}
