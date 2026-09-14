import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query'
import { setNetworkOnlineForTest } from '@/lib/syncGate'
import { SyncStatus } from './SyncStatus'

/** Stands in for any of the app's writes; what matters is that it is made
 *  through React Query. */
function Writer({ fails = false }: { fails?: boolean }) {
  const save = useMutation({
    mutationKey: ['test', 'save'],
    mutationFn: async () => {
      if (fails) throw new Error('rejected')
      return undefined
    },
  })
  return (
    <button type="button" onClick={() => save.mutate()}>
      save
    </button>
  )
}

let client: QueryClient

function renderStatus(fails = false) {
  return render(
    <QueryClientProvider client={client}>
      <SyncStatus />
      <Writer fails={fails} />
    </QueryClientProvider>,
  )
}

/** A write made with no connection: paused, waiting in the queue. */
async function queueWrite() {
  await userEvent.click(screen.getByRole('button', { name: 'save' }))
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { mutations: { retry: 0 } } })
  setNetworkOnlineForTest(true)
})

afterEach(() => {
  setNetworkOnlineForTest(true)
  vi.restoreAllMocks()
})

describe('SyncStatus', () => {
  it('says nothing while online with nothing waiting', () => {
    renderStatus()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('explains that offline changes are kept, not lost', () => {
    setNetworkOnlineForTest(false)
    renderStatus()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Changes are saved on this device and sent when you are back',
    )
  })

  it('does not let a rejected write disappear silently', async () => {
    renderStatus(true)

    await queueWrite()

    expect(await screen.findByRole('status')).toHaveTextContent(
      '1 change could not be saved. Re-enter it to try again.',
    )
  })

  it('counts what is waiting to be sent', async () => {
    setNetworkOnlineForTest(false)
    renderStatus()

    await queueWrite()
    expect(screen.getByRole('status')).toHaveTextContent('1 change is waiting.')

    await queueWrite()
    expect(screen.getByRole('status')).toHaveTextContent('2 changes are waiting.')
  })
})
