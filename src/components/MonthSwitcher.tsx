import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'

export function MonthSwitcher() {
  const { month, setMonth } = useMonthParam()

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => setMonth(addMonths(month, -1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ‹
      </button>
      <span className="min-w-[9rem] text-center text-sm font-medium">{monthLabel(month)}</span>
      <button
        type="button"
        aria-label="Next month"
        onClick={() => setMonth(addMonths(month, 1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ›
      </button>
    </div>
  )
}
