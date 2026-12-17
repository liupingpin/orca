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
  const boundary = tail.search(/[^\w$][\w$]/)
  const startsOnWord = /[^\w$]/.test(before.charAt(start - 1))
  const context = startsOnWord ? tail : boundary === -1 ? tail : tail.slice(boundary + 1)
  return { before: `…${context}`, ...parts }
}
