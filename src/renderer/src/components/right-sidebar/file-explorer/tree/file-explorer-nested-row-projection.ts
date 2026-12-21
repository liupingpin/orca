import type { TreeNode } from './file-explorer-types'
import type { FileExplorerNestingOptions } from './use-file-explorer-nesting'
import {
  groupNestedFileNames,
  type CompiledFileNestingRule
} from '../../../../../../shared/file-listing/file-nesting-patterns'

/** One directory's file-nesting plan: the rows each nest parent absorbs, and every absorbed path. */
export type FileExplorerNestedRowGroups = {
  nestedRowsByParent: Map<string, TreeNode[]>
  nestedChildPaths: Set<string>
}

/** Groups a directory's already-visible rows by the nesting rules; null when nothing nests. */
export function getFileExplorerNestedRowGroups(
  rows: readonly TreeNode[],
  rules: readonly CompiledFileNestingRule[]
): FileExplorerNestedRowGroups | null {
  const nestedRowsByParent = getNestedRowsByParent(rows, rules)
  if (!nestedRowsByParent) {
    return null
  }
  return {
    nestedRowsByParent,
    nestedChildPaths: new Set([...nestedRowsByParent.values()].flat().map((row) => row.path))
  }
}

/** Emits a nest parent row, then its nested rows one level deeper when expanded; collapsed ones remember their parent. */
export function pushFileExplorerNestRows(
  parent: TreeNode,
  nestedRows: readonly TreeNode[],
  nesting: FileExplorerNestingOptions,
  pushRow: (row: TreeNode) => void,
  nestParentByCollapsedChild: Map<string, string>
): void {
  pushRow({ ...parent, nestedChildCount: nestedRows.length })
  const isNestExpanded = nesting.expandedParents.has(parent.path)
  for (const nestedRow of nestedRows) {
    if (isNestExpanded) {
      pushRow({ ...nestedRow, depth: nestedRow.depth + 1, isNestedChild: true })
    } else {
      nestParentByCollapsedChild.set(nestedRow.path, parent.path)
    }
  }
}

/** Rows that render expanded: folders plus expanded nest parents (which never enter expandedDirs). */
export function getFileExplorerRowExpandedPaths(
  expanded: Set<string>,
  nesting: FileExplorerNestingOptions | null
): Set<string> {
  return nesting?.expandedParents.size
    ? new Set([...expanded, ...nesting.expandedParents])
    : expanded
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
