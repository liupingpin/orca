import { normalizeCodeWorkspaceFileBinding } from '../../../../../shared/workspace/code-workspace/code-workspace-binding'
import type { CodeWorkspaceContent } from '../../../../../shared/workspace/code-workspace/code-workspace-file'
import { selectRepoByIdForActiveWorkspace } from '../../repos/active-workspace-repository'
import type { AppState } from '../../types'

export type CodeWorkspaceSelectorState = Partial<
  Pick<
    AppState,
    | 'codeWorkspaceByWorktreeId'
    | 'getKnownWorktreeById'
    | 'repos'
    | 'activeRepoId'
    | 'activeWorkspaceExecutionHostId'
  >
>

/** The project's binding for this workspace, or null when unbound. */
export function getCodeWorkspaceBinding(
  state: CodeWorkspaceSelectorState,
  worktreeId: string | null
): string | null {
  const worktree = worktreeId ? state.getKnownWorktreeById?.(worktreeId) : undefined
  if (!worktree?.repoId || !state.repos) {
    return null
  }
  const repo = selectRepoByIdForActiveWorkspace(
    {
      repos: state.repos,
      activeRepoId: state.activeRepoId ?? null,
      activeWorkspaceExecutionHostId: state.activeWorkspaceExecutionHostId ?? null
    },
    worktree.repoId
  )
  return normalizeCodeWorkspaceFileBinding(repo?.codeWorkspaceFile) ?? null
}

/** What this workspace's copy of the bound file says, once read; null while unbound or unread. */
export function getCodeWorkspaceContent(
  state: CodeWorkspaceSelectorState,
  worktreeId: string | null
): CodeWorkspaceContent | null {
  const snapshot = worktreeId ? state.codeWorkspaceByWorktreeId?.[worktreeId] : undefined
  if (!snapshot?.content) {
    return null
  }
  // A snapshot read for a previous binding must not outlive an unbind or a rebind.
  return getCodeWorkspaceBinding(state, worktreeId) === snapshot.binding ? snapshot.content : null
}
