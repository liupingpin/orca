import {
  isPendingRestoreFor,
  recordNavigationHistoryJump
} from '@/lib/editor/navigation/navigation-history-jump'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import type { AppState } from '../../../types'
import type { EditorGet, EditorSet } from '../types/editor-set-get'
import type { EditorSlice } from '../types/editor-slice'
import type { PendingEditorReveal } from '../types/pending-editor-reveal'

// Why: search hits, terminal/markdown links and Quick Open lines all reveal through here; callers
// that already record (definition, workspace symbols) land on `current` and record nothing new.
function recordRevealAsNavigationJump(state: AppState, reveal: PendingEditorReveal): void {
  const file = state.openFiles.find((candidate) =>
    reveal.fileId ? candidate.id === reveal.fileId : candidate.filePath === reveal.filePath
  )
  if (!file || file.mode !== 'edit' || isPendingRestoreFor(file.worktreeId, file.filePath)) {
    return
  }
  // The origin tab is usually gone by now, so the history's `current` slot serves as the origin.
  recordNavigationHistoryJump(null, {
    worktreeId: file.worktreeId,
    filePath: file.filePath,
    relativePath: file.relativePath,
    runtimeEnvironmentId:
      file.runtimeEnvironmentId !== undefined
        ? file.runtimeEnvironmentId
        : runtimeEnvironmentIdOrLocalUnlessTwin(state, file.worktreeId),
    line: reveal.line,
    column: reveal.column,
    mode: 'edit'
  })
}

export function createEditorRevealFocusState(
  set: EditorSet,
  get: EditorGet
): Pick<
  EditorSlice,
  | 'pendingEditorReveal'
  | 'setPendingEditorReveal'
  | 'pendingEditorFocusRequest'
  | 'consumeEditorFocusRequest'
  | 'pendingMarkdownAnchor'
  | 'setPendingMarkdownAnchor'
  | 'consumePendingMarkdownAnchor'
> {
  return {
    pendingEditorReveal: null,
    setPendingEditorReveal: (reveal) => {
      if (reveal) {
        recordRevealAsNavigationJump(get(), reveal)
      }
      set({ pendingEditorReveal: reveal })
    },
    pendingMarkdownAnchor: null,
    setPendingMarkdownAnchor: (pending) => set({ pendingMarkdownAnchor: pending }),
    consumePendingMarkdownAnchor: (pending) =>
      set((s) => (s.pendingMarkdownAnchor === pending ? { pendingMarkdownAnchor: null } : s)),
    pendingEditorFocusRequest: null,
    consumeEditorFocusRequest: (token) =>
      set((s) =>
        s.pendingEditorFocusRequest?.token === token ? { pendingEditorFocusRequest: null } : s
      )
  }
}
