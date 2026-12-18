import {
  extractTerminalBoxTable,
  isTerminalBoxTableRowStart,
  type BoxTableBufferSource,
  type BoxTableExtraction
} from './terminal-box-table-extraction'
import {
  extractTerminalPipeTable,
  isTerminalPipeTableRowStart
} from './terminal-pipe-table-extraction'
import {
  extractTerminalRuleTable,
  isTerminalRuleTableHoverCandidate
} from './terminal-rule-table-extraction'

/**
 * One entry point over the table shapes agents actually print: box drawing
 * (Claude Code), segmented rules (Codex), and raw Markdown pipes (anything
 * nested, or a file read straight to the terminal).
 */

export type {
  BoxTable,
  BoxTableBufferSource,
  BoxTableExtraction,
  BoxTableRange
} from './terminal-box-table-extraction'

/** Cheap gate for the hover path: is this row worth running the extractors over? */
export function isTerminalTableHoverCandidate(
  buffer: BoxTableBufferSource,
  row: number,
  lineText: string
): boolean {
  return (
    isTerminalBoxTableRowStart(lineText) ||
    isTerminalPipeTableRowStart(lineText) ||
    isTerminalRuleTableHoverCandidate(buffer, row)
  )
}

export function extractTerminalTable(
  buffer: BoxTableBufferSource,
  row: number,
  limits?: { maxPhysicalRows?: number }
): BoxTableExtraction | null {
  const extraction =
    extractTerminalBoxTable(buffer, row, limits) ??
    extractTerminalPipeTable(buffer, row, limits) ??
    extractTerminalRuleTable(buffer, row, limits)
  // Why: the rule extractor reaches a couple of rows past its table so a hover
  // on a text row finds the rules; the copy button must not follow it off-table.
  if (!extraction || row < extraction.range.startRow || row > extraction.range.endRow) {
    return null
  }
  return extraction
}
