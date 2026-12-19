import type { TabGroupLayoutNode } from '../../../shared/workspace-layout/tab-groups/tab-types'

/** Which pane a tab currently sits in, for callers holding only its tab id. */
export function resolveGroupIdForTab(
  tabs: readonly { id: string; groupId: string }[],
  tabId: string | null | undefined
): string | null {
  return tabId ? (tabs.find((tab) => tab.id === tabId)?.groupId ?? null) : null
}

/**
 * Where an "open to the side" action should place its target, decided from the
 * layout alone so the rules are testable without a store. Callers own the two
 * effectful halves: creating the split when `groupId` is null, and opening into
 * the group they end up with.
 */
export type SideGroupPlacement = {
  sourceGroupId: string
  /** An existing pane to the side, or null when the caller must create a split. */
  groupId: string | null
}

function findFirstLeafGroupId(node: TabGroupLayoutNode): string | null {
  return node.type === 'leaf' ? node.groupId : findFirstLeafGroupId(node.first)
}

/**
 * Resolves the pane an "to the side" action originates from: what the caller
 * asked for, else the focused pane, else the worktree's first pane.
 */
export function resolveSideGroupSourceId(input: {
  requestedGroupId?: string | null
  activeGroupId?: string | null
  firstGroupId?: string | null
}): string | null {
  return input.requestedGroupId ?? input.activeGroupId ?? input.firstGroupId ?? null
}

/**
 * Finds an existing pane beside `sourceGroupId`, walking outward so a nested
 * split still resolves against its enclosing column.
 *
 * Why direction-aware: a plain sibling lookup returns the pane *below* a stacked
 * split, which is not "to the side" — the preview would land under the editor.
 */
export function findSideGroupId(
  node: TabGroupLayoutNode,
  sourceGroupId: string
): { containsSource: boolean; sideGroupId: string | null } {
  if (node.type === 'leaf') {
    return { containsSource: node.groupId === sourceGroupId, sideGroupId: null }
  }
  const first = findSideGroupId(node.first, sourceGroupId)
  if (first.containsSource) {
    return {
      containsSource: true,
      sideGroupId:
        first.sideGroupId ??
        (node.direction === 'horizontal' ? findFirstLeafGroupId(node.second) : null)
    }
  }
  const second = findSideGroupId(node.second, sourceGroupId)
  if (second.containsSource) {
    // Why: the source already sits in the right-hand column, so the pane to its
    // left is the established side pane — reuse it instead of splitting again.
    return {
      containsSource: true,
      sideGroupId:
        second.sideGroupId ??
        (node.direction === 'horizontal' ? findFirstLeafGroupId(node.first) : null)
    }
  }
  return { containsSource: false, sideGroupId: null }
}

/**
 * Full placement decision. Returns null when there is no pane to originate from,
 * which means the worktree has no groups yet and the caller should do nothing.
 */
export function resolveSideGroupPlacement(input: {
  layout: TabGroupLayoutNode | null
  requestedGroupId?: string | null
  activeGroupId?: string | null
  firstGroupId?: string | null
}): SideGroupPlacement | null {
  const sourceGroupId = resolveSideGroupSourceId(input)
  if (!sourceGroupId) {
    return null
  }
  const existing = input.layout ? findSideGroupId(input.layout, sourceGroupId).sideGroupId : null
  return { sourceGroupId, groupId: existing }
}
