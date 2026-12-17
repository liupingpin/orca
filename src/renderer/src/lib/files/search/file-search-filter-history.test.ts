// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import {
  FILE_SEARCH_FILTER_HISTORY_LIMIT,
  lastUsedFileSearchFilter,
  parseFileSearchFilterHistory,
  pushFileSearchFilterHistory,
  readFileSearchFilterHistory,
  recordFileSearchFilterHistory
} from './file-search-filter-history'

describe('pushFileSearchFilterHistory', () => {
  it('puts the newest pattern first and drops its older duplicate', () => {
    expect(pushFileSearchFilterHistory(['*.ts', '*.go'], '*.go')).toEqual(['*.go', '*.ts'])
  })

  it('trims and ignores blank patterns', () => {
    expect(pushFileSearchFilterHistory(['*.go'], '  *.ts ')).toEqual(['*.ts', '*.go'])
    expect(pushFileSearchFilterHistory(['*.go'], '   ')).toEqual(['*.go'])
  })

  it('keeps only the most recent entries up to the limit', () => {
    const list = Array.from({ length: FILE_SEARCH_FILTER_HISTORY_LIMIT }, (_, i) => `*.${i}`)
    const next = pushFileSearchFilterHistory(list, 'src/**')
    expect(next).toHaveLength(FILE_SEARCH_FILTER_HISTORY_LIMIT)
    expect(next[0]).toBe('src/**')
    expect(next).not.toContain(`*.${FILE_SEARCH_FILTER_HISTORY_LIMIT - 1}`)
  })
})

describe('parseFileSearchFilterHistory', () => {
  it('tolerates missing, malformed and partially typed payloads', () => {
    const empty = { recent: { include: [], exclude: [] }, last: { include: '', exclude: '' } }
    expect(parseFileSearchFilterHistory(null)).toEqual(empty)
    expect(parseFileSearchFilterHistory('{not json')).toEqual(empty)
    expect(parseFileSearchFilterHistory('[]')).toEqual(empty)
    expect(
      parseFileSearchFilterHistory('{"recent":{"include":["*.go",1,null],"exclude":"x"}}')
    ).toEqual({
      recent: { include: ['*.go'], exclude: [] },
      last: { include: '*.go', exclude: '' }
    })
  })
})

describe('persisted history', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('starts empty and remembers include and exclude independently', () => {
    expect(lastUsedFileSearchFilter('include')).toBe('')
    recordFileSearchFilterHistory('include', '*.go')
    recordFileSearchFilterHistory('exclude', 'z.*.go')
    recordFileSearchFilterHistory('include', 'src/**')
    expect(readFileSearchFilterHistory('include')).toEqual(['src/**', '*.go'])
    expect(readFileSearchFilterHistory('exclude')).toEqual(['z.*.go'])
    expect(lastUsedFileSearchFilter('include')).toBe('src/**')
    expect(lastUsedFileSearchFilter('exclude')).toBe('z.*.go')
  })

  it('remembers a cleared field as empty without touching the recent list', () => {
    recordFileSearchFilterHistory('include', '*.go')
    recordFileSearchFilterHistory('include', '  ')
    expect(readFileSearchFilterHistory('include')).toEqual(['*.go'])
    expect(lastUsedFileSearchFilter('include')).toBe('')
  })
})
