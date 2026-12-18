import { mergeCellLines, padRow } from './terminal-table-cell-merging'
import { terminalTableFingerprint } from './terminal-table-fingerprint'
import {
  findTableRowStart,
  hasTableRowStart,
  isBlankChar,
  physicalRowCount,
  readLogicalLine,
  type BoxTableBufferSource,
  type LogicalLine,
  type RowStartScan
} from './terminal-table-logical-line'

export type {
  BoxTableBufferSource,
  BoxTableCell,
  BoxTableLine
} from './terminal-table-logical-line'

export type BoxTable = { header: string[]; rows: string[][] }

export type BoxTableRange = {
  /** Absolute physical buffer row of the top border (0-based). */
  startRow: number
  /** Absolute physical buffer row of the last physical row of the bottom border (0-based, inclusive). */
  endRow: number
  /** Logical cell column of the top-left corner (0-based). */
  startColumn: number
  /** Logical cell column of the top-right corner; exceeds the terminal cols when the table is soft-wrapped. */
  endColumn: number
}

export type BoxTableExtraction = {
  range: BoxTableRange
  table: BoxTable
  /** Content + columns only: rows are left out so a scrollback trim keeps it stable. */
  fingerprint: string
}

export const DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS = 600

const VERTICAL = '│'
const TOP_JOINT = '┬'
const TOP_LEFT_CORNERS = new Set(['┌', '╭'])
const TOP_RIGHT_CORNERS = new Set(['┐', '╮'])
const BOTTOM_LEFT_CORNERS = new Set(['└', '╰'])
const BOTTOM_RIGHT_CORNERS = new Set(['┘', '╯'])
const TOP_BORDER_CHARS = new Set(['─', '┬', '┐', '╮', '┌', '╭'])
const BOTTOM_BORDER_CHARS = new Set(['─', '┴', '┘', '╯', '└', '╰'])
const SEPARATOR_CHARS = new Set(['─', '┼', '┤', '┬', '┴', '├'])
const ROW_START_CHARS = new Set(['┌', '╭', '├', '│', '└', '╰'])

const BOX_CHARS = new Set([
  ...TOP_BORDER_CHARS,
  ...BOTTOM_BORDER_CHARS,
  ...SEPARATOR_CHARS,
  VERTICAL
])

const BOX_ROW_START_SCAN: RowStartScan = { rowStartChars: ROW_START_CHARS, borderChars: BOX_CHARS }

/** Fast pre-check for hover paths: a table border glyph opens the line. */
export function isTerminalBoxTableRowStart(text: string): boolean {
  return hasTableRowStart(text, BOX_ROW_START_SCAN)
}

export function boxTableColumnCount(table: BoxTable): number {
  return Math.max(table.header.length, ...table.rows.map((row) => row.length))
}

type BoxTableLineKind = 'top' | 'bottom' | 'separator' | 'content'

type TableLine = LogicalLine & {
  kind: BoxTableLineKind
  /** Index (and logical column) of the first non-space char. */
  indent: number
  /** Index of the last non-space char. */
  end: number
}

function everyCharIn(chars: string[], from: number, to: number, allowed: Set<string>): boolean {
  for (let i = from; i <= to; i += 1) {
    if (!isBlankChar(chars[i]) && !allowed.has(chars[i])) {
      return false
    }
  }
  return true
}

function classifyKind(chars: string[], indent: number, end: number): BoxTableLineKind | null {
  const first = chars[indent]
  const last = chars[end]
  if (first === VERTICAL) {
    return last === VERTICAL ? 'content' : null
  }
  if (TOP_LEFT_CORNERS.has(first)) {
    // Claude Code's prompt/tool boxes are ╭──╮ with no column joints; they are not tables.
    const isTop =
      TOP_RIGHT_CORNERS.has(last) &&
      everyCharIn(chars, indent, end, TOP_BORDER_CHARS) &&
      chars.includes(TOP_JOINT)
    return isTop ? 'top' : null
  }
  if (BOTTOM_LEFT_CORNERS.has(first)) {
    const isBottom =
      BOTTOM_RIGHT_CORNERS.has(last) && everyCharIn(chars, indent, end, BOTTOM_BORDER_CHARS)
    return isBottom ? 'bottom' : null
  }
  if (first === '├') {
    return everyCharIn(chars, indent, end, SEPARATOR_CHARS) ? 'separator' : null
  }
  return null
}

function readTableLine(buffer: BoxTableBufferSource, row: number): TableLine | null {
  const line = readLogicalLine(buffer, row)
  if (!line) {
    return null
  }
  const { chars } = line
  const indent = findTableRowStart(chars, BOX_ROW_START_SCAN)
  if (indent < 0) {
    return null
  }
  let end = chars.length - 1
  while (end >= indent && isBlankChar(chars[end])) {
    end -= 1
  }
  if (end < indent) {
    return null
  }
  const kind = classifyKind(chars, indent, end)
  return kind ? { ...line, kind, indent, end } : null
}

/** Walks from the hovered line to both borders; anything that is not a same-indent table line is a boundary. */
function collectTableLines(
  buffer: BoxTableBufferSource,
  row: number,
  maxPhysicalRows: number
): TableLine[] | null {
  const seed = readTableLine(buffer, row)
  if (!seed) {
    return null
  }
  let scanned = physicalRowCount(seed)
  // Why: rows carrying a marker reach the same border column through a different
  // number of glyphs, so alignment is a column question, not a character count.
  const borderColumn = seed.columns[seed.indent]
  const above: TableLine[] = []
  let top = seed
  while (top.kind !== 'top') {
    const line = readTableLine(buffer, top.startRow - 1)
    if (!line || line.columns[line.indent] !== borderColumn || line.kind === 'bottom') {
      return null
    }
    scanned += physicalRowCount(line)
    if (scanned > maxPhysicalRows) {
      return null
    }
    above.push(line)
    top = line
  }
  const below: TableLine[] = []
  let bottom = seed
  while (bottom.kind !== 'bottom') {
    const line = readTableLine(buffer, bottom.endRow + 1)
    if (!line || line.columns[line.indent] !== borderColumn || line.kind === 'top') {
      return null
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

function topBorderBoundaries(top: TableLine): number[] {
  const boundaries: number[] = []
  for (let i = top.indent; i <= top.end; i += 1) {
    const char = top.chars[i]
    if (TOP_LEFT_CORNERS.has(char) || char === TOP_JOINT || TOP_RIGHT_CORNERS.has(char)) {
      boundaries.push(top.columns[i])
    }
  }
  return boundaries
}

function indexAtColumn(line: LogicalLine, column: number): number {
  let low = 0
  let high = line.columns.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const value = line.columns[mid]
    if (value === column) {
      return mid
    }
    if (value < column) {
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return -1
}

/** Slices cells at the top border's joints; null when a wide-glyph width mismatch moved a `│` off its column. */
function sliceCellsAtBoundaries(line: TableLine, boundaries: number[]): string[] | null {
  const indices: number[] = []
  for (const column of boundaries) {
    const index = indexAtColumn(line, column)
    if (index < 0 || line.chars[index] !== VERTICAL) {
      return null
    }
    indices.push(index)
  }
  const cells: string[] = []
  for (let k = 0; k + 1 < indices.length; k += 1) {
    cells.push(
      line.chars
        .slice(indices[k] + 1, indices[k + 1])
        .join('')
        .trim()
    )
  }
  return cells
}

function splitCellsOnVerticals(line: TableLine): string[] {
  const pieces = line.chars
    .slice(line.indent, line.end + 1)
    .join('')
    .split(VERTICAL)
  // The row's own border verticals produce the outer pieces; they are never cells.
  return pieces.slice(1, -1).map((piece) => piece.trim())
}

function buildRows(body: TableLine[], boundaries: number[]): string[][] {
  const groups: string[][][] = []
  let current: string[][] = []
  for (const line of body) {
    if (line.kind === 'separator') {
      if (current.length > 0) {
        groups.push(current)
      }
      current = []
      continue
    }
    if (line.kind === 'content') {
      current.push(sliceCellsAtBoundaries(line, boundaries) ?? splitCellsOnVerticals(line))
    }
  }
  if (current.length > 0) {
    groups.push(current)
  }
  // A separator after every row is unambiguous: one group is one row. Otherwise a blank first cell
  // marks a wrapped continuation of the row above.
  if (groups.length >= 3) {
    return groups.map(mergeCellLines)
  }
  const rows: string[][] = []
  for (const group of groups) {
    const groupStart = rows.length
    for (const cells of group) {
      if (rows.length > groupStart && !cells[0]) {
        rows[rows.length - 1] = mergeCellLines([rows.at(-1) ?? [], cells])
      } else {
        rows.push(cells)
      }
    }
  }
  return rows
}

export function extractTerminalBoxTable(
  buffer: BoxTableBufferSource,
  row: number,
  limits?: { maxPhysicalRows?: number }
): BoxTableExtraction | null {
  const maxPhysicalRows = limits?.maxPhysicalRows ?? DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS
  const lines = collectTableLines(buffer, row, maxPhysicalRows)
  if (!lines) {
    return null
  }
  const top = lines[0]
  const bottom = lines.at(-1) ?? top
  const rows = buildRows(lines.slice(1, -1), topBorderBoundaries(top))
  if (rows.length < 2) {
    return null
  }
  const columnCount = Math.max(...rows.map((cells) => cells.length))
  if (columnCount < 2) {
    return null
  }
  const [header, ...dataRows] = rows.map((cells) => padRow(cells, columnCount))
  const range: BoxTableRange = {
    startRow: top.startRow,
    endRow: bottom.endRow,
    startColumn: top.columns[top.indent],
    endColumn: top.columns[top.end]
  }
  const table: BoxTable = { header, rows: dataRows }
  return { range, table, fingerprint: terminalTableFingerprint(range, table) }
}
