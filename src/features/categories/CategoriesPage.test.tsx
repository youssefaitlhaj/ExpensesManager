import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CategoriesPage } from './CategoriesPage'
import type { Category } from '@/lib/types'

const archiveMutate = vi.fn()
let categoriesResult: { data: Category[]; isLoading: boolean; error: unknown }

vi.mock('./useCategories', () => ({
  useCategories: () => categoriesResult,
  useArchiveCategory: () => ({ mutate: archiveMutate, isPending: false }),
}))

function category(overrides: Partial<Category>): Category {
  return {
    id: 'cat-1',
    household_id: 'h-1',
    name: 'Groceries',
    color: '#12a150',
    icon: null,
    archived_at: null,
    is_fun: false,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  categoriesResult = { data: [], isLoading: false, error: null }
})

describe('CategoriesPage', () => {
  it('renders the list of categories', () => {
    categoriesResult = {
      data: [
        category({ id: 'cat-1', name: 'Groceries' }),
        category({ id: 'cat-2', name: 'Dining' }),
      ],
      isLoading: false,
      error: null,
    }

    render(<MemoryRouter><CategoriesPage /></MemoryRouter>)

    expect(screen.getByText('Groceries')).toBeInTheDocument()
    expect(screen.getByText('Dining')).toBeInTheDocument()
  })

  it('calls the archive mutation with the category id when Archive is clicked', async () => {
    categoriesResult = {
      data: [category({ id: 'cat-42', name: 'Coffee' })],
      isLoading: false,
      error: null,
    }
    const user = userEvent.setup()

    render(<MemoryRouter><CategoriesPage /></MemoryRouter>)
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(archiveMutate).toHaveBeenCalledWith('cat-42')
  })

  it('renders the empty state when there are no categories', () => {
    categoriesResult = { data: [], isLoading: false, error: null }

    render(<MemoryRouter><CategoriesPage /></MemoryRouter>)

    expect(screen.getByText('No categories yet')).toBeInTheDocument()
  })
})
