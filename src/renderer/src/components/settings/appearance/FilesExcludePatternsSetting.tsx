import type React from 'react'
import { useState } from 'react'
import { X } from 'lucide-react'

import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { normalizeWorkspaceExcludedPaths } from '../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'
import { Input } from '../../ui/input'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'

type FilesExcludePatternsSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

/** Global hide list (e.g. `*.meta`); the file tree's "Exclude All *.ext Files" writes the same setting. */
export function FilesExcludePatternsSetting({
  settings,
  updateSettings
}: FilesExcludePatternsSettingProps): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState('')
  const [rejected, setRejected] = useState(false)
  const patterns = settings.filesExcludePatterns ?? []

  const addDraft = (): void => {
    if (!draft.trim()) {
      return
    }
    const next = normalizeWorkspaceExcludedPaths([...patterns, draft])
    // Unchanged length means invalid or duplicate; the invalid ring is the feedback.
    if (next.length === patterns.length) {
      setRejected(true)
      return
    }
    updateSettings({ filesExcludePatterns: next })
    setDraft('')
  }

  const label = t('settings.filesExcludePatterns.label', 'Exclude file patterns')

  return (
    <SettingsRow
      alignTop
      label={label}
      description={t(
        'settings.filesExcludePatterns.description',
        "Matching files are hidden from the file tree, Quick Open and searches in every project, but stay under version control. Merged with each workspace's own excluded paths."
      )}
      control={
        <div className="flex w-72 flex-col gap-2">
          {patterns.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {patterns.map((pattern) => (
                <span
                  key={pattern}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background/50 py-0.5 pl-2 pr-1 font-mono text-xs text-foreground/85"
                >
                  {pattern}
                  <button
                    type="button"
                    className="shrink-0 rounded-sm p-0.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    aria-label={t('settings.filesExcludePatterns.remove', 'Remove {{pattern}}', {
                      pattern
                    })}
                    onClick={() =>
                      updateSettings({
                        filesExcludePatterns: patterns.filter((entry) => entry !== pattern)
                      })
                    }
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <Input
            value={draft}
            aria-label={label}
            aria-invalid={rejected || undefined}
            placeholder={t('settings.filesExcludePatterns.placeholder', 'e.g. *.meta')}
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
  )
}
