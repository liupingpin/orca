import { describe, expect, it } from 'vitest'
import type { SearchFileResult } from '../../../../../../shared/file-search/code-search-types'
import { FileSearchStreamState } from './file-search-stream-state'

function file(path: string, matchCount: number): SearchFileResult {
  return {
    filePath: path,
    relativePath: path.slice(1),
    matches: Array.from({ length: matchCount }, () => ({
      line: 1,
      column: 1,
      matchLength: 1,
      lineContent: 'x'
    })),
    matchCount
  }
}

describe('FileSearchStreamState', () => {
  it('lists roots in their own order regardless of arrival order', () => {
    const state = new FileSearchStreamState(['/repo', '/extra'])
    state.add('/extra', [file('/extra/x.ts', 1)])
    state.add('/repo', [file('/repo/a.ts', 2)])
    state.add('/repo', [file('/repo/b.ts', 1)])

    expect(state.snapshot(2000)).toEqual({
      files: [file('/repo/a.ts', 2), file('/repo/b.ts', 1), file('/extra/x.ts', 1)],
      totalMatches: 4,
      truncated: false
    })
  })

  it('caps the listed files without marking the stream truncated', () => {
    const state = new FileSearchStreamState(['/repo'])
    state.add('/repo', [file('/repo/a.ts', 1), file('/repo/b.ts', 1)])

    const snapshot = state.snapshot(1)
    expect(snapshot.files.map((entry) => entry.filePath)).toEqual(['/repo/a.ts'])
    expect(snapshot.truncated).toBe(false)
  })

  it('ignores batches for a root it was not created with', () => {
    const state = new FileSearchStreamState(['/repo'])
    state.add('/elsewhere', [file('/elsewhere/a.ts', 1)])
    expect(state.snapshot(2000).files).toEqual([])
  })
})
