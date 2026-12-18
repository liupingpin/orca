// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getTerminalPromptIndex,
  installTerminalPromptIndex,
  TERMINAL_PROMPT_LOCATE_ATTEMPTS,
  type TerminalPromptIndex
} from '@/lib/pane-manager/terminal-prompts/terminal-prompt-index'
import {
  createFakePromptTerminal,
  type FakePromptTerminal,
  type FakePromptTerminalOptions
} from '@/lib/pane-manager/terminal-prompts/terminal-prompt-index-test-harness'
import { TerminalPromptOutline } from './TerminalPromptOutline'

vi.mock('@/i18n/i18n', () => ({
  translate: (_key: string, fallback: string) => fallback,
  getIntlLocale: () => 'en-US'
}))

afterEach(cleanup)

function setup(
  lines: string[],
  options?: FakePromptTerminalOptions
): { fake: FakePromptTerminal; index: TerminalPromptIndex } {
  const fake = createFakePromptTerminal(lines, options)
  installTerminalPromptIndex(fake.terminal)
  const index = getTerminalPromptIndex(fake.terminal)
  if (!index) {
    throw new Error('index missing')
  }
  return { fake, index }
}

/** The pane container the overlay is portaled into, holding the terminal's textarea, plus outsiders. */
function buildPaneDom(): {
  paneContainer: HTMLElement
  xtermTextarea: HTMLElement
  outside: HTMLElement
  trigger: HTMLElement
} {
  const paneContainer = document.createElement('div')
  const xtermTextarea = document.createElement('textarea')
  paneContainer.appendChild(xtermTextarea)
  const outside = document.createElement('button')
  // Why: the title-bar button that toggles the outline sits outside the pane container.
  const trigger = document.createElement('button')
  trigger.setAttribute('data-terminal-prompt-outline-trigger', '')
  document.body.append(paneContainer, outside, trigger)
  return { paneContainer, xtermTextarea, outside, trigger }
}

describe('TerminalPromptOutline', () => {
  it('lists located prompts in transcript order and jumps the terminal on click', () => {
    const { fake, index } = setup(['> 第一个问题', '⏺ 答复一', '> 第二个问题', '⏺ 答复二', '> '])
    act(() => {
      index.scanBuffer()
    })
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)

    const items = screen.getAllByRole('option')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('第一个问题'),
      expect.stringContaining('第二个问题')
    ])

    fireEvent.click(screen.getByText('第二个问题'))

    expect(fake.scrollToLineCalls).toEqual([2])
  })

  it('keeps unreachable prompts visible but not jumpable', () => {
    const { fake, index } = setup(['> 老问题', '⏺ 答复', '> '], { rows: 2, scrollback: 1 })
    act(() => {
      index.recordPrompt('老问题', 1_000)
      index.recordPrompt('还没画出来', 2_000)
    })
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)
    vi.useFakeTimers()
    try {
      act(() => {
        fake.scrollIn(['> '])
        vi.advanceTimersByTime(500)
      })
    } finally {
      vi.useRealTimers()
    }

    fireEvent.click(screen.getByText('老问题'))
    fireEvent.click(screen.getByText('还没画出来'))

    expect(fake.scrollToLineCalls).toEqual([])
    expect(screen.getByText('Scrolled out of history')).toBeTruthy()
    expect(screen.getByText('Locating…')).toBeTruthy()
  })

  it('filters the list by typed text', () => {
    const { fake, index } = setup(['> apple pie', '⏺ 答复', '> banana bread', '⏺ 答复', '> '])
    act(() => {
      index.scanBuffer()
    })
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)

    fireEvent.change(screen.getByPlaceholderText('Filter prompts…'), {
      target: { value: 'banana' }
    })

    expect(screen.queryByText('apple pie')).toBeNull()
    expect(screen.getByText('banana bread')).toBeTruthy()
  })

  it('closes on Escape and hands focus back to the terminal', () => {
    const { fake } = setup(['> '])
    const onClose = vi.fn()
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={onClose} />)

    fireEvent.keyDown(screen.getByPlaceholderText('Filter prompts…'), { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(fake.focusCalls).toBe(1)
  })

  it('replaces the list with a fullscreen notice while the program owns the alternate screen', () => {
    const { fake, index } = setup(['> 全屏', '> '])
    act(() => {
      index.recordPrompt('备用屏幕上的提问', 1_000)
    })
    fake.switchBuffer('alternate')
    const onClose = vi.fn()
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={onClose} />)

    expect(screen.getByText("You're in a fullscreen TUI")).toBeTruthy()
    expect(
      screen.getByText(
        "Fullscreen programs (tmux, Codex CLI, …) manage the screen themselves, so the terminal has no buffer to read and the prompt outline can't be shown yet."
      )
    ).toBeTruthy()
    expect(screen.queryByPlaceholderText('Filter prompts…')).toBeNull()
    expect(screen.queryByRole('option')).toBeNull()

    fireEvent.click(screen.getByLabelText('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(fake.focusCalls).toBe(1)
  })

  it('returns to the list once the program leaves the alternate screen', () => {
    const { fake } = setup(['> 第一个', '⏺ 答复', '> '])
    fake.switchBuffer('alternate')
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)
    expect(screen.queryByPlaceholderText('Filter prompts…')).toBeNull()

    act(() => {
      fake.switchBuffer('normal')
    })

    expect(screen.getByPlaceholderText('Filter prompts…')).toBeTruthy()
  })

  it('stays open while focus moves within its pane and closes once it lands outside', () => {
    const { fake } = setup(['> 问题', '⏺ 答复', '> '])
    const onClose = vi.fn()
    const { paneContainer, xtermTextarea, outside } = buildPaneDom()
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={onClose} />, {
      container: paneContainer
    })

    // Why: clicking the terminal moves focus out of the overlay without closing it.
    fireEvent.focusIn(xtermTextarea)
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.focusIn(outside)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(fake.focusCalls).toBe(0)
  })

  it('closes on a pointer press outside its pane except on the button that toggles it', () => {
    const { fake } = setup(['> 问题', '⏺ 答复', '> '])
    const onClose = vi.fn()
    const { paneContainer, outside, trigger } = buildPaneDom()
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={onClose} />, {
      container: paneContainer
    })

    // Why: the toggle's own click closes the outline; a dismissal first would reopen it.
    fireEvent.pointerDown(trigger)
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.pointerDown(outside)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('picks up prompts printed while it stays open', async () => {
    const { fake } = setup(['> 第一个', '⏺ 答复', '> '])
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)
    expect(screen.getAllByRole('option')).toHaveLength(1)

    fake.setLines(['> 第一个', '⏺ 答复', '> 第二个', '⏺ 答复', '> '])
    act(() => {
      fake.writeParsed()
    })

    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
  })

  it('tells the user when a prompt was never found in scrollback', () => {
    const { fake, index } = setup(['⏺ 只有输出', '> '])
    vi.useFakeTimers()
    try {
      act(() => {
        index.recordPrompt('从未画出来', 1_000)
        for (let i = 0; i < TERMINAL_PROMPT_LOCATE_ATTEMPTS; i += 1) {
          fake.writeParsed()
          vi.advanceTimersByTime(500)
        }
      })
    } finally {
      vi.useRealTimers()
    }
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)

    expect(screen.getByText('Not found in scrollback')).toBeTruthy()
  })

  it('shows an empty state before any prompt is known', () => {
    const { fake } = setup(['$ '])
    render(<TerminalPromptOutline terminal={fake.terminal} onClose={vi.fn()} />)

    expect(screen.getByText('No prompts found in this pane yet.')).toBeTruthy()
  })
})
