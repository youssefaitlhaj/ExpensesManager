import { Link } from 'react-router-dom'
import { PageHeader } from '@/components/PageHeader'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { PLANNING, SETTINGS, type Section } from '@/lib/nav'
import { ChevronRightIcon, FolderIcon, RepeatIcon, SlidersIcon, SwapIcon, TrendIcon, VaultIcon } from '@/components/icons'

const ICONS = { repeat: RepeatIcon, vault: VaultIcon, folder: FolderIcon, trend: TrendIcon, swap: SwapIcon, sliders: SlidersIcon }

const HINTS: Record<string, TranslationKey> = {
  '/recurring': 'more.recurringHint',
  '/savings': 'more.savingsHint',
  '/projects': 'more.projectsHint',
  '/forecast': 'more.forecastHint',
  '/debts': 'more.debtsHint',
  '/settings': 'more.settingsHint',
}

/** The phone's More tab: every section that isn't on the tab bar. */
export function MorePage() {
  const { t } = useTranslation()

  const row = (section: Section) => {
    const Icon = ICONS[section.icon as keyof typeof ICONS]
    return (
      <Link key={section.to} to={section.to} className="flex min-h-[58px] items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent-soft text-accent-ink">
          <Icon size={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-medium">{t(section.label)}</span>
          <span className="truncate text-[13px] text-muted">{t(HINTS[section.to])}</span>
        </span>
        <ChevronRightIcon size={18} className="shrink-0 text-muted" />
      </Link>
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <PageHeader title={t('nav.more')} />
      <h2 className="mx-1 mt-2 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-muted">{t('nav.planning')}</h2>
      <nav aria-label={t('nav.planning')} className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface shadow-card">
        {PLANNING.map(row)}
      </nav>
      <h2 className="mx-1 mt-2 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-muted">{t('more.app')}</h2>
      <nav aria-label={t('more.app')} className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface shadow-card">
        {row(SETTINGS)}
      </nav>
    </section>
  )
}
