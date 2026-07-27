/**
 * All money in this app is integer minor units (cents). This module is the only
 * place that converts to and from the major-unit strings users type and read.
 */

export function parseAmount(input: string): number {
  const trimmed = input.trim()
  if (trimmed === '') throw new Error('Enter an amount')

  const normalized = trimmed.replace(',', '.')
  if (!/^-?\d*\.?\d+$/.test(normalized)) throw new Error('Enter a valid amount')

  const value = Number(normalized)
  if (!Number.isFinite(value)) throw new Error('Enter a valid amount')
  if (value < 0) throw new Error('Amount must be positive')

  // Parse entirely in integer space to avoid float precision issues.
  // Split on decimal point, pad/truncate fraction to 2 digits (minor-unit digits),
  // and decide rounding from the first dropped digit.
  const [intPart = '0', fracPart = ''] = normalized.split('.')

  // Pad the fractional part to at least 3 digits (so we can check for rounding)
  const paddedFrac = (fracPart + '000').slice(0, 3)

  // Extract the two digits we keep and the first digit we drop (for rounding)
  const keptDigits = paddedFrac.slice(0, 2)
  const roundingDigit = parseInt(paddedFrac[2], 10)

  // Compute the minor-unit value
  let cents = parseInt(intPart || '0', 10) * 100 + parseInt(keptDigits, 10)

  // Round up if the first dropped digit is 5 or more
  if (roundingDigit >= 5) {
    cents += 1
  }

  return cents
}

export function formatMoney(cents: number, currency: string, locale = 'en-US'): string {
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  })

  // Get the currency's minor-unit digit count from the formatter's options.
  // This handles currencies like JPY (0 decimals) and BHD (3 decimals).
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2
  const divisor = Math.pow(10, digits)

  return formatter.format(cents / divisor)
}

export function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0
  return (part / whole) * 100
}
