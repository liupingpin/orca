import { areSameFilePaths } from './definition-candidate-ranking'
import { editorNavigationHistory, type EditorNavigationLocation } from './navigation-history'

let pendingRestoreTimer: number | null = null
let pendingRestoreScope: { worktreeId: string; filePath: string } | null = null

export function clearPendingNavigationRestore(): void {
  pendingRestoreScope = null
  if (pendingRestoreTimer !== null) {
    window.clearTimeout(pendingRestoreTimer)
    pendingRestoreTimer = null
  }
}

export function beginCrossFileRestore(worktreeId: string, filePath: string): void {
  clearPendingNavigationRestore()
  pendingRestoreScope = { worktreeId, filePath }
  // Safety expiry in case the target editor was already mounted and no reveal callback fired.
  pendingRestoreTimer = window.setTimeout(() => {
    clearPendingNavigationRestore()
  }, 500)
}

export function isPendingRestoreFor(worktreeId: string, filePath: string): boolean {
  return (
    pendingRestoreScope !== null &&
    pendingRestoreScope.worktreeId === worktreeId &&
    areSameFilePaths(pendingRestoreScope.filePath, filePath)
  )
}

export function isPendingRestoreInWorktree(worktreeId: string): boolean {
  return pendingRestoreScope?.worktreeId === worktreeId
}

/** Records an explicit jump (e.g. Go to Definition / Peek navigation) from origin to destination. */
export function recordNavigationHistoryJump(
  origin: EditorNavigationLocation | null,
  destination: EditorNavigationLocation
): void {
  if (editorNavigationHistory.isRestoring()) {
    return
  }
  clearPendingNavigationRestore()
  if (origin) {
    editorNavigationHistory.record(origin)
  }
  editorNavigationHistory.record(destination, { forceNewEntry: true })
}
