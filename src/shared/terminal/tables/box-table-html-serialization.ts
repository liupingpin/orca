import { escapeHtml } from '../../text/html-text-escaping'
import { boxTableColumnCount, type BoxTable } from './terminal-box-table-extraction'

function htmlRow(cells: string[], columnCount: number, tag: 'th' | 'td'): string {
  const rendered = Array.from(
    { length: columnCount },
    (_, index) => `<${tag}>${escapeHtml(cells[index] ?? '')}</${tag}>`
  )
  return `<tr>${rendered.join('')}</tr>`
}

export function serializeBoxTableToHtml(table: BoxTable): string {
  const columnCount = boxTableColumnCount(table)
  const body = table.rows.map((row) => htmlRow(row, columnCount, 'td')).join('')
  return `<table><thead>${htmlRow(table.header, columnCount, 'th')}</thead><tbody>${body}</tbody></table>`
}
