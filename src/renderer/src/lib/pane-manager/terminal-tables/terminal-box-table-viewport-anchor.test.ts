// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Terminal } from '@xterm/xterm'
import type { TerminalBoxTableAnchor } from './terminal-box-table-copy-host'
import { TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE } from './terminal-box-table-copy-target'
import { createTerminalBoxTableViewportAnchor } from './terminal-box-table-viewport-anchor'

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

type FakeTerminal = {
  terminal: Terminal
  screen: HTMLElement
  active: { type: 'alternate'; viewportY: number }
  onRender: Emitter<{ start: number; end: number }>
  onResize: Emitter<{ cols: number; rows: number }>
  setScreenSize: (width: number, height: number) => void
}

function createFakeTerminal(opts: { cols?: number; screen?: boolean } = {}): FakeTerminal {
  const element = document.createElement('div')
  element.className = 'xterm'
  const screen = document.createElement('div')
  screen.className = 'xterm-screen'
  const cols = opts.cols ?? COLS
  let size = { width: cols * CELL_WIDTH, height: ROWS * CELL_HEIGHT }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  screen.getBoundingClientRect = () => ({ left: 0, top: 0, ...size }) as DOMRect
  if (opts.screen !== false) {
    element.appendChild(screen)
  }
  document.body.appendChild(element)
  const active = { type: 'alternate' as const, viewportY: 0 }
  const onRender = createEmitter<{ start: number; end: number }>()
  const onResize = createEmitter<{ cols: number; rows: number }>()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const terminal = {
    element,
    cols,
    rows: ROWS,
    buffer: { active },
    onRender: onRender.event,
    onResize: onResize.event
  } as unknown as Terminal
  return {
    terminal,
    screen,
    active,
    onRender,
    onResize,
    setScreenSize: (width, height) => {
      size = { width, height }
    }
  }
}

function elementSpy() {
  return vi.fn<(element: HTMLElement, anchor: TerminalBoxTableAnchor) => void>()
}

function disposedSpy() {
  return vi.fn<(anchor: TerminalBoxTableAnchor) => void>()
}

function anchorOn(
  fake: FakeTerminal,
  anchorRow: number,
  endColumn: number,
  callbacks: {
    onElement?: ReturnType<typeof elementSpy>
    onDisposed?: ReturnType<typeof disposedSpy>
  } = {}
): ReturnType<typeof createTerminalBoxTableViewportAnchor> {
  return createTerminalBoxTableViewportAnchor(fake.terminal, {
    anchorRow,
    endColumn,
    onElement: callbacks.onElement ?? elementSpy(),
    onDisposed: callbacks.onDisposed ?? disposedSpy()
  })
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('createTerminalBoxTableViewportAnchor', () => {
  it('mounts the host in .xterm-screen at the cell the table ends on', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    const anchor = anchorOn(fake, 5, 15, { onElement })!

    expect(anchor).not.toBeNull()
    expect(onElement).toHaveBeenCalledTimes(1)
    const element = onElement.mock.calls[0][0]
    expect(onElement).toHaveBeenCalledWith(element, anchor)
    expect(element.parentElement).toBe(fake.screen)
    expect(element.style.position).toBe('absolute')
    expect(element.style.zIndex).toBe('6')
    expect(element.style.left).toBe(`${16 * CELL_WIDTH}px`)
    expect(element.style.top).toBe(`${5 * CELL_HEIGHT}px`)
    expect(element.style.width).toBe(`${4 * CELL_WIDTH}px`)
    expect(element.style.height).toBe(`${2 * CELL_HEIGHT}px`)
    // The alternate screen never scrolls the anchored row away.
    expect(anchor.line).toBe(5)
    expect(anchor.rowShift()).toBe(0)
    expect(anchor.isDisposed).toBe(false)
  })

  it('repositions on render and on resize', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    anchorOn(fake, 5, 15, { onElement })
    const element = onElement.mock.calls[0][0]

    fake.active.viewportY = 3
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(element.style.top).toBe(`${2 * CELL_HEIGHT}px`)
    expect(element.style.left).toBe(`${16 * CELL_WIDTH}px`)

    // A font-size change resizes the screen without changing the grid.
    fake.setScreenSize(COLS * 20, ROWS * 40)
    fake.onResize.fire({ cols: COLS, rows: ROWS })
    expect(element.style.left).toBe(`${16 * 20}px`)
    expect(element.style.top).toBe(`${2 * 40}px`)
    expect(element.style.width).toBe(`${4 * 20}px`)
    expect(element.style.height).toBe(`${2 * 40}px`)
  })

  it('hides the host while its row sits outside the viewport', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    anchorOn(fake, 5, 15, { onElement })
    const element = onElement.mock.calls[0][0]
    expect(element.style.display).toBe('')

    // Scrolled above the top edge.
    fake.active.viewportY = 6
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(element.style.display).toBe('none')

    fake.active.viewportY = 5
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(element.style.display).toBe('')
    expect(element.style.top).toBe('0px')

    // Below the bottom edge.
    const below = elementSpy()
    anchorOn(fake, ROWS + 5, 15, { onElement: below })
    const farElement = below.mock.calls[0][0]
    expect(farElement.style.display).toBe('none')
  })

  it('falls back inside the table and keeps all four cells on screen', () => {
    const narrow = createFakeTerminal({ cols: 10 })
    const inside = elementSpy()
    anchorOn(narrow, 0, 6, { onElement: inside })
    // No room on the right: the host backs into the table's last four columns.
    expect(inside.mock.calls[0][0].style.left).toBe(`${3 * CELL_WIDTH}px`)

    const wide = elementSpy()
    anchorOn(narrow, 0, 250, { onElement: wide })
    // A soft-wrapped table wider than the viewport still ends on cols - 4.
    expect(wide.mock.calls[0][0].style.left).toBe(`${6 * CELL_WIDTH}px`)
  })

  it('marks the host and blocks the press family before xterm or React sees it', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    anchorOn(fake, 5, 15, { onElement })
    const element = onElement.mock.calls[0][0]

    expect(element.hasAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE)).toBe(true)
    expect(element.style.pointerEvents).toBe('none')

    const parentListener = vi.fn()
    for (const type of ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'click']) {
      fake.screen.addEventListener(type, parentListener)
    }
    for (const type of ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu']) {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true })
      element.dispatchEvent(event)
      expect(event.defaultPrevented, type).toBe(true)
    }
    expect(parentListener).not.toHaveBeenCalled()

    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    element.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(false)
    expect(parentListener).toHaveBeenCalledTimes(1)
  })

  it('removes the host and unhooks the listeners on dispose, idempotently', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    const onDisposed = disposedSpy()
    const anchor = anchorOn(fake, 5, 15, { onElement, onDisposed })!
    const element = onElement.mock.calls[0][0]
    expect(fake.onRender.size()).toBe(1)
    expect(fake.onResize.size()).toBe(1)

    anchor.dispose()
    anchor.dispose()
    expect(anchor.isDisposed).toBe(true)
    expect(element.isConnected).toBe(false)
    expect(fake.onRender.size()).toBe(0)
    expect(fake.onResize.size()).toBe(0)
    expect(onDisposed).not.toHaveBeenCalled()

    // A render after teardown must not resurrect or reposition anything.
    fake.active.viewportY = 4
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(element.style.top).toBe(`${5 * CELL_HEIGHT}px`)
  })

  it('reports an external teardown once when the screen drops the host', () => {
    const fake = createFakeTerminal()
    const onElement = elementSpy()
    const onDisposed = disposedSpy()
    const anchor = anchorOn(fake, 5, 15, { onElement, onDisposed })!
    const element = onElement.mock.calls[0][0]

    // A renderer swap replaces .xterm-screen wholesale.
    element.remove()
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(onDisposed).toHaveBeenCalledTimes(1)
    expect(onDisposed).toHaveBeenCalledWith(anchor)
    expect(anchor.isDisposed).toBe(true)

    anchor.dispose()
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(onDisposed).toHaveBeenCalledTimes(1)
  })

  it('returns null when the terminal has no rendered screen', () => {
    expect(anchorOn(createFakeTerminal({ screen: false }), 5, 15)).toBeNull()
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
    const headless = { cols: COLS, rows: ROWS } as unknown as Terminal
    expect(
      createTerminalBoxTableViewportAnchor(headless, {
        anchorRow: 5,
        endColumn: 15,
        onElement: elementSpy(),
        onDisposed: disposedSpy()
      })
    ).toBeNull()
  })

  it('skips positioning while the screen has no measurable size', () => {
    const fake = createFakeTerminal()
    fake.setScreenSize(0, 0)
    const onElement = elementSpy()
    anchorOn(fake, 5, 15, { onElement })
    const element = onElement.mock.calls[0][0]
    expect(element.style.left).toBe('')
    expect(element.style.width).toBe('')

    fake.setScreenSize(COLS * CELL_WIDTH, ROWS * CELL_HEIGHT)
    fake.onRender.fire({ start: 0, end: ROWS - 1 })
    expect(element.style.left).toBe(`${16 * CELL_WIDTH}px`)
  })
})
