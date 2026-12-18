// Test-only: a scriptable stand-in for xterm's Terminal covering exactly the
// surface the prompt outline touches (active buffer rows, markers, decorations,
// write events, scrolling and focus).
import type {
  IBuffer,
  IBufferLine,
  IDecoration,
  IDecorationOptions,
  IDisposable,
  IMarker,
  Terminal
} from '@xterm/xterm'

export type PromptLineSpec = string | { text: string; wrapped: boolean }

export type FakeMarker = IMarker & { line: number; isDisposed: boolean; dispose: () => void }

export type FakeDecoration = IDecoration & {
  isDisposed: boolean
  options: IDecorationOptions
  /** Simulate xterm handing the decoration its host element. */
  render: () => HTMLElement
}

export type FakePromptTerminal = {
  terminal: Terminal
  markers: FakeMarker[]
  decorations: FakeDecoration[]
  active: { type: 'normal' | 'alternate'; baseY: number; cursorY: number; viewportY: number }
  scrollToLineCalls: number[]
  focusCalls: number
  setLines: (lines: PromptLineSpec[]) => void
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  /** Scroll new rows in at the bottom of a full buffer, trimming as many off the top the way xterm does. */
  scrollIn: (lines: PromptLineSpec[]) => void
  /** Fire xterm's onWriteParsed. */
  writeParsed: () => void
  /** Switch between the normal and alternate screens, firing onBufferChange like xterm. */
  switchBuffer: (type: 'normal' | 'alternate') => void
  /** Number of onWriteParsed listeners still attached. */
  writeListenerCount: () => number
}

export type FakePromptTerminalOptions = {
  rows?: number
  /** Scrollback lines; the buffer is full (and trims) once it holds rows + scrollback lines. */
  scrollback?: number
}

function normalize(lines: PromptLineSpec[]): { text: string; wrapped: boolean }[] {
  return lines.map((line) => (typeof line === 'string' ? { text: line, wrapped: false } : line))
}

export function createFakePromptTerminal(
  lines: PromptLineSpec[],
  { rows = 24, scrollback = 1_000 }: FakePromptTerminalOptions = {}
): FakePromptTerminal {
  let specs = normalize(lines)
  const markers: FakeMarker[] = []
  const decorations: FakeDecoration[] = []
  const scrollToLineCalls: number[] = []
  const writeListeners = new Set<() => void>()
  const bufferListeners = new Set<(buffer: IBuffer) => void>()
  const active = {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    type: 'normal' as 'normal' | 'alternate',
    baseY: 0,
    cursorY: 0,
    viewportY: 0
  }
  // Why: like xterm, rows above the screen are scrollback (baseY) and the cursor
  // is screen-relative, so viewport-only logic can be exercised.
  const placeCursor = (): void => {
    active.baseY = Math.max(0, specs.length - rows)
    active.cursorY = specs.length - 1 - active.baseY
  }
  placeCursor()
  const buffer = {
    get type() {
      return active.type
    },
    get baseY() {
      return active.baseY
    },
    get cursorY() {
      return active.cursorY
    },
    get viewportY() {
      return active.viewportY
    },
    get length() {
      return specs.length
    },
    getLine: (y: number): IBufferLine | undefined => {
      const spec = specs[y]
      if (!spec) {
        return undefined
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
      return {
        isWrapped: spec.wrapped,
        translateToString: () => spec.text
      } as unknown as IBufferLine
    }
  }
  const fake: FakePromptTerminal = {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    terminal: null as unknown as Terminal,
    markers,
    decorations,
    active,
    scrollToLineCalls,
    focusCalls: 0,
    setLines: (next) => {
      specs = normalize(next)
      placeCursor()
    },
    scrollIn: (incoming) => {
      const count = incoming.length
      // Why: like xterm's circular list, the buffer stays at its full length while the oldest rows recycle.
      specs = [...specs.slice(count), ...normalize(incoming)]
      placeCursor()
      for (const marker of markers) {
        if (marker.isDisposed) {
          continue
        }
        marker.line -= count
        if (marker.line < 0) {
          marker.dispose()
        }
      }
    },
    writeParsed: () => {
      for (const listener of writeListeners) {
        listener()
      }
    },
    writeListenerCount: () => writeListeners.size,
    switchBuffer: (type) => {
      active.type = type
      for (const listener of bufferListeners) {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
        listener(buffer as unknown as IBuffer)
      }
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  fake.terminal = {
    cols: 80,
    rows,
    options: { scrollback },
    buffer: {
      active: buffer,
      onBufferChange: (listener: (buffer: IBuffer) => void): IDisposable => {
        bufferListeners.add(listener)
        return { dispose: () => bufferListeners.delete(listener) }
      }
    },
    onWriteParsed: (listener: () => void): IDisposable => {
      writeListeners.add(listener)
      return { dispose: () => writeListeners.delete(listener) }
    },
    focus: () => {
      fake.focusCalls += 1
    },
    scrollToLine: (line: number) => {
      scrollToLineCalls.push(line)
      // Why: mirrors xterm, whose viewport lands on the requested buffer line.
      active.viewportY = Math.max(0, Math.min(line, active.baseY))
    },
    registerMarker: (cursorYOffset: number) => {
      const disposeListeners = new Set<() => void>()
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
      const marker: FakeMarker = {
        id: markers.length + 1,
        line: active.baseY + active.cursorY + cursorYOffset,
        isDisposed: false,
        onDispose: (listener: () => void) => {
          disposeListeners.add(listener)
          return { dispose: () => disposeListeners.delete(listener) }
        },
        dispose: () => {
          if (marker.isDisposed) {
            return
          }
          marker.isDisposed = true
          // Why: xterm sets line to -1 before notifying, whatever the reason for the disposal.
          marker.line = -1
          for (const listener of disposeListeners) {
            listener()
          }
        }
      } as unknown as FakeMarker
      markers.push(marker)
      return marker
    },
    registerDecoration: (options: IDecorationOptions) => {
      const renderListeners = new Set<(element: HTMLElement) => void>()
      const element = document.createElement('div')
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
      const decoration: FakeDecoration = {
        marker: options.marker,
        isDisposed: false,
        options,
        element,
        onRender: (listener: (element: HTMLElement) => void) => {
          renderListeners.add(listener)
          return { dispose: () => renderListeners.delete(listener) }
        },
        onDispose: () => ({ dispose: () => undefined }),
        render: () => {
          for (const listener of renderListeners) {
            listener(element)
          }
          return element
        },
        dispose: () => {
          decoration.isDisposed = true
        }
      } as unknown as FakeDecoration
      decorations.push(decoration)
      return decoration
    }
  } as unknown as Terminal
  return fake
}
