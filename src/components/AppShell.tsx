import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useMonthParam } from '@/hooks/useMonthParam'
import { usePullToRefresh } from '@/hooks/usePullToRefresh'
import { MonthSwitcher } from './MonthSwitcher'

const NAV = [
  { to: '/', label: 'Dashboard' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/savings', label: 'Savings' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]

// The month switcher is only meaningful on month-scoped pages.
const MONTH_SCOPED = ['/', '/expenses', '/budgets', '/savings', '/settings']

// A module-level reference, not defined inside the component, so it never
// changes identity across renders — usePullToRefresh's effect only needs to
// re-run if this callback itself changes, which it never does.
const reloadPage = () => window.location.reload()

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnlineStatus()
  const { pathname } = useLocation()
  const { month } = useMonthParam()
  const [menuOpen, setMenuOpen] = useState(false)
  const { pulling, distance, ready } = usePullToRefresh(reloadPage)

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
        <div className="mb-8 flex flex-col items-start gap-2.5 px-3 pt-2">
          <img src="/logo.png" alt="" aria-hidden="true" className="h-11 w-auto" />
          <p className="text-base font-semibold tracking-tight text-white">Expenger</p>
        </div>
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
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex-1">
        {!online && (
          <p role="status" className="bg-warn/15 px-4 py-2 text-center text-sm text-warn-text">
            You are offline. Showing the last loaded data — changes are disabled.
          </p>
        )}

        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
          <span className="flex items-center gap-2.5 text-base font-semibold tracking-tight md:hidden">
            <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-auto" />
            Expenger
          </span>
          {MONTH_SCOPED.includes(pathname) ? <MonthSwitcher /> : <span />}
        </header>

        <div
          aria-hidden={!pulling}
          role={pulling ? 'status' : undefined}
          style={{ height: pulling ? distance : 0 }}
          className="flex items-center justify-center overflow-hidden text-xs text-muted transition-[height] duration-150 ease-out"
        >
          {pulling && (ready ? 'Release to refresh' : 'Pull to refresh')}
        </div>

        <main className="mx-auto max-w-3xl p-4">{children}</main>
      </div>

      {menuOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 md:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* All seven sections, in one menu — replaces an earlier bottom tab
          bar that could only fit five and had to drop two behind a Settings
          sub-link as a workaround. */}
      {menuOpen && (
        <nav
          aria-label="Sections"
          className="fixed bottom-20 right-4 z-30 w-48 overflow-hidden rounded-xl bg-accent-deep py-1 shadow-lift md:hidden"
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
              {item.label}
            </NavLink>
          ))}
        </nav>
      )}

      <button
        type="button"
        aria-label={menuOpen ? 'Close sections menu' : 'Open sections menu'}
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        className="fixed bottom-4 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-deep shadow-lift transition hover:bg-accent-soft md:hidden"
      >
        {/* A glyph, not the logo: the artwork doesn't survive at 24px, and a
            menu control should look like a menu control. */}
        <span aria-hidden="true" className="text-2xl leading-none text-white">
          {menuOpen ? '✕' : '☰'}
        </span>
      </button>
    </div>
  )
}
