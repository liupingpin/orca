import type { SettingsSearchEntry } from '../search/settings-search'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const getFileNestingEntry = (t: Translate = translate): SettingsSearchEntry => ({
  title: t('settings.fileNesting.label', 'Nest related files'),
  description: t(
    'settings.fileNesting.description',
    'Collapse related files under their parent file in the file tree, e.g. foo_test.go under foo.go.'
  ),
  keywords: [
    ...translateSearchKeyword('settings.fileNesting.keywords.nesting', 'nesting', undefined, t),
    ...translateSearchKeyword('settings.fileNesting.keywords.pattern', 'pattern', undefined, t),
    ...translateSearchKeyword('settings.fileNesting.keywords.test', 'test', undefined, t),
    ...translateSearchKeyword(
      'settings.followSymlinkedDirectoriesKeywords.fileExplorer',
      'file explorer',
      undefined,
      t
    )
  ]
})
