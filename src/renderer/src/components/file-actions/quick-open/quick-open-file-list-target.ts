import { useMemo, useState } from 'react'
import { joinPath } from '@/lib/path'
import { useAppStore } from '@/store/index'
import {
  getWorkspaceSearchExcludedPathsKeyForRoot,
  parseWorkspaceExcludedPathsKey
} from '@/store/workspaces/excluded-paths/workspace-excluded-paths-selector'
import type { Worktree } from '../../../../../shared/worktree/types'
import {
  isWorkspaceExcludePatternEntry,
  isWorkspaceExcludedRelPath
} from '../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'
import { getNestedWorktreeExcludePaths } from './quick-open-nested-worktrees'

export type NestedWorktreeExcludeRequest = {
  paths: string[]
  key: string
  /** Workspace exclude patterns; hosts compare `paths` literally, so these filter the returned list. */
  patterns?: readonly string[]
}

export type RuntimeFileListTarget = {
  canList: boolean
  excludeRequest: NestedWorktreeExcludeRequest
  worktreePath: string | null
}

export function getRuntimeFileListTarget(
  worktreeId: string | null,
  worktreePath: string | null | undefined,
  repoWorktrees: readonly Worktree[],
  workspaceExcludedPaths: readonly string[] = []
): RuntimeFileListTarget {
  const resolvedWorktreePath = worktreePath ?? null
  if (!worktreeId || !resolvedWorktreePath) {
    return { canList: false, excludeRequest: { paths: [], key: '[]' }, worktreePath: null }
  }
  const nested = getNestedWorktreeExcludeRequest(worktreeId, resolvedWorktreePath, repoWorktrees)
  if (workspaceExcludedPaths.length === 0) {
    return { canList: true, excludeRequest: nested, worktreePath: resolvedWorktreePath }
  }
  const patterns = workspaceExcludedPaths.filter(isWorkspaceExcludePatternEntry)
  // Stored relative so a moved workspace keeps them; `joinPath` keeps the root's separator flavor.
  const paths = [
    ...nested.paths,
    ...workspaceExcludedPaths
      .filter((entry) => !isWorkspaceExcludePatternEntry(entry))
      .map((relative) => joinPath(resolvedWorktreePath, relative))
  ]
  return {
    canList: true,
    excludeRequest: { paths, patterns, key: JSON.stringify([paths, patterns]) },
    worktreePath: resolvedWorktreePath
  }
}

/** Search-scope workspace exclusions for a listing rooted at `listingRoot`. */
function useWorkspaceListingExcludedPaths(
  worktreeId: string | null,
  listingRoot: string | null
): readonly string[] {
  const key = useAppStore((state) =>
    getWorkspaceSearchExcludedPathsKeyForRoot(state, worktreeId, listingRoot)
  )
  return useMemo(() => parseWorkspaceExcludedPathsKey(key), [key])
}

export function useRuntimeFileListTarget(
  worktreeId: string | null,
  worktreePath: string | null,
  repoWorktrees: readonly Worktree[]
): RuntimeFileListTarget {
  const excludedPaths = useWorkspaceListingExcludedPaths(worktreeId, worktreePath)
  return useMemo(
    () => getRuntimeFileListTarget(worktreeId, worktreePath, repoWorktrees, excludedPaths),
    [excludedPaths, repoWorktrees, worktreeId, worktreePath]
  )
}

/** Drops listed files an exclude pattern hides; identical on local, SSH and runtime hosts. */
export function dropPatternExcludedFiles(
  files: string[],
  patterns: readonly string[] | undefined
): string[] {
  return patterns && patterns.length > 0
    ? files.filter((file) => !isWorkspaceExcludedRelPath(file, patterns))
    : files
}

export function getNestedWorktreeExcludeRequest(
  worktreeId: string | null,
  worktreePath: string | null,
  repoWorktrees: readonly Worktree[]
): NestedWorktreeExcludeRequest {
  if (!worktreeId || !worktreePath || repoWorktrees.length === 0) {
    return { paths: [], key: '[]' }
  }
  const paths = getNestedWorktreeExcludePaths(worktreeId, worktreePath, repoWorktrees)
  // JSON preserves newline-containing paths in stable dependency keys; pass the original path array to IPC.
  return { paths, key: JSON.stringify(paths) }
}

// Why: worktree metadata updates rebuild the request object; only a key change should restart scans.
export function useKeyedExcludeRequest(
  request: NestedWorktreeExcludeRequest
): NestedWorktreeExcludeRequest {
  const [keyed, setKeyed] = useState(request)
  if (keyed.key !== request.key) {
    setKeyed(request)
  }
  return keyed.key === request.key ? keyed : request
}
