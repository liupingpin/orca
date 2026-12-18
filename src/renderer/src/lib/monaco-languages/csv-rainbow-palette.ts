import type * as Monaco from 'monaco-editor'

// Why: Monaco token themes take literal hex, not CSS variables, so these mirror the
// --csv-rainbow-* tokens in main.css (light / dark); csv-rainbow-palette.test.ts keeps them in step.
export const CSV_RAINBOW_LIGHT = [
  '#c5221f',
  '#188038',
  '#8a6100',
  '#1967d2',
  '#c2410c',
  '#007b83',
  '#b80672',
  '#5b7a00',
  '#7c3aed',
  '#3c4043'
] as const

export const CSV_RAINBOW_DARK = [
  '#f28b82',
  '#81c995',
  '#fdd663',
  '#8ab4f8',
  '#fcad70',
  '#78d9ec',
  '#ff8bcb',
  '#c5e478',
  '#c58af9',
  '#e8eaed'
] as const

export const CSV_RAINBOW_COLOR_COUNT = CSV_RAINBOW_LIGHT.length

// Why literal strings: Tailwind only generates utilities it can find verbatim in source.
export const CSV_RAINBOW_TEXT_CLASSES = [
  'text-csv-rainbow-1',
  'text-csv-rainbow-2',
  'text-csv-rainbow-3',
  'text-csv-rainbow-4',
  'text-csv-rainbow-5',
  'text-csv-rainbow-6',
  'text-csv-rainbow-7',
  'text-csv-rainbow-8',
  'text-csv-rainbow-9',
  'text-csv-rainbow-10'
] as const

export function csvRainbowTextClass(columnIndex: number): string {
  return CSV_RAINBOW_TEXT_CLASSES[columnIndex % CSV_RAINBOW_COLOR_COUNT]!
}

export function csvRainbowTokenScope(colorIndex: number): string {
  return `rainbow${colorIndex + 1}.csv`
}

/** The column color rules for Monaco's built-in light (`vs`) or dark (`vs-dark`) theme. */
export function csvBuiltInThemeRules(base: 'light' | 'dark'): Monaco.editor.ITokenThemeRule[] {
  return csvRainbowTokenThemeRules(base === 'dark' ? CSV_RAINBOW_DARK : CSV_RAINBOW_LIGHT)
}

export function csvRainbowTokenThemeRules(
  palette: readonly string[]
): Monaco.editor.ITokenThemeRule[] {
  return palette.map((hex, index) => ({
    token: `rainbow${index + 1}`,
    foreground: hex.slice(1)
  }))
}
