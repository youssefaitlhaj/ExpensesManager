import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useMonthParam } from '@/hooks/useMonthParam'
import { usePullToRefresh, PULL_THRESHOLD } from '@/hooks/usePullToRefresh'
import { useMountTransition } from '@/hooks/useMountTransition'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { MonthSwitcher } from './MonthSwitcher'
import { LogoMark } from './LogoMark'

const MENU_EXIT_MS = 150

const NAV: { to: string; label: TranslationKey }[] = [
  { to: '/', label: 'nav.dashboard' },
  { to: '/expenses', label: 'nav.expenses' },
  { to: '/budgets', label: 'nav.budgets' },
  { to: '/savings', label: 'nav.savings' },
  { to: '/recurring', label: 'nav.recurring' },
  { to: '/loans', label: 'nav.loans' },
  { to: '/projects', label: 'nav.projects' },
  { to: '/forecast', label: 'nav.forecast' },
  { to: '/sandbox', label: 'nav.sandbox' },
  { to: '/categories', label: 'nav.categories' },
  { to: '/settings', label: 'nav.settings' },
]

// The month switcher is only meaningful on month-scoped pages.
const MONTH_SCOPED = ['/', '/expenses', '/budgets', '/savings', '/settings']

// A module-level reference, not defined inside the component, so it never
// changes identity across renders — usePullToRefresh's effect only needs to
// re-run if this callback itself changes, which it never does.
const reloadPage = () => window.location.reload()

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const online = useOnlineStatus()
  const { pathname } = useLocation()
  const { month } = useMonthParam()
  const [menuOpen, setMenuOpen] = useState(false)
  const { mounted: menuMounted } = useMountTransition(menuOpen, MENU_EXIT_MS)
  const { pulling, distance, ready, refreshing } = usePullToRefresh(reloadPage)

  const hrefFor = (path: string) => (MONTH_SCOPED.includes(path) ? `${path}?month=${month}` : path)

  // Close on Escape and whenever the route changes, so the menu never stays
  // open pointing at a page you've already left.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])

  return (
    <div className="min-h-screen pb-24 md:flex md:pb-0">
      <nav className="hidden w-56 shrink-0 bg-accent-deep p-4 md:block">
        {/* The logo is a detailed 3D render — at the 28px it used to sit at,
            the fanned cards and the +/× marks were unreadable. The brand area
            grows to give it room instead. */}
        <Link to="/" className="mb-8 flex flex-col items-start gap-2.5 px-3 pt-2">
          <img src="/logo.png" alt="" aria-hidden="true" className="h-11 w-auto" />
          <p className="text-base font-semibold tracking-tight text-white">Expenger</p>
        </Link>
        <ul className="flex flex-col gap-1">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={hrefFor(item.to)}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm transition ${
                    isActive
                      ? 'bg-gold font-medium text-ink'
                      : 'text-white/70 hover:bg-accent-soft hover:text-white'
                  }`
                }
              >
                {t(item.label)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex-1">
        {!online && (
          <p role="status" className="bg-warn/15 px-4 py-2 text-center text-sm text-warn-text">
            {t('app.offline')}
          </p>
        )}

        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5 text-base font-semibold tracking-tight md:hidden">
            <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-auto" />
            Expenger
          </Link>
          {MONTH_SCOPED.includes(pathname) ? <MonthSwitcher /> : <span />}
        </header>

        <div
          style={{ height: pulling ? distance : 0 }}
          className="flex items-center justify-center overflow-hidden transition-[height] duration-150 ease-out"
        >
          {pulling && (
            <>
              {/* Three beats: the logo turns and grows as you pull (the
                  gesture drives it frame by frame, so this passes `progress`,
                  not a boolean), breathes once it's far enough that releasing
                  will refresh, then spins until the reload lands. */}
              <LogoMark
                progress={Math.min(1, distance / PULL_THRESHOLD)}
                ready={ready && !refreshing}
                spinning={refreshing}
                className="h-9 w-auto"
              />
              <span role="status" className="sr-only">
                {refreshing ? t('app.refreshing') : ready ? t('app.releaseToRefresh') : t('app.pullToRefresh')}
              </span>
            </>
          )}
        </div>

        <main className="mx-auto max-w-3xl p-4">{children}</main>
      </div>

      {menuMounted && (
        <div
          className={`fixed inset-0 z-20 bg-black/40 md:hidden ${
            menuOpen ? 'animate-fade-in' : 'animate-fade-out'
          }`}
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* All seven sections, in one menu — replaces an earlier bottom tab
          bar that could only fit five and had to drop two behind a Settings
          sub-link as a workaround. */}
      {menuMounted && (
        <nav
          aria-label={t('nav.sections')}
          // Origin at the button it springs from, so it reads as expanding
          // out of the control rather than appearing over it.
          style={{ transformOrigin: 'bottom right' }}
          className={`fixed bottom-20 right-4 z-30 w-48 overflow-hidden rounded-xl bg-accent-deep py-1 shadow-overlay md:hidden ${
            menuOpen ? 'animate-scale-in' : 'animate-scale-out'
          }`}
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={hrefFor(item.to)}
              end={item.to === '/'}
              className={({ isActive }) =>
                `block px-4 py-2.5 text-sm transition ${
                  isActive
                    ? 'bg-gold font-medium text-ink'
                    : 'text-white/80 hover:bg-accent-soft hover:text-white'
                }`
              }
            >
              {t(item.label)}
            </NavLink>
          ))}
        </nav>
      )}

      <button
        type="button"
        aria-label={menuOpen ? t('nav.closeSections') : t('nav.openSections')}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        // White rather than navy: the logo is itself mostly navy, so on a dark
        // button its body would disappear and only the gold would read.
        className="fixed bottom-4 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-lift transition hover:bg-slate-50 md:hidden"
      >
        <LogoMark open={menuOpen} className="h-9 w-auto" />
      </button>
    </div>
  )
}
