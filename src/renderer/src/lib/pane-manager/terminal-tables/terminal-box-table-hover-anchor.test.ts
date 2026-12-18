// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IDecoration, IDecorationOptions, IMarker, Terminal } from '@xterm/xterm'
import {
  BOX_TABLE_ANCHOR_HEIGHT_CELLS,
  BOX_TABLE_ANCHOR_WIDTH_CELLS
} from './terminal-box-table-copy-host'
import { TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE } from './terminal-box-table-copy-target'
import { createTerminalBoxTableAnchor } from './terminal-box-table-hover-anchor'

type Emitter<T> = {
  event: (handler: (arg: T) => void) => { dispose: () => void }
  fire: (arg: T) => void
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
    }
  }
}

type FakeMarker = IMarker & { line: number; isDisposed: boolean }
type FakeDecoration = IDecoration & {
  isDisposed: boolean
  render: (element?: HTMLElement) => HTMLElement
}

type FakeTerminal = {
  terminal: Terminal
  markers: FakeMarker[]
  decorations: FakeDecoration[]
  decorationOptions: IDecorationOptions[]
  screen: HTMLElement
}

function createFakeTerminal(
  opts: {
    cols?: number
    baseY?: number
    cursorY?: number
    registerDecoration?: 'throw' | 'undefined'
  } = {}
): FakeTerminal {
  const markers: FakeMarker[] = []
  const decorations: FakeDecoration[] = []
  const decorationOptions: IDecorationOptions[] = []
  const screen = document.createElement('div')
  screen.className = 'xterm-screen'
  document.body.appendChild(screen)
  const baseY = opts.baseY ?? 0
  const cursorY = opts.cursorY ?? 0
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const terminal = {
    cols: opts.cols ?? 80,
    rows: 20,
    buffer: { active: { type: 'normal', baseY, cursorY, viewportY: 0 } },
    registerMarker: (offset: number) => {
      const onDispose = createEmitter<void>()
      const marker: FakeMarker = {
        id: markers.length + 1,
        line: baseY + cursorY + offset,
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
      if (opts.registerDecoration === 'throw') {
        throw new Error('This API only accepts positive integers')
      }
      if (opts.registerDecoration === 'undefined') {
        return undefined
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
        render: (element = decoration.element ?? document.createElement('div')) => {
          decoration.element = element
          if (!element.isConnected) {
            screen.appendChild(element)
          }
          onRender.fire(element)
          return element
        }
      }
      // Mirrors xterm's DecorationService: a disposed marker disposes its decoration.
      options.marker.onDispose(() => decoration.dispose())
      decorations.push(decoration)
      return decoration
    }
  } as unknown as Terminal
  return { terminal, markers, decorations, decorationOptions, screen }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('createTerminalBoxTableAnchor', () => {
  it('registers the marker at the absolute row and the decoration at the table right edge', () => {
    const fake = createFakeTerminal({ baseY: 100, cursorY: 5 })
    const anchor = createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 42,
      endColumn: 30,
      onElement: vi.fn(),
      onDisposed: vi.fn()
    })

    expect(anchor).not.toBeNull()
    expect(fake.markers[0].line).toBe(42)
    expect(fake.decorationOptions[0]).toEqual({
      marker: fake.markers[0],
      anchor: 'left',
      x: 30 + 1,
      width: BOX_TABLE_ANCHOR_WIDTH_CELLS,
      height: BOX_TABLE_ANCHOR_HEIGHT_CELLS
    })
    expect(anchor!.rowShift()).toBe(0)
    fake.markers[0].line = 40
    expect(anchor!.rowShift()).toBe(-2)
  })

  it('sits just outside the right border while the viewport has room for it', () => {
    const narrow = createFakeTerminal({ cols: 10 })
    for (const endColumn of [1, 5]) {
      createTerminalBoxTableAnchor(narrow.terminal, {
        anchorRow: 0,
        endColumn,
        onElement: vi.fn(),
        onDisposed: vi.fn()
      })
    }
    expect(narrow.decorationOptions[0].x).toBe(2)
    // Exactly enough room: cells 6..9 hold the 4-cell host.
    expect(narrow.decorationOptions[1].x).toBe(6)
  })

  it('falls back to the inside corner when the table reaches or exceeds the right edge', () => {
    const narrow = createFakeTerminal({ cols: 10 })
    for (const endColumn of [6, 9, 250, 7.5]) {
      createTerminalBoxTableAnchor(narrow.terminal, {
        anchorRow: 0,
        endColumn,
        onElement: vi.fn(),
        onDisposed: vi.fn()
      })
    }
    // One cell short of fitting outside.
    expect(narrow.decorationOptions[0].x).toBe(3)
    // Flush with the right edge.
    expect(narrow.decorationOptions[1].x).toBe(6)
    // Soft-wrapped table wider than the viewport: never past cols - 1.
    expect(narrow.decorationOptions[2].x).toBe(9)
    // Fractional input still yields an integer.
    expect(narrow.decorationOptions[3].x).toBe(4)
  })

  it('never goes negative or past cols - 1', () => {
    const tiny = createFakeTerminal({ cols: 3 })
    for (const endColumn of [1, 2, 40]) {
      createTerminalBoxTableAnchor(tiny.terminal, {
        anchorRow: 0,
        endColumn,
        onElement: vi.fn(),
        onDisposed: vi.fn()
      })
    }
    expect(tiny.decorationOptions.map((options) => options.x)).toEqual([0, 0, 2])
    for (const options of tiny.decorationOptions) {
      expect(options).toMatchObject({ anchor: 'left', width: 4, height: 2 })
    }
  })

  it('returns null and disposes the marker when registerDecoration throws', () => {
    const fake = createFakeTerminal({ registerDecoration: 'throw' })
    const onDisposed = vi.fn()
    const anchor = createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement: vi.fn(),
      onDisposed
    })

    expect(anchor).toBeNull()
    expect(fake.markers[0].isDisposed).toBe(true)
    expect(onDisposed).not.toHaveBeenCalled()
  })

  it('returns null and disposes the marker when registerDecoration yields nothing', () => {
    const fake = createFakeTerminal({ registerDecoration: 'undefined' })
    const anchor = createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement: vi.fn(),
      onDisposed: vi.fn()
    })

    expect(anchor).toBeNull()
    expect(fake.markers[0].isDisposed).toBe(true)
  })

  it('returns null when registerMarker throws', () => {
    const fake = createFakeTerminal()
    fake.terminal.registerMarker = () => {
      throw new Error('terminal disposed')
    }
    expect(
      createTerminalBoxTableAnchor(fake.terminal, {
        anchorRow: 3,
        endColumn: 10,
        onElement: vi.fn(),
        onDisposed: vi.fn()
      })
    ).toBeNull()
    expect(fake.decorations).toHaveLength(0)
  })

  it('prepares each rendered element once and reports it once', () => {
    const fake = createFakeTerminal()
    const onElement = vi.fn()
    const anchor = createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement,
      onDisposed: vi.fn()
    })!
    const element = fake.decorations[0].render()
    fake.decorations[0].render(element)

    expect(onElement).toHaveBeenCalledTimes(1)
    expect(onElement).toHaveBeenCalledWith(element, anchor)
    expect(element.hasAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE)).toBe(true)
    expect(element.style.pointerEvents).toBe('none')

    const replacement = fake.decorations[0].render(document.createElement('div'))
    expect(onElement).toHaveBeenCalledTimes(2)
    expect(onElement).toHaveBeenLastCalledWith(replacement, anchor)
  })

  it('blocks the press family on the host element before xterm or React can see it', () => {
    const fake = createFakeTerminal()
    createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement: vi.fn(),
      onDisposed: vi.fn()
    })
    const element = fake.decorations[0].render()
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

  it('reports an external disposal exactly once and not an owner disposal', () => {
    const external = createFakeTerminal()
    const onDisposed = vi.fn()
    const anchor = createTerminalBoxTableAnchor(external.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement: vi.fn(),
      onDisposed
    })!
    // A scrollback trim disposes the marker, which cascades into the decoration.
    external.markers[0].dispose()
    expect(onDisposed).toHaveBeenCalledTimes(1)
    expect(onDisposed).toHaveBeenCalledWith(anchor)
    expect(anchor.isDisposed).toBe(true)
    expect(anchor.rowShift()).toBe(0)

    const owned = createFakeTerminal()
    const ownedOnDisposed = vi.fn()
    const ownedAnchor = createTerminalBoxTableAnchor(owned.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement: vi.fn(),
      onDisposed: ownedOnDisposed
    })!
    ownedAnchor.dispose()
    ownedAnchor.dispose()
    expect(ownedOnDisposed).not.toHaveBeenCalled()
    expect(ownedAnchor.isDisposed).toBe(true)
    expect(owned.decorations[0].isDisposed).toBe(true)
    expect(owned.markers[0].isDisposed).toBe(true)
  })

  it('ignores renders after disposal', () => {
    const fake = createFakeTerminal()
    const onElement = vi.fn()
    const anchor = createTerminalBoxTableAnchor(fake.terminal, {
      anchorRow: 3,
      endColumn: 10,
      onElement,
      onDisposed: vi.fn()
    })!
    anchor.dispose()
    fake.decorations[0].render()
    expect(onElement).not.toHaveBeenCalled()
  })
})
