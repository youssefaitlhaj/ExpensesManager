import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { Card, CardTitle } from '@/components/Card'
import { formatMoney, percentOf } from '@/lib/money'
import type { DashboardPayload } from '@/lib/types'

/** Recharts' default tooltip is a white box with a grey border, which reads as
 *  a browser artifact next to the app's own surfaces. These pull it onto the
 *  navy chrome instead. */
const TOOLTIP_STYLE = {
  backgroundColor: '#0d1b2e',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: '0.8125rem',
  boxShadow: '0 8px 24px -8px rgb(13 27 46 / 0.5)',
}

export function CategoryDonut({ data }: { data: DashboardPayload }) {
  const slices = data.categories.filter((c) => c.spent_cents > 0)

  if (slices.length === 0) {
    return (
      <Card stagger={4}>
        <CardTitle>By category</CardTitle>
        <p className="text-sm text-muted">No spending recorded this month yet.</p>
      </Card>
    )
  }

  return (
    <Card stagger={4}>
      <CardTitle>By category</CardTitle>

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
              contentStyle={TOOLTIP_STYLE}
              itemStyle={{ color: '#ffffff' }}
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
          <p className="text-xs uppercase tracking-wide text-muted">Total</p>
          <p className="text-xl font-semibold tabular-nums">
            {formatMoney(data.spent_cents, data.currency, data.locale)}
          </p>
        </div>
      </div>

      {/* Also a table so the breakdown is readable by screen readers and without color. */}
      <table className="w-full text-sm">
        <caption className="sr-only">Spending by category</caption>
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
                {percentOf(slice.spent_cents, data.spent_cents).toFixed(0)}%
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
