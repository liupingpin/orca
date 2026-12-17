import type React from 'react'
import { useState } from 'react'
import { X } from 'lucide-react'

import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  normalizeFileNestingPatterns,
  parseFileNestingPatternEntry
} from '../../../../../shared/file-listing/file-nesting-patterns'
import { Input } from '../../ui/input'
import { SettingsRow, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'

type FileNestingSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

/** File-tree nesting toggle plus its VS Code-style `parent => children` rule list. */
export function FileNestingSetting({
  settings,
  updateSettings
}: FileNestingSettingProps): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState('')
  const [rejected, setRejected] = useState(false)
  const enabled = settings.fileNestingEnabled !== false
  const patterns = normalizeFileNestingPatterns(settings.fileNestingPatterns)

  const addDraft = (): void => {
    if (!draft.trim()) {
      return
    }
    const entry = parseFileNestingPatternEntry(draft)
    const next = entry
      ? normalizeFileNestingPatterns({ ...patterns, [entry.parent]: entry.children })
      : null
    // Normalization caps the rule count; a rule it drops must not vanish silently.
    if (!entry || next?.[entry.parent] !== entry.children) {
      setRejected(true)
      return
    }
    updateSettings({ fileNestingPatterns: next })
    setDraft('')
  }

  const removePattern = (parent: string): void => {
    const next = { ...patterns }
    delete next[parent]
    updateSettings({ fileNestingPatterns: next })
  }

  const patternsLabel = t('settings.fileNesting.patternsLabel', 'File nesting patterns')

  return (
    <div className="divide-y divide-border">
      <SettingsSwitchRow
        label={t('settings.fileNesting.label', 'Nest related files')}
        description={t(
          'settings.fileNesting.description',
          'Collapse related files under their parent file in the file tree, e.g. foo_test.go under foo.go.'
        )}
        checked={enabled}
        onChange={() => updateSettings({ fileNestingEnabled: !enabled })}
      />
      {enabled ? (
        <SettingsRow
          alignTop
          label={patternsLabel}
          description={t(
            'settings.fileNesting.patternsDescription',
            'Parent file pattern => nested file patterns. Use ${capture} for the text matched by *.'
          )}
          control={
            <div className="flex w-72 flex-col gap-2">
              {Object.keys(patterns).length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {Object.entries(patterns).map(([parent, children]) => (
                    <span
                      key={parent}
                      className="inline-flex items-center justify-between gap-1 rounded-md border border-border bg-background/50 py-0.5 pl-2 pr-1 font-mono text-xs text-foreground/85"
                    >
                      <span className="truncate" title={`${parent} => ${children}`}>
                        {`${parent} => ${children}`}
                      </span>
                      <button
                        type="button"
                        className="shrink-0 rounded-sm p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        aria-label={t('settings.fileNesting.remove', 'Remove {{pattern}}', {
                          pattern: parent
                        })}
                        onClick={() => removePattern(parent)}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <Input
                value={draft}
                aria-label={patternsLabel}
                aria-invalid={rejected || undefined}
                placeholder={t(
                  'settings.fileNesting.placeholder',
                  'e.g. *.ts => ${capture}.test.ts'
                )}
                className="h-8"
                onChange={(event) => {
                  setDraft(event.target.value)
                  setRejected(false)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    addDraft()
                  }
                }}
                onBlur={addDraft}
              />
            </div>
          }
        />
      ) : null}
    </div>
  )
}
