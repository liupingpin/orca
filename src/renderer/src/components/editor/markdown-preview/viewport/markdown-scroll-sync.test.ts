import { describe, expect, it, vi } from 'vitest'
import {
  createMarkdownScrollSync,
  estimateMarkdownLineOffset,
  findMarkdownLineOffset,
  findTopVisibleMarkdownLine
} from './markdown-scroll-sync'

function clock(start = 1000) {
  let value = start
  return { now: () => value, advance: (ms: number) => (value += ms) }
}

describe('createMarkdownScrollSync', () => {
  it('swallows the echo a reveal provokes, then resumes', () => {
    const time = clock()
    const sync = createMarkdownScrollSync({ echoGuardMs: 150, now: time.now })
    const previewReveal = vi.fn()
    const editorReveal = vi.fn()
    sync.registerPeer('f1', 'preview', { revealLine: previewReveal })
    sync.registerPeer('f1', 'editor', { revealLine: editorReveal })

    sync.publishLine('f1', 'editor', 10)
    sync.publishLine('f1', 'preview', 10)
    expect(previewReveal).toHaveBeenCalledWith(10)
    expect(editorReveal).not.toHaveBeenCalled()

    time.advance(200)
    sync.publishLine('f1', 'preview', 99)
    expect(editorReveal).toHaveBeenCalledWith(99)
  })

  it('never throttles the pane being scrolled against its own guard', () => {
    const time = clock()
    const sync = createMarkdownScrollSync({ echoGuardMs: 150, now: time.now })
    const previewReveal = vi.fn()
    sync.registerPeer('f1', 'preview', { revealLine: previewReveal })
    sync.registerPeer('f1', 'editor', { revealLine: vi.fn() })

    for (const line of [10, 11, 12, 250]) {
      sync.publishLine('f1', 'editor', line)
      time.advance(16)
    }
    expect(previewReveal.mock.calls.map(([line]) => line)).toEqual([10, 11, 12, 250])
  })

  it('keeps a remounted pane registered when the old one unregisters late', () => {
    const sync = createMarkdownScrollSync()
    const unregisterOld = sync.registerPeer('f1', 'preview', { revealLine: vi.fn() })
    const fresh = vi.fn()
    sync.registerPeer('f1', 'preview', { revealLine: fresh })
    unregisterOld()
    sync.publishLine('f1', 'editor', 5)
    expect(fresh).toHaveBeenCalledWith(5)
  })
})

describe('markdown line geometry', () => {
  const list = { startLine: 10, endLine: 20, top: 100, bottom: 400 }
  const item = { startLine: 14, endLine: 15, top: 200, bottom: 240 }
  const code = { startLine: 30, endLine: 39, top: 500, bottom: 700 }

  it('reveals the innermost block, interpolated inside long blocks', () => {
    expect(findMarkdownLineOffset([list, item, code], 14)).toBe(200)
    expect(findMarkdownLineOffset([list, item, code], 35)).toBe(600)
    // A blank line between blocks lands after the block above it.
    expect(findMarkdownLineOffset([list, item, code], 25)).toBe(400)
  })

  it('reads the line at the viewport top from the innermost covering block', () => {
    expect(findTopVisibleMarkdownLine([list, item, code], 210)).toBe(14)
    expect(findTopVisibleMarkdownLine([list, item, code], 600)).toBe(35)
    expect(findTopVisibleMarkdownLine([list, item, code], 450)).toBe(30)
  })

  it('extrapolates a line outside the rendered window', () => {
    // 30 lines over 600px: 20px per line from line 10 at 100px.
    expect(estimateMarkdownLineOffset([list, item, code], 100)).toBe(1900)
    expect(
      estimateMarkdownLineOffset([{ startLine: 5, endLine: 5, top: 0, bottom: 20 }], 9)
    ).toBeNull()
  })
})
