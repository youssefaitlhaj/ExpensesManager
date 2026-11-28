import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import { MonthPicker } from '@/components/DatePicker'
import { ChevronLeftIcon, ChevronRightIcon } from './icons'

/**
 * The month pill in a month-scoped page's header: ‹ November 2026 ›. The
 * arrows step a month; the label opens a month picker, so another year is one
 * tap away. On a phone the label shortens to "Nov 2026".
 */
export function MonthSwitcher() {
  const { t, language } = useTranslation()
  const { month, setMonth } = useMonthParam()
  const locale = localeForLanguage(language)
  const full = monthLabel(month, locale)
  const short = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(
    new Date(`${month}T00:00:00`),
  )

  return (
    <div className="flex h-10 shrink-0 items-center rounded-full border border-line bg-surface">
      <button
        type="button"
        aria-label={t('app.previousMonth')}
        onClick={() => setMonth(addMonths(month, -1))}
        className="flex h-10 w-9 items-center justify-center rounded-l-full text-ink transition hover:bg-surface-2"
      >
        <ChevronLeftIcon size={18} />
      </button>
      <MonthPicker
        label={t('datePicker.chooseMonth')}
        value={month}
        onChange={(next) => next && setMonth(next)}
        renderTrigger={({ ref, open, toggle }) => (
          <button
            ref={ref}
            type="button"
            aria-label={`${t('datePicker.chooseMonth')}: ${full}`}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={toggle}
            className="h-10 px-1 text-center text-sm font-semibold capitalize tabular-nums transition hover:text-accent-ink"
          >
            <span className="md:hidden">{short}</span>
            <span className="hidden min-w-[8.5rem] md:inline">{full}</span>
          </button>
        )}
      />
      <button
        type="button"
        aria-label={t('app.nextMonth')}
        onClick={() => setMonth(addMonths(month, 1))}
        className="flex h-10 w-9 items-center justify-center rounded-r-full text-ink transition hover:bg-surface-2"
      >
        <ChevronRightIcon size={18} />
      </button>
    </div>
  )
}
