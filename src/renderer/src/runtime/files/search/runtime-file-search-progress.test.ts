// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  SearchFileResult,
  SearchProgressEvent,
  SearchResult
} from '../../../../../shared/file-search/code-search-types'
import { searchRuntimeFiles } from './runtime-file-search-client'
import type { RuntimeFileOperationArgs } from '../runtime-file-client-types'

type SearchArgs = { query: string; streamId?: string; connectionId?: string }

const FILE: SearchFileResult = {
  filePath: '/repo/a.ts',
  relativePath: 'a.ts',
  matches: [{ line: 1, column: 1, matchLength: 6, lineContent: 'needle' }],
  matchCount: 1
}
const EMPTY: SearchResult = { files: [], totalMatches: 0, truncated: false }

let progressListeners: ((event: SearchProgressEvent) => void)[] = []
let searches: { args: SearchArgs; resolve: (result: SearchResult) => void }[] = []
const subscribe = vi.fn()

beforeEach(() => {
  progressListeners = []
  searches = []
  subscribe.mockReset()
  Object.assign(window, {
    api: {
      ...window.api,
      fs: {
        search: (args: SearchArgs) =>
          new Promise<SearchResult>((resolve) => searches.push({ args, resolve })),
        cancelSearch: async () => undefined,
        onSearchProgress: (listener: (event: SearchProgressEvent) => void) => {
          subscribe()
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
  vi.restoreAllMocks()
})

function emit(event: SearchProgressEvent): void {
  for (const listener of progressListeners) {
    listener(event)
  }
}

const LOCAL: RuntimeFileOperationArgs = {
  target: { kind: 'local' },
  worktreeId: 'wt-1',
  worktreePath: '/repo'
}

describe('searchRuntimeFiles progress', () => {
  it('routes each local stream batch to its own search and shares one listener', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const one = searchRuntimeFiles(LOCAL, { query: 'one', rootPath: '/repo' }, undefined, first)
    const two = searchRuntimeFiles(LOCAL, { query: 'two', rootPath: '/repo' }, undefined, second)
    await Promise.resolve()

    const [oneArgs, twoArgs] = searches.map((search) => search.args)
    expect(oneArgs?.streamId).toBeTruthy()
    expect(twoArgs?.streamId).toBeTruthy()
    expect(oneArgs?.streamId).not.toBe(twoArgs?.streamId)
    expect(subscribe).toHaveBeenCalledTimes(1)

    emit({ streamId: twoArgs?.streamId ?? '', files: [FILE] })
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith([FILE])

    searches[0]?.resolve(EMPTY)
    searches[1]?.resolve(EMPTY)
    await Promise.all([one, two])
    expect(progressListeners).toEqual([])
  })

  it('keeps SSH searches and progress-less callers on the one-shot reply', async () => {
    const onProgress = vi.fn()
    const ssh = searchRuntimeFiles(
      { ...LOCAL, connectionId: 'ssh-1' },
      { query: 'needle', rootPath: '/repo' },
      undefined,
      onProgress
    )
    const plain = searchRuntimeFiles(LOCAL, { query: 'needle', rootPath: '/repo' })
    await Promise.resolve()

    expect(searches.map((search) => search.args.streamId)).toEqual([undefined, undefined])
    expect(subscribe).not.toHaveBeenCalled()
    for (const search of searches) {
      search.resolve(EMPTY)
    }
    await Promise.all([ssh, plain])
  })
})
