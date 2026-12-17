import type { Terminal } from '@xterm/xterm'
import type {
  BoxTableExtraction,
  BoxTableRange
} from '../../../../../shared/terminal/tables/terminal-table-extraction'
import type { TerminalBoxTableAnchor } from './terminal-box-table-copy-host'
import { createTerminalBoxTableAnchor } from './terminal-box-table-hover-anchor'
import { createTerminalBoxTableViewportAnchor } from './terminal-box-table-viewport-anchor'

export type TerminalBoxTableHoverSnapshot = { extraction: BoxTableExtraction; element: HTMLElement }

export type AnchoredTable = {
  snapshot: TerminalBoxTableHoverSnapshot
  anchor: TerminalBoxTableAnchor
  /** Absolute rows as of `rangeShift`; add `anchor.rowShift() - rangeShift` for today's rows. */
  range: BoxTableRange
  rangeShift: number
  generation: number
}

export type TerminalBoxTableAnchorSlot = {
  current(): AnchoredTable | null
  snapshot(): TerminalBoxTableHoverSnapshot | null
  release(): void
  /** Register a new anchor; the swap to it only happens once xterm renders its element. */
  anchorAt(extraction: BoxTableExtraction, range: BoxTableRange, anchorRow: number): void
  /** Keep the host inside the viewport: the table top may have scrolled above it. */
  ensureAnchorRow(): void
  currentShift(table: AnchoredTable): number
  /** Fingerprints are content-only, so position must match too: an identical table elsewhere is a different anchor. */
  isSameAnchoredTable(
    table: AnchoredTable | null,
    extraction: BoxTableExtraction
  ): table is AnchoredTable
}

/** The hovered table's anchor and its pending replacement; publishes each host-element change. */
export function createTerminalBoxTableAnchorSlot(
  terminal: Terminal,
  getGeneration: () => number,
  onPublish: () => void
): TerminalBoxTableAnchorSlot {
  let snapshot: TerminalBoxTableHoverSnapshot | null = null
  let current: AnchoredTable | null = null
  let pending: TerminalBoxTableAnchor | null = null
  let pendingRegistration: object | null = null

  const publish = (next: TerminalBoxTableHoverSnapshot | null): void => {
    if (next !== snapshot) {
      snapshot = next
      onPublish()
    }
  }

  const clearPending = (): void => {
    pendingRegistration = null
    pending?.dispose()
    pending = null
  }

  const release = (): void => {
    const previous = current
    current = null
    clearPending()
    previous?.anchor.dispose()
    publish(null)
  }

  const currentShift = (table: AnchoredTable): number => table.anchor.rowShift() - table.rangeShift

  const anchorAt = (
    extraction: BoxTableExtraction,
    range: BoxTableRange,
    anchorRow: number
  ): void => {
    clearPending()
    // The viewport anchor reports its element from inside the factory, before
    // `pending` could hold it, so adoption keys on this registration.
    const registration = {}
    pendingRegistration = registration
    const createAnchor =
      terminal.buffer.active.type === 'normal'
        ? createTerminalBoxTableAnchor
        : createTerminalBoxTableViewportAnchor
    const anchor = createAnchor(terminal, {
      anchorRow,
      endColumn: range.endColumn,
      onElement: (hostElement, self) => {
        if (pendingRegistration !== registration) {
          return
        }
        pendingRegistration = null
        pending = null
        const previous = current
        current = {
          snapshot: { extraction, element: hostElement },
          anchor: self,
          range,
          rangeShift: 0,
          generation: getGeneration()
        }
        publish(current.snapshot)
        previous?.anchor.dispose()
      },
      onDisposed: (self) => {
        if (pendingRegistration === registration) {
          pendingRegistration = null
          pending = null
          return
        }
        if (self === current?.anchor) {
          release()
        }
      }
    })
    if (anchor && pendingRegistration === registration) {
      pending = anchor
    }
  }

  const ensureAnchorRow = (): void => {
    if (!current) {
      return
    }
    const shift = currentShift(current)
    const desired = Math.max(current.range.startRow + shift, terminal.buffer.active.viewportY)
    if (current.anchor.line === desired) {
      clearPending()
      return
    }
    if (pending?.line === desired) {
      return
    }
    anchorAt(current.snapshot.extraction, shiftRange(current.range, shift), desired)
  }

  return {
    current: () => current,
    snapshot: () => snapshot,
    release,
    anchorAt,
    ensureAnchorRow,
    currentShift,
    isSameAnchoredTable: (table, extraction): table is AnchoredTable =>
      table !== null &&
      table.snapshot.extraction.fingerprint === extraction.fingerprint &&
      extraction.range.startRow === table.range.startRow + currentShift(table)
  }
}

function shiftRange(range: BoxTableRange, shift: number): BoxTableRange {
  return shift === 0
    ? range
    : { ...range, startRow: range.startRow + shift, endRow: range.endRow + shift }
}
