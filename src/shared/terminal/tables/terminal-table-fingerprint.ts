import type { BoxTable, BoxTableRange } from './terminal-box-table-extraction'

/**
 * Content + columns only: rows are left out so a scrollback trim keeps it stable.
 * Shared by every extractor so extractions of the same table are comparable no
 * matter which parser produced them.
 */
export function terminalTableFingerprint(range: BoxTableRange, table: BoxTable): string {
  const rows = [table.header, ...table.rows].map((cells) => cells.join('\u0001')).join('\n')
  return `${range.startColumn}:${range.endColumn}\n${rows}`
}
