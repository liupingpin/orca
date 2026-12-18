import type { FileSearchWorktreeState } from '../types/file-search-worktree-state'
import { lastUsedFileSearchFilter } from '@/lib/files/search/file-search-filter-history'

const DEFAULT_FILE_SEARCH_STATE = {
  query: '',
  caseSensitive: false,
  wholeWord: false,
  useRegex: false,
  includePattern: '',
  excludePattern: '',
  results: null,
  resultOwner: null,
  loading: false,
  error: null,
  collapsedFiles: new Set<string>()
} satisfies Omit<FileSearchWorktreeState, 'seedRequestId' | 'focusRequestId'>

// Why: a worktree's first search starts from the patterns the user last used anywhere.
export function defaultFileSearchState(): FileSearchWorktreeState {
  return {
    ...DEFAULT_FILE_SEARCH_STATE,
    includePattern: lastUsedFileSearchFilter('include'),
    excludePattern: lastUsedFileSearchFilter('exclude'),
    collapsedFiles: new Set<string>()
  }
}
