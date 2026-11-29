import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ProjectForm } from './ProjectForm'
import { pickOption } from '@/test/pickOption'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useProjects', () => ({
  useCreateProject: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateProject: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  todayISO: () => '2026-08-17',
}))

function renderForm(props: Parameters<typeof ProjectForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ProjectForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue({ id: 'p1', name: 'Driving licence' })
  updateMutate.mockResolvedValue(undefined)
})

describe('ProjectForm', () => {
  it('creates a project with a target converted to cents', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ onDone })

    await user.type(screen.getByLabelText('Name'), 'Driving licence')
    await user.type(screen.getByLabelText('Target (optional)'), '5000')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      name: 'Driving licence',
      target_cents: 500000,
      currency: null,
      started_on: '2026-08-17',
      note: null,
    })
  })

  it('takes a long, multi-line note', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })
    const note = `Quotes:\n${'Garage A 4200, Garage B 3900. '.repeat(10)}`.trim()

    await user.type(screen.getByLabelText('Name'), 'Driving licence')
    await user.click(screen.getByLabelText('Note (optional)'))
    await user.paste(note)
    expect(screen.getByText(`${1000 - note.length} characters left`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(note.length).toBeGreaterThan(200)
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ note }))
  })

  it('hands the created project back so the caller can navigate to it', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ onDone })

    await user.type(screen.getByLabelText('Name'), 'Driving licence')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onDone).toHaveBeenCalledWith({ id: 'p1', name: 'Driving licence' })
  })

  it('treats a blank target as no target rather than an error', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Move')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Move', target_cents: null }),
    )
  })

  it('requires a name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Give the project a name')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a whitespace-only name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), '   ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Give the project a name')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a zero target', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Laptop')
    await user.type(screen.getByLabelText('Target (optional)'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByText('Target must be more than zero, or leave it empty'),
    ).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('surfaces a duplicate name on the name field', async () => {
    const user = userEvent.setup()
    createMutate.mockRejectedValue({ code: '23505', message: 'duplicate key value' })
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Driving licence')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(
      await screen.findByText('A project with that name already exists.'),
    ).toBeInTheDocument()
  })

  it('prefills and updates an existing project', async () => {
    const user = userEvent.setup()
    renderForm({
      project: {
        id: 'p1',
        household_id: 'h',
        name: 'Driving licence',
        target_cents: 500000,
        currency: null,
        started_on: '2026-03-01',
        note: null,
        created_at: '2026-03-01T00:00:00Z',
      },
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('Name')).toHaveValue('Driving licence')
    expect(screen.getByLabelText('Target (optional)')).toHaveValue('5000.00')
    expect(screen.getByLabelText('Started on')).toHaveAttribute('data-value', '2026-03-01')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1', target_cents: 500000 }),
    )
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('keeps a project in its own currency', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })
    await user.type(screen.getByLabelText('Name'), 'Japan trip')
    await pickOption(user, 'Currency', 'JPY')
    await user.type(screen.getByLabelText('Target (optional)'), '650000')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    // Yen has no minor unit, so ¥650,000 is stored as 650000.
    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ currency: 'JPY', target_cents: 650000 }))
  })
})
