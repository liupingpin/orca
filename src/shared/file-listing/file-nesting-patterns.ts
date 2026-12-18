/**
 * File nesting: collapse sibling files (e.g. `foo_test.go`) under a parent file
 * (`foo.go`) in the file tree. Rule syntax follows VS Code `explorer.fileNesting.patterns`:
 * the key is a parent file name with at most one `*`, the value a comma-separated list of
 * child names that may use `${capture}` (what `*` matched), `${basename}`, `${extname}`
 * and `*` wildcards.
 */
export type FileNestingPatterns = Record<string, string>

/** Absent keys mean on and DEFAULT_FILE_NESTING_PATTERNS; loading normalizes both. */
export type FileNestingGlobalSettings = {
  /** Collapse matching sibling files under a parent file in the file tree. */
  fileNestingEnabled?: boolean
  /** VS Code-style nesting rules, e.g. `{ '*.go': '${capture}_test.go' }`. */
  fileNestingPatterns?: FileNestingPatterns
}

export const DEFAULT_FILE_NESTING_PATTERNS: FileNestingPatterns = {
  '*.go': '${capture}_test.go'
}

const MAX_FILE_NESTING_PATTERNS = 100
const MAX_FILE_NESTING_PATTERN_LENGTH = 256
// Why: each child `*` becomes `.*`; capping them keeps matching cheap on any file name.
const MAX_CHILD_PATTERN_WILDCARDS = 2

export type CompiledFileNestingRule = {
  parent: RegExp
  children: string[]
}

export type FileNestingGroups = {
  childrenByParent: Map<string, string[]>
  parentByChild: Map<string, string>
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isValidParentPattern(key: string): boolean {
  return (
    key.length > 0 &&
    key.length <= MAX_FILE_NESTING_PATTERN_LENGTH &&
    !/[/\\]/.test(key) &&
    key.split('*').length <= 2
  )
}

function isValidChildPattern(entry: string): boolean {
  return (
    entry.length > 0 &&
    !/[/\\]/.test(entry) &&
    entry.split('*').length - 1 <= MAX_CHILD_PATTERN_WILDCARDS
  )
}

function splitChildPatterns(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(isValidChildPattern)
}

/** Absent or malformed settings fall back to the defaults; an explicit `{}` stays empty. */
export function normalizeFileNestingPatterns(value: unknown): FileNestingPatterns {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_FILE_NESTING_PATTERNS }
  }
  const normalized: FileNestingPatterns = {}
  let count = 0
  for (const [rawKey, rawValue] of Object.entries(value)) {
    if (count >= MAX_FILE_NESTING_PATTERNS || typeof rawValue !== 'string') {
      continue
    }
    const key = rawKey.trim()
    const children = splitChildPatterns(rawValue)
    if (
      !isValidParentPattern(key) ||
      children.length === 0 ||
      rawValue.length > MAX_FILE_NESTING_PATTERN_LENGTH
    ) {
      continue
    }
    normalized[key] = children.join(', ')
    count += 1
  }
  return normalized
}

/** Parses `parent => child1, child2` as typed in Settings; null when invalid. */
export function parseFileNestingPatternEntry(
  entry: string
): { parent: string; children: string } | null {
  const separator = entry.indexOf('=>')
  if (separator === -1) {
    return null
  }
  const parent = entry.slice(0, separator).trim()
  const rawChildren = entry
    .slice(separator + 2)
    .split(',')
    .map((child) => child.trim())
    .filter((child) => child.length > 0)
  const children = rawChildren.join(', ')
  if (
    !isValidParentPattern(parent) ||
    rawChildren.length === 0 ||
    !rawChildren.every(isValidChildPattern) ||
    children.length > MAX_FILE_NESTING_PATTERN_LENGTH
  ) {
    return null
  }
  return { parent, children }
}

export function compileFileNestingPatterns(
  patterns: FileNestingPatterns
): CompiledFileNestingRule[] {
  return Object.entries(patterns).map(([parent, children]) => ({
    parent: new RegExp(`^${parent.split('*').map(escapeRegExp).join('(.+)')}$`),
    children: splitChildPatterns(children)
  }))
}

/**
 * Splits on `*` before substituting, so text taken from a file name stays literal even when the
 * name itself contains `*` or `$` (both legal on Linux/macOS).
 */
function expandChildPattern(pattern: string, name: string, capture: string): string[] {
  const dot = name.lastIndexOf('.')
  const basename = dot > 0 ? name.slice(0, dot) : name
  const extname = dot > 0 ? name.slice(dot + 1) : ''
  return pattern.split('*').map((piece) =>
    piece
      .replaceAll('${capture}', () => capture)
      .replaceAll('${basename}', () => basename)
      .replaceAll('${extname}', () => extname)
  )
}

function findChildCandidates(
  pieces: readonly string[],
  names: readonly string[],
  nameSet: ReadonlySet<string>
): string[] {
  if (pieces.length === 1) {
    return nameSet.has(pieces[0]) ? [pieces[0]] : []
  }
  const first = pieces[0]
  const last = pieces.at(-1)!
  const matcher = new RegExp(`^${pieces.map(escapeRegExp).join('.*')}$`)
  return names.filter(
    (candidate) =>
      candidate.startsWith(first) && candidate.endsWith(last) && matcher.test(candidate)
  )
}

/**
 * Groups sibling file names. A file nests under at most one parent (first in input order wins),
 * and nesting is one level deep: a parent that is itself claimed as a child releases its children.
 */
export function groupNestedFileNames(
  names: readonly string[],
  rules: readonly CompiledFileNestingRule[]
): FileNestingGroups {
  const childrenByParent = new Map<string, string[]>()
  const parentByChild = new Map<string, string>()
  if (rules.length === 0 || names.length < 2) {
    return { childrenByParent, parentByChild }
  }
  const nameSet = new Set(names)

  for (const name of names) {
    for (const rule of rules) {
      const match = rule.parent.exec(name)
      if (!match) {
        continue
      }
      const capture = match[1] ?? ''
      for (const childPattern of rule.children) {
        const candidates = findChildCandidates(
          expandChildPattern(childPattern, name, capture),
          names,
          nameSet
        )
        for (const child of candidates) {
          if (child === name || parentByChild.has(child)) {
            continue
          }
          parentByChild.set(child, name)
          const siblings = childrenByParent.get(name)
          if (siblings) {
            siblings.push(child)
          } else {
            childrenByParent.set(name, [child])
          }
        }
      }
    }
  }

  for (const [parent, children] of childrenByParent) {
    if (!parentByChild.has(parent)) {
      continue
    }
    for (const child of children) {
      parentByChild.delete(child)
    }
    childrenByParent.delete(parent)
  }

  const order = new Map(names.map((name, index) => [name, index]))
  for (const children of childrenByParent.values()) {
    children.sort((a, b) => order.get(a)! - order.get(b)!)
  }
  return { childrenByParent, parentByChild }
}
