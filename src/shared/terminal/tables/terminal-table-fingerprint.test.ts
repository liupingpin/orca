import { describe, expect, it } from 'vitest'
import { terminalTableFingerprint } from './terminal-table-fingerprint'

const RANGE = { startRow: 3, endRow: 9, startColumn: 4, endColumn: 42 }

describe('terminalTableFingerprint', () => {
  it('joins cells with U+0001 and rows with a newline, under a column header', () => {
    expect(terminalTableFingerprint(RANGE, { header: ['a', 'b'], rows: [['1', '2']] })).toBe(
      '4:42\na\u0001b\n1\u00012'
    )
  })

  it('ignores the buffer rows so a scrollback trim leaves it unchanged', () => {
    const table = { header: ['a'], rows: [['1']] }
    expect(terminalTableFingerprint({ ...RANGE, startRow: 0, endRow: 1 }, table)).toBe(
      terminalTableFingerprint(RANGE, table)
    )
  })

  it('changes when the columns move', () => {
    const table = { header: ['a'], rows: [['1']] }
    expect(terminalTableFingerprint({ ...RANGE, startColumn: 5 }, table)).not.toBe(
      terminalTableFingerprint(RANGE, table)
    )
  })

  it('handles a header-only table', () => {
    expect(terminalTableFingerprint(RANGE, { header: ['a', 'b'], rows: [] })).toBe('4:42\na\u0001b')
  })
})
