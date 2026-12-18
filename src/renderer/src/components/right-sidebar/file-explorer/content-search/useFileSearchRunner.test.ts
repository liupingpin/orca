// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type {
  SearchFileResult,
  SearchProgressEvent,
  SearchResult
} from '../../../../../../shared/file-search/code-search-types'
import { useFileSearchRunner } from './useFileSearchRunner'

const WORKTREE_ID = 'wt-1'
// Stable like the app's useCallback; a fresh callback per render would re-run the runner's cancel effect.
const updateActiveSearchState: Parameters<
  typeof useFileSearchRunner
>[0]['updateActiveSearchState'] = (updates) =>
  useAppStore.getState().updateFileSearchState(WORKTREE_ID, updates)
const initial = useAppStore.getState()
const pending: {
  query: string
  streamId?: string
  resolve: (result: SearchResult) => void
}[] = []
// Not reset per test: the client keeps one shared subscription while any search is in flight.
let progressListeners: ((event: SearchProgressEvent) => void)[] = []

function resultFor(query: string): SearchResult {
  return {
    totalMatches: 1,
    truncated: false,
    files: [
      {
        filePath: `/repo/${query}.ts`,
        relativePath: `${query}.ts`,
        matches: [{ line: 1, column: 1, matchLength: query.length, lineContent: query }]
      }
    ]
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  pending.length = 0
  Object.assign(window, {
    api: {
      ...window.api,
      fs: {
        search: (options: { query: string; streamId?: string }) =>
          new Promise<SearchResult>((resolve) =>
            pending.push({ query: options.query, streamId: options.streamId, resolve })
          ),
        cancelSearch: async () => undefined,
        onSearchProgress: (listener: (event: SearchProgressEvent) => void) => {
          progressListeners.push(listener)
          return () => {
            progressListeners = progressListeners.filter((entry) => entry !== listener)
          }
        }
      }
    }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  useAppStore.setState(initial, true)
})

function stored() {
  return useAppStore.getState().fileSearchStateByWorktree[WORKTREE_ID]
}

async function settle(ms: number): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(ms)
  })
}

describe('text search runner publication', () => {
  const render = () =>
    renderHook(() =>
      useFileSearchRunner({
        activeWorktreeId: WORKTREE_ID,
        worktreePath: '/repo',
        updateActiveSearchState
      })
    )

  it('never publishes a scan that a newer query replaced', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    act(() => result.current.executeSearch('cars'))
    await settle(300)
    expect(pending.map((request) => request.query)).toEqual(['cart', 'cars'])

    await act(async () => pending[0].resolve(resultFor('cart')))
    expect(stored()?.results).toBeNull()
    expect(stored()?.loading).toBe(true)

    await act(async () => pending[1].resolve(resultFor('cars')))
    expect(stored()?.results?.files[0].relativePath).toBe('cars.ts')
    expect(stored()?.query).toBe('cars')
    expect(stored()?.loading).toBe(false)
  })

  it('drops an in-flight scan once the query is cleared', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    act(() => result.current.cancelPendingSearch())
    await act(async () => pending[0].resolve(resultFor('cart')))
    expect(stored()?.results).toBeNull()
    expect(stored()?.loading).toBe(false)
  })

  it('never publishes an in-flight scan after its execution host changes', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    const published: SearchResult[] = []
    const unsubscribe = useAppStore.subscribe((state) => {
      const results = state.fileSearchStateByWorktree[WORKTREE_ID]?.results
      if (results) {
        published.push(results)
      }
    })
    const readStore = useAppStore.getState
    // Expose the live owner to the runner before React observes the host change.
    const liveStore = vi.spyOn(useAppStore, 'getState').mockImplementation(() => ({
      ...readStore(),
      repos: [
        {
          id: WORKTREE_ID,
          path: '/repo',
          displayName: 'repo',
          badgeColor: '#000',
          addedAt: 0,
          executionHostId: 'runtime:other'
        }
      ]
    }))
    try {
      await act(async () => pending[0].resolve(resultFor('cart')))
      expect(published).toEqual([])
      expect(stored()?.loading).toBe(false)
    } finally {
      liveStore.mockRestore()
      unsubscribe()
    }
  })

  it('rejects a pattern written during dispatch with its own notice', async () => {
    const { result } = render()
    const unsubscribe = useAppStore.subscribe((state, prev) => {
      if (stored()?.loading && !prev.fileSearchStateByWorktree[WORKTREE_ID]?.loading) {
        state.updateFileSearchState(WORKTREE_ID, { excludePattern: 'x'.repeat(9000) })
      }
    })
    try {
      act(() => result.current.executeSearch('cart'))
      await settle(300)
      expect(stored()?.error).toEqual({
        kind: 'input-limit',
        message: 'Exclude pattern is too long'
      })
      expect(pending).toEqual([])
    } finally {
      unsubscribe()
    }
  })

  it('lets an explicit seed search one character', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('x', { allowShortQuery: true }))
    await settle(300)
    expect(pending.map((request) => request.query)).toEqual(['x'])
  })
})

function matchFile(name: string): SearchFileResult {
  return {
    filePath: `/repo/${name}`,
    relativePath: name,
    matches: [{ line: 1, column: 1, matchLength: 4, lineContent: 'cart' }],
    matchCount: 1
  }
}

async function stream(index: number, files: SearchFileResult[]): Promise<void> {
  await act(async () => {
    for (const listener of progressListeners) {
      listener({ streamId: pending[index]?.streamId ?? '', files })
    }
  })
}

describe('text search runner streaming', () => {
  const render = () =>
    renderHook(() =>
      useFileSearchRunner({
        activeWorktreeId: WORKTREE_ID,
        worktreePath: '/repo',
        updateActiveSearchState
      })
    )
  const shownPaths = (): string[] | undefined =>
    stored()?.results?.files.map((file) => file.relativePath)

  it('paints completed files while the scan runs, then commits the settled reply', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    expect(pending[0]?.streamId).toBeTruthy()
    expect(stored()?.results).toBeNull()

    await stream(0, [matchFile('a.ts')])
    expect(shownPaths()).toEqual(['a.ts'])
    expect(stored()?.results?.truncated).toBe(false)
    expect(stored()?.resultOwner).not.toBeNull()
    expect(stored()?.loading).toBe(true)

    // Batches inside the 100ms window coalesce into one trailing repaint.
    await stream(0, [matchFile('b.ts')])
    await stream(0, [matchFile('c.ts')])
    expect(shownPaths()).toEqual(['a.ts'])
    await settle(100)
    expect(shownPaths()).toEqual(['a.ts', 'b.ts', 'c.ts'])

    await act(async () => pending[0]?.resolve(resultFor('cart')))
    expect(shownPaths()).toEqual(['cart.ts'])
    expect(stored()?.loading).toBe(false)
  })

  it('never lets a trailing repaint overwrite the settled reply', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    await stream(0, [matchFile('a.ts')])
    await stream(0, [matchFile('b.ts')])
    await act(async () => pending[0]?.resolve(resultFor('cart')))
    await settle(200)
    expect(shownPaths()).toEqual(['cart.ts'])
  })

  it("marks a superseded scan's streamed rows truncated and no longer loading", async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    await stream(0, [matchFile('a.ts')])

    act(() => result.current.executeSearch('cart'))
    expect(shownPaths()).toEqual(['a.ts'])
    expect(stored()?.results?.truncated).toBe(true)
    expect(stored()?.loading).toBe(false)

    // The stale scan's late batches and reply never reach the panel.
    await stream(0, [matchFile('late.ts')])
    await settle(100)
    expect(shownPaths()).toEqual(['a.ts'])
  })

  it('drops streamed rows when the query is cleared mid-scan', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    await stream(0, [matchFile('a.ts')])
    act(() => result.current.cancelPendingSearch())
    expect(stored()?.results).toBeNull()
    expect(stored()?.loading).toBe(false)
  })

  it('leaves a settled list alone when the next search starts', async () => {
    const { result } = render()
    act(() => result.current.executeSearch('cart'))
    await settle(300)
    await stream(0, [matchFile('a.ts')])
    await act(async () => pending[0]?.resolve(resultFor('cart')))
    act(() => result.current.executeSearch('cars'))
    expect(stored()?.results?.truncated).toBe(false)
    expect(shownPaths()).toEqual(['cart.ts'])
  })
})
