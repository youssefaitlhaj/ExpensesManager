import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import {
  QueryClient,
  QueryClientProvider,
  dehydrate,
  hydrate,
  onlineManager,
} from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { defineMutation, registerMutationDefaults, useOfflineMutation } from './offlineMutations'

const run = vi.fn()

const saveThing = defineMutation<{ name: string }>({
  key: ['test-thing', 'save'],
  run: (vars) => run(vars),
  optimistic: (client, vars) => {
    client.setQueryData<string[]>(['things'], (rows) => [...(rows ?? []), vars.name])
  },
  invalidate: (client) => client.invalidateQueries({ queryKey: ['things'] }),
})

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } } })
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  run.mockResolvedValue(undefined)
  onlineManager.setOnline(true)
})

afterEach(() => onlineManager.setOnline(true))

describe('offline mutations', () => {
  it('sends the write straight out when online', async () => {
    const client = makeClient()
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    await act(() => result.current.mutateAsync({ name: 'Coffee' }))

    expect(run).toHaveBeenCalledWith({ name: 'Coffee' })
  })

  it('queues the write instead of failing it when offline', async () => {
    const client = makeClient()
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    onlineManager.setOnline(false)
    await act(() => result.current.mutateAsync({ name: 'Coffee' }))

    expect(run).not.toHaveBeenCalled()
    await waitFor(() => expect(result.current.isPaused).toBe(true))
  })

  it('does not leave the caller waiting on a connection that is not there', async () => {
    const client = makeClient()
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    onlineManager.setOnline(false)
    // Resolves now, with no result: the write has been queued, not made.
    await expect(act(() => result.current.mutateAsync({ name: 'Coffee' }))).resolves.toBeUndefined()
  })

  it('reports a queued write as not pending, so Save buttons come back', async () => {
    const client = makeClient()
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    onlineManager.setOnline(false)
    await act(() => result.current.mutateAsync({ name: 'Coffee' }))

    await waitFor(() => expect(result.current.isPaused).toBe(true))
    expect(result.current.isPending).toBe(false)
  })

  it('shows an offline write in the cache immediately', async () => {
    const client = makeClient()
    client.setQueryData(['things'], ['Rent'])
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    onlineManager.setOnline(false)
    await act(() => result.current.mutateAsync({ name: 'Coffee' }))

    expect(client.getQueryData(['things'])).toEqual(['Rent', 'Coffee'])
  })

  it('sends what was queued once the connection returns', async () => {
    const client = makeClient()
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(client) })

    onlineManager.setOnline(false)
    await act(() => result.current.mutateAsync({ name: 'Coffee' }))
    expect(run).not.toHaveBeenCalled()

    await act(async () => {
      onlineManager.setOnline(true)
    })

    await waitFor(() => expect(run).toHaveBeenCalledWith({ name: 'Coffee' }))
  })

  it('survives the app being closed and reopened offline', async () => {
    const first = makeClient()
    registerMutationDefaults(first)
    const { result } = renderHook(() => useOfflineMutation(saveThing), { wrapper: wrapper(first) })

    onlineManager.setOnline(false)
    await act(() => result.current.mutateAsync({ name: 'Coffee' }))

    // What the persister writes to storage, and what it reads back into a
    // brand-new client on the next launch. The function is not in there --
    // registerMutationDefaults is what gives it back.
    const stored = JSON.parse(JSON.stringify(dehydrate(first)))

    const second = makeClient()
    registerMutationDefaults(second)
    hydrate(second, stored)
    expect(second.getMutationCache().getAll()).toHaveLength(1)

    onlineManager.setOnline(true)
    await act(() => second.resumePausedMutations())

    expect(run).toHaveBeenCalledWith({ name: 'Coffee' })
  })
})
