export type BoxTableCell = { getChars(): string; getWidth(): number }

export type BoxTableLine = {
  readonly isWrapped: boolean
  readonly length: number
  getCell(column: number): BoxTableCell | undefined
}

export type BoxTableBufferSource = { getLine(row: number): BoxTableLine | undefined }

/**
 * One soft-wrapped terminal line read back as a single sequence of glyphs, shared
 * by every table extractor: all three parse tables that xterm has wrapped, and a
 * table only stays a table if they agree on where its rows begin and end.
 */
export type LogicalLine = {
  startRow: number
  endRow: number
  /** One entry per visible cell; a wide glyph contributes a single entry. */
  chars: string[]
  /** Logical column of each entry: physical column + row index × row length. */
  columns: number[]
}

// Hover-path guards: one runaway soft-wrapped blob must not stall the renderer.
const MAX_LOGICAL_LINE_PHYSICAL_ROWS = 200
const MAX_LOGICAL_LINE_CHARS = 20_000

// Why: agents label a table's first row instead of indenting it — Claude Code
// writes `● ┌──┬──┐` — so the border is not always the first glyph on the line.
const MAX_ROW_MARKER_CHARS = 2
// Markers are symbols (`●`, `⎿`, `>`); prose starts with words, and letting a
// word through would run the parser over every sentence containing a pipe.
const WORD_CHAR = /[\p{L}\p{N}]/u

// Claude Code pads tool-result gutters with a non-breaking space, so blank
// columns are not always U+0020.
export function isBlankChar(char: string): boolean {
  return char === ' ' || char === '\u00a0'
}

/** The two glyph sets a row-start scan needs; each extractor names its own. */
export type RowStartScan = {
  /** Glyphs that open a table row. */
  rowStartChars: ReadonlySet<string>
  /** Table glyphs that can never be the leading marker. */
  borderChars: ReadonlySet<string>
}

/** Index of the glyph opening the line, skipping indentation and at most a short marker. */
export function findTableRowStart(chars: Iterable<string>, scan: RowStartScan): number {
  let markers = 0
  let index = 0
  for (const char of chars) {
    if (scan.rowStartChars.has(char)) {
      return index
    }
    if (!isBlankChar(char)) {
      const isMarker = !scan.borderChars.has(char) && !WORD_CHAR.test(char)
      if (!isMarker || (markers += 1) > MAX_ROW_MARKER_CHARS) {
        return -1
      }
    }
    index += 1
  }
  return -1
}

/** Fast pre-check for hover paths: a row-start glyph opens the line, after at most a short marker. */
export function hasTableRowStart(text: string, scan: RowStartScan): boolean {
  return findTableRowStart(text, scan) >= 0
}

export function readLogicalLine(buffer: BoxTableBufferSource, row: number): LogicalLine | null {
  if (row < 0 || !buffer.getLine(row)) {
    return null
  }
  let startRow = row
  while (startRow > 0 && buffer.getLine(startRow)?.isWrapped) {
    startRow -= 1
    if (row - startRow >= MAX_LOGICAL_LINE_PHYSICAL_ROWS) {
      return null
    }
  }
  let endRow = row
  while (buffer.getLine(endRow + 1)?.isWrapped) {
    endRow += 1
    if (endRow - startRow >= MAX_LOGICAL_LINE_PHYSICAL_ROWS) {
      return null
    }
  }
  const chars: string[] = []
  const columns: number[] = []
  for (let r = startRow; r <= endRow; r += 1) {
    const line = buffer.getLine(r)
    if (!line) {
      return null
    }
    const offset = (r - startRow) * line.length
    // xterm leaves a null cell behind when a wide glyph would straddle the wrap; it is padding, not content.
    const skipWrapPadding =
      r < endRow &&
      buffer
        .getLine(r + 1)
        ?.getCell(0)
        ?.getWidth() === 2
    for (let x = 0; x < line.length; x += 1) {
      const cell = line.getCell(x)
      if (!cell || cell.getWidth() === 0) {
        continue
      }
      const text = cell.getChars()
      if (skipWrapPadding && x === line.length - 1 && text === '') {
        continue
      }
      chars.push(text || ' ')
      columns.push(offset + x)
    }
    if (chars.length > MAX_LOGICAL_LINE_CHARS) {
      return null
    }
  }
  return { startRow, endRow, chars, columns }
}

export function physicalRowCount(line: LogicalLine): number {
  return line.endRow - line.startRow + 1
}
