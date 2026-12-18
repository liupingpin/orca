import { describe, expect, it } from 'vitest'
import { serializeBoxTableToMarkdown } from './box-table-markdown-serialization'

describe('serializeBoxTableToMarkdown', () => {
  it('renders a GFM table with a divider row', () => {
    expect(
      serializeBoxTableToMarkdown({
        header: ['工具', '做什么'],
        rows: [
          ['01 探针', '推 Lua 到设备'],
          ['02 体检', '拉帧率']
        ]
      })
    ).toBe('| 工具 | 做什么 |\n| --- | --- |\n| 01 探针 | 推 Lua 到设备 |\n| 02 体检 | 拉帧率 |')
  })

  it('escapes pipes inside cells so they do not split columns', () => {
    expect(serializeBoxTableToMarkdown({ header: ['a|b', 'c'], rows: [['x || y', 'z']] })).toBe(
      '| a\\|b | c |\n| --- | --- |\n| x \\|\\| y | z |'
    )
  })

  it('collapses line breaks inside cells to a space', () => {
    expect(
      serializeBoxTableToMarkdown({ header: ['h'], rows: [['one\ntwo\r\nthree\rfour']] })
    ).toBe('| h |\n| --- |\n| one two three four |')
  })

  it('pads short rows and headers to the widest row', () => {
    expect(serializeBoxTableToMarkdown({ header: ['a'], rows: [['1', '2', '3'], ['4']] })).toBe(
      '| a |  |  |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n| 4 |  |  |'
    )
  })

  it('keeps empty cells as empty columns', () => {
    expect(serializeBoxTableToMarkdown({ header: ['a', ''], rows: [['', 'b']] })).toBe(
      '| a |  |\n| --- | --- |\n|  | b |'
    )
  })
})
