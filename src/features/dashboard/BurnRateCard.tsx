import { Money } from '@/components/Money'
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
  })

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Pace</h2>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Per day so far</p>
          <p data-testid="daily-burn" className="text-base font-semibold tabular-nums">
            <Money cents={burn.dailyBurnCents} currency={currency} locale={locale} />
          </p>
        </div>

        {burn.phase !== 'past' && (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted" title="Your fun money spread over the days left">
              Safe per day
            </p>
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
            <p className="text-xs uppercase tracking-wide text-muted">
              {burn.phase === 'past' ? 'Month total' : 'Projected'}
            </p>
            <p
              data-testid="projected"
              className={`text-base font-semibold tabular-nums ${burn.isOverPace ? 'text-bad' : 'text-ink'}`}
            >
              <Money cents={burn.projectedTotalCents} currency={currency} locale={locale} />
            </p>
          </div>
        )}

        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Days left</p>
          <p data-testid="days-remaining" className="text-base font-semibold tabular-nums">
            {burn.daysRemaining}
          </p>
        </div>
      </div>

      {burn.isOverPace && (
        <p role="status" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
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
    </section>
  )
}
