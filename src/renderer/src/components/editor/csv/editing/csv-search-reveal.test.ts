import { describe, expect, it } from 'vitest'
import { parseCsvTextDocument } from '../document/csv-text-document'
import { csvCellAtTextPosition } from './csv-search-reveal'
import { csvInspectionRows, csvViewRow } from './csv-inspection'

const cellAt = (source: string, line: number, column: number) =>
  csvCellAtTextPosition(parseCsvTextDocument(source, ','), line, column)

describe('csvCellAtTextPosition', () => {
  it('maps a match inside a body row to its record and field', () => {
    expect(cellAt('id,name,city\n1,alpha,paris\n2,beta,rome\n', 3, 8)).toEqual({
      row: 2,
      column: 2
    })
  })

  it('treats a match starting right after a delimiter as the following field', () => {
    expect(cellAt('id,name\n1,alpha\n', 2, 3)).toEqual({ row: 1, column: 1 })
  })

  it('maps a header match at line start to row 0, column 0', () => {
    expect(cellAt('id,name\n1,alpha\n', 1, 1)).toEqual({ row: 0, column: 0 })
  })

  it('finds a match on a later line of a quoted multiline field', () => {
    const source = 'id,note,tag\n1,"first\nsecond line",x\n2,plain,y\n'
    expect(cellAt(source, 3, 3)).toEqual({ row: 1, column: 1 })
    expect(cellAt(source, 4, 3)).toEqual({ row: 2, column: 1 })
  })

  it('counts CRLF line endings as one line break', () => {
    expect(cellAt('id,name\r\n1,alpha\r\n2,beta\r\n', 3, 3)).toEqual({ row: 2, column: 1 })
  })

  it('returns null past the end of the document', () => {
    expect(cellAt('id,name\n1,alpha\n', 9, 1)).toBeNull()
  })
})

describe('csvViewRow', () => {
  const rows = [['id'], ['b'], ['a'], ['c']]

  it('inverts csvSourceRow through sort order', () => {
    expect(csvViewRow(2, null)).toBe(2)
    const sorted = csvInspectionRows(rows, '', { column: 0, direction: 'ascending' })
    expect(csvViewRow(2, sorted)).toBe(1)
    expect(csvViewRow(3, sorted)).toBe(3)
  })

  it('keeps the header at row 0 and reports filtered-out rows as null', () => {
    const filtered = csvInspectionRows(rows, 'a', null)
    expect(csvViewRow(0, filtered)).toBe(0)
    expect(csvViewRow(1, filtered)).toBeNull()
  })
})
