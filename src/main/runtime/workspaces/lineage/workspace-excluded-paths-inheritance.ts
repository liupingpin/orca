import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { HostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import { normalizeWorkspaceExcludedPaths } from '../../../../shared/workspace/excluded-paths/workspace-excluded-paths'

type ExcludedPathsStore = {
  getWorktreeMetaForHost?(
    worktreeId: string,
    hostId: HostWorktreeTarget['hostId']
  ): WorktreeMeta | undefined
  setWorktreeMeta(target: HostWorktreeTarget, meta: Partial<WorktreeMeta>): WorktreeMeta
}

/**
 * Seed a new workspace's exclude list with a copy of its parent's; the two diverge afterwards.
 * Only seeds a child that has none, so a retried create cannot resurrect entries the user removed.
 */
export function inheritWorkspaceExcludedPaths(
  store: ExcludedPathsStore,
  child: HostWorktreeTarget,
  parent: HostWorktreeTarget
): string[] {
  if (child.hostId !== parent.hostId || child.id === parent.id) {
    return []
  }
  const inherited = normalizeWorkspaceExcludedPaths(
    store.getWorktreeMetaForHost?.(parent.id, parent.hostId)?.excludedPaths
  )
  if (inherited.length === 0) {
    return []
  }
  const existing = store.getWorktreeMetaForHost?.(child.id, child.hostId)?.excludedPaths
  if (existing !== undefined && existing.length > 0) {
    return []
  }
  store.setWorktreeMeta(child, { excludedPaths: inherited })
  return inherited
}
