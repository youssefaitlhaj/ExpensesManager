import { formatMoney } from '@/lib/money'
import { useCountUp } from '@/hooks/useCountUp'

type Props = {
  cents: number
  currency: string
  locale?: string
  className?: string
  /**
   * Count up to the value instead of appearing at it. Opt-in rather than the
   * default: it belongs on the handful of figures a page is *about*, and would
   * be noise on every amount in a fifty-row expense list.
   */
  animate?: boolean
}

export function Money({ cents, currency, locale, className, animate = false }: Props) {
  // Called unconditionally, as hooks must be; a target of 0 that starts at 0
  // never schedules a frame.
  const counted = useCountUp(animate ? cents : 0)

  return (
    <span className={className}>{formatMoney(animate ? counted : cents, currency, locale)}</span>
  )
}
