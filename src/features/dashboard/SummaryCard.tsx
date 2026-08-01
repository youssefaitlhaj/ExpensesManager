import { Money } from '@/components/Money'
import { Card, CardLabel } from '@/components/Card'
import type { DashboardPayload } from '@/lib/types'

type FigureSize = 'hero' | 'md'

function Figure({
  label,
  cents,
  currency,
  locale,
  testId,
  tone,
  size = 'md',
}: {
  label: string
  cents: number
  currency: string
  locale: string
  testId: string
  tone?: 'good' | 'bad'
  size?: FigureSize
}) {
  const toneClass = tone === 'bad' ? 'text-bad' : tone === 'good' ? 'text-good' : 'text-ink'
  const sizeClass = size === 'hero' ? 'text-4xl' : 'text-lg'

  return (
    // Full height with the value pushed to the bottom, so a label that wraps
    // to two lines ("Monthly Saving (60%)" at 375px) doesn't drop its figure
    // below its neighbour's.
    <div className="flex h-full flex-col">
      <CardLabel>{label}</CardLabel>
      <p
        data-testid={testId}
        className={`mt-auto pt-0.5 font-semibold tabular-nums ${sizeClass} ${toneClass}`}
      >
        <Money cents={cents} currency={currency} locale={locale} animate />
      </p>
    </div>
  )
}

export function SummaryCard({ data }: { data: DashboardPayload }) {
  const { currency, locale, save_percent: savePercent } = data
  const funPercent = 100 - savePercent
  const hasSplit = data.remaining_cents > 0

  return (
    <Card stagger={1} className="gap-4">
      {/* Remaining leads. All six figures used to be text-lg, so the card had
          no answer to "what am I looking at" — and what's left is the number
          you open the app for. Salary and Spent are its inputs, so they sit
          beneath it as supporting detail. */}
      <Figure
        label="Remaining"
        cents={data.remaining_cents}
        currency={currency}
        locale={locale}
        testId="summary-remaining"
        tone={data.remaining_cents < 0 ? 'bad' : undefined}
        size="hero"
      />

      <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <Figure label="Salary" cents={data.salary_cents} currency={currency} locale={locale} testId="summary-salary" />
        <Figure label="Spent" cents={data.spent_cents} currency={currency} locale={locale} testId="summary-spent" />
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
          {/* The widths change when the split is retuned in settings, so they
              ease rather than jump. */}
          <div
            className="bg-good transition-[width] duration-500 ease-out"
            style={{ width: `${savePercent}%` }}
          />
          <div
            className="bg-accent transition-[width] duration-500 ease-out"
            style={{ width: `${funPercent}%` }}
          />
        </div>
      )}

      <p className="text-xs text-muted">
        These are recommendations over what is left, not caps — both shrink as you spend.
        Remaining also treats each budgeted category's full budget as already committed until
        you actually spend past it, so it can be lower than Salary minus Spent.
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
    </Card>
  )
}
