import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { isDotfileRelativePath } from './file-explorer-entries'
import type { DirCache, TreeNode } from './file-explorer-types'
import {
  createFileExplorerRowProjectionFromParts,
  type FileExplorerRowProjection
} from './file-explorer-row-projection'
import {
  buildIgnoredSet,
  isPathIgnored
} from '../../../../../../shared/git/status/git-path-decoration'
import { useFileExplorerIgnoredPaths } from './use-file-explorer-ignored-paths'
import { isWorkspaceExcludedRelPath } from '../../../../../../shared/workspace/excluded-paths/workspace-excluded-paths'
import {
  useFileExplorerNesting,
  type FileExplorerNestingOptions
} from './use-file-explorer-nesting'
import {
  groupNestedFileNames,
  type CompiledFileNestingRule
} from '../../../../../../shared/file-listing/file-nesting-patterns'

const EMPTY_RELATIVE_PATHS: string[] = []

type VisibleFileExplorerRowProjectionOptions = {
  ignoredSet: Set<string>
  showDotfiles: boolean
  showGitIgnoredFiles: boolean
  /** Workspace-relative excluded entries; empty while revealed. */
  excludedPaths?: readonly string[]
  /** File nesting rules and expanded nest parents; null disables nesting. */
  nesting?: FileExplorerNestingOptions | null
}

type VisibleFileExplorerRowProjectionInput = {
  dirCache: Record<string, DirCache>
  expanded: Set<string>
  worktreePath: string | null
  displayRootPath?: string | null
}

/** Collects worktree-relative paths beneath the displayed root, respecting expanded folders and dotfile visibility. */
export function getFileExplorerIgnoredQueryRelativePaths(
  input: VisibleFileExplorerRowProjectionInput,
  showDotfiles: boolean
): string[] {
  const { dirCache, expanded, worktreePath, displayRootPath = worktreePath } = input
  if (!worktreePath) {
    return []
  }

  const relativePaths: string[] = []
  const visitChildren = (parentPath: string): void => {
    const cached = dirCache[parentPath]
    if (!cached?.children) {
      return
    }
    for (const row of cached.children) {
      if (!showDotfiles && isDotfileRelativePath(row.relativePath, worktreePath)) {
        continue
      }
      relativePaths.push(row.relativePath)
      if (row.isDirectory && expanded.has(row.path)) {
        visitChildren(row.path)
      }
    }
  }
  if (displayRootPath) {
    visitChildren(displayRootPath)
  }
  return relativePaths
}

/** Projects the displayed subtree without rebasing row paths, including when filename filtering synthesizes nodes. */
export function createVisibleFileExplorerRowProjection(
  input: VisibleFileExplorerRowProjectionInput,
  options: VisibleFileExplorerRowProjectionOptions
): FileExplorerRowProjection {
  const { dirCache, expanded, worktreePath, displayRootPath = worktreePath } = input
  const visibleFlatRows: TreeNode[] = []
  const rowsByPath = new Map<string, TreeNode>()
  if (!worktreePath) {
    return createFileExplorerRowProjectionFromParts(visibleFlatRows, rowsByPath)
  }
  const shouldHideRow = (row: TreeNode): boolean => {
    if (!options.showDotfiles && isDotfileRelativePath(row.relativePath, worktreePath)) {
      return true
    }
    // An excluded folder is never expanded into, so hiding it hides its subtree.
    if (
      isWorkspaceExcludedRelPath(row.relativePath, options.excludedPaths ?? EMPTY_RELATIVE_PATHS)
    ) {
      return true
    }
    return !options.showGitIgnoredFiles && isPathIgnored(options.ignoredSet, row.relativePath)
  }

  const nestParentByCollapsedChild = new Map<string, string>()
  const pushRow = (row: TreeNode): void => {
    visibleFlatRows.push(row)
    rowsByPath.set(row.path, row)
  }

  const visitChildren = (parentPath: string): void => {
    const cached = dirCache[parentPath]
    if (!cached?.children) {
      return
    }
    const rows = cached.children.filter((row) => !shouldHideRow(row))
    // Grouped after hiding, so a hidden child never leaves a dangling chevron.
    const nesting = options.nesting ?? null
    const nestedRowsByParent = nesting ? getNestedRowsByParent(rows, nesting.rules) : null
    const nestedChildPaths = nestedRowsByParent
      ? new Set([...nestedRowsByParent.values()].flat().map((row) => row.path))
      : null
    for (const row of rows) {
      if (nestedChildPaths?.has(row.path)) {
        continue
      }
      const nestedRows = nestedRowsByParent?.get(row.path)
      if (!nesting || !nestedRows) {
        pushRow(row)
        if (row.isDirectory && expanded.has(row.path)) {
          visitChildren(row.path)
        }
        continue
      }
      pushRow({ ...row, nestedChildCount: nestedRows.length })
      const isNestExpanded = nesting.expandedParents.has(row.path)
      for (const nestedRow of nestedRows) {
        if (isNestExpanded) {
          pushRow({ ...nestedRow, depth: nestedRow.depth + 1, isNestedChild: true })
        } else {
          nestParentByCollapsedChild.set(nestedRow.path, row.path)
        }
      }
    }
  }
  if (displayRootPath) {
    visitChildren(displayRootPath)
  }

  return createFileExplorerRowProjectionFromParts(
    visibleFlatRows,
    rowsByPath,
    nestParentByCollapsedChild
  )
}

function getNestedRowsByParent(
  rows: readonly TreeNode[],
  rules: readonly CompiledFileNestingRule[]
): Map<string, TreeNode[]> | null {
  const files = rows.filter((row) => !row.isDirectory)
  const groups = groupNestedFileNames(
    files.map((row) => row.name),
    rules
  )
  if (groups.childrenByParent.size === 0) {
    return null
  }
  const fileByName = new Map(files.map((row) => [row.name, row]))
  const nestedRowsByParent = new Map<string, TreeNode[]>()
  for (const [parentName, childNames] of groups.childrenByParent) {
    const parent = fileByName.get(parentName)
    const children = childNames.flatMap((name) => fileByName.get(name) ?? [])
    if (parent && children.length > 0) {
      nestedRowsByParent.set(parent.path, children)
    }
  }
  return nestedRowsByParent.size > 0 ? nestedRowsByParent : null
}

function relativePathListsEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false
    }
  }
  return true
}

/** Retain equal path-list identity across dirCache wave commits to avoid repeated uncancellable whole-tree ignore queries. */
function useContentStableRelativePaths(relativePaths: string[]): string[] {
  const prevRef = useRef<string[] | null>(null)
  const prev = prevRef.current
  // Publish the returned stable identity; publishing input leaves a one-commit lag that recreates wave churn.
  const stable = prev && relativePathListsEqual(prev, relativePaths) ? prev : relativePaths
  // Publish after commit to keep render pure; new lists may lose stability, never freshness.
  useEffect(() => {
    prevRef.current = stable
  }, [stable])
  return stable
}

/** Combines scoped rows with host-aware ignore checks while retaining worktree-relative Git query paths. */
export function useFileExplorerVisibleRowProjection(
  activeWorktreeId: string | null,
  worktreePath: string | null,
  dirCache: Record<string, DirCache>,
  expanded: Set<string>,
  activeRepoSupportsGit: boolean,
  showDotfiles: boolean,
  displayRootPath: string | null = worktreePath,
  excludedPaths: readonly string[] = EMPTY_RELATIVE_PATHS
): {
  rowProjection: FileExplorerRowProjection
  ignoredByRelativePath: Set<string>
  showGitIgnoredFiles: boolean
  /** Paths whose rows render expanded: folders and nest parents. */
  rowExpandedPaths: Set<string>
  toggleGitIgnoredFiles: () => void
} {
  const nesting = useFileExplorerNesting(activeWorktreeId)
  const showGitIgnoredFiles = useAppStore((s) => s.settings?.showGitIgnoredFiles ?? true)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const rebuiltRelativePaths = useMemo(
    () =>
      activeRepoSupportsGit
        ? getFileExplorerIgnoredQueryRelativePaths(
            { dirCache, expanded, worktreePath, displayRootPath },
            showDotfiles
          )
        : EMPTY_RELATIVE_PATHS,
    [activeRepoSupportsGit, dirCache, expanded, showDotfiles, worktreePath, displayRootPath]
  )
  const relativePaths = useContentStableRelativePaths(rebuiltRelativePaths)
  const canLoadIgnoredPaths =
    activeRepoSupportsGit &&
    Boolean(activeWorktreeId) &&
    Boolean(worktreePath) &&
    relativePaths.length > 0
  const effectiveIgnoredPaths = useFileExplorerIgnoredPaths({
    activeWorktreeId,
    canLoadIgnoredPaths,
    relativePaths,
    shouldDebounceIgnoredQuery: false,
    worktreePath
  })
  const ignoredSet = useMemo(
    () => buildIgnoredSet(effectiveIgnoredPaths, worktreePath),
    [effectiveIgnoredPaths, worktreePath]
  )
  const rowProjection = useMemo(
    () =>
      createVisibleFileExplorerRowProjection(
        { dirCache, expanded, worktreePath, displayRootPath },
        {
          ignoredSet,
          showDotfiles,
          showGitIgnoredFiles,
          excludedPaths,
          nesting
        }
      ),
    [
      dirCache,
      excludedPaths,
      expanded,
      ignoredSet,
      nesting,
      showDotfiles,
      showGitIgnoredFiles,
      worktreePath,
      displayRootPath
    ]
  )
  const rowExpandedPaths = useMemo(
    () =>
      nesting?.expandedParents.size ? new Set([...expanded, ...nesting.expandedParents]) : expanded,
    [expanded, nesting]
  )
  const ignoredByRelativePath = useMemo(
    () => (showGitIgnoredFiles ? ignoredSet : new Set<string>()),
    [ignoredSet, showGitIgnoredFiles]
  )
  const toggleGitIgnoredFiles = useCallback(() => {
    void updateSettings({ showGitIgnoredFiles: !showGitIgnoredFiles })
  }, [showGitIgnoredFiles, updateSettings])

  return {
    rowProjection,
    ignoredByRelativePath,
    showGitIgnoredFiles,
    rowExpandedPaths,
    toggleGitIgnoredFiles
  }
}
