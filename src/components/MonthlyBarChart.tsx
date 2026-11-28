import { BarChart, Bar, Cell, XAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { Card, CardTitle } from '@/components/Card'
import { formatMoney } from '@/lib/money'
import { monthLabel, shortMonthLabel, type MonthKey } from '@/lib/dates'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import type { MonthTotal } from '@/features/expenses/useExpenseHistory'
import { chartColor } from '@/lib/theme'

type Props = {
  title: string
  totals: MonthTotal[]
  /** The month being viewed; its bar is the one drawn in the brand color. */
  month: MonthKey
  currency: string
  locale: string
  stagger?: 1 | 2 | 3 | 4 | 5 | 6
}

/**
 * Spending per month, oldest first, ending on the month being viewed. The
 * other months are muted so the eye lands on "this month vs. the rest".
 */
export function MonthlyBarChart({ title, totals, month, currency, locale, stagger }: Props) {
  const { t, language } = useTranslation()
  // Month names follow the app's language; money keeps the household locale.
  const dateLocale = localeForLanguage(language)
  // Once the axis spans more than one year, "Jan" alone is ambiguous.
  const multiYear = totals.length > 0 && totals[0].month.slice(0, 4) !== month.slice(0, 4)
  const bars = totals.map((total) => ({
    ...total,
    tick: shortMonthLabel(total.month, dateLocale, multiYear),
  }))

  return (
    <Card stagger={stagger}>
      <CardTitle>{title}</CardTitle>

      <div className="h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={bars} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
            <XAxis
              dataKey="tick"
              tickLine={false}
              axisLine={false}
              interval="preserveStartEnd"
              minTickGap={8}
              tick={{ fontSize: 11, fill: chartColor.muted }}
            />
            <Tooltip
              cursor={{ fill: 'rgb(148 163 184 / 0.15)' }}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              labelStyle={{ color: chartColor.surface, fontWeight: 600 }}
              labelFormatter={(_, payload) => {
                const key = payload?.[0]?.payload?.month as MonthKey | undefined
                return key ? monthLabel(key, dateLocale) : ''
              }}
              formatter={(value) => [formatMoney(Number(value ?? 0), currency, locale), t('charts.spent')]}
            />
            <Bar dataKey="cents" radius={[4, 4, 0, 0]} maxBarSize={36} animationDuration={600}>
              {bars.map((bar) => (
                <Cell key={bar.month} fill={bar.month === month ? chartColor.accent : chartColor.steel} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* The bars themselves are hidden from screen readers; this says the
          same thing in a form they can navigate. */}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {totals.map((total) => (
            <tr key={total.month}>
              <td>{monthLabel(total.month, dateLocale)}</td>
              <td>{formatMoney(total.cents, currency, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
