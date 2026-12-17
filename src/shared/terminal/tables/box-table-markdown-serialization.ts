import { boxTableColumnCount, type BoxTable } from './terminal-box-table-extraction'

function markdownCell(value: string): string {
  return value.replace(/\r\n?|\n/g, ' ').replace(/\|/g, '\\|')
}

function markdownRow(cells: string[], columnCount: number): string {
  const rendered = Array.from({ length: columnCount }, (_, index) =>
    markdownCell(cells[index] ?? '')
  )
  return `| ${rendered.join(' | ')} |`
}

export function serializeBoxTableToMarkdown(table: BoxTable): string {
  const columnCount = boxTableColumnCount(table)
  const divider = `| ${Array.from({ length: columnCount }, () => '---').join(' | ')} |`
  return [
    markdownRow(table.header, columnCount),
    divider,
    ...table.rows.map((row) => markdownRow(row, columnCount))
  ].join('\n')
}
