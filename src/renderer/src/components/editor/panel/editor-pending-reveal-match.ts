import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { PendingEditorReveal } from '@/store/slices/editor/types/pending-editor-reveal'

/** Mirror Monaco's reveal completion for viewers that consume a pending reveal themselves. */
export function finishPendingEditorReveal(reveal: PendingEditorReveal): void {
  reveal.onApplied?.()
  const store = useAppStore.getState()
  // A newer request may have replaced this one while the viewer applied it.
  if (store.pendingEditorReveal === reveal) {
    store.setPendingEditorReveal(null)
  }
}

export function matchesPendingEditorReveal(
  reveal: PendingEditorReveal | null,
  file: Pick<OpenFile, 'id' | 'filePath'>,
  viewStateId: string
): reveal is PendingEditorReveal {
  if (!reveal || (reveal.viewStateId && reveal.viewStateId !== viewStateId)) {
    return false
  }
  return reveal.fileId ? reveal.fileId === file.id : reveal.filePath === file.filePath
}
