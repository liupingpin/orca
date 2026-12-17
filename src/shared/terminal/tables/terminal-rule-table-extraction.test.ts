import { Terminal } from '@xterm/headless'
import { describe, expect, it } from 'vitest'
import type { BoxTableBufferSource, BoxTableLine } from './terminal-box-table-extraction'
import {
  extractTerminalRuleTable,
  isTerminalRuleTableHoverCandidate
} from './terminal-rule-table-extraction'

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

/** Lays pieces out at exact cell columns, the way a Markdown renderer aligns a column. */
function atColumns(pieces: [column: number, text: string][]): string {
  let line = ''
  let width = 0
  for (const [column, text] of pieces) {
    line += ' '.repeat(column - width) + text
    width = column + displayWidth(text)
  }
  return line
}

function firstColumn(text: string): number {
  return displayWidth(text.slice(0, text.length - text.trimStart().length))
}

function writeSync(terminal: Terminal, data: string): void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const core = (terminal as unknown as { _core: { writeSync(data: string): void } })._core
  core.writeSync(data)
}

// The real 120-column Codex capture: cell columns [2..9], [12..21], [24..36], with
// no border, no verticals and no joints — a heavy header rule and light separators.
const CODEX_SEGMENTS: [start: number, end: number][] = [
  [2, 9],
  [12, 21],
  [24, 36]
]

function codexRule(char: '─' | '━'): string {
  const pieces: [number, string][] = CODEX_SEGMENTS.map(([from, to]) => [
    from,
    char.repeat(to - from + 1)
  ])
  return atColumns(pieces)
}

/** Codex indents cell text one cell right of the segment start; the header adds a `•` marker. */
function codexRow(cells: string[], marker = false): string {
  const pieces: [number, string][] = cells.map((cell, index) => [
    CODEX_SEGMENTS[index][0] + 1,
    cell
  ])
  if (marker) {
    pieces.unshift([0, '•'])
  }
  return atColumns(pieces)
}

const HEAVY_RULE = codexRule('━')
const LIGHT_RULE = codexRule('─')
const CODEX_HEADER = ['工具', '做什么', '输入→输出']
const CODEX_ROWS = [
  ['计算器', '计算数值', '算式→结果'],
  ['翻译器', '翻译文本', '原文→译文'],
  ['压缩器', '压缩文件', '文件→压缩包']
]
const ECHOED_PROMPT = atColumns([
  [2, 'markdown 表格，3 列 3 行，列出三个工具：工具名、做什么、输入→输出，中文']
])
const COMPOSER_PROMPT = '› Ask Codex to do anything'
const COMPOSER_FRAME = '─'.repeat(120)
const CODEX_CAPTURE = [
  ECHOED_PROMPT,
  codexRow(CODEX_HEADER, true),
  HEAVY_RULE,
  codexRow(CODEX_ROWS[0]),
  LIGHT_RULE,
  codexRow(CODEX_ROWS[1]),
  LIGHT_RULE,
  codexRow(CODEX_ROWS[2]),
  COMPOSER_PROMPT
]
const CODEX_TABLE_ROWS = [1, 2, 3, 4, 5, 6, 7]
const CODEX_RANGE = { startRow: 1, endRow: 7, startColumn: 2, endColumn: 36 }

// Two-column geometry sharing the Codex segment starts, for the narrower cases.
const PAIR_RULE = atColumns([
  [2, '─'.repeat(8)],
  [12, '─'.repeat(10)]
])

/** id/name table on segments [0..5] and [8..13]; 14 cells wide, so it wraps at cols 8. */
const NARROW_TABLE = [
  atColumns([
    [0, 'id'],
    [8, 'name']
  ]),
  atColumns([
    [0, '─'.repeat(6)],
    [8, '─'.repeat(6)]
  ]),
  atColumns([
    [0, '1'],
    [8, 'ann']
  ])
]

describe('the Codex capture', () => {
  it('matches the annotated first columns and widths of the real pane', () => {
    expect(firstColumn(CODEX_CAPTURE[1])).toBe(0)
    expect(firstColumn(HEAVY_RULE)).toBe(2)
    expect(firstColumn(LIGHT_RULE)).toBe(2)
    expect(firstColumn(CODEX_CAPTURE[3])).toBe(3)
    expect(displayWidth(HEAVY_RULE)).toBe(37)
    expect(displayWidth(LIGHT_RULE)).toBe(displayWidth(HEAVY_RULE))
    expect(displayWidth(ECHOED_PROMPT)).toBeGreaterThan(displayWidth(HEAVY_RULE))
  })
})

describe('extractTerminalRuleTable', () => {
  it('parses the Codex capture identically from every row of the table', () => {
    const buffer = makeBuffer(CODEX_CAPTURE, 120)

    const fromHeader = extractTerminalRuleTable(buffer, 1)

    expect(fromHeader?.table.header).toEqual(CODEX_HEADER)
    expect(fromHeader?.table.rows).toEqual(CODEX_ROWS)
    expect(fromHeader?.range).toEqual(CODEX_RANGE)
    for (const row of CODEX_TABLE_ROWS) {
      const extraction = extractTerminalRuleTable(buffer, row)
      expect(extraction).toEqual(fromHeader)
      expect(extraction?.fingerprint).toBe(fromHeader?.fingerprint)
    }
  })

  it('builds the fingerprint in the box parser format so both are interchangeable', () => {
    const extraction = extractTerminalRuleTable(makeBuffer(CODEX_CAPTURE, 120), 4)

    const rows = [CODEX_HEADER, ...CODEX_ROWS].map((cells) => cells.join('\u0001')).join('\n')
    expect(extraction?.fingerprint).toBe(`2:36\n${rows}`)
  })

  it('keeps the echoed prompt and the composer chrome out of the range', () => {
    const buffer = makeBuffer([...CODEX_CAPTURE.slice(0, 8), COMPOSER_FRAME, COMPOSER_PROMPT], 120)

    // Chrome within the ±2 seed reach still resolves to the table; row 9 is out of reach.
    for (const row of [0, 8]) {
      const extraction = extractTerminalRuleTable(buffer, row)
      expect(extraction?.range).toEqual(CODEX_RANGE)
      expect(extraction?.table.rows).toEqual(CODEX_ROWS)
    }
    expect(extractTerminalRuleTable(buffer, 9)).toBeNull()
  })

  it('drops a line that overruns the last segment even when its gaps are clear', () => {
    const overrun = atColumns([
      [3, 'aa'],
      [13, 'bb'],
      [25, 'c'.repeat(14)]
    ])
    const buffer = makeBuffer(
      [codexRow(CODEX_HEADER, true), HEAVY_RULE, codexRow(CODEX_ROWS[0]), overrun],
      120
    )

    const extraction = extractTerminalRuleTable(buffer, 1)

    expect(extraction?.range).toEqual({ startRow: 0, endRow: 2, startColumn: 2, endColumn: 36 })
    expect(extraction?.table).toEqual({ header: CODEX_HEADER, rows: [CODEX_ROWS[0]] })
  })

  it('rejects the composer frame: one unbroken rule at column 0', () => {
    const buffer = makeBuffer([COMPOSER_FRAME], 120)

    expect(extractTerminalRuleTable(buffer, 0)).toBeNull()
    expect(isTerminalRuleTableHoverCandidate(buffer, 0)).toBe(false)
  })

  it('rejects runs separated by a single space, which is prose spacing', () => {
    const buffer = makeBuffer(['── ──', 'a  b'], 20)

    expect(extractTerminalRuleTable(buffer, 0)).toBeNull()
    expect(isTerminalRuleTableHoverCandidate(buffer, 0)).toBe(false)
  })

  it('returns null when the seed rule has no text above it', () => {
    const buffer = makeBuffer([HEAVY_RULE, codexRow(CODEX_ROWS[0])], 120)

    expect(extractTerminalRuleTable(buffer, 0)).toBeNull()
  })

  it('returns null when a rule has no text at all around it', () => {
    expect(extractTerminalRuleTable(makeBuffer([HEAVY_RULE], 120), 0)).toBeNull()
    expect(extractTerminalRuleTable(makeBuffer(['', HEAVY_RULE, ''], 120), 1)).toBeNull()
  })

  it('merges a wrapped multi-line group column-wise, CJK without a space and Latin with one', () => {
    const buffer = makeBuffer(
      [
        atColumns([
          [3, 'Key'],
          [13, 'Value']
        ]),
        PAIR_RULE,
        atColumns([
          [3, 'long'],
          [13, 'first']
        ]),
        atColumns([
          [3, 'key'],
          [13, 'second']
        ]),
        PAIR_RULE,
        atColumns([
          [3, '值一'],
          [13, '设备回传']
        ]),
        atColumns([
          [3, '值二'],
          [13, '日志']
        ])
      ],
      120
    )

    const extraction = extractTerminalRuleTable(buffer, 1)

    expect(extraction?.table).toEqual({
      header: ['Key', 'Value'],
      rows: [
        ['long key', 'first second'],
        ['值一值二', '设备回传日志']
      ]
    })
    expect(extraction?.range).toEqual({ startRow: 0, endRow: 6, startColumn: 2, endColumn: 21 })
  })

  it.each([0, 1])('parses cells starting %i cells right of the segment start', (offset) => {
    const buffer = makeBuffer(
      [
        atColumns([
          [2 + offset, 'id'],
          [12 + offset, 'name']
        ]),
        PAIR_RULE,
        atColumns([
          [2 + offset, '1'],
          [12 + offset, 'ann']
        ])
      ],
      120
    )

    expect(extractTerminalRuleTable(buffer, 1)?.table).toEqual({
      header: ['id', 'name'],
      rows: [['1', 'ann']]
    })
  })

  it('keeps interior spaces inside a cell', () => {
    const buffer = makeBuffer(
      [
        atColumns([
          [3, 'a b'],
          [13, 'c  d']
        ]),
        PAIR_RULE,
        atColumns([
          [3, 'e f'],
          [13, 'g  h']
        ])
      ],
      120
    )

    expect(extractTerminalRuleTable(buffer, 1)?.table).toEqual({
      header: ['a b', 'c  d'],
      rows: [['e f', 'g  h']]
    })
  })

  it('treats a rule with different segments as the next table, not a separator', () => {
    const otherRule = atColumns([
      [2, '─'.repeat(4)],
      [8, '─'.repeat(6)]
    ])
    const buffer = makeBuffer(
      [
        atColumns([
          [3, 'Key'],
          [13, 'Value']
        ]),
        PAIR_RULE,
        atColumns([
          [3, 'k1'],
          [13, 'v1']
        ]),
        otherRule,
        atColumns([
          [3, 'k2'],
          [9, 'v2']
        ])
      ],
      120
    )

    expect(extractTerminalRuleTable(buffer, 1)?.range).toEqual({
      startRow: 0,
      endRow: 2,
      startColumn: 2,
      endColumn: 21
    })
  })

  it('bounds the walk by maxPhysicalRows', () => {
    const buffer = makeBuffer(CODEX_CAPTURE, 120)

    expect(extractTerminalRuleTable(buffer, 4, { maxPhysicalRows: 6 })).toBeNull()
    expect(extractTerminalRuleTable(buffer, 4, { maxPhysicalRows: 7 })?.table.rows).toEqual(
      CODEX_ROWS
    )
    expect(extractTerminalRuleTable(buffer, 4)?.table.rows).toEqual(CODEX_ROWS)
  })

  it('returns null for plain text and for rows that hold no line at all', () => {
    expect(extractTerminalRuleTable(makeBuffer(['hello world']), 0)).toBeNull()
    expect(extractTerminalRuleTable(makeBuffer(['hello']), 9)).toBeNull()
    expect(extractTerminalRuleTable({ getLine: () => undefined }, 0)).toBeNull()
  })

  it('returns null when the hovered row is more than two rows from any rule', () => {
    const buffer = makeBuffer([...CODEX_CAPTURE, 'plain one', 'plain two'], 120)

    expect(isTerminalRuleTableHoverCandidate(buffer, 8)).toBe(true)
    expect(extractTerminalRuleTable(buffer, 8)).not.toBeNull()
    expect(isTerminalRuleTableHoverCandidate(buffer, 9)).toBe(false)
    expect(extractTerminalRuleTable(buffer, 9)).toBeNull()
    expect(extractTerminalRuleTable(buffer, 10)).toBeNull()
  })

  it('parses a soft-wrapped table identically and reports the logical end column', () => {
    const wide = extractTerminalRuleTable(makeBuffer(NARROW_TABLE, 40), 1)
    const wrapped = extractTerminalRuleTable(makeBuffer(NARROW_TABLE, 8), 2)

    expect(wide?.table).toEqual({ header: ['id', 'name'], rows: [['1', 'ann']] })
    expect(wide?.range).toEqual({ startRow: 0, endRow: 2, startColumn: 0, endColumn: 13 })
    expect(wrapped?.table).toEqual(wide?.table)
    expect(wrapped?.fingerprint).toBe(wide?.fingerprint)
    expect(wrapped?.range).toEqual({ startRow: 0, endRow: 5, startColumn: 0, endColumn: 13 })
    expect(wrapped?.range.endColumn).toBeGreaterThan(8)
  })

  it('extracts the same table from a real headless terminal that soft-wraps it', () => {
    const terminal = new Terminal({ cols: 8, rows: 20, allowProposedApi: true })
    writeSync(terminal, NARROW_TABLE.join('\r\n'))
    const buffer = terminal.buffer.active

    expect(buffer.getLine(1)?.isWrapped).toBe(true)
    const extraction = extractTerminalRuleTable(buffer, 2)

    expect(extraction?.table).toEqual({ header: ['id', 'name'], rows: [['1', 'ann']] })
    expect(extraction?.range).toEqual({ startRow: 0, endRow: 5, startColumn: 0, endColumn: 13 })
    terminal.dispose()
  })

  it('extracts the Codex capture from a real headless terminal', () => {
    const terminal = new Terminal({ cols: 120, rows: 30, allowProposedApi: true })
    writeSync(terminal, CODEX_CAPTURE.join('\r\n'))

    const extraction = extractTerminalRuleTable(terminal.buffer.active, 3)

    expect(extraction?.table.header).toEqual(CODEX_HEADER)
    expect(extraction?.table.rows).toEqual(CODEX_ROWS)
    expect(extraction?.range).toEqual(CODEX_RANGE)
    terminal.dispose()
  })
})

const GATE_LINES = [
  'plain text',
  'more text',
  'even more',
  PAIR_RULE,
  'below one',
  'below two',
  'below three'
]

describe('isTerminalRuleTableHoverCandidate', () => {
  const buffer = makeBuffer(GATE_LINES, 120)

  it.each([
    [0, false],
    [1, true],
    [2, true],
    [3, true],
    [4, true],
    [5, true],
    [6, false],
    [7, false]
  ])('reports row %i as %s', (row, expected) => {
    expect(isTerminalRuleTableHoverCandidate(buffer, row)).toBe(expected)
  })

  it('never reads a negative row', () => {
    expect(isTerminalRuleTableHoverCandidate(makeBuffer([PAIR_RULE], 120), 0)).toBe(true)
    expect(isTerminalRuleTableHoverCandidate(makeBuffer([PAIR_RULE], 120), -3)).toBe(false)
  })

  it.each([
    ['', false],
    ['   ', false],
    ['plain text', false],
    ['────────', false],
    ['── ──', false],
    ['──  ──', true],
    ['━━  ━━', true],
    ['──  ── x', false],
    ['══  ══', false]
  ])('classifies a lone %j row as %s', (text, expected) => {
    expect(isTerminalRuleTableHoverCandidate(makeBuffer([text], 120), 0)).toBe(expected)
  })

  it('accepts a soft-wrapped rule whose second run lands on the next physical row', () => {
    const buffer = makeBuffer([NARROW_TABLE[1]], 8)

    expect(isTerminalRuleTableHoverCandidate(buffer, 0)).toBe(true)
    expect(isTerminalRuleTableHoverCandidate(buffer, 1)).toBe(true)
  })
})
