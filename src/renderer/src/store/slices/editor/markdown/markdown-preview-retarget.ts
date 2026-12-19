import type { AppState } from '../../../types'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../../../../../shared/workspace-layout/layout-owner-switch'
import {
  afterPendingEntityTabs,
  hasPendingEntityTab
} from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { isEditorTabContentType } from '../tabs/editor-tab-content-type'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'

const MARKDOWN_PREVIEW_ID_PREFIX = 'markdown-preview::'

/**
 * Points the Markdown preview parked in `previewGroupId` at another source file. Opens the new
 * preview into that group, then closes the displaced tab; closing (not rekeying) keeps the
 * preview id derived from its source, and the tab close releases the old preview's content once
 * nothing else shows it. A no-op when the pane already previews that source.
 */
export function retargetMarkdownPreviewInGroup(
  get: () => AppState,
  workspaceId: string,
  previewGroupId: string,
  sourceFileId: string
): void {
  const state = get()
  const source = state.openFiles.find((file) => file.id === sourceFileId)
  const group = (state.groupsByWorktree[workspaceId] ?? []).find((g) => g.id === previewGroupId)
  const tabs = state.unifiedTabsByWorktree[workspaceId] ?? []
  const parked = tabs.find(
    (tab) =>
      tab.id === group?.activeTabId &&
      isEditorTabContentType(tab.contentType) &&
      tab.entityId.startsWith(MARKDOWN_PREVIEW_ID_PREFIX)
  )
  const nextPreviewId = `${MARKDOWN_PREVIEW_ID_PREFIX}${sourceFileId}`
  if (!source || !parked || parked.entityId === nextPreviewId) {
    return
  }
  const opened = state.openMarkdownPreview(
    {
      filePath: source.filePath,
      relativePath: source.relativePath,
      worktreeId: source.worktreeId,
      language: source.language,
      // Why never undefined: the preview would adopt the active runtime instead of the file's host.
      runtimeEnvironmentId:
        source.runtimeEnvironmentId !== undefined
          ? source.runtimeEnvironmentId
          : runtimeEnvironmentIdOrLocalUnlessTwin(state, source.worktreeId),
      externalSshTargetId: source.externalSshTargetId
    },
    { targetGroupId: previewGroupId, sourceFileId, placementWorkspaceId: workspaceId }
  )
  if (!opened) {
    return
  }
  const closeParked = (): void => {
    const current = get()
    const landed = (current.unifiedTabsByWorktree[workspaceId] ?? []).some(
      (tab) => tab.groupId === previewGroupId && tab.entityId === nextPreviewId
    )
    // Why: closing the only tab would collapse the split the user arranged.
    if (landed) {
      current.closeUnifiedTab(parked.id, {
        preserveWorktreeSelection: true,
        recordInteraction: false
      })
    }
  }
  if (ORCA_LAYOUT_OWNER_IS_MAIN && hasPendingEntityTab(workspaceId, nextPreviewId)) {
    afterPendingEntityTabs(workspaceId, nextPreviewId, closeParked)
  } else {
    closeParked()
  }
}
