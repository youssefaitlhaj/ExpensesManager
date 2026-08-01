import { useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { formatMoney } from '@/lib/money'
import { todayISO, monthLabel } from '@/lib/dates'
import { projectSavings } from '@/domain/projection'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import type { SavingsEntry } from '@/lib/types'
import { useSavingsEntries, useDeleteSavingsEntry } from './useSavingsEntries'
import { useSavingsBalance } from './useSavingsBalance'
import { SavingsEntryForm } from './SavingsEntryForm'

export function SavingsPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: balance, isLoading: balanceLoading, error: balanceError } = useSavingsBalance(month)
  const { data: entries, isLoading: entriesLoading, error: entriesError } = useSavingsEntries()
  const remove = useDeleteSavingsEntry()

  const [editing, setEditing] = useState<SavingsEntry | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SavingsEntry | null>(null)
  const [projectionMonths, setProjectionMonths] = useState(12)

  if (balanceLoading || entriesLoading || !settings || !balance) {
    return <PageSkeleton rows={2} />
  }
  if (balanceError || entriesError) {
    return <p role="alert" className="text-bad">Could not load your savings.</p>
  }

  const { currency, locale } = settings

  const projection = projectSavings(balance.total_cents, balance.avg_monthly_save_cents, projectionMonths)
  const projectedCents = projection[projection.length - 1].balanceCents
  const chartData = [{ month: 0, balanceCents: balance.total_cents }, ...projection]

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Savings"
        action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
      />

      <Card stagger={1}>
        <CardLabel>Balance as of {monthLabel(month, locale)}</CardLabel>
        <p data-testid="balance-total" className="text-4xl font-semibold tabular-nums">
          <Money cents={balance.total_cents} currency={currency} locale={locale} animate />
        </p>
        <div className="flex gap-6 border-t border-slate-100 pt-3 text-xs text-muted">
          <span>
            Accrued from monthly saving{' '}
            <span className="font-medium text-ink">
              <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
            </span>
          </span>
          <span>
            Added manually{' '}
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
            from {monthLabel(month, locale)}, which is still provisional and moves as you spend
            this month.
          </p>
        )}
      </Card>

      <Card stagger={2}>
        <CardTitle>Projection</CardTitle>
        <p className="text-sm text-muted">
          At your average pace of{' '}
          <Money
            cents={balance.avg_monthly_save_cents}
            currency={currency}
            locale={locale}
            className="font-medium text-ink"
          />{' '}
          a month.
        </p>

        <MonthsSlider id="projection-months" months={projectionMonths} onChange={setProjectionMonths} />

        <p data-testid="projection-headline" className="text-2xl font-semibold tabular-nums">
          In {projectionMonths} {projectionMonths === 1 ? 'month' : 'months'}:{' '}
          <Money cents={projectedCents} currency={currency} locale={locale} animate />
        </p>

        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis dataKey="month" hide />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => `Month ${label}`}
                formatter={(value) => [formatMoney(Number(value ?? 0), currency, locale), 'Balance']}
              />
              <Line type="monotone" dataKey="balanceCents" stroke="#1e3a5f" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <h2 className="text-base font-semibold tracking-tight">Manual entries</h2>

      {entries?.length === 0 ? (
        <EmptyState
          title="No manual entries"
          description="Record money saved from other sources — a bonus, a gift — or a withdrawal."
          action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-slate-200">
            {entries?.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{entry.note ?? 'Manual entry'}</p>
                  <p className="text-xs text-muted">
                    {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
                      .format(new Date(`${entry.occurred_on}T00:00:00`))}
                  </p>
                </div>
                <Money
                  cents={entry.amount_cents}
                  currency={currency}
                  locale={locale}
                  className={`text-sm font-medium tabular-nums ${
                    entry.amount_cents < 0 ? 'text-bad' : 'text-good'
                  }`}
                />
                <RowAction
                  aria-label={`Edit ${entry.note ?? 'entry'}`}
                  onClick={() => setEditing(entry)}
                >
                  Edit
                </RowAction>
                <RowAction
                  tone="destructive"
                  aria-label={`Delete ${entry.note ?? 'entry'}`}
                  onClick={() => setPendingDelete(entry)}
                >
                  Delete
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New savings entry' : 'Edit savings entry'}
        onClose={() => setEditing(null)}
      >
        <SavingsEntryForm
          entry={editing && editing !== 'new' ? editing : undefined}
          defaultDate={todayISO()}
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this savings entry?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.note ?? 'Manual entry'} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={currency} locale={locale} />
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
