import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { useSearchParams } from 'react-router-dom'
import { Segmented } from '@/components/Segmented'
import { MonthlyBarChart } from '@/components/MonthlyBarChart'
import { SandboxPage } from '@/features/sandbox/SandboxPage'
import { monthlyTotals, useExpenseHistory } from '@/features/expenses/useExpenseHistory'
import { PageSkeleton } from '@/components/Skeleton'
import { Input } from '@/components/Input'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { formatMoney } from '@/lib/money'
import { currentMonthKey, monthLabel } from '@/lib/dates'
import { useTranslation } from '@/lib/i18n'
import { splitRemaining } from '@/domain/savings'
import { projectSavings } from '@/domain/projection'
import { useSettings } from '@/features/settings/useSettings'
import { useSalary } from '@/features/settings/useSalary'
import { useMonthDashboard } from '@/features/dashboard/useMonthDashboard'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'
import { chartColor } from '@/lib/theme'

const toMajorUnits = (cents: number) => (cents / 100).toFixed(2)

// Loose on purpose: this is a live what-if preview, not a form that submits
// -- an invalid or partial keystroke just holds the projection at zero
// rather than blocking input with an error the user has to clear.
const toCents = (input: string) => {
  const value = Number(input)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : 0
}

export function ForecastPage() {
  const [params, setParams] = useSearchParams()
  const mode: 'forecast' | 'scenario' = params.get('mode') === 'scenario' ? 'scenario' : 'forecast'
  const setMode = (next: 'forecast' | 'scenario') =>
    setParams(next === 'scenario' ? { mode: 'scenario' } : {}, { replace: true })
  const thisMonth = currentMonthKey()
  const { data: history } = useExpenseHistory(thisMonth)
  const { t } = useTranslation()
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
  if (error) return <p role="alert" className="text-bad">{t('forecast.loadError')}</p>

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
      <PageHeader title={t('forecast.title')} />
      {/* The simulator lives here as a mode: both answer "what if". */}
      <Segmented
        label={t('forecast.mode')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'forecast', label: t('forecast.title') },
          { value: 'scenario', label: t('forecast.tryScenario') },
        ]}
      />
      {mode === 'scenario' ? (
        <SandboxPage embedded />
      ) : (
      <>
      <p className="px-0.5 text-sm text-muted">{t('forecast.subtitle')}</p>
      {settings && (
        <MonthlyBarChart
          title={t('dashboard.monthlyComparison')}
          totals={monthlyTotals(history ?? [], thisMonth)}
          month={thisMonth}
          currency={settings.currency}
          locale={settings.locale}
          stagger={1}
        />
      )}

      <Card stagger={1}>
        <CardTitle>{t('forecast.yourNumbers')}</CardTitle>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Input
            label={t('forecast.monthlySalary')}
            inputMode="decimal"
            value={salaryInput}
            onChange={(e) => setSalaryInput(e.target.value)}
          />
          <Input
            label={t('forecast.monthlyExpenses')}
            inputMode="decimal"
            value={expensesInput}
            onChange={(e) => setExpensesInput(e.target.value)}
          />
          <Input
            label={t('forecast.savePercent')}
            type="number"
            min={0}
            max={100}
            value={savePercentInput}
            onChange={(e) => setSavePercentInput(e.target.value)}
          />
        </div>
      </Card>

      <Card stagger={2}>
        <CardTitle>{t('forecast.projection')}</CardTitle>

        <MonthsSlider id="forecast-months" months={months} onChange={setMonths} />

        <div className="grid grid-cols-2 gap-4 border-t border-line pt-3">
          <div>
            <CardLabel>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: chartColor.accent }} />
              {t('forecast.atYourRealPace')}
            </CardLabel>
            <p className="text-lg font-semibold tabular-nums">
              <Money cents={realLine[realLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: chartColor.highlight }} />
              {t('forecast.withTheseNumbers')}
            </CardLabel>
            <p data-testid="forecast-whatif" className="text-lg font-semibold tabular-nums text-accent-ink">
              <Money cents={whatIfLine[whatIfLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
        </div>

        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11, fill: chartColor.muted }}
                ticks={[0, months]}
                tickFormatter={(m) => (m === 0 ? t('forecast.now') : t('forecast.monthN', { month: m }))}
              />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => t('forecast.monthN', { month: String(label ?? '') })}
                formatter={(value, name) => [
                  formatMoney(Number(value ?? 0), currency, locale),
                  name === 'real' ? t('forecast.realPace') : t('forecast.whatIf'),
                ]}
              />
              <Line type="monotone" dataKey="real" stroke={chartColor.accent} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="whatIf" stroke={chartColor.highlight} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {balance.current_month_cents > 0 && (
          <p className="text-xs text-muted">
            {t('forecast.realPaceIncludesPrefix')}{' '}
            <Money
              cents={balance.current_month_cents}
              currency={currency}
              locale={locale}
              className="font-medium text-ink"
            />{' '}
            {t('forecast.realPaceIncludesSuffix', { month: monthLabel(month, locale) })}
          </p>
        )}
      </Card>
      </>
      )}
    </section>
  )
}
