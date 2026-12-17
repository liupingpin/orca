import type * as Monaco from 'monaco-editor'
import {
  CSV_FROZEN_ROW_COUNT,
  detectCsvLineDelimiter,
  isCsvSniffBlankLine
} from '@/components/editor/csv/document/csv-delimiter-detection'
import {
  CSV_RAINBOW_COLOR_COUNT,
  csvBuiltInThemeRules,
  csvRainbowTokenScope
} from './csv-rainbow-palette'

type MonacoModule = typeof Monaco

export const CSV_LANGUAGE_ID = 'csv'
export const TSV_LANGUAGE_ID = 'tsv'

// Why a state class rather than Monarch: a quoted field may span lines, so the
// column a line starts in depends on the previous line's quote state, and a .csv
// that is really tab-separated is only known once its first non-blank line is seen.
export class CsvTokenizerState implements Monaco.languages.IState {
  constructor(
    // null until the first non-blank line picks it, mirroring detectCsvDelimiter.
    readonly delimiter: string | null,
    readonly colorIndex: number,
    readonly inQuotes: boolean
  ) {}

  // Immutable, so Monaco can keep this instance as-is.
  clone(): CsvTokenizerState {
    return this
  }

  equals(other: Monaco.languages.IState): boolean {
    return (
      other instanceof CsvTokenizerState &&
      other.delimiter === this.delimiter &&
      other.colorIndex === this.colorIndex &&
      other.inQuotes === this.inQuotes
    )
  }
}

// Why: Rainbow CSV's convention — each field, together with the delimiter that
// closes it, takes its column's color, so runs of empty fields still read by column.
// Quote rules follow parseCsv so source and table view agree on column boundaries.
export function tokenizeCsvLine(
  line: string,
  state: CsvTokenizerState
): Monaco.languages.ILineTokens {
  let delimiter = state.delimiter
  if (delimiter === null) {
    if (isCsvSniffBlankLine(line)) {
      return { tokens: [], endState: state }
    }
    delimiter = detectCsvLineDelimiter(line)
  }

  let inQuotes = state.inQuotes
  let colorIndex = inQuotes ? state.colorIndex : 0
  // A field continued from the previous line already holds that line break.
  let fieldEmpty = !inQuotes
  const tokens: Monaco.languages.IToken[] = [
    { startIndex: 0, scopes: csvRainbowTokenScope(colorIndex) }
  ]

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          i += 1
          fieldEmpty = false
        } else {
          inQuotes = false
        }
      } else {
        fieldEmpty = false
      }
      continue
    }
    if (ch === '"' && fieldEmpty) {
      inQuotes = true
      continue
    }
    if (ch === delimiter) {
      colorIndex = (colorIndex + 1) % CSV_RAINBOW_COLOR_COUNT
      fieldEmpty = true
      if (i + 1 < line.length) {
        tokens.push({ startIndex: i + 1, scopes: csvRainbowTokenScope(colorIndex) })
      }
      continue
    }
    fieldEmpty = false
  }

  return {
    tokens,
    endState: new CsvTokenizerState(delimiter, inQuotes ? colorIndex : 0, inQuotes)
  }
}

// Why: Monaco's sticky scroll pins the start line of every enclosing folding
// range, so nested ranges running to the end pin the header rows. Sticky scroll
// treats `end + 1` as the scope's closing line, so `end` stops one short of the last
// line or the scope falls outside the model and is dropped.
export function provideCsvHeaderFoldingRanges(
  model: Pick<Monaco.editor.ITextModel, 'getLineCount'>
): Monaco.languages.FoldingRange[] {
  const end = model.getLineCount() - 1
  const ranges: Monaco.languages.FoldingRange[] = []
  for (let line = 1; line <= CSV_FROZEN_ROW_COUNT && line < end; line += 1) {
    ranges.push({ start: line, end })
  }
  return ranges
}

function registerDelimitedLanguage(
  monaco: MonacoModule,
  id: string,
  extension: string,
  aliases: string[],
  initialDelimiter: string | null
): void {
  if (monaco.languages.getLanguages().some((language) => language.id === id)) {
    return
  }
  monaco.languages.register({ id, extensions: [extension], aliases })
  const initialState = new CsvTokenizerState(initialDelimiter, 0, false)
  monaco.languages.setTokensProvider(id, {
    getInitialState: () => initialState,
    tokenize: tokenizeCsvLine
  })
  monaco.languages.registerFoldingRangeProvider(id, {
    provideFoldingRanges: provideCsvHeaderFoldingRanges
  })
}

export function registerCsvLanguages(monaco: MonacoModule): void {
  registerDelimitedLanguage(monaco, CSV_LANGUAGE_ID, '.csv', ['CSV', 'csv'], null)
  registerDelimitedLanguage(monaco, TSV_LANGUAGE_ID, '.tsv', ['TSV', 'tsv'], '\t')
  // Why: editors use the built-in theme names; markdown-pierre-tokens redefines them with these rules too.
  monaco.editor.defineTheme('vs-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: csvBuiltInThemeRules('dark'),
    colors: {}
  })
  monaco.editor.defineTheme('vs', {
    base: 'vs',
    inherit: true,
    rules: csvBuiltInThemeRules('light'),
    colors: {}
  })
}
