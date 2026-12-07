import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeProvider, useTheme } from './theme'

function PickNavy() {
  const { setPalette } = useTheme()
  return <button onClick={() => setPalette('navy')}>navy</button>
}

const href = (rel: string) => document.querySelector(`link[rel="${rel}"]`)?.getAttribute('href')

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    document.head.innerHTML = `
      <link rel="icon" href="/icons/evergreen/favicon.png">
      <link rel="apple-touch-icon" href="/icons/evergreen/apple-touch-icon.png">
      <link rel="manifest" href="/manifest.webmanifest">`
  })

  it('points the tab icon, home-screen icon and manifest at the chosen theme', async () => {
    render(<ThemeProvider><PickNavy /></ThemeProvider>)
    expect(href('manifest')).toBe('/manifest.webmanifest')

    await userEvent.click(screen.getByRole('button', { name: 'navy' }))

    expect(href('icon')).toBe('/icons/navy/favicon.png')
    expect(href('apple-touch-icon')).toBe('/icons/navy/apple-touch-icon.png')
    expect(href('manifest')).toBe('/manifest-navy.webmanifest')
  })
})
