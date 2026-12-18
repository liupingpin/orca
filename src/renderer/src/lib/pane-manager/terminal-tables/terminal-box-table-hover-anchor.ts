import type { Terminal } from '@xterm/xterm'
import {
  registerTerminalDecoration,
  registerTerminalMarkerAtRow,
  safeDisposeTerminalResource
} from '../terminal-scroll/terminal-buffer-marker'
import {
  BOX_TABLE_ANCHOR_HEIGHT_CELLS,
  BOX_TABLE_ANCHOR_WIDTH_CELLS,
  prepareTerminalBoxTableCopyHost,
  resolveBoxTableCopyHostColumn,
  type TerminalBoxTableAnchor,
  type TerminalBoxTableAnchorOptions
} from './terminal-box-table-copy-host'

/**
 * Normal-screen anchor: an xterm marker + decoration, so the host rides the
 * buffer through scroll, trim and reflow. See the viewport anchor for the
 * alternate screen, where xterm force-hides decorations.
 */
export function createTerminalBoxTableAnchor(
  terminal: Terminal,
  options: TerminalBoxTableAnchorOptions
): TerminalBoxTableAnchor | null {
  const marker = registerTerminalMarkerAtRow(terminal, options.anchorRow)
  if (!marker) {
    return null
  }
  const decoration = registerTerminalDecoration(terminal, {
    marker,
    anchor: 'left',
    x: resolveBoxTableCopyHostColumn(options.endColumn, terminal.cols),
    width: BOX_TABLE_ANCHOR_WIDTH_CELLS,
    height: BOX_TABLE_ANCHOR_HEIGHT_CELLS
  })
  if (!decoration) {
    safeDisposeTerminalResource(marker)
    return null
  }

  let disposed = false
  let disposedByOwner = false
  const preparedElements = new WeakSet<HTMLElement>()
  const anchor: TerminalBoxTableAnchor = {
    get line() {
      return marker.line
    },
    get isDisposed() {
      return disposed
    },
    rowShift: () => (marker.isDisposed ? 0 : marker.line - options.anchorRow),
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      disposedByOwner = true
      safeDisposeTerminalResource(decoration)
      safeDisposeTerminalResource(marker)
    }
  }

  decoration.onRender((element) => {
    // Why: xterm re-fires onRender with the same element on every refresh.
    if (disposed || preparedElements.has(element)) {
      return
    }
    preparedElements.add(element)
    prepareTerminalBoxTableCopyHost(element)
    options.onElement(element, anchor)
  })
  const handleExternalDispose = (): void => {
    if (disposed || disposedByOwner) {
      return
    }
    disposed = true
    options.onDisposed(anchor)
  }
  marker.onDispose(handleExternalDispose)
  decoration.onDispose(handleExternalDispose)
  return anchor
}
