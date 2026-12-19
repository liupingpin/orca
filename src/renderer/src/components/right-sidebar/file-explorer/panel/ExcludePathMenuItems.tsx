import { Eye, EyeOff } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { toast } from 'sonner'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'
import { getRelativePathInsideRoot } from '@/lib/path'
import { useAppStore } from '@/store/index'
import { getWorkspaceExcludeRoot } from '@/store/workspaces/excluded-paths/workspace-exclude-root'
import { normalizeRelativePath } from '../../../../../../shared/file-access/cross-platform-path'
import { normalizeWorkspaceExcludedPaths } from '../../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'

/**
 * Hides a file or folder from this workspace's tree and searches, or brings it
 * back. An excluded row leaves the tree, so its undo is reached through the
 * explorer's "Show Excluded Files" reveal.
 */
export function ExcludePathMenuItems({
  nodePath,
  isDirectory
}: {
  nodePath: string
  isDirectory: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const updateWorktreeMeta = useAppStore((s) => s.updateWorktreeMeta)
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

  return (
    <ContextMenuItem onSelect={() => void commitWorkspace([...current, path], false)}>
      <EyeOff />
      {isDirectory
        ? t('fileExplorer.excludedPaths.excludeAction', 'Exclude from Search')
        : t('fileExplorer.excludedPaths.excludeFileAction', 'Exclude This File')}
    </ContextMenuItem>
  )
}
