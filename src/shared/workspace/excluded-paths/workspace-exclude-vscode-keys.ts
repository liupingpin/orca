import {
  MAX_BRACE_EXPANSIONS,
  classEnd,
  expandGlobBraces,
  splitGlobSegments
} from './workspace-exclude-glob-match'
import { normalizeWorkspaceExcludedPath } from './workspace-excluded-paths'

/** A class wider than this is matched as a pattern rather than listed as literals. */
const MAX_CLASS_MEMBERS = 8

/** `[Ll]ibrary` → `{L,l}ibrary`; null for a negated, wide, or brace-nested class. */
function classesAsBraces(pattern: string): string | null {
  let out = ''
  let inBraces = false
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]
    const end = char === '[' ? classEnd(pattern, index) : -1
    if (end === -1) {
      inBraces = char === '{' ? true : char === '}' ? false : inBraces
      out += char
      continue
    }
    const body = pattern.slice(index + 1, end)
    if (inBraces || body.startsWith('!') || body.startsWith('^')) {
      return null
    }
    const members = new Set<string>()
    for (let i = 0; i < body.length && members.size <= MAX_CLASS_MEMBERS; i += 1) {
      if (body[i + 1] === '-' && i + 2 < body.length) {
        const last = body.charCodeAt(i + 2)
        for (
          let code = body.charCodeAt(i);
          code <= last && members.size <= MAX_CLASS_MEMBERS;
          code += 1
        ) {
          members.add(String.fromCharCode(code))
        }
        i += 2
      } else {
        members.add(body[i])
      }
    }
    if (
      members.size > MAX_CLASS_MEMBERS ||
      [...members].some((member) => ',{}/'.includes(member))
    ) {
      return null
    }
    out += `{${[...members].join(',')}}`
    index = end
  }
  return out
}

/**
 * A VS Code `files.exclude` / `search.exclude` key as entries of the exclude list.
 *
 * VS Code matches every key against the folder-relative path. A key without
 * `*` or `?` becomes literal paths (braces and short classes listed out) so
 * every host can prune them. Anything else not already anchored by its shape
 * gets a leading `/`, the matcher's root anchor. Absolute keys and `..` are dropped.
 */
export function vsCodeExcludeKeyToEntries(key: string): string[] {
  const slashed = key.trim().replace(/\\/g, '/')
  if (slashed.startsWith('/') || /^[a-zA-Z]:/.test(slashed)) {
    return []
  }
  const wildcard = slashed.includes('*') || slashed.includes('?')
  const listed = wildcard ? null : classesAsBraces(slashed)
  const literals = listed === null ? null : expandGlobBraces(listed)
  if (literals && literals.length < MAX_BRACE_EXPANSIONS) {
    return literals
      .map(normalizeWorkspaceExcludedPath)
      .filter((entry): entry is string => entry !== null)
  }
  const normalized = normalizeWorkspaceExcludedPath(slashed)
  if (!normalized) {
    return []
  }
  const anchoredByShape =
    wildcard && (normalized.startsWith('**') || splitGlobSegments(normalized).length > 1)
  return [anchoredByShape ? normalized : `/${normalized}`]
}
