import { useCallback, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { currentMonthKey, type MonthKey } from '@/lib/dates'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const STORAGE_KEY = 'expenger.month'

function parse(raw: string | null): MonthKey | null {
  return raw && ISO_DATE.test(raw) && !Number.isNaN(Date.parse(raw)) ? `${raw.slice(0, 7)}-01` : null
}

/** sessionStorage can throw (storage disabled); the month then just isn't remembered. */
function remembered(): MonthKey | null {
  try {
    return parse(sessionStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

function remember(month: MonthKey) {
  try {
    sessionStorage.setItem(STORAGE_KEY, month)
  } catch {
    // Not remembered; the URL still carries it.
  }
}

/**
 * The selected month lives in the URL so it survives reloads and is shareable
 * between pages without a context provider. It is also remembered for the
 * session, so a page reached by a link without `?month=` (Recurring, More,
 * a back button) doesn't silently fall back to the current month: picking a
 * month applies to every month-scoped page until the app is closed.
 */
export function useMonthParam() {
  const [params, setParams] = useSearchParams()
  const fromUrl = parse(params.get('month'))
  const month: MonthKey = fromUrl ?? remembered() ?? currentMonthKey()

  // A month arriving by URL (a shared link, browser back/forward) becomes the remembered one.
  useEffect(() => {
    if (fromUrl) remember(fromUrl)
  }, [fromUrl])

  const setMonth = useCallback(
    (next: MonthKey) => {
      remember(next)
      const updated = new URLSearchParams(params)
      updated.set('month', next)
      setParams(updated, { replace: true })
    },
    [params, setParams],
  )

  return { month, setMonth }
}
