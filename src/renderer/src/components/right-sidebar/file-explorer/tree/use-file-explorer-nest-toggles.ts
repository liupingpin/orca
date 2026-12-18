import { useCallback } from 'react'
import { useAppStore } from '@/store/index'
import type { FileExplorerRowProjection } from './file-explorer-row-projection'
import type { TreeNode } from './file-explorer-types'

/** Chevron and keyboard toggles for file-nesting parents, kept out of expandedDirs. */
export function useFileExplorerNestToggles(
  activeWorktreeId: string | null,
  rowProjection: FileExplorerRowProjection,
  toggleDir: (worktreeId: string, dirPath: string) => void
): {
  toggleNestedRow: (node: TreeNode) => void
  toggleRowForKeys: (worktreeId: string, path: string) => void
} {
  const toggleNestParent = useAppStore((s) => s.toggleNestParent)
  const toggleNestedRow = useCallback(
    (node: TreeNode) => {
      if (activeWorktreeId) {
        toggleNestParent(activeWorktreeId, node.path)
      }
    },
    [activeWorktreeId, toggleNestParent]
  )
  // Keyboard Left/Right reach nest parents too; those must never land in expandedDirs.
  const toggleRowForKeys = useCallback(
    (worktreeId: string, path: string) => {
      if (rowProjection.getRowByPath(path)?.nestedChildCount) {
        toggleNestParent(worktreeId, path)
      } else {
        toggleDir(worktreeId, path)
      }
    },
    [rowProjection, toggleDir, toggleNestParent]
  )
  return { toggleNestedRow, toggleRowForKeys }
}
