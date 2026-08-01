import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CategoryForm } from './CategoryForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useCategories', () => ({
  useCreateCategory: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateCategory: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

function renderForm(props: Parameters<typeof CategoryForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CategoryForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('CategoryForm', () => {
  it('creates a category with the entered name and color', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ onDone })

    await user.type(screen.getByLabelText('Name'), 'Coffee')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#1b2b4d', is_fun: false })
    expect(onDone).toHaveBeenCalled()
  })

  it('trims whitespace from the name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), '  Coffee  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#1b2b4d', is_fun: false })
  })

  it('rejects an empty name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a name')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('updates an existing category', async () => {
    const user = userEvent.setup()
    renderForm({
      category: {
        id: 'cat-1',
        household_id: 'h-1',
        name: 'Coffee',
        color: '#12a150',
        icon: null,
        archived_at: null,
        is_fun: false,
      },
      onDone: vi.fn(),
    })

    const name = screen.getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Cafe')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({ id: 'cat-1', name: 'Cafe', color: '#12a150', is_fun: false })
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('surfaces a duplicate-name error from the database', async () => {
    createMutate.mockRejectedValue({ code: '23505', message: 'duplicate key value' })
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Groceries')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('A category with that name already exists')
  })

  it('creates a category flagged as fun spending', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Dining out')
    await user.click(screen.getByLabelText('This is fun spending'))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Dining out', color: '#1b2b4d', is_fun: true })
  })
})
