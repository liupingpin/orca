// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Terminal } from '@xterm/xterm'
import { createFakePromptTerminal } from '@/lib/pane-manager/terminal-prompts/terminal-prompt-index-test-harness'
import { useTerminalBufferType } from './use-terminal-buffer-type'

describe('useTerminalBufferType', () => {
  it('follows the terminal between the normal and alternate screens', () => {
    const fake = createFakePromptTerminal(['> '])
    const view = renderHook(() => useTerminalBufferType(fake.terminal))
    expect(view.result.current).toBe('normal')

    act(() => {
      fake.switchBuffer('alternate')
    })
    expect(view.result.current).toBe('alternate')

    act(() => {
      fake.switchBuffer('normal')
    })
    expect(view.result.current).toBe('normal')
  })

  it('treats a missing terminal or a stub without a buffer as the normal screen', () => {
    expect(renderHook(() => useTerminalBufferType(null)).result.current).toBe('normal')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    expect(renderHook(() => useTerminalBufferType({} as unknown as Terminal)).result.current).toBe(
      'normal'
    )
  })
})
