/**
 * Glob matching for workspace exclude patterns.
 *
 * `*` and `?` stop at `/`, a whole `**` segment spans directories, a
 * slash-free pattern matches any path segment at any depth, a slashed or
 * `/`-led pattern anchors at the root. `[abc]`, `[!abc]` and `{a,b}` work as
 * in VS Code's `glob.ts` (alternatives may hold classes, braces do not nest).
 */

const REGEXP_SPECIALS = new Set(['.', '+', '^', '$', '|', '(', ')', '[', ']', '{', '}', '\\'])

/** Index of the `]` closing the class opened at `start`, or -1. `]` is a member only as the first character. */
export function classEnd(text: string, start: number): number {
  const first = text[start + 1]
  return text.indexOf(']', first === ']' || first === '!' || first === '^' ? start + 2 : start + 1)
}

/** Index of the `}` closing the group opened at `start`, skipping classes; -1 when unclosed. */
function braceEnd(text: string, start: number): number {
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '[') {
      const end = classEnd(text, index)
      if (end !== -1) {
        index = end
        continue
      }
    }
    if (text[index] === '}') {
      return index
    }
  }
  return -1
}

/** The alternatives of a `{…}` body, split on commas outside classes. */
function braceAlternatives(body: string): string[] {
  const alternatives: string[] = []
  let current = ''
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]
    if (char === '[') {
      const end = classEnd(body, index)
      if (end !== -1) {
        current += body.slice(index, end + 1)
        index = end
        continue
      }
    }
    if (char === ',') {
      alternatives.push(current)
      current = ''
      continue
    }
    current += char
  }
  alternatives.push(current)
  return alternatives
}

function translateGlobSegment(segment: string): string {
  let out = ''
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index]
    if (char === '*') {
      out += '[^/]*'
    } else if (char === '?') {
      out += '[^/]'
    } else if (char === '[' && classEnd(segment, index) !== -1) {
      const end = classEnd(segment, index)
      let body = segment.slice(index + 1, end)
      const negated = body.startsWith('!') || body.startsWith('^')
      if (negated) {
        body = body.slice(1)
      }
      // `/` never sits inside one segment; the rest is escaped so only ranges stay special.
      const members = body.replace(/\//g, '').replace(/[\\[\]^]/g, (member) => `\\${member}`)
      out += `[${negated ? '^/' : ''}${members}]`
      index = end
    } else if (char === '{' && braceEnd(segment, index) !== -1) {
      const end = braceEnd(segment, index)
      const alternatives = braceAlternatives(segment.slice(index + 1, end))
      out += `(?:${alternatives.map(translateGlobSegment).join('|')})`
      index = end
    } else {
      out += REGEXP_SPECIALS.has(char) ? `\\${char}` : char
    }
  }
  return out
}

export const MAX_BRACE_EXPANSIONS = 64

/** `a/{b,c}/d` → `a/b/d`, `a/c/d`: git pathspecs have no braces, and expanded globs need no comma escaping. */
export function expandGlobBraces(pattern: string): string[] {
  for (let index = 0; index < pattern.length; index += 1) {
    if (pattern[index] === '[') {
      const end = classEnd(pattern, index)
      if (end !== -1) {
        index = end
        continue
      }
    }
    if (pattern[index] === '{') {
      const end = braceEnd(pattern, index)
      if (end === -1) {
        return [pattern]
      }
      const head = pattern.slice(0, index)
      const tail = pattern.slice(end + 1)
      const expanded: string[] = []
      for (const alternative of braceAlternatives(pattern.slice(index + 1, end))) {
        for (const rest of expandGlobBraces(`${head}${alternative}${tail}`)) {
          if (expanded.length >= MAX_BRACE_EXPANSIONS) {
            return expanded
          }
          expanded.push(rest)
        }
      }
      return expanded
    }
  }
  return [pattern]
}

/** Splits on `/` outside classes and braces, as VS Code's `splitGlobAware` does. */
export function splitGlobSegments(pattern: string): string[] {
  const segments: string[] = []
  let current = ''
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]
    const end =
      char === '[' ? classEnd(pattern, index) : char === '{' ? braceEnd(pattern, index) : -1
    if (end !== -1) {
      current += pattern.slice(index, end + 1)
      index = end
      continue
    }
    if (char === '/') {
      segments.push(current)
      current = ''
      continue
    }
    current += char
  }
  segments.push(current)
  return segments
}

// Bounded by the normalize caps; toggling reveal re-tests without recompiling.
const patternRegExpCache = new Map<string, RegExp>()

function getPatternRegExp(pattern: string): RegExp {
  const cached = patternRegExpCache.get(pattern)
  if (cached) {
    return cached
  }
  const rootAnchored = pattern.startsWith('/')
  const segments = splitGlobSegments(rootAnchored ? pattern.slice(1) : pattern)
  let body = ''
  let pendingSeparator = false
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]
    if (segment === '**') {
      if (index === segments.length - 1) {
        body += body === '' ? '.*' : '(?:/.+)?'
        pendingSeparator = false
        continue
      }
      if (pendingSeparator) {
        body += '/'
      }
      body += '(?:[^/]+/)*'
      pendingSeparator = false
      continue
    }
    if (pendingSeparator) {
      body += '/'
    }
    body += translateGlobSegment(segment)
    pendingSeparator = true
  }
  const regExp =
    rootAnchored || segments.length > 1
      ? // `(?:/.*)?` hides a matched directory's contents too.
        new RegExp(`^${body}(?:/.*)?$`)
      : // Slash-free patterns match any whole segment, so a matched directory hides its subtree.
        new RegExp(`(?:^|/)${body}(?:/|$)`)
  patternRegExpCache.set(pattern, regExp)
  return regExp
}

/** True when the normalized `relPath` (or a directory above it) matches `pattern`. */
export function matchesWorkspaceExcludePattern(pattern: string, relPath: string): boolean {
  return getPatternRegExp(pattern).test(relPath)
}
