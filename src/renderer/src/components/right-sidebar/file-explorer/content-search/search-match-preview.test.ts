import { describe, expect, it } from 'vitest'
import { getSearchMatchPreviewParts } from './search-match-preview'

const WIDE = { fullPrefixMaxChars: 80, contextMaxChars: 40 }

it('keeps valid Unicode when the context limit lands inside a surrogate pair', () => {
  const before = `${'x'.repeat(20)}😀abcdefghijk`
  expect(
    getSearchMatchPreviewParts({
      line: 1,
      column: before.length + 1,
      matchLength: 6,
      lineContent: `${before}needle!`
    })
  ).toEqual({ before: '…abcdefghijk', match: 'needle', after: '!' })
})

describe('getSearchMatchPreviewParts', () => {
  it('splits the line around the match and trims leading indentation', () => {
    expect(
      getSearchMatchPreviewParts({
        line: 1,
        lineContent: '    case PRIMARY_MAIN:',
        column: 10,
        matchLength: 7
      })
    ).toEqual({ before: 'case ', match: 'PRIMARY', after: '_MAIN:' })
  })

  it('cuts long leading context at a word boundary so the match stays visible', () => {
    const line = 'import org.example.render.pipeline.Primary;'
    expect(
      getSearchMatchPreviewParts({ line: 1, lineContent: line, column: 36, matchLength: 7 })
    ).toEqual({
      before: '…pipeline.',
      match: 'Primary',
      after: ';'
    })
  })

  it('keeps more leading context under wider limits', () => {
    const line = 'import org.example.render.pipeline.Primary;'
    expect(
      getSearchMatchPreviewParts({ line: 1, lineContent: line, column: 36, matchLength: 7 }, WIDE)
    ).toEqual({ before: 'import org.example.render.pipeline.', match: 'Primary', after: ';' })
  })

  it('prefers display coordinates when the host clamped the line', () => {
    expect(
      getSearchMatchPreviewParts({
        line: 1,
        lineContent: '…tail primary',
        column: 5000,
        matchLength: 7,
        displayColumn: 7,
        displayMatchLength: 7
      }).match
    ).toBe('primary')
  })

  it('falls back to the whole line when the match is out of range', () => {
    expect(
      getSearchMatchPreviewParts({ line: 1, lineContent: 'abc', column: 9, matchLength: 2 })
    ).toEqual({
      before: 'abc',
      match: '',
      after: ''
    })
  })

  it.each([
    ['배포 전에 데이터베이스 마이그레이션 스크립트를 ', '…스크립트를 '],
    ['Статья описывает подробности реализации нового ', '…нового '],
    ['aaaaaaaaaaaaaaaaaaaaaaaaaaa𠮷bcdef ghijk ', '…ghijk '],
    ['aaaaaaaaaaaaaaaaaaaaaaaaaa❤️❤️❤️❤️❤️❤️', '…❤️❤️❤️❤️❤️❤️'],
    ['the deploy job is slow and the ', '…and the '],
    ['(foo barbazq ', '…foo barbazq '],
    ['エラーが発生した場合は処理を中断します。次に', '…は処理を中断します。次に']
  ])('opens shortened context on a whole word: %s', (before, expected) => {
    expect(
      getSearchMatchPreviewParts({
        line: 1,
        column: before.length + 1,
        matchLength: 14,
        lineContent: `${before}PREVIEW_TOKENS`
      }).before
    ).toBe(expected)
  })
})
