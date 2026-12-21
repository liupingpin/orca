import { resolveReviewRepository } from '@/lib/source-control/review/review-owner'
import { getOpenFileExecutionHostId } from '@/lib/workspace/ownership/unified-tab-host-ownership'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { editorTabWorkspace } from '@/store/slices/editor/tabs/workspace-editor-files'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import type { EditorFileTabProps } from './editor-file-tab-props'

/** Where an editor tab's file lives, and the " · repo" suffix it shows when placed in another workspace. */
export function useEditorFileTabPlacement(file: EditorFileTabProps['file']): {
  worktree: ReturnType<typeof useWorktreeById>
  repo: ReturnType<typeof resolveReviewRepository> | null
  repoSuffix: string
} {
  const placedElsewhere = useAppStoreKey('unifiedTabsByWorktree', (unifiedTabsByWorktree) =>
    file.tabId ? editorTabWorkspace(unifiedTabsByWorktree, file.tabId) !== file.worktreeId : false
  )
  const worktree = useWorktreeById(file.worktreeId, getOpenFileExecutionHostId(file))
  const repo = useAppStoreKey('repos', (repos) =>
    worktree ? resolveReviewRepository(repos, worktree) : null
  )
  const repoSuffix = placedElsewhere && repo ? ` · ${repo.displayName}` : ''
  return { worktree, repo, repoSuffix }
}
