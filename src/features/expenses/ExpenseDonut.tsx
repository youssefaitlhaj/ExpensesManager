import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { Card, CardTitle } from '@/components/Card'
import { formatMoney, percentOf, sumCents } from '@/lib/money'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { useTranslation } from '@/lib/i18n'
import type { ExpenseWithCategory } from '@/lib/types'

// Reused for label slices, which -- unlike categories -- carry no color
// of their own. Same hues as the category palette so the two modes of this
// donut don't look like two different charts.
const PALETTE = ['#1b2b4d', '#d4a13a', '#3b6ef6', '#12a150', '#7c5cff', '#0ea5b7', '#d4344a', '#db2777']

/** Beyond this the donut is a pinwheel of slivers; the rest collapse into "Other". */
const MAX_SLICES = 8

type Slice = { key: string; label: string; color: string; cents: number }

type Props = {
  expenses: ExpenseWithCategory[]
  currency: string
  locale: string
  /** Set when the category filter is narrowed to one category. */
  categoryId: string
}

/**
 * Splits the listed expenses by label once a single category is selected --
 * "where inside Groceries did the money go" -- and by category otherwise. It
 * always charts exactly the rows the list below shows, so the search box
 * narrows it too.
 */
export function ExpenseDonut({ expenses, currency, locale, categoryId }: Props) {
  const { t } = useTranslation()
  const byLabel = categoryId !== ''

  const groups = new Map<string, Slice>()
  for (const expense of expenses) {
    // The label is the caption this chart wants; an expense that predates it,
    // or that was only ever given a description, falls back to that text
    // rather than dropping into the unlabelled bucket.
    const caption = expense.label?.trim() || expense.note?.trim() || ''
    // Captions group case-insensitively ("Coffee" and "coffee" are one line
    // item); the first spelling seen is the one displayed.
    const key = byLabel
      ? `label:${caption.toLowerCase()}`
      : `cat:${expense.category_id ?? ''}`
    const label = byLabel
      ? caption || t('expenses.unlabelled')
      : expense.category?.name ?? t('expenses.uncategorized')

    const existing = groups.get(key)
    if (existing) existing.cents += expense.amount_cents
    else
      groups.set(key, {
        key,
        label,
        color: byLabel ? '' : expense.category?.color ?? '#6b7280',
        cents: expense.amount_cents,
      })
  }

  const ranked = [...groups.values()].sort(
    (a, b) => b.cents - a.cents || a.label.localeCompare(b.label),
  )
  const slices =
    ranked.length > MAX_SLICES
      ? [
          ...ranked.slice(0, MAX_SLICES - 1),
          {
            key: 'other',
            label: t('expenses.otherSlice'),
            color: 'rgb(var(--line-strong))',
            cents: sumCents(ranked.slice(MAX_SLICES - 1).map((s) => s.cents)),
          },
        ]
      : ranked
  // Palette colors are assigned by rank, after the "Other" collapse, so the
  // legend below reads top-to-bottom in palette order.
  const colored = slices.map((slice, i) => ({
    ...slice,
    color: slice.color || PALETTE[i % PALETTE.length],
  }))
  const totalCents = sumCents(colored.map((s) => s.cents))

  if (colored.length === 0) return null

  const title = byLabel ? t('expenses.byLabel') : t('expenses.byCategory')

  return (
    <Card stagger={1}>
      <CardTitle>{title}</CardTitle>

      <div className="relative h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={colored}
              dataKey="cents"
              nameKey="label"
              innerRadius="58%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="none"
              animationDuration={600}
            >
              {colored.map((slice) => (
                <Cell key={slice.key} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip
              cursor={false}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              formatter={(value, name) => [
                formatMoney(Number(value ?? 0), currency, locale),
                String(name ?? ''),
              ]}
            />
          </PieChart>
        </ResponsiveContainer>

        {/* The hole states what every slice is a share of. Hidden from screen
            readers -- the table below says the same thing navigably. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
        >
          <p className="text-xs uppercase tracking-wide text-muted">{t('expenses.total')}</p>
          <p className="text-xl font-semibold tabular-nums">
            {formatMoney(totalCents, currency, locale)}
          </p>
        </div>
      </div>

      <table className="w-full text-sm">
        <caption className="sr-only">{t('expenses.spendingBreakdown')}</caption>
        <tbody>
          {colored.map((slice) => (
            <tr key={slice.key} className="border-t border-line">
              <td className="py-1.5">
                <span
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                {slice.label}
              </td>
              <td className="py-1.5 text-right tabular-nums text-muted">
                {percentOf(slice.cents, totalCents).toFixed(0)}%
              </td>
              <td className="py-1.5 text-right tabular-nums font-medium">
                {formatMoney(slice.cents, currency, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
