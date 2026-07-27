import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { currentMonthKey, type MonthKey } from '@/lib/dates'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The selected month lives in the URL so it survives reloads and is shareable
 * between pages without a context provider.
 */
export function useMonthParam() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('month')

  let month: MonthKey = currentMonthKey()
  if (raw && ISO_DATE.test(raw) && !Number.isNaN(Date.parse(raw))) {
    month = `${raw.slice(0, 7)}-01`
  }

  const setMonth = useCallback(
    (next: MonthKey) => {
      const updated = new URLSearchParams(params)
      updated.set('month', next)
      setParams(updated, { replace: true })
    },
    [params, setParams],
  )

  return { month, setMonth }
}
