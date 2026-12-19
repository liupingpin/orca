import type { StateCreator } from 'zustand'
import type { CodeWorkspaceContent } from '../../../../../shared/workspace/code-workspace/code-workspace-file'
import type { AppState } from '../../types'

/** One workspace's copy of its project's bound `.code-workspace`, as last read. Never saved. */
export type CodeWorkspaceSnapshot = {
  /** The binding it was read for; a snapshot for an older binding is ignored. */
  binding: string
} & (
  | { status: 'loaded'; content: CodeWorkspaceContent }
  | { status: 'missing' | 'unreadable'; content: null }
)

export type CodeWorkspaceSlice = {
  codeWorkspaceByWorktreeId: Readonly<Record<string, CodeWorkspaceSnapshot>>
  setCodeWorkspaceSnapshot: (worktreeId: string, snapshot: CodeWorkspaceSnapshot) => void
}

export const createCodeWorkspaceSlice: StateCreator<AppState, [], [], CodeWorkspaceSlice> = (
  set
) => ({
  codeWorkspaceByWorktreeId: {},
  setCodeWorkspaceSnapshot: (worktreeId, snapshot) =>
    set((state) => {
      const current = state.codeWorkspaceByWorktreeId
      if (JSON.stringify(current[worktreeId]) === JSON.stringify(snapshot)) {
        return state
      }
      // Removed workspaces drop out on the next write, so the map never outgrows the live ones.
      const next: Record<string, CodeWorkspaceSnapshot> = {}
      for (const [id, existing] of Object.entries(current)) {
        if (id !== worktreeId && state.getKnownWorktreeById(id)) {
          next[id] = existing
        }
      }
      next[worktreeId] = snapshot
      return { codeWorkspaceByWorktreeId: next }
    })
})
