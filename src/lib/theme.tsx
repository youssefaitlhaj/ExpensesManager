import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { PALETTES, paletteAssets, type Palette } from './palettes'

/**
 * Colour theme and light/dark, per device. Both live in localStorage rather
 * than the household's settings: two people sharing a household can each pick
 * their own, and a phone in dark mode shouldn't repaint a laptop.
 *
 * The choice is applied as `data-palette` / `data-theme` on <html>, which
 * selects a block of CSS variables in index.css. index.html runs the same
 * lookup inline before first paint, so the page never flashes the default.
 */

export { PALETTES, type Palette }
export type Appearance = 'system' | 'light' | 'dark'
export type Mode = 'light' | 'dark'

const PALETTE_KEY = 'expenger.palette'
const APPEARANCE_KEY = 'expenger.appearance'
const DARK_QUERY = '(prefers-color-scheme: dark)'

function readPalette(): Palette {
  const stored = safeGet(PALETTE_KEY)
  return (PALETTES as readonly string[]).includes(stored ?? '') ? (stored as Palette) : 'evergreen'
}

function readAppearance(): Appearance {
  const stored = safeGet(APPEARANCE_KEY)
  return stored === 'light' || stored === 'dark' ? stored : 'system'
}

function systemMode(): Mode {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private mode or storage full: the choice still applies for this visit.
  }
}

type ThemeValue = {
  palette: Palette
  appearance: Appearance
  /** What is actually showing: `appearance`, or the device's setting under 'system'. */
  mode: Mode
  setPalette: (p: Palette) => void
  setAppearance: (a: Appearance) => void
}

const ThemeContext = createContext<ThemeValue | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [palette, setPaletteState] = useState<Palette>(readPalette)
  const [appearance, setAppearanceState] = useState<Appearance>(readAppearance)
  const [system, setSystem] = useState<Mode>(systemMode)

  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY)
    if (!query) return
    const onChange = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const mode: Mode = appearance === 'system' ? system : appearance

  useEffect(() => {
    const root = document.documentElement
    root.dataset.palette = palette
    root.dataset.theme = mode
    // The browser and installed-app chrome take the page's background colour.
    const canvas = getComputedStyle(root).getPropertyValue('--canvas').trim()
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta && canvas) meta.setAttribute('content', `rgb(${canvas.split(/\s+/).join(',')})`)
  }, [palette, mode])

  // The tab icon follows at once. The home-screen icon is read from these
  // links only when the app is installed (iOS) or the browser next checks the
  // manifest (Android): neither lets a page swap it immediately.
  useEffect(() => {
    const assets = paletteAssets(palette)
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', assets.manifest)
    document.querySelector('link[rel="icon"]')?.setAttribute('href', assets.favicon)
    document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', assets.appleTouchIcon)
  }, [palette])

  const setPalette = useCallback((p: Palette) => {
    safeSet(PALETTE_KEY, p)
    setPaletteState(p)
  }, [])

  const setAppearance = useCallback((a: Appearance) => {
    safeSet(APPEARANCE_KEY, a)
    setAppearanceState(a)
  }, [])

  const value = useMemo(
    () => ({ palette, appearance, mode, setPalette, setAppearance }),
    [palette, appearance, mode, setPalette, setAppearance],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside ThemeProvider')
  return value
}

/** Theme colours for chart libraries that take a colour string (SVG accepts var()). */
export const chartColor = {
  accent: 'rgb(var(--accent-ink))',
  highlight: 'rgb(var(--highlight))',
  steel: 'rgb(var(--steel))',
  muted: 'rgb(var(--muted))',
  line: 'rgb(var(--line))',
  track: 'rgb(var(--surface-2))',
  surface: 'rgb(var(--surface))',
  ink: 'rgb(var(--ink))',
  good: 'rgb(var(--good))',
  bad: 'rgb(var(--bad))',
} as const
