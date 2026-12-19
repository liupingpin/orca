import type { SettingsSearchEntry } from '../search/settings-search'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { getFileNestingEntry } from './appearance-file-nesting-search'

export const getFilesExcludePatternsEntry = (t: Translate = translate): SettingsSearchEntry => ({
  title: t('settings.filesExcludePatterns.label', 'Exclude file patterns'),
  description: t(
    'settings.filesExcludePatterns.description',
    "Matching files are hidden from the file tree, Quick Open and searches in every project, but stay under version control. Merged with each workspace's own excluded paths."
  ),
  keywords: [
    ...translateSearchKeyword(
      'settings.filesExcludePatterns.keywords.exclude',
      'exclude',
      undefined,
      t
    ),
    ...translateSearchKeyword('settings.filesExcludePatterns.keywords.hide', 'hide', undefined, t),
    ...translateSearchKeyword('settings.filesExcludePatterns.keywords.glob', 'glob', undefined, t),
    ...translateSearchKeyword('settings.fileNesting.keywords.pattern', 'pattern', undefined, t),
    ...translateSearchKeyword(
      'settings.followSymlinkedDirectoriesKeywords.fileExplorer',
      'file explorer',
      undefined,
      t
    )
  ]
})

/** File-tree filtering entries of the File Explorer subsection. */
export const getFileExplorerFilterEntries = (): SettingsSearchEntry[] => [
  getFileNestingEntry(),
  getFilesExcludePatternsEntry()
]
