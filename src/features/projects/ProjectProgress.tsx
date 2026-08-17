import { Money } from '@/components/Money'
import { Card, CardLabel } from '@/components/Card'
import { projectProgress, type ProjectStatus } from '@/domain/projectProgress'

const BAR_COLOR: Record<ProjectStatus, string> = {
  none: 'bg-slate-300',
  ok: 'bg-accent',
  warning: 'bg-warn',
  complete: 'bg-good',
  over: 'bg-bad',
}

type Props = {
  name: string
  spentCents: number
  targetCents: number | null
  currency: string
  locale: string
  /** Oldest and newest expense dates, when the project has any. */
  range?: { from: string; to: string }
}

export function ProjectProgress({
  name,
  spentCents,
  targetCents,
  currency,
  locale,
  range,
}: Props) {
  const { status, percent, remaining_cents, over_cents } = projectProgress(spentCents, targetCents)
  const pct = Math.round(percent)

  const formatDay = (day: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(`${day}T00:00:00`),
    )

  return (
    <Card stagger={1}>
      <div className="flex items-baseline justify-between gap-3">
        <CardLabel>Spent so far</CardLabel>
        {targetCents != null && (
          <span className="text-xs tabular-nums text-muted">{pct}% of target</span>
        )}
      </div>

      <Money
        cents={spentCents}
        currency={currency}
        locale={locale}
        animate
        className="text-3xl font-semibold tabular-nums"
      />

      {targetCents != null && (
        <>
          <div
            role="progressbar"
            aria-label={`${name} target usage`}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            data-level={status}
            className="h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[status]}`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>

          <div className="flex justify-between text-sm">
            <span className="text-muted">
              Target <Money cents={targetCents} currency={currency} locale={locale} />
            </span>
            {status === 'over' ? (
              <span className="font-medium text-bad">
                <Money cents={over_cents} currency={currency} locale={locale} /> over
              </span>
            ) : status === 'complete' ? (
              <span className="font-medium text-good">Target reached</span>
            ) : (
              <span className="font-medium text-ink">
                <Money cents={remaining_cents ?? 0} currency={currency} locale={locale} /> left
              </span>
            )}
          </div>
        </>
      )}

      {range && (
        <p className="border-t border-slate-100 pt-3 text-xs text-muted">
          {range.from === range.to
            ? formatDay(range.from)
            : `${formatDay(range.from)} — ${formatDay(range.to)}`}
        </p>
      )}
    </Card>
  )
}
