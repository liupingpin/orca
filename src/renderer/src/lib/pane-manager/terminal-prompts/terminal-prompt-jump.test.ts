// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Terminal } from '@xterm/xterm'
import { getTerminalScrollIntentKind } from '../terminal-scroll/terminal-scroll-intent'
import { createFakePromptTerminal } from './terminal-prompt-index-test-harness'
import {
  jumpTerminalToPromptRow,
  TERMINAL_PROMPT_FLASH_CLASS,
  TERMINAL_PROMPT_FLASH_MS
} from './terminal-prompt-jump'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('jumpTerminalToPromptRow', () => {
  it('scrolls the viewport to the row and pins it against follow-output', () => {
    const fake = createFakePromptTerminal(['> 问题', '⏺ 答复', '> '])

    expect(jumpTerminalToPromptRow(fake.terminal, 0)).toBe(true)

    expect(fake.scrollToLineCalls).toEqual([0])
    expect(getTerminalScrollIntentKind(fake.terminal)).toBe('pinnedViewport')
  })

  it('flashes the row with a full-width decoration that disposes itself', () => {
    const fake = createFakePromptTerminal(['> 问题', '⏺ 答复', '> '])

    jumpTerminalToPromptRow(fake.terminal, 0)

    const decoration = fake.decorations[0]
    expect(decoration).toBeDefined()
    expect(decoration!.options.width).toBe(fake.terminal.cols)
    // Why: TUI prompt rows carry their own background; the tint must sit above it.
    expect(decoration!.options.layer).toBe('top')
    expect(fake.markers.at(-1)?.line).toBe(0)
    const element = decoration!.render()
    expect(element.classList.contains(TERMINAL_PROMPT_FLASH_CLASS)).toBe(true)

    vi.advanceTimersByTime(TERMINAL_PROMPT_FLASH_MS + 1)

    expect(decoration!.isDisposed).toBe(true)
    expect(fake.markers.at(-1)?.isDisposed).toBe(true)
  })

  it('reports failure instead of throwing while the renderer has no dimensions', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const terminal = {
      cols: 80,
      buffer: { active: { type: 'normal', baseY: 0, cursorY: 0 } },
      scrollToLine: () => {
        throw new TypeError("Cannot read properties of undefined (reading 'dimensions')")
      }
    } as unknown as Terminal

    expect(jumpTerminalToPromptRow(terminal, 0)).toBe(false)
  })
})
