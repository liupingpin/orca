import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  getInlineCompletionMode,
  type InlineCompletionMode
} from '../../../../../shared/editor/inline-completion/inline-completion-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { Label } from '../../ui/label'
import { SettingsSegmentedControl } from '../form-controls/SettingsFormControls'

function triggerShortcutLabel(): string {
  return navigator.userAgent.includes('Mac') ? '⌥\\' : 'Alt+\\'
}

export function getEditorInlineCompletionSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.editorInlineCompletion.title', 'AI code completion'),
    description: t(
      'settings.editorInlineCompletion.description',
      'Grey ghost-text suggestions in file editors from your own Claude login (haiku): a function body after its signature, or a comment after //. Tab accepts, Esc dismisses. Shortcut only suggests on {{shortcut}}. While on, two Claude processes stay warm (about 150 MB each).',
      { shortcut: triggerShortcutLabel() }
    ),
    keywords: translateSearchKeyword(
      'settings.editorInlineCompletion.keywords',
      'claude ai completion ghost text autocomplete copilot suggestion',
      undefined,
      t
    )
  }
}

export function EditorInlineCompletionSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getEditorInlineCompletionSearchEntry(t)
  const options: { value: InlineCompletionMode; label: string }[] = [
    { value: 'off', label: t('settings.editorInlineCompletion.off', 'Off') },
    { value: 'manual', label: t('settings.editorInlineCompletion.manual', 'Shortcut only') },
    { value: 'auto', label: t('settings.editorInlineCompletion.auto', 'While typing') }
  ]
  return (
    <SearchableSetting
      id={GENERAL_SETTING_ANCHORS.inlineCompletion}
      {...entry}
      className="flex items-center justify-between gap-4 py-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label>{entry.title}</Label>
        <p className="text-xs text-muted-foreground">{entry.description}</p>
      </div>
      <SettingsSegmentedControl
        ariaLabel={entry.title}
        value={getInlineCompletionMode(settings)}
        onChange={(option) => updateSettings({ editorInlineCompletion: option })}
        options={options}
      />
    </SearchableSetting>
  )
}
