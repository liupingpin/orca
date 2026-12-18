import { Terminal } from '@xterm/headless'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS,
  type BoxTableBufferSource,
  type BoxTableLine
} from './terminal-box-table-extraction'
import {
  extractTerminalPipeTable,
  isTerminalPipeTableRowStart
} from './terminal-pipe-table-extraction'

const WIDE_CHAR =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u

function charWidth(char: string): number {
  return WIDE_CHAR.test(char) ? 2 : 1
}

function displayWidth(text: string): number {
  return Array.from(text).reduce((width, char) => width + charWidth(char), 0)
}

type FakeCell = { chars: string; width: number }

function makeLine(
  text: string,
  options: { isWrapped?: boolean; cols?: number } = {}
): BoxTableLine {
  const { isWrapped = false, cols = 80 } = options
  const cells: FakeCell[] = []
  for (const char of Array.from(text)) {
    const width = charWidth(char)
    cells.push({ chars: char, width })
    if (width === 2) {
      cells.push({ chars: '', width: 0 })
    }
  }
  while (cells.length < cols) {
    cells.push({ chars: '', width: 1 })
  }
  return {
    isWrapped,
    length: cells.length,
    getCell: (column: number) => {
      const cell = cells[column]
      return cell ? { getChars: () => cell.chars, getWidth: () => cell.width } : undefined
    }
  }
}

/** Splits a logical line into `cols`-wide rows the way xterm soft-wraps: a wide glyph never straddles. */
function wrapToPhysicalRows(text: string, cols: number): string[] {
  const rows: string[] = []
  let current = ''
  let width = 0
  for (const char of Array.from(text)) {
    const charCols = charWidth(char)
    if (width + charCols > cols) {
      rows.push(current)
      current = ''
      width = 0
    }
    current += char
    width += charCols
  }
  rows.push(current)
  return rows
}

function makeBuffer(lines: string[], cols = 80): BoxTableBufferSource {
  const physical: BoxTableLine[] = []
  for (const text of lines) {
    wrapToPhysicalRows(text, cols).forEach((rowText, index) => {
      physical.push(makeLine(rowText, { isWrapped: index > 0, cols }))
    })
  }
  return { getLine: (row: number) => physical[row] }
}

function writeSync(terminal: Terminal, data: string): void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const core = (terminal as unknown as { _core: { writeSync(data: string): void } })._core
  core.writeSync(data)
}

// Real capture: Claude Code box-renders only top-level tables, so a table nested
// under a numbered list arrives as raw pipes at content column 2.
const NESTED_LIST_CAPTURE = [
  '● 1. First item in the numbered list',
  '  2. Second item in the numbered list',
  '  | Column One     | Column Two     | Column Three   |',
  '  |----------------|----------------|----------------|',
  '  | Row one cell A | Row one cell B | Row one cell C |',
  '  3. Third item in the numbered list'
]

describe('extractTerminalPipeTable', () => {
  it('parses the Claude Code nested-list table from any of its rows', () => {
    const buffer = makeBuffer(NESTED_LIST_CAPTURE, 120)
    const endColumn = NESTED_LIST_CAPTURE[2].length - 1

    const fromHeader = extractTerminalPipeTable(buffer, 2)

    expect(fromHeader?.table).toEqual({
      header: ['Column One', 'Column Two', 'Column Three'],
      rows: [['Row one cell A', 'Row one cell B', 'Row one cell C']]
    })
    expect(fromHeader?.range).toEqual({ startRow: 2, endRow: 4, startColumn: 2, endColumn })
    expect(extractTerminalPipeTable(buffer, 3)).toEqual(fromHeader)
    expect(extractTerminalPipeTable(buffer, 4)).toEqual(fromHeader)
    expect(fromHeader?.fingerprint).toBe(
      `2:${endColumn}\nColumn OneColumn TwoColumn Three\nRow one cell ARow one cell BRow one cell C`
    )
  })

  it('excludes the surrounding list items from the block', () => {
    const buffer = makeBuffer(NESTED_LIST_CAPTURE, 120)

    expect(extractTerminalPipeTable(buffer, 0)).toBeNull()
    expect(extractTerminalPipeTable(buffer, 1)).toBeNull()
    expect(extractTerminalPipeTable(buffer, 5)).toBeNull()
  })

  it('keeps an agent bullet on the first line out of the header cells', () => {
    const lines = ['● | Name | Age |', '  | ---- | --- |', '  | Ann  | 3   |']

    const extraction = extractTerminalPipeTable(makeBuffer(lines), 0)

    expect(extraction?.table).toEqual({ header: ['Name', 'Age'], rows: [['Ann', '3']] })
    expect(extraction?.range).toEqual({
      startRow: 0,
      endRow: 2,
      startColumn: 2,
      endColumn: lines[0].length - 1
    })
    expect(extractTerminalPipeTable(makeBuffer(lines), 2)).toEqual(extraction)
  })

  it('reports cell columns for a CJK table', () => {
    const lines = ['  | 名称 | 说明 |', '  | --- | --- |', '  | 工具 | 真机性能探针 |']

    const extraction = extractTerminalPipeTable(makeBuffer(lines), 2)

    expect(extraction?.table).toEqual({
      header: ['名称', '说明'],
      rows: [['工具', '真机性能探针']]
    })
    expect(extraction?.range).toEqual({
      startRow: 0,
      endRow: 2,
      startColumn: 2,
      endColumn: displayWidth(lines[0]) - 1
    })
  })

  it('accepts left, right and centre alignment delimiters', () => {
    const buffer = makeBuffer(['| a | b | c |', '|:---|---:|:---:|', '| 1 | 2 | 3 |'])

    expect(extractTerminalPipeTable(buffer, 1)?.table).toEqual({
      header: ['a', 'b', 'c'],
      rows: [['1', '2', '3']]
    })
  })

  it('keeps an escaped pipe inside its cell', () => {
    const buffer = makeBuffer(['| pattern | note |', '| --- | --- |', '| a \\| b | or |'])

    expect(extractTerminalPipeTable(buffer, 2)?.table).toEqual({
      header: ['pattern', 'note'],
      rows: [['a | b', 'or']]
    })
  })

  it('rejects a block without exactly one delimiter row directly under the header', () => {
    const noDelimiter = ['| a | b |', '| 1 | 2 |', '| 3 | 4 |']
    const lateDelimiter = ['| a | b |', '| 1 | 2 |', '| --- | --- |']
    const twoDelimiters = ['| a | b |', '| --- | --- |', '| --- | --- |']

    expect(extractTerminalPipeTable(makeBuffer(noDelimiter), 0)).toBeNull()
    expect(extractTerminalPipeTable(makeBuffer(lateDelimiter), 0)).toBeNull()
    expect(extractTerminalPipeTable(makeBuffer(lateDelimiter), 2)).toBeNull()
    expect(extractTerminalPipeTable(makeBuffer(twoDelimiters), 0)).toBeNull()
  })

  it('rejects prose, shell pipelines and code that carry a pipe', () => {
    const lines = [
      'Use the | character to separate columns',
      'ps aux | grep node',
      'const ok = a || b',
      '  || x',
      '| unterminated | row'
    ]
    const buffer = makeBuffer(lines)

    for (let row = 0; row < lines.length; row += 1) {
      expect(extractTerminalPipeTable(buffer, row)).toBeNull()
    }
  })

  it('stops at a row whose leading pipe sits in a different column', () => {
    const buffer = makeBuffer(['| a | b |', ' | --- | --- |', '| 1 | 2 |'])

    expect(extractTerminalPipeTable(buffer, 0)).toBeNull()
    expect(extractTerminalPipeTable(buffer, 1)).toBeNull()
    expect(extractTerminalPipeTable(buffer, 2)).toBeNull()
  })

  it('requires two columns and at least one data row', () => {
    expect(extractTerminalPipeTable(makeBuffer(['| a |', '| --- |', '| 1 |']), 1)).toBeNull()
    expect(extractTerminalPipeTable(makeBuffer(['| a | b |', '| --- | --- |']), 0)).toBeNull()
  })

  it('pads a short row to the table column count', () => {
    const buffer = makeBuffer(['| a | b | c |', '| --- | --- | --- |', '| 1 | 2 |'])

    expect(extractTerminalPipeTable(buffer, 0)?.table.rows).toEqual([['1', '2', '']])
  })

  it('parses a soft-wrapped row as one logical row', () => {
    const lines = ['| alpha | beta gamma delta epsilon |', '| --- | --- |', '| 1 | 2 |']
    const cols = 20

    const wide = extractTerminalPipeTable(makeBuffer(lines, 120), 0)
    const wrapped = extractTerminalPipeTable(makeBuffer(lines, cols), 1)

    expect(wrapped?.table).toEqual(wide?.table)
    expect(wrapped?.table.header).toEqual(['alpha', 'beta gamma delta epsilon'])
    expect(wrapped?.range).toEqual({
      startRow: 0,
      endRow: 3,
      startColumn: 0,
      endColumn: lines[0].length - 1
    })
    expect(wrapped?.range.endColumn).toBeGreaterThan(cols)
  })

  it('extracts the same table from a real headless terminal that soft-wraps it', () => {
    const terminal = new Terminal({ cols: 24, rows: 20, allowProposedApi: true })
    const lines = ['  | alpha | beta gamma delta |', '  | --- | --- |', '  | 1 | 2 |']
    writeSync(terminal, lines.join('\r\n'))
    const buffer = terminal.buffer.active

    expect(buffer.getLine(1)?.isWrapped).toBe(true)
    const fromWrapped = extractTerminalPipeTable(buffer, 1)

    expect(fromWrapped?.table).toEqual({
      header: ['alpha', 'beta gamma delta'],
      rows: [['1', '2']]
    })
    expect(fromWrapped?.range).toEqual({
      startRow: 0,
      endRow: 3,
      startColumn: 2,
      endColumn: lines[0].length - 1
    })
    expect(extractTerminalPipeTable(buffer, 3)).toEqual(fromWrapped)
    terminal.dispose()
  })

  it('gives two identical tables at different rows equal fingerprints but distinct ranges', () => {
    const table = ['| a | b |', '| --- | --- |', '| 1 | 2 |']
    const buffer = makeBuffer([...table, 'between the tables', ...table])

    const first = extractTerminalPipeTable(buffer, 0)
    const second = extractTerminalPipeTable(buffer, table.length + 1)

    expect(first?.table).toEqual(second?.table)
    expect(first?.fingerprint).toBe(second?.fingerprint)
    expect(first?.range.startRow).toBe(0)
    expect(second?.range.startRow).toBe(table.length + 1)
    expect(second?.range.endRow).toBe(table.length * 2)
  })

  it('bounds the scan by maxPhysicalRows and defaults to the box extractor limit', () => {
    const lines = [
      '| a | b |',
      '| --- | --- |',
      ...Array.from({ length: 5 }, (_, index) => `| ${index} | x |`)
    ]
    const buffer = makeBuffer(lines)

    expect(extractTerminalPipeTable(buffer, 0, { maxPhysicalRows: 6 })).toBeNull()
    expect(extractTerminalPipeTable(buffer, 0, { maxPhysicalRows: 7 })).not.toBeNull()
    expect(extractTerminalPipeTable(buffer, 0)?.table.rows).toHaveLength(5)
    expect(DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS).toBe(600)
  })

  it('returns null off the end of the buffer', () => {
    expect(extractTerminalPipeTable(makeBuffer(['| a | b |']), 5)).toBeNull()
    expect(extractTerminalPipeTable(makeBuffer(['']), 0)).toBeNull()
  })
})

describe('isTerminalPipeTableRowStart', () => {
  it.each([
    ['| a | b |', true],
    ['  | a | b |', true],
    ['|---|---|', true],
    ['● | a | b |', true],
    ['  ⎿ | a | b |', true],
    ['| a |', true],
    ['', false],
    ['   ', false],
    ['plain text', false],
    ['ps aux | grep node', false],
    ['a || b', false],
    ['Use | to separate columns', false],
    ['1. item | value', false],
    ['>>> | a | b |', false]
  ])('classifies %j as %s', (text, expected) => {
    expect(isTerminalPipeTableRowStart(text)).toBe(expected)
  })
})
