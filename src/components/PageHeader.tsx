import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n'
import { MONTH_SCOPED, isMoreSection } from '@/lib/nav'
import { MonthSwitcher } from './MonthSwitcher'
import { ChevronLeftIcon } from './icons'

type Props = {
  title: string
  /** A line under the title — usually the page's running total. */
  subtitle?: ReactNode
  /** The page's primary control, opposite the title. */
  action?: ReactNode
  /** Where the back arrow goes. Defaults to More for the sections listed there, on a phone. */
  backTo?: string
}

/**
 * Every page's heading row: [back] Title ……… [month] [action].
 *
 * The month switcher appears by itself on month-scoped pages. A back arrow
 * leads to More from the sections reached through it (phone only: on desktop
 * the sidebar lists them all), or to `backTo` when a page sets one.
 */
export function PageHeader({ title, subtitle, action, backTo }: Props) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const showMonth = MONTH_SCOPED.includes(pathname)
  const toMore = !backTo && pathname !== '/more' && isMoreSection(pathname)

  return (
    <div className="flex items-start gap-2">
      {(backTo || toMore) && (
        <Link
          to={backTo ?? '/more'}
          aria-label={t('common.back')}
          className={`-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink transition hover:bg-surface-2 ${backTo ? '' : 'md:hidden'}`}
        >
          <ChevronLeftIcon size={22} />
        </Link>
      )}
      <div className="min-w-0 flex-1 pt-0.5">
        <h1 className="truncate text-[26px] font-semibold leading-tight tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {showMonth && <MonthSwitcher />}
      {action}
    </div>
  )
}
