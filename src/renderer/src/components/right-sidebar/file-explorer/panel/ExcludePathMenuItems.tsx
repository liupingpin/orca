import { Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
import { getRelativePathInsideRoot } from '@/lib/path'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { useShallow } from '@/store/shallow'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getWorkspaceExcludeRoot } from '@/store/workspaces/excluded-paths/workspace-exclude-root'
import {
  getCodeWorkspaceBinding,
  getCodeWorkspaceContent
} from '@/store/workspaces/excluded-paths/code-workspace-selectors'
import { normalizeRelativePath } from '../../../../../../shared/file-access/cross-platform-path'
import {
  isWorkspaceExcludedRelPath,
  normalizeWorkspaceExcludedPaths
} from '../../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'

const NO_PATTERNS: string[] = []

/**
 * Hides a file or folder from this workspace's tree and searches, or brings it
 * back. A file with an extension also offers "all *.ext files", written to the
 * global `filesExcludePatterns`. An excluded row leaves the tree, so its undo is
 * reached through the explorer's "Show Excluded Files" reveal.
 */
export function ExcludePathMenuItems({
  nodePath,
  isDirectory
}: {
  nodePath: string
  isDirectory: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const updateWorktreeMeta = appStoreActions.updateWorktreeMeta
  const updateSettings = appStoreActions.updateSettings
  const globalPatterns = useAppStoreKey(
    'settings',
    (settings) => settings?.filesExcludePatterns ?? NO_PATTERNS
  )
  const codeWorkspaceBinding = useAppStore((s) => getCodeWorkspaceBinding(s, s.activeWorktreeId))
  const codeWorkspaceExcludes = useAppStore(
    (s) => getCodeWorkspaceContent(s, s.activeWorktreeId)?.filesExclude ?? NO_PATTERNS
  )
  const target = useAppStore(
    useShallow((s) => {
      const worktree = s.activeWorktreeId ? s.getKnownWorktreeById(s.activeWorktreeId) : null
      return {
        worktreeId: worktree?.id ?? null,
        rootPath: getWorkspaceExcludeRoot(worktree),
        excludedPaths: worktree?.excludedPaths ?? null
      }
    })
  )

  if (!target.worktreeId) {
    return null
  }
  const relative = getRelativePathInsideRoot(nodePath, target.rootPath)
  const path = relative ? normalizeRelativePath(relative) : ''
  if (!path) {
    return null
  }
  const current = target.excludedPaths ?? []
  const excluded = current.includes(path)
  const worktreeId = target.worktreeId
  const name = path.split('/').at(-1) ?? path
  const extensionStart = name.lastIndexOf('.')
  const extensionPattern =
    !isDirectory && extensionStart > 0 ? `*${name.slice(extensionStart)}` : null

  const commitWorkspace = async (next: string[], undone: boolean): Promise<void> => {
    // The store action applies the change locally and routes the write to the owning host.
    const result = await updateWorktreeMeta(worktreeId, {
      excludedPaths: normalizeWorkspaceExcludedPaths(next)
    })
    if (!result.ok) {
      toast.error(t('fileExplorer.excludedPaths.failed', 'Could not update excluded files'))
      return
    }
    toast.success(
      undone
        ? t('fileExplorer.excludedPaths.included', '{{path}} is back in search', { path })
        : t('fileExplorer.excludedPaths.excluded', '{{path}} is excluded from search', { path })
    )
  }

  const commitGlobalPatterns = async (
    next: string[],
    change: { added: string } | { removed: string }
  ): Promise<void> => {
    try {
      await updateSettings({ filesExcludePatterns: normalizeWorkspaceExcludedPaths(next) })
    } catch {
      toast.error(t('fileExplorer.excludedPaths.failed', 'Could not update excluded files'))
      return
    }
    toast.success(
      'removed' in change
        ? t('fileExplorer.excludedPaths.patternIncluded', '{{pattern}} files are back', {
            pattern: change.removed
          })
        : t(
            'fileExplorer.excludedPaths.patternExcluded',
            '{{pattern}} files are now hidden in every project',
            { pattern: change.added }
          )
    )
  }

  if (excluded) {
    return (
      <ContextMenuItem
        onSelect={() =>
          void commitWorkspace(
            current.filter((entry) => entry !== path),
            true
          )
        }
      >
        <Eye />
        {t('fileExplorer.excludedPaths.includeAction', 'Stop Excluding from Search')}
      </ContextMenuItem>
    )
  }

  // A revealed row hidden by a global pattern undoes through the pattern, not the list.
  const matchedPattern =
    globalPatterns.find((pattern) => isWorkspaceExcludedRelPath(path, [pattern])) ?? null
  if (matchedPattern) {
    return (
      <ContextMenuItem
        onSelect={() =>
          void commitGlobalPatterns(
            globalPatterns.filter((pattern) => pattern !== matchedPattern),
            { removed: matchedPattern }
          )
        }
      >
        <Eye />
        {t('fileExplorer.excludedPaths.stopExcludingPatternAction', 'Stop Excluding {{pattern}}', {
          pattern: matchedPattern
        })}
      </ContextMenuItem>
    )
  }

  // The bound .code-workspace owns this rule; it is edited there, not undone here.
  if (codeWorkspaceBinding && isWorkspaceExcludedRelPath(path, codeWorkspaceExcludes)) {
    return (
      <ContextMenuItem disabled>
        <EyeOff />
        {t('fileExplorer.excludedPaths.excludedBy', 'Excluded by {{file}}', {
          file: codeWorkspaceBinding
        })}
      </ContextMenuItem>
    )
  }

  return (
    <>
      <ContextMenuItem onSelect={() => void commitWorkspace([...current, path], false)}>
        <EyeOff />
        {isDirectory
          ? t('fileExplorer.excludedPaths.excludeAction', 'Exclude from Search')
          : t('fileExplorer.excludedPaths.excludeFileAction', 'Exclude This File')}
      </ContextMenuItem>
      {extensionPattern && !globalPatterns.includes(extensionPattern) ? (
        <ContextMenuItem
          onSelect={() =>
            void commitGlobalPatterns([...globalPatterns, extensionPattern], {
              added: extensionPattern
            })
          }
        >
          <EyeOff />
          {t('fileExplorer.excludedPaths.excludePatternAction', 'Exclude All {{pattern}} Files', {
            pattern: extensionPattern
          })}
        </ContextMenuItem>
      ) : null}
    </>
  )
}
