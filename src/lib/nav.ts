import type { TranslationKey } from '@/lib/i18n'

/**
 * The app's sections and where each lives in the navigation.
 *
 * Phone: a bottom tab bar holds the three everyday sections plus More; the
 * rest are listed on the More page. Desktop: a sidebar groups all of them.
 */

export type Section = {
  to: string
  label: TranslationKey
  icon: 'home' | 'receipt' | 'pie' | 'repeat' | 'vault' | 'folder' | 'trend' | 'swap' | 'sliders'
}

export const OVERVIEW: Section[] = [
  { to: '/', label: 'nav.dashboard', icon: 'home' },
  { to: '/expenses', label: 'nav.expenses', icon: 'receipt' },
  { to: '/budgets', label: 'nav.budgets', icon: 'pie' },
]

export const PLANNING: Section[] = [
  { to: '/recurring', label: 'nav.recurring', icon: 'repeat' },
  { to: '/savings', label: 'nav.savings', icon: 'vault' },
  { to: '/projects', label: 'nav.projects', icon: 'folder' },
  { to: '/forecast', label: 'nav.forecast', icon: 'trend' },
  { to: '/debts', label: 'nav.debts', icon: 'swap' },
]

export const SETTINGS: Section = { to: '/settings', label: 'nav.settings', icon: 'sliders' }

/** Sections reached from the More tab on a phone; their pages show a back button there. */
export const MORE_SECTIONS = [...PLANNING.map((s) => s.to), SETTINGS.to]

/** Pages whose figures depend on the chosen month: links keep `?month=` and the header shows the month switcher. */
export const MONTH_SCOPED = ['/', '/expenses', '/budgets', '/savings', '/settings']

export function isMoreSection(pathname: string) {
  return pathname === '/more' || MORE_SECTIONS.some((to) => pathname === to || pathname.startsWith(`${to}/`))
}
