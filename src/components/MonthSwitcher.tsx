import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useTranslation } from '@/lib/i18n'

export function MonthSwitcher() {
  const { t, language } = useTranslation()
  const { month, setMonth } = useMonthParam()

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={t('app.previousMonth')}
        onClick={() => setMonth(addMonths(month, -1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ‹
      </button>
      <span className="min-w-[9rem] text-center text-sm font-medium">
        {monthLabel(month, language === 'fr' ? 'fr-FR' : 'en-US')}
      </span>
      <button
        type="button"
        aria-label={t('app.nextMonth')}
        onClick={() => setMonth(addMonths(month, 1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ›
      </button>
    </div>
  )
}
