import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { Card, CardTitle } from '@/components/Card'
import { formatMoney, percentOf } from '@/lib/money'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { useTranslation } from '@/lib/i18n'
import type { DashboardPayload } from '@/lib/types'

export function CategoryDonut({ data }: { data: DashboardPayload }) {
  const { t } = useTranslation()

  // Fun categories are shown here alongside the essentials so the donut is the
  // month's whole spending picture -- a display-only union. Everything the fun
  // split drives (spent_cents, remaining/save/fun, the budget bars) still
  // counts essentials alone; only the total this chart is a share of changes.
  const slices = [...data.categories, ...data.fun_categories]
    .filter((c) => c.spent_cents > 0)
    .sort((a, b) => b.spent_cents - a.spent_cents || a.name.localeCompare(b.name))
  const totalCents = data.spent_cents + data.fun_spent_cents

  if (slices.length === 0) {
    return (
      <Card stagger={4}>
        <CardTitle>{t('dashboard.byCategory')}</CardTitle>
        <p className="text-sm text-muted">{t('dashboard.noSpendingYet')}</p>
      </Card>
    )
  }

  return (
    <Card stagger={4}>
      <CardTitle>{t('dashboard.byCategory')}</CardTitle>

      {/* The donut's 58% inner radius was a literal hole. The month's total
          belongs in it: it's what every slice is a share of. */}
      <div className="relative h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="spent_cents"
              nameKey="name"
              innerRadius="58%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="none"
              animationDuration={600}
            >
              {slices.map((slice) => (
                <Cell key={slice.category_id} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip
              cursor={false}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              formatter={(value, name) => [
                formatMoney(Number(value ?? 0), data.currency, data.locale),
                String(name ?? ''),
              ]}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* Hidden from screen readers: the table below states the same total
            in a form they can actually navigate. Pointer-events off so it
            never blocks a slice's hover. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
        >
          <p className="text-xs uppercase tracking-wide text-muted">{t('dashboard.total')}</p>
          <p className="text-xl font-semibold tabular-nums">
            {formatMoney(totalCents, data.currency, data.locale)}
          </p>
        </div>
      </div>

      {/* Also a table so the breakdown is readable by screen readers and without color. */}
      <table className="w-full text-sm">
        <caption className="sr-only">{t('dashboard.spendingByCategory')}</caption>
        <tbody>
          {slices.map((slice) => (
            <tr key={slice.category_id} className="border-t border-slate-100">
              <td className="py-1.5">
                <span
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                {slice.name}
              </td>
              <td className="py-1.5 text-right tabular-nums text-muted">
                {percentOf(slice.spent_cents, totalCents).toFixed(0)}%
              </td>
              <td className="py-1.5 text-right tabular-nums font-medium">
                {formatMoney(slice.spent_cents, data.currency, data.locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
