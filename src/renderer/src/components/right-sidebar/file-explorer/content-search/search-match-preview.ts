import type { SearchMatch } from '../../../../../../shared/file-search/code-search-types'

export type SearchMatchPreviewLimits = {
  /** Lines whose text up to the match end fits this many characters keep their start. */
  fullPrefixMaxChars: number
  /** Otherwise at most this much leading context is kept after an ellipsis. */
  contextMaxChars: number
}

/** Sized for a 220px sidebar row. */
const SIDEBAR_PREVIEW_LIMITS: SearchMatchPreviewLimits = {
  fullPrefixMaxChars: 26,
  contextMaxChars: 12
}
// A mark continues a word but never starts one, so an emoji keeps its variation selector.
const WORD_START = /(?<=[^\p{L}\p{M}\p{N}_$])[\p{L}\p{N}_$]/u
const ENDS_OUTSIDE_WORD = /[^\p{L}\p{M}\p{N}_$]$/u
// These scripts put no spaces between words, so trimming to a boundary only loses context.
const STARTS_UNSPACED =
  /^[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}]/u

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff
}

export type SearchMatchPreviewParts = { before: string; match: string; after: string }

/** Keeps the match in view: the whole line start when it fits, else a few words of context after an ellipsis. */
export function getSearchMatchPreviewParts(
  match: SearchMatch,
  limits: SearchMatchPreviewLimits = SIDEBAR_PREVIEW_LIMITS
): SearchMatchPreviewParts {
  const { fullPrefixMaxChars, contextMaxChars } = limits
  const content = match.lineContent
  const col = (match.displayColumn ?? match.column) - 1
  const len = match.displayMatchLength ?? match.matchLength
  if (col < 0 || col + len > content.length) {
    return { before: content.trimStart(), match: '', after: '' }
  }
  const before = content.slice(0, col).trimStart()
  const parts = { match: content.slice(col, col + len), after: content.slice(col + len) }
  if (before.length + len <= fullPrefixMaxChars) {
    return { before, ...parts }
  }
  if (before.length <= contextMaxChars) {
    return { before, ...parts }
  }
  let start = before.length - contextMaxChars
  // Never cut between the halves of a surrogate pair, which would render a replacement character.
  if (isLowSurrogate(before.charCodeAt(start))) {
    start += 1
  }
  const tail = before.slice(start)
  // Start at a word boundary so context never opens on a word fragment.
  const boundary = tail.search(WORD_START)
  // Two units hold the whole code point before the cut.
  const startsOnWord = ENDS_OUTSIDE_WORD.test(before.slice(Math.max(0, start - 2), start))
  const keepsTail = startsOnWord || boundary === -1 || STARTS_UNSPACED.test(tail)
  const context = keepsTail ? tail : tail.slice(boundary)
  return { before: `…${context}`, ...parts }
}
