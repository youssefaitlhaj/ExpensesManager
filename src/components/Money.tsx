import { formatMoney } from '@/lib/money'

type Props = {
  cents: number
  currency: string
  locale?: string
  className?: string
}

export function Money({ cents, currency, locale, className }: Props) {
  return <span className={className}>{formatMoney(cents, currency, locale)}</span>
}
