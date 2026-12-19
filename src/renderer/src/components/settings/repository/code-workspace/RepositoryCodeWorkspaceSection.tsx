import { useState } from 'react'
import type React from 'react'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { normalizeCodeWorkspaceFileBinding } from '../../../../../../shared/workspace/code-workspace/code-workspace-binding'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { CodeWorkspaceSnapshot } from '@/store/slices/code-workspace/code-workspace-slice'
import { translateSearchKeyword } from '../../search/settings-search-keywords'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { useCodeWorkspacePreview, usePreviewWorkspace } from './use-code-workspace-preview'

export function getRepositoryCodeWorkspaceSectionId(repoId: string): string {
  return `repo-${repoId}-code-workspace`
}

export function getRepositoryCodeWorkspaceSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.codeWorkspace.title', 'VS Code workspace file'),
    description: t(
      'settings.codeWorkspace.description',
      "Apply a .code-workspace file's files.exclude and search.exclude rules in every workspace of this project. The path is relative to each workspace root; other settings in the file are ignored."
    ),
    keywords: translateSearchKeyword(
      'settings.codeWorkspace.keywords',
      'vs code code-workspace files.exclude search.exclude',
      undefined,
      t
    )
  }
}

function BoundPreview({
  snapshot
}: {
  snapshot: CodeWorkspaceSnapshot | null
}): React.JSX.Element | null {
  const t = useTranslate()
  if (!snapshot) {
    return null
  }
  if (!snapshot.content) {
    return (
      <p className="text-xs text-destructive">
        {snapshot.status === 'missing'
          ? t('settings.codeWorkspace.missing', 'This workspace has no such file.')
          : t('settings.codeWorkspace.unreadable', "Couldn't read this file.")}
      </p>
    )
  }
  const { filesExclude, searchExclude, malformed } = snapshot.content
  return (
    <div className="space-y-1 text-xs">
      {malformed ? (
        <p className="text-destructive">
          {t(
            'settings.codeWorkspace.malformed',
            'The file has syntax errors; the parts that parsed are used.'
          )}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {t(
          'settings.codeWorkspace.excludeCounts',
          'files.exclude: {{files}} rules · search.exclude: {{search}} rules',
          { files: filesExclude.length, search: searchExclude.length }
        )}
      </p>
      {[...filesExclude, ...searchExclude].length > 0 ? (
        <p className="break-all font-mono text-muted-foreground">
          {[...filesExclude, ...searchExclude].join('  ')}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Binds a VS Code `.code-workspace` to the project. Stored relative to each
 * workspace root, so every workspace reads its own copy; the preview reads
 * the project's own checkout.
 */
export function RepositoryCodeWorkspaceSection({
  repo,
  updateRepo,
  forceVisible = false
}: {
  repo: Repo
  updateRepo: (repoId: string, updates: Pick<Repo, 'codeWorkspaceFile'>) => unknown
  forceVisible?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getRepositoryCodeWorkspaceSearchEntry(t)
  const binding = normalizeCodeWorkspaceFileBinding(repo.codeWorkspaceFile) ?? null
  const workspace = usePreviewWorkspace(repo.id)
  const { choices, searching, snapshot } = useCodeWorkspacePreview(workspace, binding)
  const [draft, setDraft] = useState('')
  const draftBinding = normalizeCodeWorkspaceFileBinding(draft)
  const bind = (codeWorkspaceFile: string | null): void => {
    void updateRepo(repo.id, { codeWorkspaceFile })
  }

  return (
    <SearchableSetting
      {...entry}
      id={getRepositoryCodeWorkspaceSectionId(repo.id)}
      forceVisible={forceVisible}
    >
      <SettingsGroup title={entry.title} description={entry.description}>
        <div className="space-y-2 py-4">
          {binding ? (
            <>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-xs" title={binding}>
                  {binding}
                </span>
                <Button variant="outline" size="sm" onClick={() => bind(null)}>
                  {t('settings.codeWorkspace.unbind', 'Unbind')}
                </Button>
              </div>
              <BoundPreview snapshot={snapshot} />
            </>
          ) : (
            <>
              {choices.files.map((candidate) => (
                <div key={candidate} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={candidate}>
                    {candidate}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => bind(candidate)}>
                    {t('settings.codeWorkspace.bind', 'Bind')}
                  </Button>
                </div>
              ))}
              {searching ? (
                <p className="text-xs text-muted-foreground">
                  {t('settings.codeWorkspace.searching', 'Searching this workspace…')}
                </p>
              ) : choices.incomplete ? (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'settings.codeWorkspace.listIncomplete',
                    'This list may be incomplete; enter the path of any other file.'
                  )}
                </p>
              ) : null}
              <div className="flex items-center gap-2">
                <Input
                  variant="code"
                  className="h-8 min-w-0 flex-1"
                  value={draft}
                  spellCheck={false}
                  placeholder={t(
                    'settings.codeWorkspace.placeholder',
                    'tools/project.code-workspace'
                  )}
                  aria-label={entry.title}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!draftBinding}
                  onClick={() => {
                    if (draftBinding) {
                      bind(draftBinding)
                      setDraft('')
                    }
                  }}
                >
                  {t('settings.codeWorkspace.bind', 'Bind')}
                </Button>
              </div>
            </>
          )}
        </div>
      </SettingsGroup>
    </SearchableSetting>
  )
}
