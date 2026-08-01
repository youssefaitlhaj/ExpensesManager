import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Input } from '@/components/Input'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { formatMoney } from '@/lib/money'
import { currentMonthKey } from '@/lib/dates'
import { splitRemaining } from '@/domain/savings'
import { projectSavings } from '@/domain/projection'
import { useSettings } from '@/features/settings/useSettings'
import { useSalary } from '@/features/settings/useSalary'
import { useMonthDashboard } from '@/features/dashboard/useMonthDashboard'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'

const toMajorUnits = (cents: number) => (cents / 100).toFixed(2)

// Loose on purpose: this is a live what-if preview, not a form that submits
// -- an invalid or partial keystroke just holds the projection at zero
// rather than blocking input with an error the user has to clear.
const toCents = (input: string) => {
  const value = Number(input)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : 0
}

export function ForecastPage() {
  const month = currentMonthKey()
  const { data: settings, isLoading: settingsLoading } = useSettings()
  const { data: salary, isLoading: salaryLoading } = useSalary(month)
  const { data: dashboard, isLoading: dashboardLoading } = useMonthDashboard(month)
  const { data: balance, isLoading: balanceLoading, error } = useSavingsBalance(month)

  const [salaryInput, setSalaryInput] = useState('')
  const [expensesInput, setExpensesInput] = useState('')
  const [savePercentInput, setSavePercentInput] = useState('')
  const [months, setMonths] = useState(12)

  // Each field seeds itself once from the household's real numbers as they
  // arrive, then the user is free to type over it -- mirrors the pattern
  // SettingsPage uses for its own salary field.
  useEffect(() => {
    if (salary) setSalaryInput(toMajorUnits(salary.amountCents))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salary?.amountCents])

  useEffect(() => {
    if (dashboard) setExpensesInput(toMajorUnits(dashboard.spent_cents))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboard?.spent_cents])

  useEffect(() => {
    if (settings) setSavePercentInput(String(settings.save_percent))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.save_percent])

  const loading =
    settingsLoading || salaryLoading || dashboardLoading || balanceLoading || !settings || !balance
  if (loading) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load your forecast.</p>

  const { currency, locale } = settings
  const savePercent = Math.min(100, Math.max(0, Number(savePercentInput) || 0))
  const hypothetical = splitRemaining(toCents(salaryInput), toCents(expensesInput), savePercent)

  const realLine = projectSavings(balance.total_cents, balance.avg_monthly_save_cents, months)
  const whatIfLine = projectSavings(balance.total_cents, hypothetical.saveCents, months)
  const chartData = [
    { month: 0, real: balance.total_cents, whatIf: balance.total_cents },
    ...realLine.map((point, i) => ({
      month: point.month,
      real: point.balanceCents,
      whatIf: whatIfLine[i].balanceCents,
    })),
  ]

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Forecast"
        subtitle="Try different numbers and see how they'd change your savings. Nothing here is saved."
      />

      <Card stagger={1}>
        <CardTitle>Your numbers</CardTitle>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Input
            label="Monthly salary"
            inputMode="decimal"
            value={salaryInput}
            onChange={(e) => setSalaryInput(e.target.value)}
          />
          <Input
            label="Monthly expenses"
            inputMode="decimal"
            value={expensesInput}
            onChange={(e) => setExpensesInput(e.target.value)}
          />
          <Input
            label="Save %"
            type="number"
            min={0}
            max={100}
            value={savePercentInput}
            onChange={(e) => setSavePercentInput(e.target.value)}
          />
        </div>
      </Card>

      <Card stagger={2}>
        <CardTitle>Projection</CardTitle>

        <MonthsSlider id="forecast-months" months={months} onChange={setMonths} />

        <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-3">
          <div>
            <CardLabel>At your real pace</CardLabel>
            <p className="text-lg font-semibold tabular-nums">
              <Money cents={realLine[realLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>With these numbers</CardLabel>
            <p data-testid="forecast-whatif" className="text-lg font-semibold tabular-nums text-accent">
              <Money cents={whatIfLine[whatIfLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
        </div>

        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis dataKey="month" hide />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => `Month ${label}`}
                formatter={(value, name) => [
                  formatMoney(Number(value ?? 0), currency, locale),
                  name === 'real' ? 'Real pace' : 'What-if',
                ]}
              />
              <Line type="monotone" dataKey="real" stroke="#1e3a5f" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="whatIf" stroke="#d8b878" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </section>
  )
}
