import { Money } from '@/components/Money'
import { computeBurnRate } from '@/domain/burnRate'
import { monthLabel } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import type { DashboardPayload } from '@/lib/types'

/**
 * Home's headline: how much is left to spend this month.
 *
 * "Left to spend" is the dashboard's fun money — salary, minus what's spent,
 * minus the savings share, minus budgeted essentials not yet spent. It's the
 * figure the burn rate spreads over the days left, so the hero, its "about X
 * a day" note and the pace badge all agree. A bar under it shows where the
 * salary goes: spent, still to come, savings, left.
 */
export function HomeHero({ data, today = new Date() }: { data: DashboardPayload; today?: Date }) {
  const { t, language } = useTranslation()
  const { currency, locale } = data
  const burn = computeBurnRate({
    month: data.month,
    today,
    salaryCents: data.salary_cents,
    spentCents: data.spent_cents,
    savePercent: data.save_percent,
    funCentsOverride: data.fun_cents,
  })
  const monthName = monthLabel(data.month, localeForLanguage(language)).split(' ')[0]
  const left = data.fun_cents
  const committed = Math.max(0, data.remaining_cents - data.save_cents - data.fun_cents)

  const segments = [
    { key: 'spent', label: t('home.spent'), cents: data.spent_cents, color: 'bg-accent' },
    { key: 'committed', label: t('home.stillToCome'), cents: committed, color: 'bg-steel' },
    { key: 'save', label: t('home.savings'), cents: Math.max(0, data.save_cents), color: 'bg-highlight' },
    { key: 'left', label: t('home.left'), cents: Math.max(0, left), color: 'bg-good' },
  ].filter((s) => s.key !== 'committed' || s.cents > 0)
  const base = Math.max(data.salary_cents, segments.reduce((sum, s) => sum + s.cents, 0), 1)

  const badge =
    burn.phase === 'past'
      ? { text: t('home.monthClosed'), className: 'bg-surface-2 text-muted' }
      : burn.isOverPace || left < 0
        ? { text: t('home.overPace'), className: 'bg-bad/10 text-bad' }
        : { text: t('home.onTrack'), className: 'bg-good/10 text-good' }

  const note =
    burn.phase === 'past'
      ? t('home.wentToSavings', { amount: format(data.save_cents, currency, locale) })
      : burn.phase === 'future'
        ? t('home.notStarted')
        : left > 0 && burn.daysRemaining > 0
          ? t('home.perDayLeft', { amount: format(burn.safePerDayCents, currency, locale), count: burn.daysRemaining })
          : t('home.nothingLeft')

  return (
    <section aria-label={t('home.thisMonth')} className="animate-rise-in rounded-[14px] border border-line bg-surface p-5 shadow-card">
      <p className="text-[13px] font-medium text-muted">
        {burn.phase === 'past' ? t('home.leftOverIn', { month: monthName }) : t('home.leftToSpendIn', { month: monthName })}
      </p>
      <p
        data-testid="home-left"
        className={`mt-1.5 text-[44px] font-semibold leading-none tracking-[-0.035em] tabular-nums ${left < 0 ? 'text-bad' : 'text-ink'}`}
      >
        <Money cents={left} currency={currency} locale={locale} animate />
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>{badge.text}</span>
        <span className="text-[13.5px] text-muted">{note}</span>
      </div>

      <div
        role="img"
        aria-label={segments.map((s) => `${s.label} ${format(s.cents, currency, locale)}`).join(', ')}
        className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface-2"
      >
        {segments.map((s) => (
          <span
            key={s.key}
            className={`${s.color} transition-[width] duration-700 ease-out`}
            style={{ width: `${(s.cents / base) * 100}%` }}
          />
        ))}
      </div>
      <dl className="mt-3.5 grid grid-cols-2 gap-x-5 gap-y-2.5">
        {segments.map((s) => (
          <div key={s.key} className="flex min-w-0 items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.color}`} />
            <dt className="min-w-0 flex-1 truncate text-[13px] text-muted">{s.label}</dt>
            <dd className="text-[13px] font-semibold tabular-nums" data-testid={`home-seg-${s.key}`}>
              <Money cents={s.cents} currency={currency} locale={locale} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3.5 border-t border-line pt-3 text-xs text-muted">
        {t('home.salaryLine', { amount: format(data.salary_cents, currency, locale), percent: data.save_percent })}
      </p>
    </section>
  )
}

function format(cents: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(cents / 100)
}
