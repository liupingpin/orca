import { describe, expect, it } from 'vitest'
import {
  findTableRowStart,
  hasTableRowStart,
  isBlankChar,
  physicalRowCount,
  readLogicalLine,
  type BoxTableBufferSource,
  type BoxTableLine,
  type RowStartScan
} from './terminal-table-logical-line'

type CellSpec = { chars: string; width: number }

function makeLine(cells: CellSpec[], isWrapped = false): BoxTableLine {
  return {
    isWrapped,
    length: cells.length,
    getCell: (column: number) => {
      const cell = cells[column]
      return cell ? { getChars: () => cell.chars, getWidth: () => cell.width } : undefined
    }
  }
}

function makeBuffer(lines: BoxTableLine[]): BoxTableBufferSource {
  return { getLine: (row: number) => lines[row] }
}

/** One narrow cell per character. */
function narrow(text: string): CellSpec[] {
  return Array.from(text).map((chars) => ({ chars, width: 1 }))
}

/** A wide glyph plus the zero-width cell xterm parks behind it. */
function wide(char: string): CellSpec[] {
  return [
    { chars: char, width: 2 },
    { chars: '', width: 0 }
  ]
}

const BOX_SCAN: RowStartScan = {
  rowStartChars: new Set(['│', '┌']),
  borderChars: new Set(['│', '┌', '─', '┬'])
}

describe('readLogicalLine', () => {
  it('reads a single unwrapped row', () => {
    const line = readLogicalLine(makeBuffer([makeLine(narrow('ab'))]), 0)
    expect(line).toEqual({ startRow: 0, endRow: 0, chars: ['a', 'b'], columns: [0, 1] })
  })

  it('returns null outside the buffer', () => {
    const buffer = makeBuffer([makeLine(narrow('a'))])
    expect(readLogicalLine(buffer, -1)).toBeNull()
    expect(readLogicalLine(buffer, 1)).toBeNull()
  })

  it('joins wrapped rows in both directions and offsets columns by the row length', () => {
    const buffer = makeBuffer([
      makeLine(narrow('ab')),
      makeLine(narrow('cd'), true),
      makeLine(narrow('ef'), true)
    ])
    for (const row of [0, 1, 2]) {
      expect(readLogicalLine(buffer, row)).toEqual({
        startRow: 0,
        endRow: 2,
        chars: ['a', 'b', 'c', 'd', 'e', 'f'],
        columns: [0, 1, 2, 3, 4, 5]
      })
    }
  })

  it('stops at a row that is not wrapped into its neighbour', () => {
    const buffer = makeBuffer([makeLine(narrow('ab')), makeLine(narrow('cd'))])
    expect(readLogicalLine(buffer, 1)).toEqual({
      startRow: 1,
      endRow: 1,
      chars: ['c', 'd'],
      columns: [0, 1]
    })
  })

  it('skips the zero-width cell trailing a wide glyph', () => {
    const buffer = makeBuffer([makeLine([...narrow('a'), ...wide('中')])])
    expect(readLogicalLine(buffer, 0)).toEqual({
      startRow: 0,
      endRow: 0,
      chars: ['a', '中'],
      columns: [0, 1]
    })
  })

  it('drops the wrap padding xterm parks where a wide glyph would straddle the wrap', () => {
    const buffer = makeBuffer([
      makeLine([...narrow('abc'), { chars: '', width: 1 }]),
      makeLine([...wide('中'), ...narrow('de')], true)
    ])
    expect(readLogicalLine(buffer, 0)).toEqual({
      startRow: 0,
      endRow: 1,
      chars: ['a', 'b', 'c', '中', 'd', 'e'],
      columns: [0, 1, 2, 4, 6, 7]
    })
  })

  it('keeps a trailing blank cell when the next row does not open with a wide glyph', () => {
    const buffer = makeBuffer([
      makeLine([...narrow('abc'), { chars: '', width: 1 }]),
      makeLine(narrow('de'), true)
    ])
    expect(readLogicalLine(buffer, 0)?.chars).toEqual(['a', 'b', 'c', ' ', 'd', 'e'])
  })

  it('gives up on a soft-wrapped blob longer than the physical-row bound', () => {
    const rows = Array.from({ length: 260 }, (_, index) => makeLine(narrow('ab'), index > 0))
    const buffer = makeBuffer(rows)
    expect(readLogicalLine(buffer, 259)).toBeNull()
    expect(readLogicalLine(buffer, 0)).toBeNull()
  })
})

describe('physicalRowCount', () => {
  it('counts the rows a logical line spans inclusively', () => {
    expect(physicalRowCount({ startRow: 4, endRow: 4, chars: [], columns: [] })).toBe(1)
    expect(physicalRowCount({ startRow: 4, endRow: 7, chars: [], columns: [] })).toBe(4)
  })
})

describe('isBlankChar', () => {
  it('treats the gutter non-breaking space as blank', () => {
    expect(isBlankChar(' ')).toBe(true)
    expect(isBlankChar('\u00a0')).toBe(true)
    expect(isBlankChar('a')).toBe(false)
  })
})

describe('findTableRowStart', () => {
  it('returns the index of the opening glyph past indentation', () => {
    expect(findTableRowStart(Array.from('  │ a'), BOX_SCAN)).toBe(2)
  })

  it('skips a short leading marker', () => {
    expect(findTableRowStart(Array.from('● │ a'), BOX_SCAN)).toBe(2)
    expect(findTableRowStart(Array.from('\u00a0⎿ ●│'), BOX_SCAN)).toBe(4)
  })

  it('rejects more markers than the bound allows', () => {
    expect(findTableRowStart(Array.from('●⎿> │'), BOX_SCAN)).toBe(-1)
  })

  it('rejects prose: a word character can never be a marker', () => {
    expect(findTableRowStart(Array.from('note │ a'), BOX_SCAN)).toBe(-1)
    expect(findTableRowStart(Array.from('7 │ a'), BOX_SCAN)).toBe(-1)
  })

  it('rejects a border glyph standing in for a marker', () => {
    expect(findTableRowStart(Array.from('─ │'), BOX_SCAN)).toBe(-1)
  })

  it('returns -1 when no opening glyph is present', () => {
    expect(findTableRowStart(Array.from('   '), BOX_SCAN)).toBe(-1)
  })

  it('scans a string by code point, so a wide marker counts once', () => {
    expect(findTableRowStart('● ┌', BOX_SCAN)).toBe(2)
  })

  it('excludes only the glyphs the caller names as borders', () => {
    const pipes = new Set(['|'])
    const scan: RowStartScan = { rowStartChars: pipes, borderChars: pipes }
    // `─` is not a pipe-table glyph, so it is free to act as a marker here.
    expect(findTableRowStart(Array.from('─ | a |'), scan)).toBe(2)
  })
})

describe('hasTableRowStart', () => {
  it('is the boolean form of the same scan', () => {
    expect(hasTableRowStart('  ● │ a', BOX_SCAN)).toBe(true)
    expect(hasTableRowStart('note │ a', BOX_SCAN)).toBe(false)
    expect(hasTableRowStart('', BOX_SCAN)).toBe(false)
  })
})
