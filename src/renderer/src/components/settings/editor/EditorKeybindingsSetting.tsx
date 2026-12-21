import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  SettingsRow,
  SettingsSegmentedControl,
  SettingsSwitchRow
} from '../form-controls/SettingsFormControls'
import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { SearchableSetting } from '../section-layout/SearchableSetting'

export function getEditorKeybindingsSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editorKeybindings.title', 'Editor keybindings'),
    description: t(
      'settings.editorKeybindings.description',
      'Use Vim motions and commands in editable files and diffs.'
    ),
    keywords: translateSearchKeyword(
      'settings.editorKeybindings.vimMode',
      'Vim mode',
      { aliases: ['modal', 'keybindings'] },
      t
    )
  }
}

export function getVimImeSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editorKeybindings.vimImeTitle', 'Hold input method off in command modes'),
    description: t(
      'settings.editorKeybindings.vimImeDescription',
      'In Vim Normal and Visual modes, keep the input method from composing so keys act as commands. Insert mode restores it.'
    ),
    keywords: translateSearchKeyword(
      'settings.editorKeybindings.vimImeKeywords',
      'vim ime input method chinese japanese korean normal mode',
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
  const imeEntry = getVimImeSearchEntry(t)
  const vimSelected = settings.editorKeybindings === 'vim'
  const imeHeldOff = settings.editorVimDisableImeInCommandMode !== false
  return (
    <>
      <SearchableSetting
        id={GENERAL_SETTING_ANCHORS.editorKeybindings}
        {...entry}
        // The IME row exists only under Vim, so until then a search for it lands here.
        keywords={
          vimSelected ? entry.keywords : [...entry.keywords, imeEntry.title, ...imeEntry.keywords]
        }
      >
        <SettingsRow
          label={entry.title}
          description={entry.description}
          control={
            <SettingsSegmentedControl
              ariaLabel={entry.title}
              value={vimSelected ? 'vim' : 'default'}
              onChange={(editorKeybindings) => updateSettings({ editorKeybindings })}
              options={[
                { value: 'default', label: t('settings.editorKeybindings.default', 'Default') },
                { value: 'vim', label: t('settings.editorKeybindings.vim', 'Vim') }
              ]}
            />
          }
        />
      </SearchableSetting>
      {vimSelected ? (
        <SearchableSetting id={GENERAL_SETTING_ANCHORS.vimIme} {...imeEntry}>
          <SettingsSwitchRow
            label={imeEntry.title}
            description={imeEntry.description}
            checked={imeHeldOff}
            onChange={() => updateSettings({ editorVimDisableImeInCommandMode: !imeHeldOff })}
          />
        </SearchableSetting>
      ) : null}
    </>
  )
}
