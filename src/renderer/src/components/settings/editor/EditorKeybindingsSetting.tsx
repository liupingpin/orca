import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { Label } from '../../ui/label'
import { SettingsSegmentedControl } from '../form-controls/SettingsFormControls'

export function getEditorKeybindingsSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editorKeybindings.title', 'Editor keybindings'),
    description: t(
      'settings.editorKeybindings.description',
      'Use Vim modal keybindings in file editors instead of standard editing.'
    ),
    keywords: translateSearchKeyword(
      'settings.editorKeybindings.keywords',
      'vim keybindings keymap modal motions',
      undefined,
      t
    )
  }
}

export function EditorKeybindingsSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getEditorKeybindingsSearchEntry(t)
  return (
    <SearchableSetting
      id={GENERAL_SETTING_ANCHORS.editorKeybindings}
      {...entry}
      className="flex items-center justify-between gap-4 py-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label>{entry.title}</Label>
        <p className="text-xs text-muted-foreground">{entry.description}</p>
      </div>
      <SettingsSegmentedControl
        ariaLabel={entry.title}
        value={settings.editorKeybindings === 'vim' ? 'vim' : 'default'}
        onChange={(option) => updateSettings({ editorKeybindings: option })}
        options={[
          { value: 'default', label: t('settings.editorKeybindings.default', 'Default') },
          { value: 'vim', label: t('settings.editorKeybindings.vim', 'Vim') }
        ]}
      />
    </SearchableSetting>
  )
}
