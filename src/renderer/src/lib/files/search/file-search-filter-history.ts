// Include / exclude patterns of the content search, remembered across launches: a short
// most-recent-first list per field to pick from, plus the value each field was last left with.
const STORAGE_KEY = 'orca.fileSearch.filterHistory.v1'

export const FILE_SEARCH_FILTER_HISTORY_LIMIT = 10

export type FileSearchFilterKind = 'include' | 'exclude'

export type FileSearchFilterHistory = {
  recent: Record<FileSearchFilterKind, string[]>
  // Why: kept apart from `recent` so clearing a field is remembered too; the list never holds ''.
  last: Record<FileSearchFilterKind, string>
}

function emptyHistory(): FileSearchFilterHistory {
  return { recent: { include: [], exclude: [] }, last: { include: '', exclude: '' } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

export function parseFileSearchFilterHistory(raw: string | null): FileSearchFilterHistory {
  if (!raw) {
    return emptyHistory()
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) {
      return emptyHistory()
    }
    const recentRaw: Record<string, unknown> = isRecord(parsed.recent) ? parsed.recent : {}
    const lastRaw: Record<string, unknown> = isRecord(parsed.last) ? parsed.last : {}
    const recent = {
      include: stringList(recentRaw.include),
      exclude: stringList(recentRaw.exclude)
    }
    return {
      recent,
      last: {
        include: stringOr(lastRaw.include, recent.include[0] ?? ''),
        exclude: stringOr(lastRaw.exclude, recent.exclude[0] ?? '')
      }
    }
  } catch {
    return emptyHistory()
  }
}

/** Moves `value` to the front, dropping duplicates and anything past the limit. */
export function pushFileSearchFilterHistory(
  list: readonly string[],
  value: string,
  limit = FILE_SEARCH_FILTER_HISTORY_LIMIT
): string[] {
  const trimmed = value.trim()
  if (!trimmed) {
    return [...list]
  }
  return [trimmed, ...list.filter((entry) => entry !== trimmed)].slice(0, limit)
}

function readHistory(): FileSearchFilterHistory {
  try {
    return parseFileSearchFilterHistory(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return emptyHistory()
  }
}

export function readFileSearchFilterHistory(kind: FileSearchFilterKind): string[] {
  return readHistory().recent[kind]
}

/** What a fresh search state starts from: the value the field was last left with. */
export function lastUsedFileSearchFilter(kind: FileSearchFilterKind): string {
  return readHistory().last[kind]
}

/** Records the value a field was left with; a blank one only updates `last`. */
export function recordFileSearchFilterHistory(kind: FileSearchFilterKind, value: string): void {
  const trimmed = value.trim()
  const current = readHistory()
  if (current.last[kind] === trimmed && current.recent[kind][0] === (trimmed || undefined)) {
    return
  }
  const next: FileSearchFilterHistory = {
    recent: {
      ...current.recent,
      [kind]: pushFileSearchFilterHistory(current.recent[kind], trimmed)
    },
    last: { ...current.last, [kind]: trimmed }
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // A pattern that is forgotten next launch is the whole cost of failing here.
  }
}
