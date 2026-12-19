import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { resolveSideGroupPlacement, type SideGroupPlacement } from '@/lib/side-group-placement'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'

type SidePlacementState = Pick<
  AppState,
  'layoutByWorktree' | 'activeGroupIdByWorktree' | 'groupsByWorktree'
>

/** Where a side preview lands: the pane beside the source, or null when a split must be made. */
export function markdownPreviewSidePlacement(
  state: SidePlacementState,
  workspaceId: string,
  sourceGroupId: string | null | undefined
): SideGroupPlacement | null {
  return resolveSideGroupPlacement({
    layout: state.layoutByWorktree[workspaceId] ?? null,
    requestedGroupId: sourceGroupId ?? null,
    activeGroupId: state.activeGroupIdByWorktree[workspaceId] ?? null,
    firstGroupId: state.groupsByWorktree[workspaceId]?.[0]?.id ?? null
  })
}

/**
 * Rendered Markdown in the pane beside its source (a diff or an editor tab), reusing that pane
 * before splitting. Direction-aware: the pane below a stacked split is not "to the side".
 */
export function openMarkdownPreviewToSide(params: {
  filePath: string
  relativePath: string
  worktreeId: string
  runtimeEnvironmentId?: string | null
  sourceGroupId: string | null
  placementWorkspaceId?: string
  /**
   * The editor tab's file. When given the preview renders that tab's draft, the source pane is
   * switched to Source and keeps focus, so the user goes on writing beside the preview.
   */
  sourceFileId?: string
}): void {
  const state = useAppStore.getState()
  const worktreeId = params.placementWorkspaceId ?? params.worktreeId
  const side = markdownPreviewSidePlacement(state, worktreeId, params.sourceGroupId)
  if (!side) {
    return
  }
  // Why: an id naming no group falls back to the first group, which reads as a dead button,
  // so the split is made first and its id is always real.
  const targetGroupId =
    side.groupId ??
    state.createEmptySplitGroup(worktreeId, side.sourceGroupId, 'right', { activate: false })
  if (!targetGroupId) {
    return
  }
  if (params.sourceFileId) {
    // Why: the side pane is the rendered view; the source pane should be the raw text beside
    // it. Rich mode also publishes no source lines, so scroll sync would have nothing to follow.
    state.setMarkdownViewMode(params.sourceFileId, 'source')
  }
  state.openMarkdownPreview(
    {
      filePath: params.filePath,
      relativePath: params.relativePath,
      worktreeId: params.worktreeId,
      // Why never undefined: the preview would adopt the active runtime instead of the file's own host.
      runtimeEnvironmentId:
        params.runtimeEnvironmentId !== undefined
          ? params.runtimeEnvironmentId
          : runtimeEnvironmentIdOrLocalUnlessTwin(state, params.worktreeId),
      language: 'markdown'
    },
    {
      targetGroupId,
      placementWorkspaceId: worktreeId,
      ...(params.sourceFileId ? { sourceFileId: params.sourceFileId } : {})
    }
  )
  if (params.sourceFileId) {
    // Why: opening the preview activates its pane; without this the caret leaves the document.
    useAppStore.getState().focusGroup(worktreeId, side.sourceGroupId)
  }
}

/** True when this source's preview already sits in the pane beside it, for a pressed button state. */
export function isMarkdownPreviewOpenToSide(
  state: SidePlacementState & Pick<AppState, 'unifiedTabsByWorktree'>,
  sourceFileId: string,
  workspaceId: string,
  sourceGroupId: string | null | undefined
): boolean {
  const sideGroupId = markdownPreviewSidePlacement(state, workspaceId, sourceGroupId)?.groupId
  if (!sideGroupId) {
    return false
  }
  const previewFileId = `markdown-preview::${sourceFileId}`
  return (state.unifiedTabsByWorktree[workspaceId] ?? []).some(
    (tab) => tab.groupId === sideGroupId && tab.entityId === previewFileId
  )
}
