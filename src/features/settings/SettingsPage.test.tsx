import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SettingsPage } from './SettingsPage'
import { ThemeProvider } from '@/lib/theme'

const updateSettings = vi.fn()
const setSalary = vi.fn()

vi.mock('./useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h-1', currency: 'USD', locale: 'en-US', save_percent: 60, salary_recurring: false },
    isLoading: false,
    error: null,
  }),
  useUpdateSettings: () => ({ mutateAsync: updateSettings, isPending: false }),
}))

vi.mock('./useSalary', () => ({
  useSalary: () => ({
    data: { amountCents: 500000, isInherited: false, sourceMonth: null },
    isLoading: false,
    error: null,
  }),
  useSetSalary: () => ({ mutateAsync: setSalary, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: [{ id: 'c1', name: 'Groceries', color: '#3b6ef6', is_fun: false }], isLoading: false, error: null }),
  useCreateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateCategory: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useArchiveCategory: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { email: 'alice@test.dev' }, signOut: vi.fn() }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings?month=2026-07-01']}>
        <ThemeProvider>
          <SettingsPage />
        </ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  updateSettings.mockResolvedValue(undefined)
  setSalary.mockResolvedValue(undefined)
})

describe('SettingsPage', () => {
  it('shows the existing salary in major units', () => {
    renderPage()
    expect(screen.getByLabelText(/Salary for/)).toHaveValue('5000.00')
  })

  it('saves the salary as integer cents', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText(/Salary for/)
    await user.clear(field)
    await user.type(field, '6250.50')
    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(setSalary).toHaveBeenCalledWith({ month: '2026-07-01', amountCents: 625050 })
  })

  it('saves the carry-forward switch with the salary, before writing it', async () => {
    const user = userEvent.setup()
    const order: string[] = []
    updateSettings.mockImplementation(async () => { order.push('settings') })
    setSalary.mockImplementation(async () => { order.push('salary') })
    renderPage()

    await user.click(screen.getByLabelText('Same salary for all months'))
    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(updateSettings).toHaveBeenCalledWith({ salary_recurring: true })
    // useSetSalary reads the persisted flag to decide whether later months
    // inherit, so the flag has to be stored first to take effect at all.
    expect(order).toEqual(['settings', 'salary'])
  })

  it('leaves the switch alone when the salary is saved without touching it', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(setSalary).toHaveBeenCalled()
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('rejects an invalid salary', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText(/Salary for/)
    await user.clear(field)
    await user.type(field, 'abc')
    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(setSalary).not.toHaveBeenCalled()
  })

  it('previews the split of this month at the current percentage', () => {
    renderPage()
    // salary 5000.00, nothing spent in the mock → remaining 5000.00, 60/40
    expect(screen.getByTestId('save-preview')).toHaveTextContent('$3,000.00')
    expect(screen.getByTestId('fun-preview')).toHaveTextContent('$2,000.00')
  })

  it('shows the fun share as the complement of the save share', () => {
    renderPage()
    expect(screen.getByTestId('fun-percent')).toHaveTextContent('40')
  })

  it('updates the preview as the percentage changes, before saving', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '75')

    expect(screen.getByTestId('save-preview')).toHaveTextContent('$3,750.00')
    expect(screen.getByTestId('fun-preview')).toHaveTextContent('$1,250.00')
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('saves the save percentage', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '75')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(updateSettings).toHaveBeenCalledWith({
      currency: 'USD',
      locale: 'en-US',
      save_percent: 75,
      salary_recurring: false,
    })
  })

  it('rejects a percentage above 100', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '150')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Enter 0 to 100')).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('rejects an empty percentage and does not save', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Enter 0 to 100')).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('keeps the preview at the last valid percentage when the field is cleared', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)

    expect(screen.getByTestId('fun-percent')).toHaveTextContent('40')
    expect(screen.getByTestId('save-preview')).toHaveTextContent('$3,000.00')
    expect(screen.getByTestId('fun-preview')).toHaveTextContent('$2,000.00')
  })

  it('saves a save percentage of exactly 0', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '0')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(updateSettings).toHaveBeenCalledWith({
      currency: 'USD',
      locale: 'en-US',
      save_percent: 0,
      salary_recurring: false,
    })
  })

  it('saves a save percentage of exactly 100', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '100')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(updateSettings).toHaveBeenCalledWith({
      currency: 'USD',
      locale: 'en-US',
      save_percent: 100,
      salary_recurring: false,
    })
  })

  it('rejects a non-integer percentage', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '60.5')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Use a whole number')).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('rejects a whitespace-only percentage', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '   ')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Enter 0 to 100')).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()
  })
})

describe('SettingsPage appearance', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to Evergreen, following the device', () => {
    renderPage()
    expect(screen.getByRole('radio', { name: /Evergreen/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'System' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('switches the colour theme and light/dark for this device', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('radio', { name: /Graphite/ }))
    await user.click(screen.getByRole('button', { name: 'Dark' }))
    expect(document.documentElement.dataset.palette).toBe('graphite')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('expenger.palette')).toBe('graphite')
    expect(localStorage.getItem('expenger.appearance')).toBe('dark')
  })

  it('lists categories in Settings', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Categories' })).toBeInTheDocument()
    expect(screen.getByText('Groceries')).toBeInTheDocument()
  })
})

describe('SettingsPage version', () => {
  it('shows the app version', () => {
    renderPage()
    expect(screen.getByTestId('app-version')).toHaveTextContent('Expenger version 2.0.0')
  })
})
