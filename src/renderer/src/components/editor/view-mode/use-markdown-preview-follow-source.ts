import { useEffect } from 'react'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { editorViewTab } from '@/store/slices/editor/tabs/editor-view-placement'
import { retargetMarkdownPreviewInGroup } from '@/store/slices/editor/markdown/markdown-preview-retarget'
import { findSideGroupId } from '@/lib/side-group-placement'
import { resolveMarkdownPreviewFollowTarget } from './markdown-preview-follow-target'

/**
 * Keeps a side preview pointed at the Markdown file the pane beside it shows. It runs in the
 * preview's own pane, so following pauses while that pane shows something else and resumes when
 * the preview is back. The pairing comes from the layout: findSideGroupId is symmetric, so the
 * preview finds the editor the way the editor found the side to open into.
 */
function isFollowTuple(value: unknown): value is [string, string, string] {
  return (
    Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'string')
  )
}

export function useMarkdownPreviewFollowSource(
  activeFile: OpenFile,
  activeViewStateId: string | null | undefined
): void {
  const isPreviewTab = activeFile.mode === 'markdown-preview'
  const currentSourceFileId = activeFile.markdownPreviewSourceFileId ?? null

  const follow = useAppStore((state) => {
    if (!isPreviewTab) {
      return null
    }
    const tab = editorViewTab(state, activeFile.id, activeViewStateId)
    const layout = tab ? state.layoutByWorktree[tab.worktreeId] : undefined
    if (!tab || !layout) {
      return null
    }
    const sourceGroupId = findSideGroupId(layout, tab.groupId).sideGroupId
    if (!sourceGroupId) {
      return null
    }
    const tabs = state.unifiedTabsByWorktree[tab.worktreeId] ?? []
    const target = resolveMarkdownPreviewFollowTarget({
      sourceGroup: (state.groupsByWorktree[tab.worktreeId] ?? []).find(
        (group) => group.id === sourceGroupId
      ),
      tabsById: new Map(tabs.map((candidate) => [candidate.id, candidate])),
      openFilesById: new Map(state.openFiles.map((file) => [file.id, file]))
    })
    // A string, so the selector result stays stable between unrelated store writes.
    return target ? JSON.stringify([tab.worktreeId, tab.groupId, target]) : null
  })

  useEffect(() => {
    if (!follow) {
      return
    }
    const parsed: unknown = JSON.parse(follow)
    if (!isFollowTuple(parsed)) {
      return
    }
    const [workspaceId, previewGroupId, targetFileId] = parsed
    if (targetFileId !== currentSourceFileId) {
      retargetMarkdownPreviewInGroup(
        useAppStore.getState,
        workspaceId,
        previewGroupId,
        targetFileId
      )
    }
  }, [follow, currentSourceFileId])
}
