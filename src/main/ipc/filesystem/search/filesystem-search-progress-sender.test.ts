import { describe, expect, it, vi } from 'vitest'
import type { SearchFileResult } from '../../../../shared/file-search/code-search-types'
import { createSearchProgressSender } from './filesystem-search-progress-sender'

const FILES: SearchFileResult[] = [
  { filePath: '/repo/a.ts', relativePath: 'a.ts', matches: [], matchCount: 0 }
]

function target(destroyed = false) {
  return { send: vi.fn(), isDestroyed: vi.fn(() => destroyed) }
}

describe('createSearchProgressSender', () => {
  it('sends batches tagged with the stream id for a local search', () => {
    const sender = target()
    createSearchProgressSender(sender, 'stream-1', undefined)?.(FILES)
    expect(sender.send).toHaveBeenCalledWith('fs:searchProgress', {
      streamId: 'stream-1',
      files: FILES
    })
  })

  it('does not stream without a usable stream id', () => {
    expect(createSearchProgressSender(target(), undefined, undefined)).toBeUndefined()
    expect(createSearchProgressSender(target(), '', undefined)).toBeUndefined()
    expect(createSearchProgressSender(target(), 42, undefined)).toBeUndefined()
  })

  it('does not stream SSH searches', () => {
    expect(createSearchProgressSender(target(), 'stream-1', 'ssh-1')).toBeUndefined()
  })

  it('drops batches once the window is gone', () => {
    const sender = target(true)
    createSearchProgressSender(sender, 'stream-1', undefined)?.(FILES)
    expect(sender.send).not.toHaveBeenCalled()
  })
})
