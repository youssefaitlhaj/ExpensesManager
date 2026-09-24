import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChartCarousel } from './ChartCarousel'

function renderCarousel() {
  render(
    <ChartCarousel label="Charts">
      <p>First chart</p>
      <p>Second chart</p>
      <p>Third chart</p>
    </ChartCarousel>,
  )
}

// jsdom applies no media queries, so only the phone layout is observable:
// the inactive slides carry `hidden` (lifted by `md:block` on wider screens).
const shown = () =>
  screen
    .getAllByRole('group', { hidden: true })
    .filter((slide) => !slide.classList.contains('hidden'))
    .map((slide) => slide.textContent)

function swipe(dx: number, dy = 0) {
  const track = screen.getByText('First chart').closest('[role=group]')!.parentElement!
  fireEvent.touchStart(track, { touches: [{ clientX: 200, clientY: 200 }] })
  fireEvent.touchMove(track, { touches: [{ clientX: 200 + dx, clientY: 200 + dy }] })
  fireEvent.touchEnd(track)
}

describe('ChartCarousel', () => {
  it('shows the first chart to start with', () => {
    renderCarousel()
    expect(shown()).toEqual(['First chart'])
  })

  it('steps with the next and previous buttons, wrapping at both ends', async () => {
    renderCarousel()
    await userEvent.click(screen.getByRole('button', { name: 'Previous chart' }))
    expect(shown()).toEqual(['Third chart'])
    await userEvent.click(screen.getByRole('button', { name: 'Next chart' }))
    expect(shown()).toEqual(['First chart'])
    await userEvent.click(screen.getByRole('button', { name: 'Next chart' }))
    expect(shown()).toEqual(['Second chart'])
  })

  it('swipes left for the next chart and right for the previous, looping', () => {
    renderCarousel()
    swipe(-120)
    expect(shown()).toEqual(['Second chart'])
    swipe(120)
    swipe(120)
    expect(shown()).toEqual(['Third chart'])
  })

  it('ignores short drags and vertical scrolls', () => {
    renderCarousel()
    swipe(-20)
    swipe(-80, -200)
    expect(shown()).toEqual(['First chart'])
  })
})
