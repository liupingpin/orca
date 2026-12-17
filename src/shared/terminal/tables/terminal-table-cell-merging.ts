/**
 * A table cell whose text outgrew its column is printed across several lines, so
 * every extractor has to glue the pieces back together the same way.
 */

// Han/Kana/Hangul plus CJK punctuation and fullwidth forms: text in these scripts is set without spaces.
const CJK_CHAR = /^(?:\p{Script=Han}|[\u3000-\u30ff\uac00-\ud7af\uff00-\uff60\uffe0-\uffe6])$/u

function lastChar(text: string): string {
  const unit = text.charCodeAt(text.length - 1)
  const isLowSurrogate = unit >= 0xdc00 && unit <= 0xdfff
  return text.slice(isLowSurrogate ? -2 : -1)
}

function firstChar(text: string): string {
  const codePoint = text.codePointAt(0)
  return codePoint === undefined ? '' : String.fromCodePoint(codePoint)
}

function joinCellPieces(previous: string, next: string): string {
  if (!previous) {
    return next
  }
  if (!next) {
    return previous
  }
  const glue = CJK_CHAR.test(lastChar(previous)) && CJK_CHAR.test(firstChar(next)) ? '' : ' '
  return `${previous}${glue}${next}`
}

/** Column-wise join of the lines making up one logical row. */
export function mergeCellLines(lines: string[][]): string[] {
  const width = Math.max(...lines.map((cells) => cells.length))
  const merged: string[] = []
  for (let c = 0; c < width; c += 1) {
    let cell = ''
    for (const cells of lines) {
      cell = joinCellPieces(cell, cells[c] ?? '')
    }
    merged.push(cell)
  }
  return merged
}

export function padRow(cells: string[], columnCount: number): string[] {
  return Array.from({ length: columnCount }, (_, index) => cells[index] ?? '')
}
