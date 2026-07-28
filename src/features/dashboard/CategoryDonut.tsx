import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { formatMoney, percentOf } from '@/lib/money'
import type { DashboardPayload } from '@/lib/types'

export function CategoryDonut({ data }: { data: DashboardPayload }) {
  const slices = data.categories.filter((c) => c.spent_cents > 0)

  if (slices.length === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">By category</h2>
        <p className="mt-2 text-sm text-muted">No spending recorded this month yet.</p>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">By category</h2>

      <div className="h-56">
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
            >
              {slices.map((slice) => (
                <Cell key={slice.category_id} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [
                formatMoney(Number(value ?? 0), data.currency, data.locale),
                String(name ?? ''),
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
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
    </section>
  )
}
