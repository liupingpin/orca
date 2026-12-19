import { getUtf8ByteLength } from '../../text/utf8-byte-limits'
import { expandGlobBraces, matchesWorkspaceExcludePattern } from './workspace-exclude-glob-match'

/**
 * Directories and file patterns a workspace keeps out of its file tree and
 * searches.
 *
 * One list holds literal `/`-separated directory paths ("vendor/archive") and
 * glob patterns ("*.meta", "Library/*.tmp"); an entry with `*` or `?` (or a
 * leading `/`) is a pattern. Patterns let files that must stay under version
 * control (Unity `.meta`) be hidden, which an ignore file cannot do.
 *
 * Stored form: `/`-separated, root-relative, no leading or trailing slash, no
 * `.` or `..` segment. Entries from a `.code-workspace`
 * (`vsCodeExcludeKeyToEntries`) may start with `/` as a root anchor, so merged
 * lists must not be re-normalized.
 *
 * Kept free of `node:path` so the renderer, main process and relays share it.
 */

const MAX_EXCLUDED_PATHS = 64

const MAX_EXCLUDED_PATH_LENGTH = 256

/**
 * The content-search exclude field rejects the whole search past 8 KB
 * (`RUNTIME_FILE_SEARCH_TEXT_MAX_BYTES`); half is left for the typed pattern.
 */
const MAX_EXCLUDED_GLOB_BYTES = 4 * 1024

/** One entry in stored form, or null when it does not name a path inside the workspace. */
export function normalizeWorkspaceExcludedPath(raw: string): string | null {
  const slashed = raw.trim().replace(/\\/g, '/')
  // Checked before collapsing slashes, which would turn a UNC `//host/share` into a relative path.
  if (/^[a-zA-Z]:/.test(slashed) || slashed.startsWith('//')) {
    return null
  }
  // A leading `./` or `/` is how people write "at the workspace root".
  const trimmed = slashed
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
  if (!trimmed || trimmed.length > MAX_EXCLUDED_PATH_LENGTH) {
    return null
  }
  for (const segment of trimmed.split('/')) {
    if (segment === '.' || segment === '..') {
      return null
    }
  }
  return trimmed
}

/** Normalize and de-duplicate; invalid entries are dropped since this runs on user input and old saved values. */
export function normalizeWorkspaceExcludedPaths(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const normalized: string[] = []
  for (const entry of raw) {
    const one = typeof entry === 'string' ? normalizeWorkspaceExcludedPath(entry) : null
    if (one) {
      normalized.push(one)
    }
  }
  return takeExcludeEntriesWithinBudget(normalized).sort()
}

/** The leading distinct entries whose search globs fit the list's budget; `maxGlobBytes` narrows it further. */
export function takeExcludeEntriesWithinBudget(
  entries: readonly string[],
  maxGlobBytes = MAX_EXCLUDED_GLOB_BYTES
): string[] {
  const kept = new Set<string>()
  let globBytes = 0
  for (const entry of entries) {
    if (kept.has(entry)) {
      continue
    }
    globBytes += buildWorkspaceExcludeGlobs([entry]).join(',').length + 2
    if (globBytes > Math.min(maxGlobBytes, MAX_EXCLUDED_GLOB_BYTES)) {
      break
    }
    kept.add(entry)
    if (kept.size >= MAX_EXCLUDED_PATHS) {
      break
    }
  }
  return [...kept]
}

/** Entries with `*` or `?`, or a root anchor, are glob patterns; a literal keeps `[`, `{` as name characters. */
export function isWorkspaceExcludePatternEntry(entry: string): boolean {
  return entry.startsWith('/') || entry.includes('*') || entry.includes('?')
}

/**
 * True when `relPath` is an excluded directory, sits under one, or matches an
 * excluded pattern. Literal compare is segment-boundary, so `box` does not swallow `boxer`.
 */
export function isWorkspaceExcludedRelPath(
  relPath: string,
  excludedPaths: readonly string[]
): boolean {
  if (excludedPaths.length === 0) {
    return false
  }
  const normalized = normalizeWorkspaceExcludedPath(relPath)
  if (!normalized) {
    return false
  }
  return excludedPaths.some((excluded) =>
    isWorkspaceExcludePatternEntry(excluded)
      ? matchesWorkspaceExcludePattern(excluded, normalized)
      : normalized === excluded || normalized.startsWith(`${excluded}/`)
  )
}

// rg reads these as glob syntax, so a directory literally named `box[1]` must be escaped.
const GLOB_META = new Set(['*', '?', '[', ']', '{', '}', '\\', '!'])

function escapeLiteralGlobPath(relativePath: string): string {
  const escaped = relativePath
    .split('/')
    .map((segment) => [...segment].map((c) => (GLOB_META.has(c) ? `\\${c}` : c)).join(''))
    .join('/')
  // Commas separate patterns in the search field.
  return escaped.replace(/,/g, '\\,')
}

/**
 * Expand to the exclude side of the content-search glob field. Folding into
 * that existing field (not a new parameter) reaches every search backend,
 * older relays included.
 */
export function buildWorkspaceExcludeGlobs(excludedPaths: readonly string[]): string[] {
  const globs: string[] = []
  for (const excluded of excludedPaths) {
    // Patterns reach rg verbatim with braces expanded; a root anchor is dropped since git rejects a
    // leading `/` pathspec, so search reads it at any depth as it does a bare literal.
    const escapedForms = isWorkspaceExcludePatternEntry(excluded)
      ? expandGlobBraces(excluded.replace(/^\//, '')).map((pattern) => pattern.replace(/,/g, '\\,'))
      : [escapeLiteralGlobPath(excluded)]
    for (const escaped of escapedForms) {
      // The directory form prunes rg's traversal; the `/**` form alone still descends.
      globs.push(escaped, `${escaped}/**`)
    }
  }
  return globs
}

/**
 * Merge the workspace's excludes into the pattern typed for this search. With
 * `maxBytes`, trailing globs that would push the field past it are dropped:
 * an over-long field rejects the whole search, worse than one rule not applying.
 */
export function mergeSearchExcludePattern(
  typedPattern: string,
  excludedPaths: readonly string[],
  options: { maxBytes?: number } = {}
): string {
  let merged = typedPattern.trim()
  let bytes = getUtf8ByteLength(merged)
  for (const glob of buildWorkspaceExcludeGlobs(excludedPaths)) {
    const added = getUtf8ByteLength(glob) + (merged ? 1 : 0)
    if (options.maxBytes !== undefined && bytes + added > options.maxBytes) {
      break
    }
    merged = merged ? `${merged},${glob}` : glob
    bytes += added
  }
  return merged
}
