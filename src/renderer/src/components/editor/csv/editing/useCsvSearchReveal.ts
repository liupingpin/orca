import { useEffect, useRef } from 'react'
import { csvViewRow } from './csv-inspection'
import { csvCellAtTextPosition } from './csv-search-reveal'
import type { CsvTextDocument } from '../document/csv-text-document'

/** The text-position slice of a pending editor reveal (search result, link) that a table can honor. */
export type CsvRevealRequest = { line: number; column: number; canApply?: () => boolean }

export function useCsvSearchReveal({
  request,
  document,
  inspectionRows,
  hasFilter,
  revealCell,
  clearFilter,
  onApplied
}: {
  request: CsvRevealRequest | null | undefined
  document: CsvTextDocument | null
  inspectionRows: readonly number[] | null
  hasFilter: boolean
  revealCell: ((row: number, column: number) => boolean) | undefined
  clearFilter: () => boolean
  onApplied: ((request: CsvRevealRequest) => void) | undefined
}): void {
  const handled = useRef<CsvRevealRequest | null>(null)
  // No deps: clearing a hiding filter re-renders with new rows, and the handled guard makes reruns free.
  useEffect(() => {
    // Read-only or unparsable tables leave the request pending for the source editor.
    if (
      !request ||
      handled.current === request ||
      !document ||
      !revealCell ||
      request.canApply?.() === false
    ) {
      return
    }
    const cell = csvCellAtTextPosition(document, request.line, request.column)
    const row = cell ? csvViewRow(cell.row, inspectionRows) : null
    if (cell && row === null && hasFilter && clearFilter()) {
      return
    }
    handled.current = request
    if (cell && row !== null) {
      revealCell(row, cell.column)
    }
    onApplied?.(request)
  })
}
