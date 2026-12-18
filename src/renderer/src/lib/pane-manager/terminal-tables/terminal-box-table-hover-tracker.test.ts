// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IBuffer, IDecoration, IDecorationOptions, IMarker, Terminal } from '@xterm/xterm'
import {
  extractTerminalTable,
  isTerminalTableHoverCandidate,
  type BoxTableExtraction
} from '../../../../../shared/terminal/tables/terminal-table-extraction'
import { TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE } from './terminal-box-table-copy-target'
import {
  getTerminalBoxTableHoverTracker,
  installTerminalBoxTableHoverTracker
} from './terminal-box-table-hover-tracker'

vi.mock('../../../../../shared/terminal/tables/terminal-table-extraction', () => ({
  extractTerminalTable: vi.fn(),
  isTerminalTableHoverCandidate: vi.fn((_buffer: unknown, _row: number, text: string) =>
    /^\s*[●⎿>]?\s*[┌╭├│└╰]/.test(text)
  )
}))

const extractMock = vi.mocked(extractTerminalTable)
const rowStartMock = vi.mocked(isTerminalTableHoverCandidate)

const COLS = 80
const ROWS = 20
const CELL_WIDTH = 10
const CELL_HEIGHT = 20

type Emitter<T> = {
  event: (handler: (arg: T) => void) => { dispose: () => void }
  fire: (arg: T) => void
  size: () => number
}

function createEmitter<T>(): Emitter<T> {
  const handlers = new Set<(arg: T) => void>()
  return {
    event: (handler) => {
      handlers.add(handler)
      return { dispose: () => handlers.delete(handler) }
    },
    fire: (arg) => {
      for (const handler of handlers) {
        handler(arg)
      }
    },
    size: () => handlers.size
  }
}

type FakeMarker = IMarker & { line: number; isDisposed: boolean }
type FakeDecoration = IDecoration & { isDisposed: boolean; render: () => HTMLElement }
type LineSpec = string | { text: string; wrapped: boolean }

type FakeTerminal = {
  terminal: Terminal
  element: HTMLElement
  screen: HTMLElement
  active: { type: 'normal' | 'alternate'; baseY: number; cursorY: number; viewportY: number }
  markers: FakeMarker[]
  decorations: FakeDecoration[]
  decorationOptions: IDecorationOptions[]
  setLines: (lines: LineSpec[]) => void
  onScroll: Emitter<number>
  onWriteParsed: Emitter<void>
  onResize: Emitter<{ cols: number; rows: number }>
  onBufferChange: Emitter<IBuffer>
  registerDecorationMode: { value: 'ok' | 'throw' }
}

function createFakeTerminal(lines: LineSpec[]): FakeTerminal {
  let currentLines = lines
  const markers: FakeMarker[] = []
  const decorations: FakeDecoration[] = []
  const decorationOptions: IDecorationOptions[] = []
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const registerDecorationMode = { value: 'ok' as 'ok' | 'throw' }
  const element = document.createElement('div')
  element.className = 'xterm'
  const screen = document.createElement('div')
  screen.className = 'xterm-screen'
  screen.getBoundingClientRect = () =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    ({ left: 0, top: 0, width: COLS * CELL_WIDTH, height: ROWS * CELL_HEIGHT }) as DOMRect
  element.appendChild(screen)
  document.body.appendChild(element)
  const onScroll = createEmitter<number>()
  const onWriteParsed = createEmitter<void>()
  const onResize = createEmitter<{ cols: number; rows: number }>()
  const onBufferChange = createEmitter<IBuffer>()
  const active = {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    type: 'normal' as 'normal' | 'alternate',
    baseY: 0,
    cursorY: 0,
    viewportY: 0,
    getLine: (row: number) => {
      const spec = currentLines[row]
      if (spec === undefined) {
        return undefined
      }
      const text = typeof spec === 'string' ? spec : spec.text
      return {
        isWrapped: typeof spec === 'string' ? false : spec.wrapped,
        length: COLS,
        getCell: (column: number) => ({ getChars: () => text[column] ?? '', getWidth: () => 1 }),
        translateToString: (trimRight?: boolean) => (trimRight ? text.trimEnd() : text)
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const terminal = {
    element,
    cols: COLS,
    rows: ROWS,
    buffer: { active, onBufferChange: onBufferChange.event },
    onScroll: onScroll.event,
    onWriteParsed: onWriteParsed.event,
    onResize: onResize.event,
    registerMarker: (offset: number) => {
      const onDispose = createEmitter<void>()
      const marker: FakeMarker = {
        id: markers.length + 1,
        line: active.baseY + active.cursorY + offset,
        isDisposed: false,
        onDispose: onDispose.event,
        dispose: () => {
          if (marker.isDisposed) {
            return
          }
          marker.isDisposed = true
          marker.line = -1
          onDispose.fire()
        }
      }
      markers.push(marker)
      return marker
    },
    registerDecoration: (options: IDecorationOptions) => {
      if (registerDecorationMode.value === 'throw') {
        throw new Error('This API only accepts positive integers')
      }
      decorationOptions.push(options)
      const onRender = createEmitter<HTMLElement>()
      const onDispose = createEmitter<void>()
      const decoration: FakeDecoration = {
        marker: options.marker,
        element: undefined,
        options: {},
        isDisposed: false,
        onRender: onRender.event,
        onDispose: onDispose.event,
        dispose: () => {
          if (decoration.isDisposed) {
            return
          }
          decoration.isDisposed = true
          decoration.element?.remove()
          onDispose.fire()
        },
        render: () => {
          const host = decoration.element ?? document.createElement('div')
          decoration.element = host
          if (!host.isConnected) {
            screen.appendChild(host)
          }
          onRender.fire(host)
          return host
        }
      }
      options.marker.onDispose(() => decoration.dispose())
      decorations.push(decoration)
      return decoration
    }
  } as unknown as Terminal
  return {
    terminal,
    element,
    screen,
    active,
    markers,
    decorations,
    decorationOptions,
    setLines: (next) => {
      currentLines = next
    },
    onScroll,
    onWriteParsed,
    onResize,
    onBufferChange,
    registerDecorationMode
  }
}

function extraction(
  startRow: number,
  endRow: number,
  fingerprint: string,
  endColumn = 20
): BoxTableExtraction {
  return {
    range: { startRow, endRow, startColumn: 0, endColumn },
    table: { header: ['name'], rows: [['value']] },
    fingerprint
  }
}

/** Pointer at the middle of a viewport row; `viewportRow` is 0-based. */
function moveTo(
  fake: FakeTerminal,
  viewportRow: number,
  column = 2,
  init: { buttons?: number; from?: HTMLElement } = {}
): void {
  const source = init.from ?? fake.screen
  source.dispatchEvent(
    new MouseEvent('mousemove', {
      bubbles: true,
      clientX: column * CELL_WIDTH + CELL_WIDTH / 2,
      clientY: viewportRow * CELL_HEIGHT + CELL_HEIGHT / 2,
      buttons: init.buttons ?? 0
    })
  )
}

const TABLE_LINES: LineSpec[] = [
  'plain text',
  '$ ls',
  '┌──────┬───────┐',
  '│ name │ value │',
  '├──────┼───────┤',
  '│ a    │ 1     │',
  '└──────┴───────┘',
  'done'
]

const trackers: { dispose: () => void }[] = []

function install(fake: FakeTerminal): ReturnType<typeof getTerminalBoxTableHoverTracker> {
  trackers.push(installTerminalBoxTableHoverTracker(fake.terminal))
  return getTerminalBoxTableHoverTracker(fake.terminal)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0)
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  extractMock.mockReset()
  rowStartMock.mockClear()
})

afterEach(() => {
  for (const tracker of trackers) {
    tracker.dispose()
  }
  trackers.length = 0
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('installTerminalBoxTableHoverTracker', () => {
  it('publishes the host element once the decoration renders', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    const table = extraction(2, 6, 'A', 15)
    extractMock.mockReturnValue(table)
    const tracker = install(fake)!
    const listener = vi.fn()
    tracker.subscribe(listener)

    moveTo(fake, 5)
    expect(extractMock).toHaveBeenCalledWith(fake.terminal.buffer.active, 5)
    expect(fake.markers[0].line).toBe(2)
    expect(fake.decorationOptions[0]).toMatchObject({ anchor: 'left', x: 16, width: 4, height: 2 })
    expect(tracker.getSnapshot()).toBeNull()
    expect(listener).not.toHaveBeenCalled()

    const host = fake.decorations[0].render()
    expect(tracker.getSnapshot()).toEqual({ extraction: table, element: host })
    expect(host.hasAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    // A repeat render of the same element publishes nothing new.
    const snapshot = tracker.getSnapshot()
    fake.decorations[0].render()
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('never runs the extractor on a non-table row and caches the rejection', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    install(fake)

    moveTo(fake, 0, 1)
    moveTo(fake, 0, 7)
    expect(rowStartMock).toHaveBeenCalledTimes(1)
    expect(extractMock).not.toHaveBeenCalled()
    expect(fake.markers).toHaveLength(0)
  })

  it('caches an extractor miss for the same row and generation', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(null)
    install(fake)

    moveTo(fake, 3, 1)
    moveTo(fake, 3, 9)
    expect(extractMock).toHaveBeenCalledTimes(1)

    // A different row re-probes; a write invalidates the cached miss.
    moveTo(fake, 5)
    expect(extractMock).toHaveBeenCalledTimes(2)
    fake.onWriteParsed.fire()
    vi.advanceTimersByTime(150)
    expect(extractMock).toHaveBeenCalledTimes(3)
  })

  it('walks up soft-wrapped rows to test the logical line start', () => {
    const fake = createFakeTerminal([
      'plain',
      '│ long cell text that wraps',
      { text: 'continuation of the cell │', wrapped: true }
    ])
    extractMock.mockReturnValue(null)
    install(fake)

    moveTo(fake, 2)
    expect(rowStartMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(Number),
      '│ long cell text that wraps'
    )
    expect(extractMock).toHaveBeenCalledWith(fake.terminal.buffer.active, 2)
  })

  it('releases when the pointer leaves the screen, the element, or the window', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!

    moveTo(fake, 5)
    fake.decorations[0].render()
    expect(tracker.getSnapshot()).not.toBeNull()
    fake.screen.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 900, clientY: 50, buttons: 0 })
    )
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[0].isDisposed).toBe(true)
    expect(fake.markers[0].isDisposed).toBe(true)

    moveTo(fake, 5)
    fake.decorations[1].render()
    expect(tracker.getSnapshot()).not.toBeNull()
    fake.element.dispatchEvent(new MouseEvent('mouseleave'))
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[1].isDisposed).toBe(true)

    moveTo(fake, 5)
    fake.decorations[2].render()
    expect(tracker.getSnapshot()).not.toBeNull()
    window.dispatchEvent(new Event('blur'))
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[2].isDisposed).toBe(true)
  })

  it('forgets the pointer on mouseleave so a later write cannot resurrect the button', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    expect(tracker.getSnapshot()).not.toBeNull()

    fake.element.dispatchEvent(new MouseEvent('mouseleave'))
    expect(tracker.getSnapshot()).toBeNull()
    fake.onWriteParsed.fire()
    vi.advanceTimersByTime(150)

    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.markers).toHaveLength(1)
  })

  it('forgets the pointer on window blur so a later scroll cannot resurrect the button', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    expect(tracker.getSnapshot()).not.toBeNull()

    window.dispatchEvent(new Event('blur'))
    expect(tracker.getSnapshot()).toBeNull()
    fake.onScroll.fire(0)

    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.markers).toHaveLength(1)
  })

  it('restores the button on the next mousemove after the pointer left', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    fake.element.dispatchEvent(new MouseEvent('mouseleave'))
    expect(tracker.getSnapshot()).toBeNull()

    moveTo(fake, 3)
    expect(extractMock).toHaveBeenCalledTimes(2)
    const host = fake.decorations[1].render()
    expect(tracker.getSnapshot()?.element).toBe(host)
    expect(tracker.getSnapshot()?.extraction.fingerprint).toBe('A')
  })

  it('anchors a viewport host on the alternate screen instead of a decoration', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A', 15))
    fake.active.type = 'alternate'
    const tracker = install(fake)!
    const listener = vi.fn()
    tracker.subscribe(listener)

    moveTo(fake, 5)
    const host = tracker.getSnapshot()?.element
    expect(fake.markers).toHaveLength(0)
    expect(fake.decorations).toHaveLength(0)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(host?.parentElement).toBe(fake.screen)
    expect(host?.hasAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE)).toBe(true)
    expect(host?.style.left).toBe(`${16 * CELL_WIDTH}px`)
    expect(host?.style.top).toBe(`${2 * CELL_HEIGHT}px`)

    // The pointer staying inside the table keeps the same host.
    moveTo(fake, 3)
    expect(tracker.getSnapshot()?.element).toBe(host)
    expect(extractMock).toHaveBeenCalledTimes(1)
  })

  it('releases on a buffer switch in either direction', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!

    moveTo(fake, 5)
    fake.decorations[0].render()
    expect(tracker.getSnapshot()).not.toBeNull()
    fake.active.type = 'alternate'
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    fake.onBufferChange.fire({ type: 'alternate' } as IBuffer)
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[0].isDisposed).toBe(true)

    moveTo(fake, 5)
    const host = tracker.getSnapshot()?.element
    expect(host?.isConnected).toBe(true)
    fake.active.type = 'normal'
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    fake.onBufferChange.fire({ type: 'normal' } as IBuffer)
    expect(tracker.getSnapshot()).toBeNull()
    expect(host?.isConnected).toBe(false)
  })

  it('ignores pointer samples taken while a button is held', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    install(fake)

    moveTo(fake, 5, 2, { buttons: 1 })
    expect(extractMock).not.toHaveBeenCalled()
    expect(fake.markers).toHaveLength(0)
  })

  it('keeps the anchor while the pointer rests on the host element', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    const host = fake.decorations[0].render()
    const snapshot = tracker.getSnapshot()
    const button = document.createElement('button')
    host.appendChild(button)

    // The host sits over row 0, which is not part of the table.
    moveTo(fake, 0, 14, { from: button })
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(extractMock).toHaveBeenCalledTimes(1)
  })

  it('keeps the same snapshot object across a write that yields the same fingerprint', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    const listener = vi.fn()
    tracker.subscribe(listener)
    moveTo(fake, 5)
    fake.decorations[0].render()
    const snapshot = tracker.getSnapshot()
    expect(listener).toHaveBeenCalledTimes(1)

    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    fake.onWriteParsed.fire()
    fake.onWriteParsed.fire()
    expect(extractMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(150)
    expect(extractMock).toHaveBeenCalledTimes(2)
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(fake.decorations).toHaveLength(1)
    expect(listener).toHaveBeenCalledTimes(1)

    // The pointer moving inside the table afterwards hits the refreshed cache.
    moveTo(fake, 3)
    expect(extractMock).toHaveBeenCalledTimes(2)
  })

  it('swaps to a new table when a write changes the fingerprint and releases on a miss', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    const oldHost = fake.decorations[0].render()

    const next = extraction(2, 6, 'B')
    extractMock.mockReturnValue(next)
    fake.onWriteParsed.fire()
    vi.advanceTimersByTime(150)
    expect(tracker.getSnapshot()?.element).toBe(oldHost)
    expect(fake.decorations[0].isDisposed).toBe(false)
    const newHost = fake.decorations[1].render()
    expect(tracker.getSnapshot()).toEqual({ extraction: next, element: newHost })
    expect(fake.decorations[0].isDisposed).toBe(true)

    extractMock.mockReturnValue(null)
    fake.onWriteParsed.fire()
    vi.advanceTimersByTime(150)
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[1].isDisposed).toBe(true)
  })

  it('releases when xterm trims the anchored marker away', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    const listener = vi.fn()
    tracker.subscribe(listener)
    moveTo(fake, 5)
    fake.decorations[0].render()

    fake.markers[0].dispose()
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[0].isDisposed).toBe(true)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('follows a scrollback trim through the marker without re-extracting', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    install(fake)
    moveTo(fake, 5)
    fake.decorations[0].render()

    // Two rows trimmed: the table now spans rows 0..4 and the marker says so.
    fake.markers[0].line = 0
    fake.setLines(TABLE_LINES.slice(2))
    moveTo(fake, 4)
    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(fake.decorations[0].isDisposed).toBe(false)

    // Row 5 is now the plain line after the table.
    moveTo(fake, 5)
    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(fake.decorations[0].isDisposed).toBe(true)
  })

  it('keeps the snapshot when a trim shifts the same table under the pointer', () => {
    const lines: LineSpec[] = [
      'one',
      'two',
      'three',
      'four',
      'five',
      '┌──────┬───────┐',
      '│ name │ value │',
      '├──────┼───────┤',
      '│ a    │ 1     │',
      '│ b    │ 2     │',
      '│ c    │ 3     │',
      '│ d    │ 4     │',
      '└──────┴───────┘',
      'done'
    ]
    const fake = createFakeTerminal(lines)
    extractMock.mockReturnValue(extraction(5, 12, 'A'))
    const tracker = install(fake)!
    const listener = vi.fn()
    tracker.subscribe(listener)
    moveTo(fake, 8)
    fake.decorations[0].render()
    const snapshot = tracker.getSnapshot()
    expect(fake.markers[0].line).toBe(5)

    // Three rows trimmed while streaming: xterm moves the marker, the parser
    // reports the same content three rows higher.
    fake.markers[0].line = 2
    fake.setLines(lines.slice(3))
    extractMock.mockReturnValue(extraction(2, 9, 'A'))
    fake.onWriteParsed.fire()
    vi.advanceTimersByTime(150)

    expect(extractMock).toHaveBeenCalledTimes(2)
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(fake.decorations).toHaveLength(1)
    expect(fake.markers).toHaveLength(1)
    expect(fake.decorations[0].isDisposed).toBe(false)

    // The re-based range serves the cache: rows 2..9 are the table now.
    moveTo(fake, 3)
    moveTo(fake, 9)
    expect(extractMock).toHaveBeenCalledTimes(2)
    expect(tracker.getSnapshot()).toBe(snapshot)
    moveTo(fake, 10)
    expect(tracker.getSnapshot()).toBeNull()
  })

  it('re-anchors on an identical table at a different location', () => {
    const table: LineSpec[] = ['┌──────┐', '│ name │', '├──────┤', '│ a    │', '└──────┘']
    const fake = createFakeTerminal([...table, 'between', ...table])
    extractMock.mockImplementation((_buffer, row) =>
      row <= 4 ? extraction(0, 4, 'SAME') : extraction(6, 10, 'SAME')
    )
    const tracker = install(fake)!
    moveTo(fake, 2)
    fake.decorations[0].render()
    const first = tracker.getSnapshot()
    expect(first?.extraction.range.startRow).toBe(0)

    moveTo(fake, 8)
    expect(extractMock).toHaveBeenCalledTimes(2)
    expect(fake.markers[1].line).toBe(6)
    expect(tracker.getSnapshot()).toBe(first)
    const secondHost = fake.decorations[1].render()

    const second = tracker.getSnapshot()
    expect(second).not.toBe(first)
    expect(second?.element).toBe(secondHost)
    expect(second?.extraction.range.startRow).toBe(6)
    expect(second?.extraction.fingerprint).toBe(first?.extraction.fingerprint)
    expect(fake.decorations[0].isDisposed).toBe(true)
  })

  it('releases on a column resize and keeps the anchor on a row-only resize', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    const snapshot = tracker.getSnapshot()

    fake.onResize.fire({ cols: COLS, rows: ROWS + 5 })
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(extractMock).toHaveBeenCalledTimes(1)

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    ;(fake.terminal as { cols: number }).cols = COLS + 20
    fake.onResize.fire({ cols: COLS + 20, rows: ROWS + 5 })
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[0].isDisposed).toBe(true)

    moveTo(fake, 5)
    expect(extractMock).toHaveBeenCalledTimes(2)
  })

  it('re-anchors at the viewport top on scroll and swaps only after the new render', () => {
    const fake = createFakeTerminal([
      'plain',
      '┌──┐',
      ...Array.from({ length: 30 }, (_, index) => `│ ${index} │`),
      '└──┘'
    ])
    extractMock.mockReturnValue(extraction(1, 32, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    const firstHost = fake.decorations[0].render()
    expect(fake.markers[0].line).toBe(1)

    fake.active.viewportY = 10
    fake.onScroll.fire(10)
    expect(fake.markers).toHaveLength(2)
    expect(fake.markers[1].line).toBe(10)
    expect(tracker.getSnapshot()?.element).toBe(firstHost)
    expect(fake.decorations[0].isDisposed).toBe(false)

    const secondHost = fake.decorations[1].render()
    expect(tracker.getSnapshot()?.element).toBe(secondHost)
    expect(tracker.getSnapshot()?.extraction.fingerprint).toBe('A')
    expect(fake.decorations[0].isDisposed).toBe(true)

    // Scrolling back to the top pins the anchor to the table's first row again.
    fake.active.viewportY = 0
    fake.onScroll.fire(0)
    expect(fake.markers[2].line).toBe(1)
    fake.decorations[2].render()
    expect(fake.decorations[1].isDisposed).toBe(true)
    expect(extractMock).toHaveBeenCalledTimes(1)
  })

  it('drops a pending re-anchor that xterm disposes before it renders', () => {
    const fake = createFakeTerminal([
      'plain',
      '┌──┐',
      ...Array.from({ length: 30 }, (_, index) => `│ ${index} │`),
      '└──┘'
    ])
    extractMock.mockReturnValue(extraction(1, 32, 'A'))
    const tracker = install(fake)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    const snapshot = tracker.getSnapshot()

    fake.active.viewportY = 10
    fake.onScroll.fire(10)
    fake.markers[1].dispose()
    expect(tracker.getSnapshot()).toBe(snapshot)
    expect(fake.decorations[0].isDisposed).toBe(false)
  })

  it('leaves no snapshot and no marker when registerDecoration throws', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    fake.registerDecorationMode.value = 'throw'
    const tracker = install(fake)!

    moveTo(fake, 5)
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.markers[0].isDisposed).toBe(true)
    expect(fake.decorations).toHaveLength(0)
  })

  it('unhooks everything and leaves the registry on dispose', () => {
    const fake = createFakeTerminal(TABLE_LINES)
    extractMock.mockReturnValue(extraction(2, 6, 'A'))
    const disposable = installTerminalBoxTableHoverTracker(fake.terminal)
    const tracker = getTerminalBoxTableHoverTracker(fake.terminal)!
    moveTo(fake, 5)
    fake.decorations[0].render()
    fake.onWriteParsed.fire()

    disposable.dispose()
    expect(tracker.getSnapshot()).toBeNull()
    expect(fake.decorations[0].isDisposed).toBe(true)
    expect(getTerminalBoxTableHoverTracker(fake.terminal)).toBeNull()
    expect(fake.onScroll.size()).toBe(0)
    expect(fake.onWriteParsed.size()).toBe(0)
    expect(fake.onResize.size()).toBe(0)
    expect(fake.onBufferChange.size()).toBe(0)

    vi.advanceTimersByTime(150)
    moveTo(fake, 5)
    expect(extractMock).toHaveBeenCalledTimes(1)
    expect(fake.markers).toHaveLength(1)
  })

  it('is a no-op for a terminal without a DOM element or decoration API', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const headless = { cols: 80, rows: 20 } as unknown as Terminal
    expect(() => installTerminalBoxTableHoverTracker(headless).dispose()).not.toThrow()
    expect(getTerminalBoxTableHoverTracker(headless)).toBeNull()

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const stub = {
      element: document.createElement('div'),
      onWriteParsed: vi.fn()
    } as unknown as Terminal
    installTerminalBoxTableHoverTracker(stub).dispose()
    expect(getTerminalBoxTableHoverTracker(stub)).toBeNull()
    expect(stub.onWriteParsed).not.toHaveBeenCalled()
  })
})
