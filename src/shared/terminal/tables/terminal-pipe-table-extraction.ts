import {
  DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS,
  type BoxTable,
  type BoxTableBufferSource,
  type BoxTableExtraction,
  type BoxTableRange
} from './terminal-box-table-extraction'
import { padRow } from './terminal-table-cell-merging'
import { terminalTableFingerprint } from './terminal-table-fingerprint'
import {
  findTableRowStart,
  hasTableRowStart,
  isBlankChar,
  physicalRowCount,
  readLogicalLine,
  type LogicalLine,
  type RowStartScan
} from './terminal-table-logical-line'

// Why: agents box-render only top-level Markdown tables. A table nested under a
// list item — and anything a user `cat`s — reaches the buffer as raw GFM pipes.

const PIPE = '|'
const ESCAPE = '\\'

// GFM alignment cell: `---`, `:---`, `---:`, `:---:`.
const DELIMITER_CELL = /^:?-+:?$/

// Why: agents label a table's first row instead of indenting it — Claude Code
// writes `● | a | b |` — so the pipe is not always the first glyph on the line. Unlike
// the box extractor, `|` is the only glyph a leading marker may not be.
const PIPE_CHARS = new Set([PIPE])
const PIPE_ROW_START_SCAN: RowStartScan = { rowStartChars: PIPE_CHARS, borderChars: PIPE_CHARS }

/** Cheap gate for hover paths: the line looks like a Markdown table row. */
export function isTerminalPipeTableRowStart(text: string): boolean {
  return hasTableRowStart(text, PIPE_ROW_START_SCAN)
}

type PipeRowLine = LogicalLine & {
  /** Index of the leading `|`, past indentation and at most a short marker. */
  indent: number
  /** Index of the trailing `|`. */
  end: number
  cells: string[]
}

/** Splits on unescaped `|`; GFM's `\|` is a literal pipe and stays inside its cell. */
function splitCells(text: string): string[] {
  const cells: string[] = []
  let current = ''
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (char === ESCAPE && text[i + 1] === PIPE) {
      current += PIPE
      i += 1
    } else if (char === PIPE) {
      cells.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current.trim())
  return cells
}

function readRowLine(buffer: BoxTableBufferSource, row: number): PipeRowLine | null {
  const line = readLogicalLine(buffer, row)
  if (!line) {
    return null
  }
  const { chars } = line
  const indent = findTableRowStart(chars, PIPE_ROW_START_SCAN)
  if (indent < 0) {
    return null
  }
  let end = chars.length - 1
  while (end > indent && isBlankChar(chars[end])) {
    end -= 1
  }
  if (end === indent || chars[end] !== PIPE) {
    return null
  }
  const cells = splitCells(chars.slice(indent + 1, end).join(''))
  // A lone `| x |` is prose or ASCII art; a table needs a separator inside the row.
  return cells.length < 2 ? null : { ...line, indent, end, cells }
}

function isDelimiterRow(line: PipeRowLine): boolean {
  return line.cells.every((cell) => DELIMITER_CELL.test(cell))
}

/** Walks out from the hovered line; anything that is not a row line at the same pipe column is a boundary. */
function collectRowLines(
  buffer: BoxTableBufferSource,
  row: number,
  maxPhysicalRows: number
): PipeRowLine[] | null {
  const seed = readRowLine(buffer, row)
  if (!seed) {
    return null
  }
  let scanned = physicalRowCount(seed)
  // Why: a row carrying a marker reaches the same pipe column through a different
  // number of glyphs, so alignment is a column question, not a character count.
  const pipeColumn = seed.columns[seed.indent]
  const above: PipeRowLine[] = []
  let top = seed
  for (;;) {
    const line = readRowLine(buffer, top.startRow - 1)
    if (!line || line.columns[line.indent] !== pipeColumn) {
      break
    }
    scanned += physicalRowCount(line)
    if (scanned > maxPhysicalRows) {
      return null
    }
    above.push(line)
    top = line
  }
  const below: PipeRowLine[] = []
  let bottom = seed
  for (;;) {
    const line = readRowLine(buffer, bottom.endRow + 1)
    if (!line || line.columns[line.indent] !== pipeColumn) {
      break
    }
    scanned += physicalRowCount(line)
    if (scanned > maxPhysicalRows) {
      return null
    }
    below.push(line)
    bottom = line
  }
  return [...above.toReversed(), seed, ...below]
}

export function extractTerminalPipeTable(
  buffer: BoxTableBufferSource,
  row: number,
  limits?: { maxPhysicalRows?: number }
): BoxTableExtraction | null {
  const maxPhysicalRows = limits?.maxPhysicalRows ?? DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS
  const lines = collectRowLines(buffer, row, maxPhysicalRows)
  if (!lines) {
    return null
  }
  // Exactly one alignment row, directly under the header: the only thing separating a
  // table from prose, shell pipelines and code that happen to carry a pipe.
  const delimiters = lines.filter(isDelimiterRow)
  if (delimiters.length !== 1 || delimiters[0] !== lines[1]) {
    return null
  }
  const header = lines[0]
  const cellRows = [header.cells, ...lines.slice(2).map((line) => line.cells)]
  if (cellRows.length < 2) {
    return null
  }
  const columnCount = Math.max(...cellRows.map((cells) => cells.length))
  if (columnCount < 2) {
    return null
  }
  const [headerCells, ...dataRows] = cellRows.map((cells) => padRow(cells, columnCount))
  const range: BoxTableRange = {
    startRow: header.startRow,
    endRow: (lines.at(-1) ?? header).endRow,
    startColumn: header.columns[header.indent],
    endColumn: header.columns[header.end]
  }
  const table: BoxTable = { header: headerCells, rows: dataRows }
  return { range, table, fingerprint: terminalTableFingerprint(range, table) }
}
