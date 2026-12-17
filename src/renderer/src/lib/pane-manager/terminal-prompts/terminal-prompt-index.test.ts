// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IDisposable, Terminal } from '@xterm/xterm'
import {
  getTerminalPromptIndex,
  installTerminalPromptIndex,
  TERMINAL_PROMPT_INDEX_MAX_ENTRIES,
  TERMINAL_PROMPT_LOCATE_ATTEMPTS,
  type TerminalPromptIndex
} from './terminal-prompt-index'
import {
  createFakePromptTerminal,
  type FakePromptTerminal,
  type FakePromptTerminalOptions,
  type PromptLineSpec
} from './terminal-prompt-index-test-harness'

function install(
  lines: PromptLineSpec[],
  options?: FakePromptTerminalOptions
): { fake: FakePromptTerminal; index: TerminalPromptIndex; disposable: IDisposable } {
  const fake = createFakePromptTerminal(lines, options)
  const disposable = installTerminalPromptIndex(fake.terminal)
  const index = getTerminalPromptIndex(fake.terminal)
  if (!index) {
    throw new Error('index not installed')
  }
  return { fake, index, disposable }
}

/** One terminal output burst plus the index's throttled pass over it. */
function settleWrites(fake: FakePromptTerminal): void {
  fake.writeParsed()
  vi.advanceTimersByTime(500)
}

const lines = (index: TerminalPromptIndex): (number | null)[] =>
  index.getSnapshot().map((entry) => entry.line)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('installTerminalPromptIndex', () => {
  it('stays off for terminals without the marker API', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const terminal = { buffer: { active: {} } } as unknown as Terminal
    const disposable = installTerminalPromptIndex(terminal)
    expect(getTerminalPromptIndex(terminal)).toBeNull()
    disposable.dispose()
  })

  it('publishes a pending entry as soon as a prompt is recorded', () => {
    const { index } = install(['⏺ hi', '> '])
    const listener = vi.fn()
    index.subscribe(listener)

    index.recordPrompt('帮我分析项目结构', 1_000)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({
        text: '帮我分析项目结构',
        submittedAt: 1_000,
        line: null,
        unreachable: null
      })
    ])
  })

  it('locates the prompt row once the TUI has painted it', () => {
    const { fake, index } = install(['⏺ hi', '> '])
    index.recordPrompt('帮我分析项目结构', 1_000)

    fake.setLines(['⏺ hi', '> 帮我分析项目结构', '⏺ 好的，正在分析', '> '])
    settleWrites(fake)

    expect(index.getSnapshot()[0]).toMatchObject({ line: 1, unreachable: null })
    expect(index.resolveLine(index.getSnapshot()[0]!.id)).toBe(1)
    expect(fake.markers.map((marker) => marker.line)).toEqual([1])
  })

  it('locates a prompt the TUI printed over several rows', () => {
    const { index } = install(['❯ 第一行', '  第二行的内容', '⏺ 答复', '❯ '])

    index.recordPrompt('第一行 第二行的内容', 1_000)

    expect(lines(index)).toEqual([0])
  })

  it('searches below the previous prompt so a repeated question anchors to its own row', () => {
    const { fake, index } = install(['> 再试一次', '⏺ 第一次结果', '> '])
    index.recordPrompt('再试一次', 1_000)

    index.recordPrompt('再试一次', 2_000)
    fake.setLines(['> 再试一次', '⏺ 第一次结果', '> 再试一次', '⏺ 第二次结果', '> '])
    settleWrites(fake)

    expect(lines(index)).toEqual([0, 2])
  })

  it('never anchors to the composer row under the cursor', () => {
    const { fake, index } = install(['⏺ hi', '> 还在输入的内容'])

    index.recordPrompt('还在输入的内容', 1_000)
    settleWrites(fake)

    expect(lines(index)).toEqual([null])
  })

  it('reports a prompt trimmed once a full buffer drops its row', () => {
    const { fake, index } = install(['> 老问题', '⏺ 答复', '> '], { rows: 2, scrollback: 1 })
    index.recordPrompt('老问题', 1_000)
    const listener = vi.fn()
    index.subscribe(listener)

    fake.scrollIn(['> '])
    vi.advanceTimersByTime(500)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(index.getSnapshot()[0]).toMatchObject({ line: null, unreachable: 'trimmed' })
    expect(index.resolveLine(index.getSnapshot()[0]!.id)).toBeNull()

    // Why: the label must survive the locate budget running out; the row is gone, not unfound.
    for (let i = 0; i < TERMINAL_PROMPT_LOCATE_ATTEMPTS; i += 1) {
      settleWrites(fake)
    }
    expect(index.getSnapshot()[0]).toMatchObject({ line: null, unreachable: 'trimmed' })
  })

  it('keeps a prompt on a repainted screen instead of calling it trimmed', () => {
    // Why: a full-screen erase (Claude Code on resize) disposes every on-screen
    // marker exactly like a trim does, then paints the same rows back.
    const { fake, index } = install(['> 甲', '⏺ 一', '⏺ 二', '> 乙', '> '], {
      rows: 2,
      scrollback: 3
    })
    index.recordPrompt('甲', 1_000)
    index.recordPrompt('乙', 2_000)
    expect(lines(index)).toEqual([0, 3])

    fake.markers[1]!.dispose()
    settleWrites(fake)

    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({ text: '甲', line: 0, unreachable: null }),
      expect.objectContaining({ text: '乙', line: 3, unreachable: null })
    ])
  })

  it('looks again for a trimmed prompt once the buffer is no longer full', () => {
    const { fake, index } = install(['> 老问题', '⏺ 答复', '> '], { rows: 2, scrollback: 1 })
    index.recordPrompt('老问题', 1_000)
    fake.scrollIn(['> '])
    vi.advanceTimersByTime(500)
    expect(index.getSnapshot()[0]).toMatchObject({ unreachable: 'trimmed' })

    fake.setLines(['> 老问题', '> '])
    settleWrites(fake)

    expect(index.getSnapshot()).toEqual([expect.objectContaining({ line: 0, unreachable: null })])
  })

  it('relocates every prompt after the buffer is rebuilt', () => {
    // Why: a parked terminal is re-hydrated from the daemon's snapshot, which
    // disposes all markers at once even though the rows come straight back.
    const { fake, index } = install(['> 第一问', '⏺ 答复一', '> 第二问', '⏺ 答复二', '> '])
    index.recordPrompt('第一问', 1_000)
    index.recordPrompt('第二问', 2_000)
    index.scanBuffer()
    expect(lines(index)).toEqual([0, 2])

    for (const marker of fake.markers) {
      marker.dispose()
    }
    fake.setLines(['⏺ 恢复的横幅', '> 第一问', '⏺ 答复一', '> 第二问', '⏺ 答复二', '> '])
    settleWrites(fake)
    index.scanBuffer()

    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({ text: '第一问', submittedAt: 1_000, line: 1, unreachable: null }),
      expect.objectContaining({ text: '第二问', submittedAt: 2_000, line: 3, unreachable: null })
    ])
  })

  it('re-anchors an unanchored scan entry on the next scan instead of duplicating it', () => {
    const { fake, index } = install(['> 扫描来的', '⏺ 答复', '> '])
    index.scanBuffer()
    fake.markers[0]!.dispose()
    index.scanBuffer()

    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({ text: '扫描来的', submittedAt: null, line: 0 })
    ])
  })

  it('coalesces a burst of marker disposals into one publish', () => {
    const { fake, index } = install(['> 甲', '⏺ 一', '> 乙', '⏺ 二', '> '])
    index.recordPrompt('甲', 1_000)
    index.recordPrompt('乙', 2_000)
    const listener = vi.fn()
    index.subscribe(listener)

    for (const marker of fake.markers) {
      marker.dispose()
    }
    expect(listener).not.toHaveBeenCalled()
    vi.advanceTimersByTime(500)

    expect(listener).toHaveBeenCalledTimes(1)
    expect(lines(index)).toEqual([0, 2])
  })

  it('keeps snapshot entries referentially stable while they are unchanged', () => {
    const { index } = install(['> 甲', '⏺ 一', '> '])
    index.recordPrompt('甲', 1_000)
    const before = index.getSnapshot()

    index.recordPrompt('乙', 2_000)

    const after = index.getSnapshot()
    expect(after).not.toBe(before)
    expect(after[0]).toBe(before[0])
  })

  it('does not locate while the alternate screen is active', () => {
    const fake = createFakePromptTerminal(['> 全屏提问', '⏺ 答复', '> '])
    fake.active.type = 'alternate'
    installTerminalPromptIndex(fake.terminal)
    const index = getTerminalPromptIndex(fake.terminal)!

    index.recordPrompt('全屏提问', 1_000)
    settleWrites(fake)

    expect(lines(index)).toEqual([null])
    expect(fake.markers).toHaveLength(0)
  })

  it('scans agent prompt glyph rows into entries in transcript order without duplicating hook entries', () => {
    const { index } = install([
      '> 第一个问题',
      '⏺ 答复一',
      '> 第二个问题',
      '⏺ 答复二',
      '> 第三个问题',
      '⏺ 答复三',
      '> '
    ])
    index.recordPrompt('第二个问题', 2_000)
    index.recordPrompt('第三个问题', 3_000)

    index.scanBuffer()

    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({ text: '第一个问题', submittedAt: null, line: 0 }),
      expect.objectContaining({ text: '第二个问题', submittedAt: 2_000, line: 2 }),
      expect.objectContaining({ text: '第三个问题', submittedAt: 3_000, line: 4 })
    ])
  })

  it('adopts an already scanned row when the hook later delivers the same prompt', () => {
    const { index } = install(['> 已经画出来的问题', '⏺ 答复', '> '])
    index.scanBuffer()
    expect(index.getSnapshot()).toHaveLength(1)

    index.recordPrompt('已经画出来的问题', 5_000)

    expect(index.getSnapshot()).toEqual([expect.objectContaining({ submittedAt: 5_000, line: 0 })])
  })

  it('pairs repeated prompts with their scanned rows in order', () => {
    const { index } = install(['> 再来', '⏺ 一', '> 再来', '⏺ 二', '> '])
    index.scanBuffer()

    index.recordPrompt('再来', 1_000)
    index.recordPrompt('再来', 2_000)

    expect(index.getSnapshot()).toEqual([
      expect.objectContaining({ submittedAt: 1_000, line: 0 }),
      expect.objectContaining({ submittedAt: 2_000, line: 2 })
    ])
  })

  it('reports a prompt not found once the locate budget is exhausted', () => {
    const { fake, index } = install(['⏺ 只有输出', '> '])
    index.recordPrompt('从未画出来', 1_000)

    for (let i = 0; i < TERMINAL_PROMPT_LOCATE_ATTEMPTS; i += 1) {
      settleWrites(fake)
    }

    expect(index.getSnapshot()[0]).toMatchObject({ line: null, unreachable: 'notFound' })
  })

  it('rescans only the rows added since the previous scan', () => {
    const rows = ['> 第一个问题']
    for (let i = 0; i < 98; i += 1) {
      rows.push(`⏺ 输出 ${i}`)
    }
    rows.push('> ')
    const { fake, index } = install(rows)
    index.scanBuffer()
    const getLine = vi.spyOn(fake.terminal.buffer.active, 'getLine')

    fake.setLines([...rows.slice(0, -1), '> 第二个问题', '⏺ 输出', '> '])
    index.scanBuffer()

    expect(index.getSnapshot().map((entry) => entry.text)).toEqual(['第一个问题', '第二个问题'])
    expect(Math.min(...getLine.mock.calls.map(([y]) => y))).toBeGreaterThanOrEqual(99)
  })

  it('re-anchors a prompt whose row the TUI repainted elsewhere', () => {
    // Why: Ink-style TUIs first draw the submitted turn in their live region,
    // then commit it higher up and overwrite the live rows with chrome.
    const { fake, index } = install(['⏺ 早先输出', '❯ 请只回复：收到', '❯ '])
    index.recordPrompt('请只回复：收到', 1_000)
    expect(lines(index)).toEqual([1])

    fake.setLines(['❯ 请只回复：收到', '● 收到', '────────', '❯ ', '  auto mode on'])
    settleWrites(fake)

    expect(index.getSnapshot()).toEqual([expect.objectContaining({ line: 0, unreachable: null })])
    expect(
      fake.markers.filter((marker) => !marker.isDisposed).map((marker) => marker.line)
    ).toEqual([0])
  })

  it('stays idle on output until a prompt is recorded or the list is observed', () => {
    const { fake } = install(['> 无人问津', '⏺ 答复', '> '])
    const getLine = vi.spyOn(fake.terminal.buffer.active, 'getLine')

    settleWrites(fake)

    expect(getLine).not.toHaveBeenCalled()
  })

  it('scans rows printed while the list is observed', () => {
    const { fake, index } = install(['> 第一个', '⏺ 答复', '> '])
    index.subscribe(vi.fn())
    index.scanBuffer()

    fake.setLines(['> 第一个', '⏺ 答复', '> 第二个', '⏺ 答复', '> '])
    settleWrites(fake)

    expect(index.getSnapshot().map((entry) => entry.text)).toEqual(['第一个', '第二个'])
  })

  it('drops the oldest entry past the cap', () => {
    const { index } = install(['⏺ hi', '> '])

    for (let i = 0; i <= TERMINAL_PROMPT_INDEX_MAX_ENTRIES; i += 1) {
      index.recordPrompt(`q${i}`, i * 10_000)
    }

    const snapshot = index.getSnapshot()
    expect(snapshot).toHaveLength(TERMINAL_PROMPT_INDEX_MAX_ENTRIES)
    expect(snapshot[0]?.text).toBe('q1')
  })

  it('releases markers and write listeners on dispose', () => {
    const { fake, index, disposable } = install(['> 问题', '⏺ 答复', '> '])
    index.recordPrompt('问题', 1_000)
    expect(fake.writeListenerCount()).toBe(1)

    disposable.dispose()

    expect(fake.markers[0]?.isDisposed).toBe(true)
    expect(fake.writeListenerCount()).toBe(0)
    expect(getTerminalPromptIndex(fake.terminal)).toBeNull()
  })
})
