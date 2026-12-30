import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setNetworkOnlineForTest } from '@/lib/syncGate'
import { Sheet } from './Sheet'

afterEach(() => setNetworkOnlineForTest(true))

describe('Sheet', () => {
  it('closes on Escape', async () => {
    const onClose = vi.fn()
    render(<Sheet open title="Outer" onClose={onClose}>body</Sheet>)
    await userEvent.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('dismisses only the nested sheet on Escape, not the one behind it', async () => {
    const onCloseOuter = vi.fn()
    const onCloseInner = vi.fn()
    render(
      <Sheet open title="Outer" onClose={onCloseOuter}>
        <Sheet nested open title="Inner" onClose={onCloseInner}>
          body
        </Sheet>
      </Sheet>,
    )

    await userEvent.keyboard('{Escape}')
    expect(onCloseInner).toHaveBeenCalledTimes(1)
    expect(onCloseOuter).not.toHaveBeenCalled()
  })

  it('leaves the offline banner to the outer sheet', () => {
    setNetworkOnlineForTest(false)
    render(
      <Sheet open title="Outer" onClose={vi.fn()}>
        <Sheet nested open title="Inner" onClose={vi.fn()}>
          body
        </Sheet>
      </Sheet>,
    )
    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  // jsdom has no layout, so this checks what decides the position: inside an
  // animated card, `fixed` is measured against the card, not the screen.
  it('opens outside the card it was opened from', () => {
    render(
      <div data-testid="card">
        <Sheet open title="From a card" onClose={() => {}}>Body</Sheet>
      </div>,
    )
    expect(screen.getByTestId('card')).not.toContainElement(screen.getByRole('dialog', { name: 'From a card' }))
  })
})
