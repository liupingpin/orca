import type { IBuffer, IDisposable, Terminal } from '@xterm/xterm'
import {
  extractTerminalTable,
  isTerminalTableHoverCandidate
} from '../../../../../shared/terminal/tables/terminal-table-extraction'
import { getTerminalBufferPositionForClientPoint } from '@/components/terminal-pane/input/pointer/terminal-mouse-buffer-position'
import {
  createTerminalBoxTableAnchorSlot,
  type TerminalBoxTableHoverSnapshot
} from './terminal-box-table-anchor-slot'

export type { TerminalBoxTableHoverSnapshot } from './terminal-box-table-anchor-slot'

/**
 * Tracks the box-drawn table under the pointer and pins a host element to its
 * top-right corner so React can mount a copy button there.
 *
 * Why xterm-side: the button must ride the buffer (scroll, trim, reflow), and
 * only markers/decorations follow it; React only learns the host element. The
 * alternate screen has neither, so it gets a viewport-positioned host instead.
 */

export type TerminalBoxTableHoverTracker = {
  subscribe(listener: () => void): () => void
  /** Referentially stable until the extraction or host element changes. */
  getSnapshot(): TerminalBoxTableHoverSnapshot | null
  dispose(): void
}

type PointerSample = {
  clientX: number
  clientY: number
  target: EventTarget | null
  buttons: number
}

// Why: coalesce streamed output the same way the linkifier hover reset does.
const WRITE_REEVALUATE_THROTTLE_MS = 150
// Why: bounds the wrapped-line walk on pathological single-line output.
const MAX_WRAPPED_ROWS_WALK = 200
const NOOP_DISPOSABLE: IDisposable = { dispose: () => undefined }

const trackersByTerminal = new WeakMap<Terminal, TerminalBoxTableHoverTracker>()

export function getTerminalBoxTableHoverTracker(
  terminal: Terminal
): TerminalBoxTableHoverTracker | null {
  return trackersByTerminal.get(terminal) ?? null
}

export function installTerminalBoxTableHoverTracker(terminal: Terminal): IDisposable {
  // Why: Terminal stubs and headless terminals have no DOM or decoration API;
  // the feature simply stays off there instead of breaking pane creation.
  if (
    !terminal.element ||
    typeof terminal.registerDecoration !== 'function' ||
    typeof terminal.registerMarker !== 'function'
  ) {
    return NOOP_DISPOSABLE
  }
  const tracker = createTracker(terminal, terminal.element)
  trackersByTerminal.set(terminal, tracker)
  return tracker
}
function createTracker(terminal: Terminal, element: HTMLElement): TerminalBoxTableHoverTracker {
  const listeners = new Set<() => void>()
  const xtermDisposables: IDisposable[] = []
  const ownerWindow = element.ownerDocument?.defaultView ?? null
  let pointer: PointerSample | null = null
  let generation = 0
  let rejected: { row: number; generation: number } | null = null
  let rafId: number | null = null
  let evaluateQueued = false
  let writeTimer: ReturnType<typeof setTimeout> | null = null
  let lastCols = terminal.cols
  let disposed = false

  const slot = createTerminalBoxTableAnchorSlot(
    terminal,
    () => generation,
    () => {
      for (const listener of listeners) {
        listener()
      }
    }
  )
  const release = slot.release

  const reject = (row: number): void => {
    rejected = { row, generation }
    release()
  }

  const evaluate = (): void => {
    if (disposed) {
      return
    }
    const buffer = terminal.buffer.active
    if (!pointer || pointer.buttons !== 0) {
      return
    }
    const current = slot.current()
    if (
      current &&
      pointer.target instanceof Node &&
      current.snapshot.element.contains(pointer.target)
    ) {
      slot.ensureAnchorRow()
      return
    }
    const position = getTerminalBufferPositionForClientPoint(
      terminal,
      pointer.clientX,
      pointer.clientY
    )
    if (!position) {
      release()
      return
    }
    const hoveredRow = position.y - 1
    if (current && current.generation === generation) {
      const shift = slot.currentShift(current)
      if (
        hoveredRow >= current.range.startRow + shift &&
        hoveredRow <= current.range.endRow + shift
      ) {
        slot.ensureAnchorRow()
        return
      }
    }
    if (rejected && rejected.row === hoveredRow && rejected.generation === generation) {
      release()
      return
    }
    if (
      !isTerminalTableHoverCandidate(buffer, hoveredRow, readLogicalLineStart(buffer, hoveredRow))
    ) {
      reject(hoveredRow)
      return
    }
    const extraction = extractTerminalTable(buffer, hoveredRow)
    if (!extraction) {
      reject(hoveredRow)
      return
    }
    if (slot.isSameAnchoredTable(current, extraction)) {
      // Same table, possibly trimmed under the pointer: re-base the rows in
      // place so the published snapshot (and the React portal) stays put.
      current.range = extraction.range
      current.rangeShift = current.anchor.rowShift()
      current.generation = generation
      slot.ensureAnchorRow()
      return
    }
    slot.anchorAt(
      extraction,
      extraction.range,
      Math.max(extraction.range.startRow, buffer.viewportY)
    )
  }
  const scheduleEvaluate = (): void => {
    if (evaluateQueued) {
      return
    }
    evaluateQueued = true
    rafId = requestAnimationFrame(() => {
      evaluateQueued = false
      rafId = null
      evaluate()
    })
  }
  const handleMouseMove = (event: MouseEvent): void => {
    pointer = {
      clientX: event.clientX,
      clientY: event.clientY,
      target: event.target,
      buttons: event.buttons
    }
    scheduleEvaluate()
  }
  const handleWriteParsed = (): void => {
    generation += 1
    if (writeTimer !== null) {
      return
    }
    writeTimer = setTimeout(() => {
      writeTimer = null
      evaluate()
    }, WRITE_REEVALUATE_THROTTLE_MS)
  }
  // Why: a write or scroll re-evaluates the last sample, and a stale point still
  // maps inside the screen — forget it so the button cannot reappear while the
  // mouse is over another pane or window.
  const handlePointerGone = (): void => {
    pointer = null
    release()
  }
  const handleResize = ({ cols }: { cols: number }): void => {
    if (cols !== lastCols) {
      // Why: reflow rewrites every row; the cached range and anchor are meaningless.
      lastCols = cols
      generation += 1
      release()
      return
    }
    scheduleEvaluate()
  }

  element.addEventListener('mousemove', handleMouseMove)
  element.addEventListener('mouseleave', handlePointerGone)
  ownerWindow?.addEventListener('blur', handlePointerGone)
  if (typeof terminal.onScroll === 'function') {
    xtermDisposables.push(terminal.onScroll(scheduleEvaluate))
  }
  if (typeof terminal.onWriteParsed === 'function') {
    xtermDisposables.push(terminal.onWriteParsed(handleWriteParsed))
  }
  if (typeof terminal.onResize === 'function') {
    xtermDisposables.push(terminal.onResize(handleResize))
  }
  if (typeof terminal.buffer.onBufferChange === 'function') {
    // Why: a switch in either direction replaces the visible content wholesale,
    // and the two screens need different anchor implementations anyway.
    xtermDisposables.push(terminal.buffer.onBufferChange(release))
  }

  const tracker: TerminalBoxTableHoverTracker = {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getSnapshot: () => slot.snapshot(),
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }
      evaluateQueued = false
      if (writeTimer !== null) {
        clearTimeout(writeTimer)
        writeTimer = null
      }
      element.removeEventListener('mousemove', handleMouseMove)
      element.removeEventListener('mouseleave', handlePointerGone)
      ownerWindow?.removeEventListener('blur', handlePointerGone)
      for (const disposable of xtermDisposables) {
        disposable.dispose()
      }
      xtermDisposables.length = 0
      release()
      listeners.clear()
      trackersByTerminal.delete(terminal)
    }
  }
  return tracker
}

/** Text of the logical line containing `row`, read from its first physical row. */
function readLogicalLineStart(buffer: IBuffer, row: number): string {
  let start = row
  for (let steps = 0; steps < MAX_WRAPPED_ROWS_WALK && start > 0; steps += 1) {
    if (!buffer.getLine(start)?.isWrapped) {
      break
    }
    start -= 1
  }
  return buffer.getLine(start)?.translateToString(true) ?? ''
}
