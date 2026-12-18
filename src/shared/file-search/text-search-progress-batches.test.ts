import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchFileResult } from './code-search-types'
import {
  SEARCH_PROGRESS_INTERVAL_MS,
  TextSearchProgressBatches
} from './text-search-progress-batches'

function file(name: string, matchCount = 1): SearchFileResult {
  return {
    filePath: `/repo/${name}`,
    relativePath: name,
    matches: Array.from({ length: matchCount }, (_, index) => ({
      line: index + 1,
      column: 1,
      matchLength: 1,
      lineContent: 'x'
    })),
    matchCount
  }
}

function recorder() {
  const batches: SearchFileResult[][] = []
  return { batches, onBatch: (files: SearchFileResult[]) => batches.push(files) }
}

const paths = (batch: SearchFileResult[] | undefined): string[] =>
  (batch ?? []).map((entry) => entry.relativePath)

describe('TextSearchProgressBatches', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the first completed file immediately', () => {
    const { batches, onBatch } = recorder()
    new TextSearchProgressBatches(onBatch).fileCompleted(file('a.ts'))
    expect(batches.map(paths)).toEqual([['a.ts']])
  })

  it('coalesces files completed inside the interval into one trailing batch', () => {
    const { batches, onBatch } = recorder()
    const progress = new TextSearchProgressBatches(onBatch)
    progress.fileCompleted(file('a.ts'))
    progress.fileCompleted(file('b.ts'))
    progress.fileCompleted(file('c.ts'))
    expect(batches).toHaveLength(1)
    vi.advanceTimersByTime(SEARCH_PROGRESS_INTERVAL_MS)
    expect(batches.map(paths)).toEqual([['a.ts'], ['b.ts', 'c.ts']])
  })

  it('finish sends queued files and never-completed files once', () => {
    const { batches, onBatch } = recorder()
    const progress = new TextSearchProgressBatches(onBatch)
    const a = file('a.ts')
    const b = file('b.ts')
    const c = file('c.ts')
    progress.fileCompleted(a)
    progress.fileCompleted(b)
    progress.finish([a, b, c])
    expect(batches.map(paths)).toEqual([['a.ts'], ['b.ts', 'c.ts']])
    vi.advanceTimersByTime(SEARCH_PROGRESS_INTERVAL_MS * 2)
    expect(batches).toHaveLength(2)
  })

  it('never sends a file twice or a file without matches', () => {
    const { batches, onBatch } = recorder()
    const progress = new TextSearchProgressBatches(onBatch)
    const a = file('a.ts')
    progress.fileCompleted(a)
    progress.fileCompleted(a)
    progress.fileCompleted(file('empty.ts', 0))
    progress.finish([a])
    expect(batches).toHaveLength(1)
  })

  it('dispose drops queued files without sending them', () => {
    const { batches, onBatch } = recorder()
    const progress = new TextSearchProgressBatches(onBatch)
    progress.fileCompleted(file('a.ts'))
    progress.fileCompleted(file('b.ts'))
    progress.dispose()
    vi.advanceTimersByTime(SEARCH_PROGRESS_INTERVAL_MS * 2)
    expect(batches.map(paths)).toEqual([['a.ts']])
  })

  it('normalizes matchCount the same way finalize does', () => {
    const { batches, onBatch } = recorder()
    new TextSearchProgressBatches(onBatch).fileCompleted({
      ...file('a.ts', 2),
      matchCount: undefined
    })
    expect(batches[0]?.[0]?.matchCount).toBe(2)
  })
})
