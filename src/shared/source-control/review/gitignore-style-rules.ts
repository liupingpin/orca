/**
 * The gitignore-shaped rule files the app reads itself (`.reviewignore`):
 * `#` comments, `!` re-includes with last-match-wins,
 * `*`/`?`/`[...]` within a path segment, `**` across segments, a `/` anywhere
 * anchoring the pattern to the root, a trailing `/` matching only directories.
 */
export type GitignoreStyleRule = {
  segments: string[]
  negated: boolean
  /** No `/` in the pattern: it matches a single path segment at any depth. */
  basenameOnly: boolean
  directoryOnly: boolean
}

export function parseGitignoreStyleRules(content: string): GitignoreStyleRule[] {
  return content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map((line) => {
      const negated = line.startsWith('!')
      const body = negated ? line.slice(1) : line
      const directoryOnly = body.endsWith('/')
      const anchored = body.startsWith('/')
      const pattern = body.replace(/^\/+/u, '').replace(/\/+$/u, '')
      return {
        segments: pattern.split('/').filter(Boolean),
        negated,
        basenameOnly: !anchored && !pattern.includes('/'),
        directoryOnly
      }
    })
    .filter((rule) => rule.segments.length > 0)
}

const segmentRegexCache = new Map<string, RegExp>()

function globToRegex(segment: string): RegExp {
  const cached = segmentRegexCache.get(segment)
  if (cached) {
    return cached
  }
  let source = ''
  for (let index = 0; index < segment.length; index++) {
    const char = segment[index]
    if (char === '*') {
      source += '[^/]*'
    } else if (char === '?') {
      source += '[^/]'
    } else if (char === '[' && segment.includes(']', index + 2)) {
      const close = segment.indexOf(']', index + 2)
      const body = segment
        .slice(index + 1, close)
        .replace(/^!/u, '^')
        .replace(/\\/gu, '\\\\')
      source += `[${body}]`
      index = close
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/gu, '\\$&')
    }
  }
  const regex = new RegExp(`^${source}$`, 'u')
  segmentRegexCache.set(segment, regex)
  return regex
}

function segmentMatches(pattern: string, candidate: string, caseFold: boolean): boolean {
  return caseFold
    ? globToRegex(pattern.toLowerCase()).test(candidate.toLowerCase())
    : globToRegex(pattern).test(candidate)
}

/**
 * Match anchored pattern segments against the path. `asPrefix` accepts a match
 * that consumes only the leading directories — a rule naming a directory
 * ignores everything below it.
 */
function anchoredMatch(
  pattern: readonly string[],
  path: readonly string[],
  asPrefix: boolean,
  caseFold: boolean
): boolean {
  const matchFrom = (patternIndex: number, pathIndex: number): boolean => {
    if (patternIndex >= pattern.length) {
      return asPrefix ? pathIndex <= path.length : pathIndex >= path.length
    }
    if (pattern[patternIndex] === '**') {
      return (
        matchFrom(patternIndex + 1, pathIndex) ||
        (pathIndex < path.length && matchFrom(patternIndex, pathIndex + 1))
      )
    }
    return (
      pathIndex < path.length &&
      segmentMatches(pattern[patternIndex], path[pathIndex], caseFold) &&
      matchFrom(patternIndex + 1, pathIndex + 1)
    )
  }
  return matchFrom(0, 0)
}

function ruleMatchesFile(
  rule: GitignoreStyleRule,
  segments: readonly string[],
  caseFold: boolean
): boolean {
  if (rule.basenameOnly) {
    // A hit on a non-final segment is a hit on a parent directory, which covers
    // the file either way; a directory-only rule must not hit the file itself.
    const last = rule.directoryOnly ? segments.length - 1 : segments.length
    return segments
      .slice(0, last)
      .some((segment) => segmentMatches(rule.segments[0], segment, caseFold))
  }
  if (anchoredMatch(rule.segments, segments, false, caseFold) && !rule.directoryOnly) {
    return true
  }
  return anchoredMatch(rule.segments, segments.slice(0, -1), true, caseFold)
}

/**
 * Whether a root-relative file path is ignored. Separators may be `/` or `\`;
 * the path names a file, not a directory. An empty path counts as ignored.
 */
export function isIgnoredByGitignoreStyleRules(
  relativePath: string,
  rules: readonly GitignoreStyleRule[],
  caseFold: boolean
): boolean {
  const segments = relativePath.split(/[\\/]+/u).filter(Boolean)
  if (segments.length === 0) {
    return true
  }
  let ignored = false
  for (const rule of rules) {
    if (ruleMatchesFile(rule, segments, caseFold)) {
      ignored = !rule.negated
    }
  }
  return ignored
}
