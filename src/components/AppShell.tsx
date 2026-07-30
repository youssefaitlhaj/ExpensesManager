import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useMonthParam } from '@/hooks/useMonthParam'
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

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnlineStatus()
  const { pathname } = useLocation()
  const { month } = useMonthParam()

  const hrefFor = (path: string) => (MONTH_SCOPED.includes(path) ? `${path}?month=${month}` : path)

  return (
    <div className="min-h-screen pb-20 md:flex md:pb-0">
      <nav className="hidden w-52 shrink-0 border-r border-slate-200 bg-white p-4 md:block">
        <p className="mb-6 px-3 text-sm font-semibold">ExpensesManager</p>
        <ul className="flex flex-col gap-1">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={hrefFor(item.to)}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm ${
                    isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-slate-50'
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
          <span className="text-sm font-semibold md:hidden">ExpensesManager</span>
          {MONTH_SCOPED.includes(pathname) ? <MonthSwitcher /> : <span />}
        </header>

        <main className="mx-auto max-w-3xl p-4">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-white md:hidden">
        {/* Seven nav entries can't all fit the mobile tab bar (5 max), so this
            keeps Settings reachable on mobile — dropping it was a known gap
            from an earlier task — at the cost of Categories/Recurring, which
            are linked from the Settings page's Manage card instead. */}
        {[...NAV.slice(0, 4), NAV[6]].map((item) => (
          <NavLink
            key={item.to}
            to={hrefFor(item.to)}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex-1 py-2.5 text-center text-[11px] ${isActive ? 'font-medium text-accent' : 'text-muted'}`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
