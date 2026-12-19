import { useCallback } from 'react'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { editorViewPlacement } from '@/store/slices/editor/tabs/editor-view-placement'
import {
  isMarkdownPreviewOpenToSide,
  openMarkdownPreviewToSide
} from '@/lib/files/open/markdown-preview-to-side'
import { useMarkdownPreviewFollowSource } from './use-markdown-preview-follow-source'

/** Opens this editor tab's Markdown preview in the pane beside it; the shortcut and header share it. */
export function openEditorMarkdownPreviewToSide(
  file: OpenFile,
  viewStateId: string | null | undefined
): void {
  const placement = editorViewPlacement(useAppStore.getState(), file, viewStateId)
  openMarkdownPreviewToSide({
    filePath: file.filePath,
    relativePath: file.relativePath,
    worktreeId: file.worktreeId,
    runtimeEnvironmentId: file.runtimeEnvironmentId,
    sourceGroupId: placement.targetGroupId ?? null,
    placementWorkspaceId: placement.placementWorkspaceId,
    sourceFileId: file.id
  })
}

/**
 * The split-preview entry points of one pane. The pane's own tab — not the workspace's focused
 * pane — decides which side the preview opens on.
 */
export function useMarkdownPreviewSideSplit(
  activeFile: OpenFile,
  activeViewStateId: string | null | undefined
): { isOpenToSide: boolean; openToSide: () => void } {
  // A side preview is only useful while it tracks the editor beside it.
  useMarkdownPreviewFollowSource(activeFile, activeViewStateId)
  const isOpenToSide = useAppStore((state) => {
    if (activeFile.mode !== 'edit') {
      return false
    }
    const placement = editorViewPlacement(state, activeFile, activeViewStateId)
    return isMarkdownPreviewOpenToSide(
      state,
      activeFile.id,
      placement.placementWorkspaceId,
      placement.targetGroupId
    )
  })
  const openToSide = useCallback(
    () => openEditorMarkdownPreviewToSide(activeFile, activeViewStateId),
    [activeFile, activeViewStateId]
  )
  return { isOpenToSide, openToSide }
}
