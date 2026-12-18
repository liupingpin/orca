import { describe, expect, it } from 'vitest'
import { mergeCellLines, padRow } from './terminal-table-cell-merging'

describe('mergeCellLines', () => {
  it('glues Latin pieces with a space', () => {
    expect(mergeCellLines([['git fetch'], ['origin']])).toEqual(['git fetch origin'])
  })

  it('glues CJK pieces with nothing, the way the script is set', () => {
    expect(mergeCellLines([['工'], ['具']])).toEqual(['工具'])
  })

  it('keeps the space when only one side of the seam is CJK', () => {
    expect(mergeCellLines([['工具'], ['name']])).toEqual(['工具 name'])
    expect(mergeCellLines([['name'], ['工具']])).toEqual(['name 工具'])
  })

  it('reads the seam by code point, so a surrogate-pair Han glyph still joins tightly', () => {
    expect(mergeCellLines([['𠮷'], ['具']])).toEqual(['𠮷具'])
  })

  it('drops empty pieces instead of leaving a stray space', () => {
    expect(mergeCellLines([['a'], [''], ['b']])).toEqual(['a b'])
    expect(mergeCellLines([[''], ['b']])).toEqual(['b'])
    expect(mergeCellLines([['a'], ['']])).toEqual(['a'])
  })

  it('merges column by column and pads lines that are short a cell', () => {
    expect(
      mergeCellLines([
        ['one', 'two', 'three'],
        ['1', '2']
      ])
    ).toEqual(['one 1', 'two 2', 'three'])
  })
})

describe('padRow', () => {
  it('fills missing cells with empty strings', () => {
    expect(padRow(['a'], 3)).toEqual(['a', '', ''])
  })

  it('trims a row longer than the column count', () => {
    expect(padRow(['a', 'b', 'c'], 2)).toEqual(['a', 'b'])
  })
})
