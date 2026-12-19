import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export function getEditorGitGutterSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editorGitGutter.title', 'Change indicators'),
    description: t(
      'settings.editorGitGutter.description',
      'Mark added, modified, and deleted lines beside the line numbers and in the scrollbar, compared with the last commit.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'settings.editorGitGutter.keywordGutter',
        'gutter',
        { aliases: ['git', 'diff', 'changes'] },
        t
      )
    ]
  }
}

export function EditorGitGutterSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getEditorGitGutterSearchEntry(t)
  // Why: unset means on, so the toggle reads and writes against `!== false`, not the raw value.
  const enabled = settings.editorGitGutter !== false
  return (
    <SearchableSetting id={GENERAL_SETTING_ANCHORS.gitGutter} {...entry}>
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={enabled}
        onChange={() => updateSettings({ editorGitGutter: !enabled })}
      />
    </SearchableSetting>
  )
}
