import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { setNetworkOnlineForTest, isQueueHeld } from '@/lib/syncGate'
import { SyncConflictGate } from './SyncConflictGate'
import { useUpdateExpense } from '@/features/expenses/useExpenses'

const maybeSingle = vi.fn()
const update = vi.fn()

// The server's side of the story, and the write the queue is holding.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle }) }),
      update: (changes: unknown) => ({ eq: () => update(changes) }),
    }),
  },
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({ data: { currency: 'USD', locale: 'en-US' }, isLoading: false }),
}))

vi.mock('@/lib/useHouseholdId', () => ({ getHouseholdId: async () => 'h-1' }))

const localEdit = {
  id: 'e1',
  category_id: 'cat-rent',
  amount_cents: 45000,
  occurred_on: '2026-09-01',
  label: 'Rent',
  note: null,
}

let client: QueryClient

/** Edits an expense with no connection, then reconnects. */
function Harness() {
  const edit = useUpdateExpense()
  return (
    <>
      <button type="button" onClick={() => edit.mutate(localEdit)}>
        edit rent
      </button>
      <SyncConflictGate />
    </>
  )
}

function renderHarness() {
  return render(
    <QueryClientProvider client={client}>
      <Harness />
    </QueryClientProvider>,
  )
}

async function editOfflineThenReconnect() {
  setNetworkOnlineForTest(false)
  renderHarness()
  await userEvent.click(screen.getByRole('button', { name: 'edit rent' }))
  await waitFor(() => expect(isQueueHeld()).toBe(true))
  setNetworkOnlineForTest(true)
}

beforeEach(() => {
  vi.clearAllMocks()
  update.mockResolvedValue({ error: null })
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } },
  })
})

afterEach(() => setNetworkOnlineForTest(true))

describe('reconnecting with queued changes', () => {
  it('sends them without a word when the server has not moved', async () => {
    // Same values the device is holding: nothing contradicts.
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 45000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()

    await waitFor(() => expect(update).toHaveBeenCalled())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks which version to keep when the server has moved', async () => {
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 35000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()

    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('These changes clash')).toBeInTheDocument()
    // Nothing is sent while the question stands.
    expect(update).not.toHaveBeenCalled()
  })

  it('shows both sides on request, server first', async () => {
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 35000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Show changed data' }))

    expect(within(dialog).getByRole('heading', { name: 'Expenses' })).toBeInTheDocument()
    expect(within(dialog).getByText('Rent:')).toBeInTheDocument()
    expect(within(dialog).getByText('$350.00 — $450.00')).toBeInTheDocument()
    expect(within(dialog).getByText('Server')).toBeInTheDocument()
    expect(within(dialog).getByText('This device')).toBeInTheDocument()
  })

  it('sends the local version when the user keeps theirs', async () => {
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 35000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep mine' }))

    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(expect.objectContaining({ amount_cents: 45000 })),
    )
  })

  it('drops the queued write when the user keeps the server version', async () => {
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 35000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep server' }))

    await waitFor(() => expect(client.getMutationCache().getAll()).toHaveLength(0))
    expect(update).not.toHaveBeenCalled()
  })

  it('keeps holding the write when the user picks neither', async () => {
    maybeSingle.mockResolvedValue({
      data: { label: 'Rent', amount_cents: 35000, occurred_on: '2026-09-01' },
    })

    await editOfflineThenReconnect()
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Neither, decide later' }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(update).not.toHaveBeenCalled()
    expect(client.getMutationCache().getAll()).toHaveLength(1)
    expect(isQueueHeld()).toBe(true)
  })
})
