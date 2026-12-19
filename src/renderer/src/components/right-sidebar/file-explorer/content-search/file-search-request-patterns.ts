type SearchPatternFields = { includePattern?: string; excludePattern?: string }

/** The include/exclude globs one content search sends; blank fields are left out. */
export function getFileSearchRequestPatterns(searchState: SearchPatternFields | undefined): {
  includePattern: string | undefined
  excludePattern: string | undefined
} {
  return {
    includePattern: searchState?.includePattern || undefined,
    excludePattern: searchState?.excludePattern || undefined
  }
}
