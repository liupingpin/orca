import type { IDisposable, Terminal } from '@xterm/xterm'
import {
  BOX_TABLE_ANCHOR_HEIGHT_CELLS,
  BOX_TABLE_ANCHOR_WIDTH_CELLS,
  prepareTerminalBoxTableCopyHost,
  resolveBoxTableCopyHostColumn,
  type TerminalBoxTableAnchor,
  type TerminalBoxTableAnchorOptions
} from './terminal-box-table-copy-host'

/**
 * Alternate-screen anchor: a plain absolutely positioned host inside
 * `.xterm-screen`.
 *
 * Why: xterm force-hides decorations while the alternate buffer is active and
 * `registerMarker` targets the active buffer, so the decoration anchor can
 * never show a button on a fullscreen TUI — Claude Code's `tui: "fullscreen"`
 * renderer draws its whole UI there, with byte-identical table geometry. The
 * alternate screen has no scrollback and never trims, so tracking `viewportY`
 * per frame is the whole job.
 *
 * Cell metrics come from the public `.xterm-screen` bounds rather than
 * `_core._renderService.dimensions`, matching `terminal-ime-candidate-anchor.ts`.
 */
export function createTerminalBoxTableViewportAnchor(
  terminal: Terminal,
  options: TerminalBoxTableAnchorOptions
): TerminalBoxTableAnchor | null {
  const screen = terminal.element?.querySelector<HTMLElement>('.xterm-screen')
  if (!screen) {
    return null
  }
  const element = document.createElement('div')
  element.style.position = 'absolute'
  // Same layer xterm gives its own decorations, so the host paints above the
  // WebGL/canvas rows instead of behind them.
  element.style.zIndex = '6'
  prepareTerminalBoxTableCopyHost(element)

  let disposed = false
  const listeners: IDisposable[] = []
  // Why: this runs on every render frame; remember the last written values so a
  // steady host neither allocates style strings nor re-invalidates layout.
  let lastLeft = Number.NaN
  let lastTop = Number.NaN
  let lastWidth = Number.NaN
  let lastHeight = Number.NaN
  let lastHidden: boolean | null = null

  const teardown = (): void => {
    for (const listener of listeners) {
      listener.dispose()
    }
    listeners.length = 0
    element.remove()
  }

  const anchor: TerminalBoxTableAnchor = {
    get line() {
      return options.anchorRow
    },
    get isDisposed() {
      return disposed
    },
    // The alternate screen has no scrollback, so the anchored row never moves.
    rowShift: () => 0,
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      teardown()
    }
  }

  const setHidden = (hidden: boolean): void => {
    if (lastHidden === hidden) {
      return
    }
    lastHidden = hidden
    element.style.display = hidden ? 'none' : ''
  }

  const reposition = (): void => {
    if (disposed) {
      return
    }
    // Why: a renderer swap replaces `.xterm-screen` wholesale, taking the host
    // with it — same loss the decoration anchor reports when xterm trims it.
    if (!element.isConnected) {
      disposed = true
      teardown()
      options.onDisposed(anchor)
      return
    }
    const rect = screen.getBoundingClientRect()
    const cellWidth = rect.width / terminal.cols
    const cellHeight = rect.height / terminal.rows
    if (!(cellWidth > 0) || !(cellHeight > 0)) {
      return
    }
    const viewportRow = options.anchorRow - terminal.buffer.active.viewportY
    if (viewportRow < 0 || viewportRow >= terminal.rows) {
      setHidden(true)
      return
    }
    setHidden(false)
    // Why: the decoration is clipped by xterm at the screen edge, but a real
    // element would hang off the pane — keep all four cells on screen.
    const column = Math.min(
      resolveBoxTableCopyHostColumn(options.endColumn, terminal.cols),
      Math.max(0, terminal.cols - BOX_TABLE_ANCHOR_WIDTH_CELLS)
    )
    const left = column * cellWidth
    const top = viewportRow * cellHeight
    const width = BOX_TABLE_ANCHOR_WIDTH_CELLS * cellWidth
    const height = BOX_TABLE_ANCHOR_HEIGHT_CELLS * cellHeight
    if (left !== lastLeft) {
      lastLeft = left
      element.style.left = `${left}px`
    }
    if (top !== lastTop) {
      lastTop = top
      element.style.top = `${top}px`
    }
    if (width !== lastWidth) {
      lastWidth = width
      element.style.width = `${width}px`
    }
    if (height !== lastHeight) {
      lastHeight = height
      element.style.height = `${height}px`
    }
  }

  screen.appendChild(element)
  reposition()
  if (typeof terminal.onRender === 'function') {
    listeners.push(terminal.onRender(reposition))
  }
  if (typeof terminal.onResize === 'function') {
    listeners.push(terminal.onResize(reposition))
  }
  options.onElement(element, anchor)
  return anchor
}
