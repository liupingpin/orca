import { RUNTIME_FILE_SEARCH_TEXT_MAX_BYTES } from '@/runtime/files/search/runtime-file-search-bounds'
import { mergeSearchExcludePattern } from '../../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'

type SearchPatternFields = { includePattern?: string; excludePattern?: string }

/**
 * The include/exclude globs one content search sends; blank fields are left out.
 * Workspace exclusions ride the exclude field (every backend and older relay
 * already honors it), capped so the merged field never rejects the search.
 */
export function getFileSearchRequestPatterns(
  searchState: SearchPatternFields | undefined,
  excludedPaths: readonly string[] = []
): {
  includePattern: string | undefined
  excludePattern: string | undefined
} {
  return {
    includePattern: searchState?.includePattern || undefined,
    excludePattern:
      mergeSearchExcludePattern(searchState?.excludePattern ?? '', excludedPaths, {
        maxBytes: RUNTIME_FILE_SEARCH_TEXT_MAX_BYTES
      }) || undefined
  }
}
