import { useCallback, useMemo, useState } from 'react'
import { useAppStore } from '@/store/index'
import {
  getWorkspaceExcludedPathsKey,
  parseWorkspaceExcludedPathsKey
} from '@/store/workspaces/excluded-paths/workspace-excluded-paths-selector'

const NO_PATHS: readonly string[] = []

/** The workspace's excluded paths and the toolbar toggle that shows them in the tree again. */
export function useWorkspaceExcludedFoldersReveal(worktreeId: string | null): {
  toolbarProps: {
    excludedFolderCount: number
    showExcludedFolders: boolean
    onToggleExcludedFolders: () => void
  }
  /** Kept out of the tree and of name matches. */
  hiddenPaths: readonly string[]
  /** Shown again, so their rows read as excluded. */
  revealedPaths: readonly string[]
} {
  // Not persisted: a revealed exclusion surviving a restart would read as broken.
  const [showExcludedFolders, setShowExcludedFolders] = useState(false)
  const excludedPathsKey = useAppStore((s) => getWorkspaceExcludedPathsKey(s, worktreeId))
  const excludedPaths = useMemo(
    () => parseWorkspaceExcludedPathsKey(excludedPathsKey),
    [excludedPathsKey]
  )
  const onToggleExcludedFolders = useCallback(() => setShowExcludedFolders((shown) => !shown), [])
  return {
    toolbarProps: {
      excludedFolderCount: excludedPaths.length,
      showExcludedFolders,
      onToggleExcludedFolders
    },
    hiddenPaths: showExcludedFolders ? NO_PATHS : excludedPaths,
    revealedPaths: showExcludedFolders ? excludedPaths : NO_PATHS
  }
}
