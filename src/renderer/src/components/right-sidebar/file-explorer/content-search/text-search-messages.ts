import { translate } from '@/i18n/i18n'
import type { RuntimeFileSearchRejectedField } from '@/runtime/files/search/runtime-file-search-bounds'

export function getTextSearchTimeoutMessage(): string {
  return translate('fileSearch.textTimedOut', 'Search timed out')
}

export function getTextSearchTooLongMessage(field: RuntimeFileSearchRejectedField): string {
  switch (field) {
    case 'includePattern':
      return translate('fileSearch.includePatternTooLong', 'Include pattern is too long')
    case 'excludePattern':
      return translate('fileSearch.excludePatternTooLong', 'Exclude pattern is too long')
    case 'query':
      return translate('fileSearch.textTooLong', 'Search text is too long')
  }
}
