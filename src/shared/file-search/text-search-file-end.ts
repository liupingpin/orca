import { resolveSearchResultPath } from './text-search-paths'

// rg --json writes `type` first, so a prefix test skips the match records without parsing them twice.
const RG_END_RECORD_PREFIX = '{"type":"end"'

/**
 * The absolute path of the file an rg `end` record closes, keyed like the accumulator's fileMap,
 * or null for any other record. rg prints each file's matches before its `end`, so the file's
 * entry is complete once this is seen.
 */
export function readRipgrepFileEndPath(
  line: string,
  rootPath: string,
  transformAbsPath?: (path: string) => string | null
): string | null {
  if (!line.startsWith(RG_END_RECORD_PREFIX)) {
    return null
  }
  let record: unknown
  try {
    record = JSON.parse(line)
  } catch {
    return null
  }
  const rawPath = readEndRecordPathText(record)
  if (rawPath === null) {
    return null
  }
  const mappedPath = transformAbsPath ? transformAbsPath(rawPath) : rawPath
  return mappedPath === null ? null : resolveSearchResultPath(rootPath, mappedPath)
}

function readEndRecordPathText(record: unknown): string | null {
  if (typeof record !== 'object' || record === null || !('data' in record)) {
    return null
  }
  const data = record.data
  if (typeof data !== 'object' || data === null || !('path' in data)) {
    return null
  }
  const path = data.path
  if (typeof path !== 'object' || path === null || !('text' in path)) {
    return null
  }
  return typeof path.text === 'string' ? path.text : null
}
