import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ProjectProgress } from './ProjectProgress'

const base = { name: 'Driving licence', currency: 'USD', locale: 'en-US' }

describe('ProjectProgress', () => {
  it('shows the running total and the amount left against a target', () => {
    render(<ProjectProgress {...base} spentCents={150000} targetCents={500000} />)

    expect(screen.getByText('$1,500.00')).toBeInTheDocument()
    expect(screen.getByText('$3,500.00 left')).toBeInTheDocument()
    expect(screen.getByText('Target $5,000.00')).toBeInTheDocument()
    expect(screen.getByText('30% of target')).toBeInTheDocument()
    expect(screen.getByLabelText('Driving licence target usage')).toHaveAttribute(
      'aria-valuenow',
      '30',
    )
  })

  it('renders no bar and no target line when there is no target', () => {
    render(<ProjectProgress {...base} spentCents={150000} targetCents={null} />)

    expect(screen.getByText('$1,500.00')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByText(/of target/)).not.toBeInTheDocument()
  })

  it('reads as complete exactly on target', () => {
    render(<ProjectProgress {...base} spentCents={500000} targetCents={500000} />)

    expect(screen.getByText('Target reached')).toBeInTheDocument()
    expect(screen.getByLabelText('Driving licence target usage')).toHaveAttribute(
      'data-level',
      'complete',
    )
  })

  it('reports the overspend past the target rather than a negative remainder', () => {
    render(<ProjectProgress {...base} spentCents={700000} targetCents={500000} />)

    expect(screen.getByText('$2,000.00 over')).toBeInTheDocument()
    expect(screen.queryByText(/left/)).not.toBeInTheDocument()
  })

  it('caps the bar width at 100 percent while reporting the true percentage', () => {
    render(<ProjectProgress {...base} spentCents={700000} targetCents={500000} />)

    expect(screen.getByText('140% of target')).toBeInTheDocument()
    const bar = screen.getByLabelText('Driving licence target usage').firstChild as HTMLElement
    expect(bar.style.width).toBe('100%')
  })

  it('shows a date range, collapsing a single-day project to one date', () => {
    const { rerender } = render(
      <ProjectProgress
        {...base}
        spentCents={150000}
        targetCents={null}
        range={{ from: '2026-03-02', to: '2026-08-12' }}
      />,
    )
    expect(screen.getByText('Mar 2, 2026 — Aug 12, 2026')).toBeInTheDocument()

    rerender(
      <ProjectProgress
        {...base}
        spentCents={150000}
        targetCents={null}
        range={{ from: '2026-03-02', to: '2026-03-02' }}
      />,
    )
    expect(screen.getByText('Mar 2, 2026')).toBeInTheDocument()
  })
})
