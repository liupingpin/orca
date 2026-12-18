import { useAppStore } from '@/store/index'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import type { PaneSpawnHints } from '@/lib/pane-manager/pane-manager-types'
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'
import { resolveRestoredPaneCwd } from './pane-cwd-persistence'
import { isLocalCwdWorktree } from './pane-cwd-locality'

/** The cwd a new pane spawns in, ahead of the tab's startup cwd: its split source, else its saved cwd. */
export function resolvePaneSpawnCwd(args: {
  layout: TerminalLayoutSnapshot | undefined
  leafId: string
  worktreeId: string
  spawnHints: PaneSpawnHints | undefined
}): string | undefined {
  const { layout, leafId, worktreeId, spawnHints } = args
  if (spawnHints?.cwd) {
    return spawnHints.cwd
  }
  if (!layout?.cwdsByLeafId?.[leafId]) {
    return undefined
  }
  const restored = resolveRestoredPaneCwd({
    cwdsByLeafId: layout.cwdsByLeafId,
    leafId,
    inheritsSplitCwd: Boolean(spawnHints?.cwdPromise),
    isLocalWorktree: isLocalCwdWorktree({
      executionHostId: getExecutionHostIdForWorktree(useAppStore.getState(), worktreeId),
      connectionId: getConnectionId(worktreeId)
    })
  })
  return restored ?? undefined
}
