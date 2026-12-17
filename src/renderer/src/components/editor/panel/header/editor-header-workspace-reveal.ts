import type { OpenFile } from '@/store/slices/editor/types/open-file'

type RevealableFile = Pick<OpenFile, 'mode' | 'diffSource' | 'externalSshTargetId'>

/**
 * Whether the tab has one concrete explorer row to jump to. Combined diffs and conflict review
 * carry the worktree root in `filePath`, virtual tabs have no file, and external SSH files sit
 * outside the tree the explorer renders.
 */
export function canRevealEditorFileInWorkspace(file: RevealableFile): boolean {
  if (file.externalSshTargetId) {
    return false
  }
  if (file.mode === 'diff') {
    return (
      file.diffSource !== undefined &&
      file.diffSource !== 'combined-all' &&
      file.diffSource !== 'combined-uncommitted' &&
      file.diffSource !== 'combined-branch' &&
      file.diffSource !== 'combined-commit'
    )
  }
  return file.mode === 'edit' || file.mode === 'markdown-preview'
}
