import {
  DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS,
  type BoxTable,
  type BoxTableBufferSource,
  type BoxTableExtraction,
  type BoxTableLine,
  type BoxTableRange
} from './terminal-box-table-extraction'
import { mergeCellLines } from './terminal-table-cell-merging'
import { terminalTableFingerprint } from './terminal-table-fingerprint'
import { physicalRowCount, readLogicalLine, type LogicalLine } from './terminal-table-logical-line'

/**
 * Codex CLI renders Markdown tables as bare column rules — no outer border, no
 * verticals, no corners, no joints — so the box-drawing parser cannot see them.
 * Columns are found from the rule runs instead, and cells are sliced at the
 * middle of each gap between runs.
 */

// Heavy rules the header, light rules the row separators; the run spans are identical.
const RULE_CHARS = new Set(['─', '━'])

// The pointer lands on a cell, so the nearest rule is a row or two away.
const HOVER_ROW_RADIUS = 2
// Runs one space apart are prose spacing; Markdown renderers pad columns by two.
const MIN_SEGMENT_GAP = 2
// Why: agents label the header row instead of indenting it — Codex writes `• 工具 …`.
const MAX_ROW_MARKER_CELLS = 2

type RuleSegment = { startColumn: number; endColumn: number }

/** Half-open cell-column range `[from, to)` owned by one table column. */
type ColumnSpan = { from: number; to: number }

/** Inclusive cell-column range strictly between two rule segments. */
type GapRegion = { from: number; to: number }

/** `cells` is null for a rule line and holds the sliced text of a body line otherwise. */
type BlockLine = { line: LogicalLine; cells: string[] | null }

/** Rule runs of the line, or null when it is not a rule line at all. */
function ruleSegments(line: LogicalLine): RuleSegment[] | null {
  const segments: RuleSegment[] = []
  for (let i = 0; i < line.chars.length; i += 1) {
    const char = line.chars[i]
    if (char === ' ') {
      continue
    }
    if (!RULE_CHARS.has(char)) {
      return null
    }
    const column = line.columns[i]
    const last = segments.at(-1)
    if (last && last.endColumn + 1 === column) {
      last.endColumn = column
      continue
    }
    if (last && column - last.endColumn - 1 < MIN_SEGMENT_GAP) {
      return null
    }
    segments.push({ startColumn: column, endColumn: column })
  }
  // One unbroken run is a frame (Claude Code's composer), not a set of columns.
  return segments.length >= 2 ? segments : null
}

function sameSegments(a: RuleSegment[], b: RuleSegment[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (segment, index) =>
        segment.startColumn === b[index].startColumn && segment.endColumn === b[index].endColumn
    )
  )
}

/** Boundary between column `index - 1` and `index`: the middle of the gap between their runs. */
function cutBefore(segments: RuleSegment[], index: number): number {
  return Math.floor((segments[index - 1].endColumn + segments[index].startColumn + 1) / 2)
}

function columnSpans(segments: RuleSegment[]): ColumnSpan[] {
  const last = segments.length - 1
  return segments.map((segment, index) => ({
    from: index === 0 ? segment.startColumn : cutBefore(segments, index),
    to: index === last ? segment.endColumn + 1 : cutBefore(segments, index + 1)
  }))
}

function gapRegions(segments: RuleSegment[]): GapRegion[] {
  return segments
    .slice(1)
    .map((segment, index) => ({ from: segments[index].endColumn + 1, to: segment.startColumn - 1 }))
}

function sliceColumn(line: LogicalLine, span: ColumnSpan): string {
  let text = ''
  for (let i = 0; i < line.chars.length; i += 1) {
    const column = line.columns[i]
    if (column >= span.from && column < span.to) {
      text += line.chars[i]
    }
  }
  return text.trim()
}

/**
 * Cells of a body line, or null when the line is not part of this table: text in a
 * gap or right of the last run means the line only happens to overlap the columns.
 */
function textLineCells(
  line: LogicalLine,
  segments: RuleSegment[],
  spans: ColumnSpan[],
  gaps: GapRegion[]
): string[] | null {
  const first = segments[0].startColumn
  const last = (segments.at(-1) ?? segments[0]).endColumn
  let hasContent = false
  for (let i = 0; i < line.chars.length; i += 1) {
    if (line.chars[i] === ' ') {
      continue
    }
    const column = line.columns[i]
    if (column > last || column < first - MAX_ROW_MARKER_CELLS) {
      return null
    }
    if (column < first) {
      continue
    }
    if (gaps.some((gap) => column >= gap.from && column <= gap.to)) {
      return null
    }
    hasContent = true
  }
  return hasContent ? spans.map((span) => sliceColumn(line, span)) : null
}

/** Physical-row scan with no wrapped-line join, cheap enough to run on pointer moves. */
function physicalRuleRuns(line: BoxTableLine): number {
  let runs = 0
  let previous = -2
  for (let x = 0; x < line.length; x += 1) {
    const cell = line.getCell(x)
    if (!cell || cell.getWidth() === 0) {
      continue
    }
    const char = cell.getChars() || ' '
    if (char === ' ') {
      continue
    }
    if (!RULE_CHARS.has(char)) {
      return -1
    }
    if (x !== previous + 1) {
      if (runs > 0 && x - previous - 1 < MIN_SEGMENT_GAP) {
        return -1
      }
      runs += 1
    }
    previous = x
  }
  return runs
}

/** Cheap gate for hover paths: a rule line sits within a couple of rows of `row`. */
export function isTerminalRuleTableHoverCandidate(
  buffer: BoxTableBufferSource,
  row: number
): boolean {
  for (let r = Math.max(0, row - HOVER_ROW_RADIUS); r <= row + HOVER_ROW_RADIUS; r += 1) {
    const line = buffer.getLine(r)
    if (!line) {
      continue
    }
    const runs = physicalRuleRuns(line)
    // A soft-wrapped rule can carry its later runs on the next physical row.
    const wraps = line.isWrapped || buffer.getLine(r + 1)?.isWrapped === true
    if (runs >= 2 || (runs === 1 && wraps)) {
      return true
    }
  }
  return false
}

function findSeedRule(
  buffer: BoxTableBufferSource,
  row: number
): { line: LogicalLine; segments: RuleSegment[] } | null {
  for (let distance = 0; distance <= HOVER_ROW_RADIUS; distance += 1) {
    for (const offset of distance === 0 ? [0] : [-distance, distance]) {
      const line = readLogicalLine(buffer, row + offset)
      const segments = line && ruleSegments(line)
      if (line && segments) {
        return { line, segments }
      }
    }
  }
  return null
}

/** Walks out from the seed rule; anything that is neither a body line nor a twin rule is a boundary. */
function collectBlock(
  buffer: BoxTableBufferSource,
  seed: { line: LogicalLine; segments: RuleSegment[] },
  maxPhysicalRows: number
): BlockLine[] | null {
  const { segments } = seed
  const spans = columnSpans(segments)
  const gaps = gapRegions(segments)
  const classify = (line: LogicalLine): BlockLine | null => {
    const rule = ruleSegments(line)
    if (rule) {
      // A rule with different runs is the next table, not this one.
      return sameSegments(rule, segments) ? { line, cells: null } : null
    }
    const cells = textLineCells(line, segments, spans, gaps)
    return cells ? { line, cells } : null
  }
  let scanned = physicalRowCount(seed.line)
  const walk = (from: LogicalLine, step: -1 | 1): BlockLine[] | null => {
    const collected: BlockLine[] = []
    let edge = from
    for (;;) {
      const line = readLogicalLine(buffer, step < 0 ? edge.startRow - 1 : edge.endRow + 1)
      const entry = line && classify(line)
      if (!line || !entry) {
        return collected
      }
      scanned += physicalRowCount(line)
      if (scanned > maxPhysicalRows) {
        return null
      }
      collected.push(entry)
      edge = line
    }
  }
  const above = walk(seed.line, -1)
  const below = above && walk(seed.line, 1)
  if (!above || !below) {
    return null
  }
  return [...above.toReversed(), { line: seed.line, cells: null }, ...below]
}

/** Contiguous body lines between rules are one row; the first group is the header. */
function buildRows(block: BlockLine[]): string[][] {
  const groups: string[][][] = []
  let current: string[][] = []
  for (const entry of block) {
    if (!entry.cells) {
      if (current.length > 0) {
        groups.push(current)
      }
      current = []
      continue
    }
    current.push(entry.cells)
  }
  if (current.length > 0) {
    groups.push(current)
  }
  return groups.map(mergeCellLines)
}

export function extractTerminalRuleTable(
  buffer: BoxTableBufferSource,
  row: number,
  limits?: { maxPhysicalRows?: number }
): BoxTableExtraction | null {
  const seed = findSeedRule(buffer, row)
  if (!seed) {
    return null
  }
  const block = collectBlock(
    buffer,
    seed,
    limits?.maxPhysicalRows ?? DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS
  )
  if (!block) {
    return null
  }
  const rows = buildRows(block)
  if (rows.length < 2 || rows[0].length < 2) {
    return null
  }
  const { segments } = seed
  const [header, ...dataRows] = rows
  const range: BoxTableRange = {
    startRow: block[0].line.startRow,
    endRow: (block.at(-1) ?? block[0]).line.endRow,
    startColumn: segments[0].startColumn,
    endColumn: (segments.at(-1) ?? segments[0]).endColumn
  }
  const table: BoxTable = { header, rows: dataRows }
  return { range, table, fingerprint: terminalTableFingerprint(range, table) }
}
