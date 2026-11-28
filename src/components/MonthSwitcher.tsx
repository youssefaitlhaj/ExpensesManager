import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import { MonthPicker } from '@/components/DatePicker'

export function MonthSwitcher() {
  const { t, language } = useTranslation()
  const { month, setMonth } = useMonthParam()

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={t('app.previousMonth')}
        onClick={() => setMonth(addMonths(month, -1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-surface-2"
      >
        ‹
      </button>
      {/* The title jumps anywhere -- another year is one tap on the year, not
          twelve on the arrows. */}
      <MonthPicker
        label={t('datePicker.chooseMonth')}
        value={month}
        onChange={(next) => next && setMonth(next)}
        renderTrigger={({ ref, open, toggle }) => (
          <button
            ref={ref}
            type="button"
            aria-label={`${t('datePicker.chooseMonth')}: ${monthLabel(month, localeForLanguage(language))}`}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={toggle}
            className="min-w-[9rem] rounded-lg px-2 py-1.5 text-center text-sm font-medium capitalize transition hover:bg-surface-2"
          >
            {monthLabel(month, localeForLanguage(language))}
          </button>
        )}
      />
      <button
        type="button"
        aria-label={t('app.nextMonth')}
        onClick={() => setMonth(addMonths(month, 1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-surface-2"
      >
        ›
      </button>
    </div>
  )
}
