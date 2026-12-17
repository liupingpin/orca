// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { recordFileSearchFilterHistory } from '@/lib/files/search/file-search-filter-history'
import { defaultFileSearchState } from './file-search-state'

const initial = useAppStore.getState()

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  useAppStore.setState(initial, true)
})

describe('default file search state', () => {
  it('starts from the include and exclude patterns last used anywhere', () => {
    expect(defaultFileSearchState()).toMatchObject({ includePattern: '', excludePattern: '' })
    recordFileSearchFilterHistory('include', '*.go')
    recordFileSearchFilterHistory('exclude', 'dist/**')
    expect(defaultFileSearchState()).toMatchObject({
      includePattern: '*.go',
      excludePattern: 'dist/**'
    })
  })

  it('ensureFileSearchState creates a missing entry from the defaults and keeps an existing one', () => {
    recordFileSearchFilterHistory('include', 'src/**')
    useAppStore.getState().ensureFileSearchState('wt-1')
    expect(useAppStore.getState().fileSearchStateByWorktree['wt-1']?.includePattern).toBe('src/**')

    useAppStore.getState().updateFileSearchState('wt-1', { includePattern: '*.ts' })
    const before = useAppStore.getState().fileSearchStateByWorktree
    useAppStore.getState().ensureFileSearchState('wt-1')
    expect(useAppStore.getState().fileSearchStateByWorktree).toBe(before)
    expect(before['wt-1']?.includePattern).toBe('*.ts')
  })
})
