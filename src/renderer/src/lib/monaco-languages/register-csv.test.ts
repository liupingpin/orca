import { describe, expect, it } from 'vitest'
import { detectCsvDelimiter } from '@/components/editor/csv/document/csv-delimiter-detection'
import { CsvTokenizerState, provideCsvHeaderFoldingRanges, tokenizeCsvLine } from './register-csv'

const CSV_START = new CsvTokenizerState(null, 0, false)
const TSV_START = new CsvTokenizerState('\t', 0, false)

// Renders each line as `startIndex:rainbowN` pairs so a column boundary is visible at a glance.
function tokenizeDocument(source: string, initial = CSV_START): string[] {
  let state = initial
  return source.split('\n').map((line) => {
    const { tokens, endState } = tokenizeCsvLine(line, state)
    if (!(endState instanceof CsvTokenizerState)) {
      throw new Error('unexpected tokenizer state')
    }
    state = endState
    return tokens.map((token) => `${token.startIndex}:${token.scopes.split('.')[0]}`).join(' ')
  })
}

describe('tokenizeCsvLine', () => {
  it('colors each field together with the delimiter that closes it', () => {
    expect(tokenizeDocument('ab,c,,d')).toEqual(['0:rainbow1 3:rainbow2 5:rainbow3 6:rainbow4'])
  })

  it('does not open a token after a trailing delimiter', () => {
    expect(tokenizeDocument('a,b,')).toEqual(['0:rainbow1 2:rainbow2'])
  })

  it('cycles back to the first color after ten columns', () => {
    const [line] = tokenizeDocument(Array.from({ length: 12 }, (_, i) => `c${i}`).join(','))
    expect(line?.split(' ').slice(9)).toEqual(['27:rainbow10', '30:rainbow1', '34:rainbow2'])
  })

  it('keeps delimiters inside quotes, including after an escaped quote', () => {
    expect(tokenizeDocument('"a,b",c\n"x"",y",z')).toEqual([
      '0:rainbow1 6:rainbow2',
      '0:rainbow1 8:rainbow2'
    ])
  })

  it('treats a quote after field content as a literal, like parseCsv', () => {
    expect(tokenizeDocument('a"b,c')).toEqual(['0:rainbow1 4:rainbow2'])
  })

  it('continues a quoted field across lines in its column, then starts the next record at column one', () => {
    expect(tokenizeDocument('a,"multi\nline",b\nc,d')).toEqual([
      '0:rainbow1 2:rainbow2',
      '0:rainbow2 6:rainbow3',
      '0:rainbow1 2:rainbow2'
    ])
  })

  it('sniffs a tab-separated .csv from its first non-blank line', () => {
    expect(tokenizeDocument('  \na\tb,c\td\ne,f\tg')).toEqual([
      '',
      '0:rainbow1 2:rainbow2 6:rainbow3',
      '0:rainbow1 4:rainbow2'
    ])
  })

  it('picks the same delimiter as the table view when the first line is only U+3000', () => {
    const source = '\u3000\na\tb\tc'
    expect(detectCsvDelimiter('data.csv', source)).toBe(',')
    expect(tokenizeDocument(source)).toEqual(['0:rainbow1', '0:rainbow1'])
  })

  it('always splits .tsv on tabs', () => {
    expect(tokenizeDocument('a,b,c\td', TSV_START)).toEqual(['0:rainbow1 6:rainbow2'])
  })

  it('ends a line outside quotes in a state equal to a fresh record, so Monaco can stop retokenizing', () => {
    const { endState } = tokenizeCsvLine('a,b,c', CSV_START)
    expect(endState.equals(new CsvTokenizerState(',', 0, false))).toBe(true)
    expect(endState.equals(new CsvTokenizerState(',', 0, true))).toBe(false)
  })
})

describe('provideCsvHeaderFoldingRanges', () => {
  const lines = (count: number) => ({ getLineCount: () => count })

  it('nests one range per header row, each stopping one line before the last', () => {
    expect(provideCsvHeaderFoldingRanges(lines(100))).toEqual([
      { start: 1, end: 99 },
      { start: 2, end: 99 },
      { start: 3, end: 99 }
    ])
  })

  it('never emits an empty range on short files', () => {
    expect(provideCsvHeaderFoldingRanges(lines(4))).toEqual([
      { start: 1, end: 3 },
      { start: 2, end: 3 }
    ])
    expect(provideCsvHeaderFoldingRanges(lines(2))).toEqual([])
  })
})
