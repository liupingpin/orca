import type React from 'react'
import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import { getGeneralEditorSettingKeywords } from './general-editor-search'
import { Label } from '../../ui/label'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsSegmentedControl } from '../form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'
import { CollapseUnchangedRegionsSetting } from './CollapseUnchangedRegionsSetting'
import { DiffFileEncodingSettings } from './DiffFileEncodingSettings'
import { DiffShowWhitespaceSetting } from './DiffShowWhitespaceSetting'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

type DiffSettingsGroupProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function DiffSettingsGroup({
  settings,
  updateSettings
}: DiffSettingsGroupProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsGroup title={t('settings.general.editorGroups.diffs', 'Diffs')}>
      <SearchableSetting
        id={GENERAL_SETTING_ANCHORS.diffView}
        title={t(
          'auto.components.settings.GeneralEditorSettingsSection.b11d620d45',
          'Default diff view'
        )}
        description={t(
          'auto.components.settings.GeneralEditorSettingsSection.b492397d34',
          'Preferred presentation format for showing git diffs by default.'
        )}
        keywords={getGeneralEditorSettingKeywords(GENERAL_SETTING_ANCHORS.diffView)}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
      >
        <div className="min-w-0 grow basis-44 space-y-0.5">
          <Label>
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.b11d620d45',
              'Default diff view'
            )}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.b492397d34',
              'Preferred presentation format for showing git diffs by default.'
            )}
          </p>
        </div>
        <SettingsSegmentedControl
          ariaLabel={t(
            'auto.components.settings.GeneralEditorSettingsSection.b11d620d45',
            'Default diff view'
          )}
          value={settings.diffDefaultView}
          onChange={(option) => updateSettings({ diffDefaultView: option })}
          options={[
            {
              value: 'inline',
              label: t('auto.components.settings.GeneralEditorSettingsSection.05b6df93b3', 'Inline')
            },
            {
              value: 'side-by-side',
              label: t(
                'auto.components.settings.GeneralEditorSettingsSection.12cbc0d0d6',
                'Side-by-side'
              )
            }
          ]}
        />
      </SearchableSetting>
      <DiffFileEncodingSettings settings={settings} updateSettings={updateSettings} />
      <DiffShowWhitespaceSetting settings={settings} updateSettings={updateSettings} />
      <CollapseUnchangedRegionsSetting settings={settings} updateSettings={updateSettings} />
      <SearchableSetting
        id={GENERAL_SETTING_ANCHORS.diffWrap}
        title={t(
          'auto.components.settings.GeneralEditorSettingsSection.6f33c2a32f',
          'Wrap lines in diffs'
        )}
        description={t(
          'auto.components.settings.GeneralEditorSettingsSection.4aa4d9fb73',
          'Wrap long lines in diff editors instead of requiring horizontal scrolling.'
        )}
        keywords={getGeneralEditorSettingKeywords(GENERAL_SETTING_ANCHORS.diffWrap)}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
      >
        <div className="min-w-0 grow basis-44 space-y-0.5">
          <Label>
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.6f33c2a32f',
              'Wrap lines in diffs'
            )}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.4aa4d9fb73',
              'Wrap long lines in diff editors instead of requiring horizontal scrolling.'
            )}
          </p>
        </div>
        <SettingsSegmentedControl
          ariaLabel={t(
            'auto.components.settings.GeneralEditorSettingsSection.6f33c2a32f',
            'Wrap lines in diffs'
          )}
          value={settings.diffWordWrap ? 'on' : 'off'}
          onChange={(option) => updateSettings({ diffWordWrap: option === 'on' })}
          options={[
            {
              value: 'off',
              label: t('auto.components.settings.GeneralEditorSettingsSection.bf16ef0af2', 'Off')
            },
            {
              value: 'on',
              label: t('auto.components.settings.GeneralEditorSettingsSection.3f6892f307', 'On')
            }
          ]}
        />
      </SearchableSetting>
      <SearchableSetting
        id={GENERAL_SETTING_ANCHORS.diffTree}
        title={t(
          'auto.components.settings.GeneralEditorSettingsSection.3f63d16992',
          'Default diff file tree'
        )}
        description={t(
          'auto.components.settings.GeneralEditorSettingsSection.1b87897af9',
          'Show or hide the file tree when opening combined diff views.'
        )}
        keywords={getGeneralEditorSettingKeywords(GENERAL_SETTING_ANCHORS.diffTree)}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
      >
        <div className="min-w-0 grow basis-44 space-y-0.5">
          <Label>
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.3f63d16992',
              'Default diff file tree'
            )}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.GeneralEditorSettingsSection.1b87897af9',
              'Show or hide the file tree when opening combined diff views.'
            )}
          </p>
        </div>
        <SettingsSegmentedControl
          ariaLabel={t(
            'auto.components.settings.GeneralEditorSettingsSection.3f63d16992',
            'Default diff file tree'
          )}
          value={settings.combinedDiffFileTreeVisibleByDefault ? 'shown' : 'hidden'}
          onChange={(option) =>
            updateSettings({ combinedDiffFileTreeVisibleByDefault: option === 'shown' })
          }
          options={[
            {
              value: 'shown',
              label: t('auto.components.settings.GeneralEditorSettingsSection.73a09aad63', 'Shown')
            },
            {
              value: 'hidden',
              label: t('auto.components.settings.GeneralEditorSettingsSection.5a1ea6eaa2', 'Hidden')
            }
          ]}
        />
      </SearchableSetting>
    </SettingsGroup>
  )
}
