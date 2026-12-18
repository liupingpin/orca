import { TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE } from './terminal-box-table-copy-target'

/** Room for the copy button: 4 cells wide, 2 rows tall, flush with the table's right edge. */
export const BOX_TABLE_ANCHOR_WIDTH_CELLS = 4
export const BOX_TABLE_ANCHOR_HEIGHT_CELLS = 2

// Why: React 18 delegates at its root, so xterm's native listeners on
// `.xterm-screen` / `.xterm` (selection start, mouse reports, focus steal,
// context menu) would run before any React handler on the button. Blocking
// the pointer-press family on the host element keeps the terminal inert for
// that click; `click` still bubbles so the React button works.
const BLOCKED_HOST_EVENTS = ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu'] as const

export type TerminalBoxTableAnchorOptions = {
  /** Absolute buffer row the host is pinned to. */
  anchorRow: number
  /** Logical end column of the table (may exceed `terminal.cols` when soft-wrapped). */
  endColumn: number
  /** Fires once per distinct DOM element the host is rendered into. */
  onElement(element: HTMLElement, anchor: TerminalBoxTableAnchor): void
  /** Fires once when the terminal drops the host on its own; not on `dispose()`. */
  onDisposed(anchor: TerminalBoxTableAnchor): void
}

/** The slice of an anchor the hover tracker drives, shared by both implementations. */
export type TerminalBoxTableAnchor = {
  /** Absolute buffer row the host currently sits on. */
  readonly line: number
  readonly isDisposed: boolean
  /** Rows the anchored line has moved since registration (negative after a trim). */
  rowShift(): number
  dispose(): void
}

export function prepareTerminalBoxTableCopyHost(element: HTMLElement): void {
  element.setAttribute(TERMINAL_BOX_TABLE_COPY_HOST_ATTRIBUTE, '')
  // Why: the host spans table cells the user may still want to select; only
  // the button the React side mounts inside opts back into pointer events.
  element.style.pointerEvents = 'none'
  for (const type of BLOCKED_HOST_EVENTS) {
    element.addEventListener(type, blockHostPointerEvent)
  }
}

/**
 * Start column of the host. Why: a pinned host lands on a content row, so
 * inside the border it would cover the last column's text; sit just outside
 * the right border when the viewport has room and fall back to the inside
 * corner otherwise.
 */
export function resolveBoxTableCopyHostColumn(endColumn: number, cols: number): number {
  const maxX = Math.max(0, cols - 1)
  const rightOfTable = Math.floor(endColumn + 1)
  return rightOfTable + BOX_TABLE_ANCHOR_WIDTH_CELLS <= cols
    ? clampNonNegativeInteger(rightOfTable, maxX)
    : clampNonNegativeInteger(rightOfTable - BOX_TABLE_ANCHOR_WIDTH_CELLS, maxX)
}

function blockHostPointerEvent(event: Event): void {
  event.preventDefault()
  event.stopPropagation()
}

function clampNonNegativeInteger(value: number, max: number): number {
  return Math.min(max, Math.max(0, Math.floor(value)))
}
