import { describe, it, expect } from 'vitest'
import { budgetLevel, budgetPercent } from './budgetStatus'

describe('budgetLevel', () => {
  it('is none when no budget is set', () => {
    expect(budgetLevel(5_000, null)).toBe('none')
  })

  it('is none when the budget is zero', () => {
    expect(budgetLevel(5_000, 0)).toBe('none')
  })

  it('is ok below 80 percent', () => {
    expect(budgetLevel(7_900, 10_000)).toBe('ok')
  })

  it('is warning at exactly 80 percent', () => {
    expect(budgetLevel(8_000, 10_000)).toBe('warning')
  })

  it('is warning just under the budget', () => {
    expect(budgetLevel(9_999, 10_000)).toBe('warning')
  })

  it('is over at exactly 100 percent', () => {
    expect(budgetLevel(10_000, 10_000)).toBe('over')
  })

  it('is over above the budget', () => {
    expect(budgetLevel(12_000, 10_000)).toBe('over')
  })

  it('is ok with nothing spent', () => {
    expect(budgetLevel(0, 10_000)).toBe('ok')
  })
})

describe('budgetPercent', () => {
  it('computes the percentage spent', () => {
    expect(budgetPercent(2_500, 10_000)).toBe(25)
  })

  it('returns 0 when no budget is set', () => {
    expect(budgetPercent(2_500, null)).toBe(0)
  })

  it('reports over-budget percentages above 100', () => {
    expect(budgetPercent(15_000, 10_000)).toBe(150)
  })
})
