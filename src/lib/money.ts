/**
 * All money in this app is integer minor units (cents). This module is the only
 * place that converts to and from the major-unit strings users type and read.
 */

// Thrown `Error.message` values are translation keys (see src/lib/i18n),
// never English text -- callers pass them through `t()` at the point of
// display, not before.
export function parseAmount(input: string, currency = 'USD'): number {
  const trimmed = input.trim()
  if (trimmed === '') throw new Error('errors.enterAmount')

  const normalized = trimmed.replace(',', '.')
  if (!/^-?\d*\.?\d+$/.test(normalized)) throw new Error('errors.invalidAmount')

  const value = Number(normalized)
  if (!Number.isFinite(value)) throw new Error('errors.invalidAmount')
  if (value < 0) throw new Error('errors.positiveAmount')

  // Get the currency's minor-unit digit count the same way formatMoney does.
  // This handles currencies like JPY (0 decimals) and BHD (3 decimals).
  const digits =
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  const multiplier = 10 ** digits

  // Parse entirely in integer space to avoid float precision issues.
  // Split on decimal point, pad/truncate fraction to `digits` digits (minor-unit digits),
  // and decide rounding from the first dropped digit.
  const [intPart = '0', fracPart = ''] = normalized.split('.')

  // Pad the fractional part to at least `digits + 1` digits (so we can check for rounding)
  const paddedFrac = (fracPart + '0'.repeat(digits + 1)).slice(0, digits + 1)

  // Extract the digits we keep and the first digit we drop (for rounding)
  const keptDigits = paddedFrac.slice(0, digits)
  const roundingDigit = parseInt(paddedFrac[digits], 10)

  // Compute the minor-unit value
  let cents = parseInt(intPart || '0', 10) * multiplier + (digits > 0 ? parseInt(keptDigits, 10) : 0)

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

/** Currencies offered wherever an amount can be in its own currency (projects, lent & borrowed). */
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'SEK', 'AED'] as const

/** Minor units -> the major-unit string a form field starts with ("12.50", or "1350" for yen). */
export function toAmountInput(cents: number, currency: string): string {
  const digits =
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  return (cents / 10 ** digits).toFixed(digits)
}

/** Totals in several currencies, never converted: "€132.00 · £40.00", the household's currency first. */
export function formatPerCurrency(totals: Map<string, number>, first: string, locale: string): string {
  const codes = [...totals.keys()].filter((c) => (totals.get(c) ?? 0) !== 0)
  if (codes.length === 0) return formatMoney(0, first, locale)
  codes.sort((a, b) => (a === first ? -1 : b === first ? 1 : a.localeCompare(b)))
  return codes.map((c) => formatMoney(totals.get(c) ?? 0, c, locale)).join(' · ')
}
