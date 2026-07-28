import { Money } from '@/components/Money'
import type { DashboardPayload } from '@/lib/types'

function Figure({
  label,
  cents,
  currency,
  locale,
  testId,
  tone,
}: {
  label: string
  cents: number
  currency: string
  locale: string
  testId: string
  tone?: 'good' | 'bad'
}) {
  const toneClass = tone === 'bad' ? 'text-bad' : tone === 'good' ? 'text-good' : 'text-ink'
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p data-testid={testId} className={`text-lg font-semibold tabular-nums ${toneClass}`}>
        <Money cents={cents} currency={currency} locale={locale} />
      </p>
    </div>
  )
}

export function SummaryCard({ data }: { data: DashboardPayload }) {
  const { currency, locale, save_percent: savePercent } = data
  const funPercent = 100 - savePercent
  const hasSplit = data.remaining_cents > 0

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid grid-cols-3 gap-4">
        <Figure label="Salary" cents={data.salary_cents} currency={currency} locale={locale} testId="summary-salary" />
        <Figure label="Spent" cents={data.spent_cents} currency={currency} locale={locale} testId="summary-spent" />
        <Figure
          label="Remaining"
          cents={data.remaining_cents}
          currency={currency}
          locale={locale}
          testId="summary-remaining"
          tone={data.remaining_cents < 0 ? 'bad' : undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <Figure
          label={`Monthly Saving (${savePercent}%)`}
          cents={data.save_cents}
          currency={currency}
          locale={locale}
          testId="summary-save"
          tone="good"
        />
        <Figure
          label={`Monthly Fun (${funPercent}%)`}
          cents={data.fun_cents}
          currency={currency}
          locale={locale}
          testId="summary-fun"
        />
      </div>

      {hasSplit && (
        <div
          role="img"
          aria-label={`Split of what remains: ${savePercent}% saving, ${funPercent}% fun`}
          className="flex h-2 overflow-hidden rounded-full"
        >
          <div className="bg-good" style={{ width: `${savePercent}%` }} />
          <div className="bg-accent" style={{ width: `${funPercent}%` }} />
        </div>
      )}

      <p className="text-xs text-muted">
        These are recommendations over what is left, not caps — both shrink as you spend.
      </p>

      <div className="flex gap-6 border-t border-slate-100 pt-3 text-xs text-muted">
        <span>
          Fixed{' '}
          <span data-testid="summary-fixed" className="font-medium text-ink">
            <Money cents={data.fixed_cents} currency={currency} locale={locale} />
          </span>
        </span>
        <span>
          Variable{' '}
          <span data-testid="summary-variable" className="font-medium text-ink">
            <Money cents={data.variable_cents} currency={currency} locale={locale} />
          </span>
        </span>
      </div>
    </section>
  )
}
