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

  // Round in string space first: Number('0.005') * 100 is 0.4999... in binary float.
  return Math.round(Number((value * 100).toFixed(4)))
}

export function formatMoney(cents: number, currency: string, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(cents / 100)
}

export function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0
  return (part / whole) * 100
}
