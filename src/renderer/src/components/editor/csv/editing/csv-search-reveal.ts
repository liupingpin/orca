import { parseCsv } from '../document/csv-parse'
import type { CsvCellPosition } from '../grid/csv-cell-selection'
import type { CsvTextDocument } from '../document/csv-text-document'

/** Source record and field holding a 1-based line / UTF-16 column, as text search reports them. */
export function csvCellAtTextPosition(
  document: CsvTextDocument,
  line: number,
  column: number
): CsvCellPosition | null {
  const offset = csvTextOffset(document.source, line, column)
  const row = offset === null ? -1 : csvRecordAt(document, offset)
  if (offset === null || row < 0) {
    return null
  }
  const start = document.starts[row]!
  const relative = offset - start
  let fields = 0
  let field = -1
  parseCsv(document.source.slice(start, document.contentEnds[row]), document.delimiter, {
    stripBom: false,
    retainRows: false,
    // A field ends at its delimiter, so a match starting just past one lands in the next field.
    onField: (_fieldStart, fieldEnd) => {
      if (field < 0 && relative < fieldEnd) {
        field = fields
      }
      fields += 1
    }
  })
  return { row, column: field < 0 ? Math.max(0, fields - 1) : field }
}

// Lines split at LF only, matching ripgrep's line numbers; a CRLF's CR stays at the line end.
function csvTextOffset(source: string, line: number, column: number): number | null {
  if (!Number.isInteger(line) || line < 1) {
    return null
  }
  let lineStart = 0
  for (let current = 1; current < line; current += 1) {
    const next = source.indexOf('\n', lineStart)
    if (next === -1) {
      return null
    }
    lineStart = next + 1
  }
  const lineEnd = source.indexOf('\n', lineStart)
  return Math.min(
    lineStart + Math.max(0, Math.floor(column) - 1),
    lineEnd === -1 ? source.length : lineEnd
  )
}

function csvRecordAt(document: CsvTextDocument, offset: number): number {
  const { starts, ends } = document
  if (!starts.length || offset >= ends.at(-1)!) {
    return -1
  }
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (starts[middle]! <= offset) {
      low = middle
    } else {
      high = middle - 1
    }
  }
  return low
}
