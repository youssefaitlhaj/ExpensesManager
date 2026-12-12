import { useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useMonthParam } from '@/hooks/useMonthParam'
import { usePullToRefresh, PULL_THRESHOLD } from '@/hooks/usePullToRefresh'
import { useTranslation } from '@/lib/i18n'
import { isSameMonth, todayISO } from '@/lib/dates'
import { MONTH_SCOPED, OVERVIEW, PLANNING, SETTINGS, isMoreSection, type Section } from '@/lib/nav'
import { ExpenseForm } from '@/features/expenses/ExpenseForm'
import { SyncStatus } from './SyncStatus'
import { SyncConflictGate } from './SyncConflictGate'
import { Logo } from './Logo'
import { LogoMark } from './LogoMark'
import { Sheet } from './Sheet'
import { isDemo, leaveDemo } from '@/demo/mode'
import {
  FolderIcon,
  HomeIcon,
  MoreIcon,
  PieIcon,
  PlusIcon,
  ReceiptIcon,
  RepeatIcon,
  SlidersIcon,
  SwapIcon,
  TrendIcon,
  VaultIcon,
} from './icons'

const ICONS = {
  home: HomeIcon,
  receipt: ReceiptIcon,
  pie: PieIcon,
  repeat: RepeatIcon,
  vault: VaultIcon,
  folder: FolderIcon,
  trend: TrendIcon,
  swap: SwapIcon,
  sliders: SlidersIcon,
}

// A module-level reference, so usePullToRefresh's effect never re-runs for a
// new callback identity.
const reloadPage = () => window.location.reload()

/**
 * The frame around every signed-in page.
 *
 * Phone: a bottom tab bar — Home, Expenses, ＋, Budgets, More. The ＋ opens
 * the add-expense sheet from anywhere; everything else is under More.
 * Desktop: a sidebar grouping every section, with Add expense at the top.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { month } = useMonthParam()
  const [adding, setAdding] = useState(false)
  const { pulling, distance, ready, refreshing } = usePullToRefresh(reloadPage)

  const hrefFor = (path: string) => (MONTH_SCOPED.includes(path) ? `${path}?month=${month}` : path)
  const defaultDate = isSameMonth(month, new Date()) ? todayISO() : month

  const sideLink = (section: Section) => {
    const Icon = ICONS[section.icon]
    return (
      <NavLink
        key={section.to}
        to={hrefFor(section.to)}
        end={section.to === '/'}
        className={({ isActive }) =>
          `flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-[14.5px] font-medium transition ${
            isActive ? 'bg-accent-soft text-accent-ink' : 'text-muted hover:bg-surface-2 hover:text-ink'
          }`
        }
      >
        <Icon />
        {t(section.label)}
      </NavLink>
    )
  }

  const tab = (section: Section) => {
    const Icon = ICONS[section.icon]
    return (
      <NavLink
        key={section.to}
        to={hrefFor(section.to)}
        end={section.to === '/'}
        className={({ isActive }) =>
          `flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
            isActive ? 'text-accent-ink' : 'text-muted'
          }`
        }
      >
        <Icon size={24} />
        {t(section.label)}
      </NavLink>
    )
  }

  const moreActive = isMoreSection(pathname)

  return (
    <div className="min-h-screen md:flex">
      <aside
        aria-label={t('nav.sections')}
        className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-3.5 py-5 md:flex"
      >
        <Link to={hrefFor('/')} className="mb-4 flex items-center gap-2.5 px-2">
          <Logo className="h-9 w-9" />
          <span className="text-[17px] font-bold tracking-tight">Expenger</span>
        </Link>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mb-2 flex h-11 items-center justify-center gap-2 rounded-lg bg-accent text-[15px] font-semibold text-on-accent shadow-card transition hover:bg-accent-deep active:scale-[0.98]"
        >
          <PlusIcon size={18} />
          {t('expenses.addExpense')}
        </button>
        <p className="px-2.5 pb-1.5 pt-4 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-muted">
          {t('nav.overview')}
        </p>
        {OVERVIEW.map(sideLink)}
        <p className="px-2.5 pb-1.5 pt-4 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-muted">
          {t('nav.planning')}
        </p>
        {PLANNING.map(sideLink)}
        <div className="flex-1" />
        {sideLink(SETTINGS)}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <SyncStatus />
        <SyncConflictGate />

        <div
          style={{ height: pulling ? distance : 0 }}
          className="flex items-center justify-center overflow-hidden transition-[height] duration-150 ease-out"
        >
          {pulling && (
            <>
              {/* The logo turns and grows as you pull, breathes once releasing
                  will refresh, then spins until the reload lands. */}
              <LogoMark
                progress={Math.min(1, distance / PULL_THRESHOLD)}
                ready={ready && !refreshing}
                spinning={refreshing}
                className="h-9 w-9"
              />
              <span role="status" className="sr-only">
                {refreshing ? t('app.refreshing') : ready ? t('app.releaseToRefresh') : t('app.pullToRefresh')}
              </span>
            </>
          )}
        </div>

        <main className="mx-auto w-full max-w-5xl px-4 pb-32 pt-4 md:px-10 md:pb-12 md:pt-8">
          {isDemo && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-accent-soft px-3 py-2 text-[13.5px] text-accent-ink">
              <span>{t('demo.banner')}</span>
              <button type="button" onClick={leaveDemo} className="shrink-0 font-semibold underline">
                {t('demo.exit')}
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      <nav
        aria-label={t('nav.sections')}
        className="fixed inset-x-0 bottom-0 z-30 flex items-start border-t border-line bg-surface/95 px-1.5 pb-[max(env(safe-area-inset-bottom),14px)] pt-1.5 backdrop-blur md:hidden"
      >
        {tab(OVERVIEW[0])}
        {tab(OVERVIEW[1])}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            aria-label={t('expenses.addExpense')}
            onClick={() => setAdding(true)}
            className="mt-0.5 flex h-[52px] w-[52px] items-center justify-center rounded-2xl bg-accent text-on-accent shadow-lift transition active:scale-95"
          >
            <PlusIcon size={24} />
          </button>
        </div>
        {tab(OVERVIEW[2])}
        <Link
          to="/more"
          aria-current={moreActive ? 'page' : undefined}
          className={`flex h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition ${
            moreActive ? 'text-accent-ink' : 'text-muted'
          }`}
        >
          <MoreIcon size={24} />
          {t('nav.more')}
        </Link>
      </nav>

      <Sheet open={adding} title={t('expenses.addExpense')} onClose={() => setAdding(false)}>
        {adding && <ExpenseForm defaultDate={defaultDate} onDone={() => setAdding(false)} />}
      </Sheet>
    </div>
  )
}
