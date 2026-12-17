// A cold-restored pane has no PTY to ask, so the last known shell cwd lives in the layout snapshot.
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'
import type { PaneCwdMap } from '../layout/split/resolve-split-cwd'
import { mergeCapturedLeafState } from '../snapshots/merge-captured-leaf-state'

type LeafPane = { id: number; leafId: string }

/** Live local cwds keyed by leaf; panes with no tracked cwd are left out rather than blanked. */
export function collectPaneCwdsByLeafId(
  panes: readonly LeafPane[],
  paneCwdMap: PaneCwdMap,
  isLocalPane: (paneId: number) => boolean
): Record<string, string> {
  const cwdsByLeafId: Record<string, string> = {}
  for (const pane of panes) {
    const cwd = paneCwdMap.get(pane.id)?.cwd.trim()
    if (cwd && isLocalPane(pane.id)) {
      cwdsByLeafId[pane.leafId] = cwd
    }
  }
  return cwdsByLeafId
}

/** Writes live cwds over the prior snapshot's, so a layout-only save cannot drop a known cwd. */
export function applyPaneCwdsToLayout(
  layout: TerminalLayoutSnapshot,
  args: {
    prior: Record<string, string> | undefined
    panes: readonly LeafPane[]
    paneCwdMap: PaneCwdMap
    isLocalPane: (paneId: number) => boolean
    currentLeafIds: ReadonlySet<string>
  }
): void {
  const merged = mergeCapturedLeafState({
    prior: args.prior,
    fresh: collectPaneCwdsByLeafId(args.panes, args.paneCwdMap, args.isLocalPane),
    currentLeafIds: args.currentLeafIds
  })
  if (Object.keys(merged).length > 0) {
    layout.cwdsByLeafId = merged
  } else {
    delete layout.cwdsByLeafId
  }
}

/**
 * Spawn cwd for a pane: split inheritance, then the leaf's saved cwd. Null leaves the tab's
 * startup cwd (tab.startupCwd, else the workspace root) in charge. Main falls back to the
 * workspace root when the saved folder no longer exists.
 */
export function resolveRestoredPaneCwd(args: {
  cwdsByLeafId: Record<string, string> | undefined
  leafId: string
  inheritsSplitCwd: boolean
  isLocalWorktree: boolean
}): string | null {
  if (args.inheritsSplitCwd || !args.isLocalWorktree) {
    return null
  }
  const cwd = args.cwdsByLeafId?.[args.leafId]?.trim()
  return cwd ? cwd : null
}
