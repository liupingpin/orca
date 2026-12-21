import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { isFolderRepo } from '../../../../../../shared/repository/repo-kind'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import {
  buildFolderStatusMap,
  buildStatusMap
} from '../../../../../../shared/git/status/git-path-decoration'

// Why: a stable reference keeps the selector from re-rendering the pane when the active worktree has no status.
const NO_GIT_STATUS_ENTRIES: GitStatusEntry[] = []

/** Git decorations for the tree's file and folder rows; folder repos have no Git status to show. */
export function useFileExplorerGitStatusMaps(
  activeWorktreeId: string | null,
  activeRepo: Repo | null
): {
  statusByRelativePath: ReturnType<typeof buildStatusMap>
  folderStatusByRelativePath: ReturnType<typeof buildFolderStatusMap>
} {
  const showGitDecorations = !activeRepo || !isFolderRepo(activeRepo)
  const entries = useAppStoreKey('gitStatusByWorktree', (gitStatusByWorktree) =>
    activeWorktreeId && showGitDecorations
      ? (gitStatusByWorktree[activeWorktreeId] ?? NO_GIT_STATUS_ENTRIES)
      : NO_GIT_STATUS_ENTRIES
  )
  const statusByRelativePath = useMemo(() => buildStatusMap(entries), [entries])
  const folderStatusByRelativePath = useMemo(() => buildFolderStatusMap(entries), [entries])
  return { statusByRelativePath, folderStatusByRelativePath }
}
