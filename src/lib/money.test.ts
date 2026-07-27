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

  it('rejects empty input', () => {
    expect(() => parseAmount('')).toThrow('Enter an amount')
  })

  it('rejects non-numeric input', () => {
    expect(() => parseAmount('abc')).toThrow('Enter a valid amount')
  })

  it('rejects negative amounts', () => {
    expect(() => parseAmount('-5')).toThrow('Amount must be positive')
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
