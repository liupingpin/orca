import { Terminal } from '@xterm/headless'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS,
  extractTerminalBoxTable,
  isTerminalBoxTableRowStart,
  type BoxTableBufferSource,
  type BoxTableLine
} from './terminal-box-table-extraction'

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

type RenderOptions = { indent?: number; rounded?: boolean; fullGrid?: boolean }

/** Cells may contain '\n' to spell out how a cell wraps onto several physical lines. */
function renderBoxTable(header: string[], rows: string[][], options: RenderOptions = {}): string[] {
  const { indent = 0, rounded = false, fullGrid = true } = options
  const allRows = [header, ...rows]
  const columnCount = Math.max(...allRows.map((row) => row.length))
  const widths = Array.from({ length: columnCount }, (_, column) => {
    const pieces = allRows.flatMap((row) => (row[column] ?? '').split('\n'))
    return Math.max(...pieces.map(displayWidth)) + 2
  })
  const pad = ' '.repeat(indent)
  const border = (left: string, joint: string, right: string): string =>
    `${pad}${left}${widths.map((width) => '─'.repeat(width)).join(joint)}${right}`
  const rowLines = (cells: string[]): string[] => {
    const pieces = Array.from({ length: columnCount }, (_, column) =>
      (cells[column] ?? '').split('\n')
    )
    const height = Math.max(...pieces.map((piece) => piece.length))
    return Array.from({ length: height }, (_, k) => {
      const rendered = pieces.map((piece, column) => {
        const text = piece[k] ?? ''
        return ` ${text}${' '.repeat(widths[column] - 1 - displayWidth(text))}`
      })
      return `${pad}│${rendered.join('│')}│`
    })
  }
  const separator = border('├', '┼', '┤')
  const lines = [
    border(rounded ? '╭' : '┌', '┬', rounded ? '╮' : '┐'),
    ...rowLines(header),
    separator
  ]
  rows.forEach((row, index) => {
    if (index > 0 && fullGrid) {
      lines.push(separator)
    }
    lines.push(...rowLines(row))
  })
  lines.push(border(rounded ? '╰' : '└', '┴', rounded ? '╯' : '┘'))
  return lines
}

const CLAUDE_CODE_HEADER = ['工具', '做什么', '输入 → 输出']
const CLAUDE_CODE_ROWS = [
  [
    '01 真机性能探针',
    'PC 把 Lua 推到运行中的 Debug 包执行，设备回传日志；UIPerf 对指定界面跑固定操作采帧耗时',
    '用例脚本 → P50/P95/P99 帧耗时、长帧数、GC，before/after 对比报告'
  ],
  [
    '02 GPM 性能体检',
    '从线上 GPM 数据拉某个版本的界面帧率，按平台、帧档、设备档列出不达标界面',
    '两个 cURL → Markdown 清单 + 交互 HTML'
  ],
  [
    '05 UI 池兼容检查',
    '分析一个 View 走 LRU 缓冲池复用后会不会残留状态、漏清理',
    'View 类名 → 分级风险报告'
  ]
]

function writeSync(terminal: Terminal, data: string): void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double implements only the members the code under test reads
  const core = (terminal as unknown as { _core: { writeSync(data: string): void } })._core
  core.writeSync(data)
}

describe('extractTerminalBoxTable', () => {
  it('parses the Claude Code full-grid CJK table from any of its rows', () => {
    const lines = renderBoxTable(CLAUDE_CODE_HEADER, CLAUDE_CODE_ROWS, { indent: 2 })
    const buffer = makeBuffer(lines, 200)

    const fromContent = extractTerminalBoxTable(buffer, 3)

    expect(fromContent?.table.header).toEqual(CLAUDE_CODE_HEADER)
    expect(fromContent?.table.rows).toEqual(CLAUDE_CODE_ROWS)
    expect(fromContent?.range).toEqual({
      startRow: 0,
      endRow: lines.length - 1,
      startColumn: 2,
      endColumn: lines[0].length - 1
    })
    for (let row = 0; row < lines.length; row += 1) {
      const extraction = extractTerminalBoxTable(buffer, row)
      expect(extraction).toEqual(fromContent)
      expect(extraction?.fingerprint).toBe(fromContent?.fingerprint)
    }
    expect(fromContent?.fingerprint.startsWith(`2:${lines[0].length - 1}\n`)).toBe(true)
  })

  it('gives two identical tables at different rows equal fingerprints but distinct ranges', () => {
    const table = renderBoxTable(
      ['Name', 'Age'],
      [
        ['Ann', '3'],
        ['Bob', '4']
      ]
    )
    const buffer = makeBuffer([...table, 'between the tables', ...table])

    const first = extractTerminalBoxTable(buffer, 1)
    const second = extractTerminalBoxTable(buffer, table.length + 2)

    expect(first?.table).toEqual(second?.table)
    expect(first?.fingerprint).toBe(second?.fingerprint)
    expect(first?.range).toEqual({
      startRow: 0,
      endRow: table.length - 1,
      startColumn: 0,
      endColumn: table[0].length - 1
    })
    expect(second?.range).toEqual({
      startRow: table.length + 1,
      endRow: table.length * 2,
      startColumn: 0,
      endColumn: table[0].length - 1
    })
  })

  it('parses rounded corners with a header-only separator', () => {
    const lines = renderBoxTable(
      ['Name', 'Age'],
      [
        ['Ann', '3'],
        ['Bob', '4']
      ],
      { rounded: true, fullGrid: false }
    )

    const extraction = extractTerminalBoxTable(makeBuffer(lines), 2)

    expect(extraction?.table).toEqual({
      header: ['Name', 'Age'],
      rows: [
        ['Ann', '3'],
        ['Bob', '4']
      ]
    })
    expect(extraction?.range).toEqual({ startRow: 0, endRow: 5, startColumn: 0, endColumn: 13 })
  })

  it('rejects a prompt box that has no column joints', () => {
    const buffer = makeBuffer(['╭──────╮', '│ > hi │', '╰──────╯'])

    expect(extractTerminalBoxTable(buffer, 0)).toBeNull()
    expect(extractTerminalBoxTable(buffer, 1)).toBeNull()
    expect(extractTerminalBoxTable(buffer, 2)).toBeNull()
  })

  it('parses a soft-wrapped table identically and reports the logical end column', () => {
    const description = `${'lorem ipsum '.repeat(6)}dolor sit `
    const lines = renderBoxTable(
      ['id', 'description', 'status'],
      [
        ['1', description, 'ok'],
        ['2', 'short', 'failed']
      ],
      { fullGrid: false }
    )
    expect(lines[0]).toHaveLength(100)
    const cols = 60
    const wide = extractTerminalBoxTable(makeBuffer(lines, 200), 1)
    const wrapped = extractTerminalBoxTable(makeBuffer(lines, cols), 3)

    expect(wrapped?.table).toEqual(wide?.table)
    expect(wrapped?.table.rows[0]).toEqual(['1', description.trim(), 'ok'])
    expect(wrapped?.range).toEqual({
      startRow: 0,
      endRow: lines.length * 2 - 1,
      startColumn: 0,
      endColumn: 99
    })
    expect(wrapped?.range.endColumn).toBeGreaterThan(cols)
  })

  it('merges wrapped cells in full-grid style, including a wrapped first column', () => {
    const lines = renderBoxTable(
      ['Key', 'Value'],
      [
        ['long\nkey', 'first\nsecond'],
        ['k2', '值一\n值二'],
        ['k3', 'alpha\nbeta']
      ],
      { fullGrid: true }
    )

    expect(extractTerminalBoxTable(makeBuffer(lines), 2)?.table).toEqual({
      header: ['Key', 'Value'],
      rows: [
        ['long key', 'first second'],
        ['k2', '值一值二'],
        ['k3', 'alpha beta']
      ]
    })
  })

  it('treats a blank first cell as a continuation in header-only style', () => {
    const lines = renderBoxTable(
      ['Key', 'Value'],
      [
        ['k1', 'first\nsecond'],
        ['k2', '值一\n值二'],
        ['k3', 'Lua\n推到']
      ],
      { fullGrid: false }
    )

    expect(extractTerminalBoxTable(makeBuffer(lines), 1)?.table).toEqual({
      header: ['Key', 'Value'],
      rows: [
        ['k1', 'first second'],
        ['k2', '值一值二'],
        ['k3', 'Lua 推到']
      ]
    })
  })

  it('joins CJK pieces without a space and Latin pieces with one', () => {
    const lines = renderBoxTable(
      ['h', 'text'],
      [
        ['a', '设备回传日志；\n对指定界面'],
        ['b', 'before/after\n对比报告'],
        ['c', 'ＵＩ\n性能']
      ],
      { fullGrid: true }
    )

    expect(extractTerminalBoxTable(makeBuffer(lines), 1)?.table.rows).toEqual([
      ['a', '设备回传日志；对指定界面'],
      ['b', 'before/after 对比报告'],
      ['c', 'ＵＩ性能']
    ])
  })

  it('falls back to splitting on verticals for a misaligned row only', () => {
    const buffer = makeBuffer([
      '┌────┬─────┐',
      '│ a  │ b   │',
      '├────┼─────┤',
      '│ cc  │ dd │',
      '│ e│f│ f   │',
      '└────┴─────┘'
    ])

    expect(extractTerminalBoxTable(buffer, 1)?.table).toEqual({
      header: ['a', 'b'],
      rows: [
        ['cc', 'dd'],
        ['e│f', 'f']
      ]
    })
  })

  it('returns null for plain text, a missing bottom border, and exceeded limits', () => {
    expect(extractTerminalBoxTable(makeBuffer(['hello world']), 0)).toBeNull()
    expect(extractTerminalBoxTable(makeBuffer(['']), 0)).toBeNull()
    expect(extractTerminalBoxTable(makeBuffer(['hello']), 5)).toBeNull()

    const lines = renderBoxTable(['a', 'b'], [['1', '2']])
    expect(extractTerminalBoxTable(makeBuffer(lines.slice(0, -1)), 1)).toBeNull()
    expect(extractTerminalBoxTable(makeBuffer(lines.slice(1)), 1)).toBeNull()
    expect(extractTerminalBoxTable(makeBuffer(['plain', ...lines.slice(1)]), 2)).toBeNull()

    const tall = renderBoxTable(
      ['a', 'b'],
      Array.from({ length: 5 }, (_, i) => [`${i}`, 'x'])
    )
    expect(tall).toHaveLength(13)
    expect(extractTerminalBoxTable(makeBuffer(tall), 6, { maxPhysicalRows: 12 })).toBeNull()
    expect(extractTerminalBoxTable(makeBuffer(tall), 6, { maxPhysicalRows: 13 })).not.toBeNull()
    expect(DEFAULT_BOX_TABLE_MAX_PHYSICAL_ROWS).toBe(600)
  })

  it('returns null when the hovered logical line spans more than 200 physical rows', () => {
    const physical = [
      makeLine('│ a │ b │', { cols: 10 }),
      ...Array.from({ length: 200 }, () => makeLine('', { isWrapped: true, cols: 10 }))
    ]
    const buffer: BoxTableBufferSource = { getLine: (row) => physical[row] }

    expect(extractTerminalBoxTable(buffer, 0)).toBeNull()
    expect(extractTerminalBoxTable(buffer, 200)).toBeNull()
  })

  it('treats a table stacked directly against another as a boundary', () => {
    const first = renderBoxTable(['a', 'b'], [['1', '2']])
    const second = renderBoxTable(['c', 'd'], [['3', '4']])
    const buffer = makeBuffer([...first, ...second])

    expect(extractTerminalBoxTable(buffer, 1)?.table.header).toEqual(['a', 'b'])
    expect(extractTerminalBoxTable(buffer, first.length + 1)?.table.header).toEqual(['c', 'd'])
    expect(extractTerminalBoxTable(buffer, first.length + 1)?.range.startRow).toBe(first.length)
  })

  it('pads a row with fewer cells to the table column count', () => {
    const buffer = makeBuffer([
      '┌────┬─────┐',
      '│ a  │ b   │',
      '├────┼─────┤',
      '│ only  one │',
      '│ e  │ f   │',
      '└────┴─────┘'
    ])

    expect(extractTerminalBoxTable(buffer, 4)?.table.rows).toEqual([
      ['only  one', ''],
      ['e', 'f']
    ])
  })

  it('requires at least two columns and one data row', () => {
    expect(extractTerminalBoxTable(makeBuffer(['┌───┬───┐', '└───┴───┘']), 0)).toBeNull()
    expect(
      extractTerminalBoxTable(makeBuffer(['┌───┬───┐', '│ a │ b │', '└───┴───┘']), 1)
    ).toBeNull()
    expect(
      extractTerminalBoxTable(makeBuffer(['┌───┬───┐', '│ ab   │', '│ cd   │', '└───┴───┘']), 1)
    ).toBeNull()
  })

  it.each(['●', '⎿', '>'])(
    'parses a table whose top border carries the %s marker agents print',
    (marker) => {
      const lines = renderBoxTable(CLAUDE_CODE_HEADER, CLAUDE_CODE_ROWS, { indent: 2 })
      const marked = [`${marker} ${lines[0].slice(2)}`, ...lines.slice(1)]
      const buffer = makeBuffer(marked, 200)

      for (let row = 0; row < marked.length; row += 1) {
        const extraction = extractTerminalBoxTable(buffer, row)
        expect(extraction?.table.header).toEqual(CLAUDE_CODE_HEADER)
        expect(extraction?.table.rows).toEqual(CLAUDE_CODE_ROWS)
        expect(extraction?.range.startColumn).toBe(2)
      }
    }
  )

  it('rejects a marker that shifts the border out of the table column', () => {
    const lines = renderBoxTable(CLAUDE_CODE_HEADER, CLAUDE_CODE_ROWS, { indent: 2 })
    const shifted = [`●  ${lines[0].slice(2)}`, ...lines.slice(1)]

    expect(extractTerminalBoxTable(makeBuffer(shifted, 200), 3)).toBeNull()
  })

  it('rejects prose that merely carries a marker and a vertical', () => {
    const buffer = makeBuffer(['● 用 │ 分隔两列', '● 见上'], 80)

    expect(extractTerminalBoxTable(buffer, 0)).toBeNull()
  })

  it('extracts the same table from a real headless terminal that soft-wraps it', () => {
    const terminal = new Terminal({ cols: 60, rows: 30, allowProposedApi: true })
    const lines = renderBoxTable(CLAUDE_CODE_HEADER, CLAUDE_CODE_ROWS, { indent: 2 })
    writeSync(terminal, lines.join('\r\n'))
    const buffer = terminal.buffer.active

    expect(buffer.getLine(1)?.isWrapped).toBe(true)
    const fromTop = extractTerminalBoxTable(buffer, 1)
    const fromMiddle = extractTerminalBoxTable(buffer, 12)

    expect(fromTop?.table.header).toEqual(CLAUDE_CODE_HEADER)
    expect(fromTop?.table.rows).toEqual(CLAUDE_CODE_ROWS)
    expect(fromMiddle).toEqual(fromTop)
    expect(fromTop?.range.startRow).toBe(0)
    expect(fromTop?.range.startColumn).toBe(2)
    expect(fromTop?.range.endColumn).toBe(lines[0].length - 1)
    expect(fromTop?.range.endRow).toBeGreaterThan(lines.length)
    terminal.dispose()
  })
})

describe('isTerminalBoxTableRowStart', () => {
  it.each([
    ['┌──┬──┐', true],
    ['  ╭──┬──╮', true],
    ['├──┼──┤', true],
    ['│ a │ b │', true],
    ['└──┴──┘', true],
    ['\t╰──┴──╯', true],
    ['', false],
    ['   ', false],
    ['plain text', false],
    ['─────', false],
    ['┐', false],
    ['┬', false],
    ['a │ b', false],
    ['● ┌──┬──┐', true],
    ['  ⎿ │ a │ b │', true],
    ['── ┌──┬──┐', false],
    ['>>> ┌──┬──┐', false]
  ])('classifies %j as %s', (text, expected) => {
    expect(isTerminalBoxTableRowStart(text)).toBe(expected)
  })
})
