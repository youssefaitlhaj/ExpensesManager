import { describe, it, expect } from 'vitest'
import { parseAmount, formatMoney, sumCents, percentOf } from './money'

describe('parseAmount', () => {
  it('parses whole numbers to cents', () => {
    expect(parseAmount('42')).toBe(4200)
  })

  it('parses two decimal places', () => {
    expect(parseAmount('42.50')).toBe(4250)
  })

  it('parses one decimal place', () => {
    expect(parseAmount('42.5')).toBe(4250)
  })

  it('accepts a comma as the decimal separator', () => {
    expect(parseAmount('42,50')).toBe(4250)
  })

  it('ignores surrounding whitespace', () => {
    expect(parseAmount('  7.25  ')).toBe(725)
  })

  it('rounds beyond two decimals rather than truncating', () => {
    expect(parseAmount('0.005')).toBe(1)
    expect(parseAmount('0.004')).toBe(0)
  })

  it('does not lose precision on values that float math mangles', () => {
    expect(parseAmount('1.15')).toBe(115)
    expect(parseAmount('8.35')).toBe(835)
  })

  it('handles edge cases with 5+ decimal places', () => {
    expect(parseAmount('0.0049999')).toBe(0)
    expect(parseAmount('0.0050001')).toBe(1)
    expect(parseAmount('1.005')).toBe(101)
    expect(parseAmount('2.675')).toBe(268)
  })

  it('handles large values', () => {
    expect(parseAmount('999999.99')).toBe(99999999)
  })

  it('handles leading decimal point', () => {
    expect(parseAmount('.5')).toBe(50)
  })

  it('rejects empty input', () => {
    expect(() => parseAmount('')).toThrow('errors.enterAmount')
  })

  it('rejects non-numeric input', () => {
    expect(() => parseAmount('abc')).toThrow('errors.invalidAmount')
    expect(() => parseAmount('1e2')).toThrow('errors.invalidAmount')
    expect(() => parseAmount('+5')).toThrow('errors.invalidAmount')
    expect(() => parseAmount('1.2.3')).toThrow('errors.invalidAmount')
    expect(() => parseAmount('5.')).toThrow('errors.invalidAmount')
  })

  it('rejects negative amounts', () => {
    expect(() => parseAmount('-5')).toThrow('errors.positiveAmount')
  })

  it('parses JPY (0 decimal places) without multiplying by 100', () => {
    expect(parseAmount('500', 'JPY')).toBe(500)
  })

  it('parses BHD (3 decimal places)', () => {
    expect(parseAmount('1.5', 'BHD')).toBe(1500)
  })

  it('defaults to USD (2 decimal places) when no currency is given', () => {
    expect(parseAmount('42.50')).toBe(4250)
  })

  it('round-trips a JPY amount through formatMoney without a 100x error', () => {
    expect(formatMoney(parseAmount('500', 'JPY'), 'JPY')).toBe('¥500')
  })
})

describe('formatMoney', () => {
  it('formats cents as major units with the currency', () => {
    expect(formatMoney(4250, 'USD', 'en-US')).toBe('$42.50')
  })

  it('formats zero', () => {
    expect(formatMoney(0, 'USD', 'en-US')).toBe('$0.00')
  })

  it('formats negative values', () => {
    expect(formatMoney(-4250, 'USD', 'en-US')).toBe('-$42.50')
  })

  it('formats JPY (0 decimal places)', () => {
    expect(formatMoney(1500, 'JPY', 'en-US')).toBe('¥1,500')
  })

  it('formats BHD (3 decimal places)', () => {
    const result = formatMoney(1500, 'BHD', 'en-US')
    // Match the numeric part (1.500) allowing for locale-specific formatting
    expect(result).toMatch(/1\.500/)
  })
})

describe('sumCents', () => {
  it('sums an empty list to zero', () => {
    expect(sumCents([])).toBe(0)
  })

  it('sums integer cents exactly', () => {
    expect(sumCents([115, 835, 1])).toBe(951)
  })
})

describe('percentOf', () => {
  it('computes a percentage', () => {
    expect(percentOf(50, 200)).toBe(25)
  })

  it('returns 0 when the whole is zero', () => {
    expect(percentOf(50, 0)).toBe(0)
  })

  it('returns 0 when the whole is negative', () => {
    expect(percentOf(50, -10)).toBe(0)
  })
})
