import { useMemo } from 'react'
import type { SourceControlPanelViewState } from '../panel/use-panel-view-state'
import type { SourceControlFileProjection } from './use-file-projection'

/** Paths of the branch-compare or picked commit's rows the user can currently see. */
export function useVisibleBranchPaths({
  scopeCommitOid,
  collapsedSections,
  sourceControlViewMode,
  visibleBranchTreeRows,
  filteredBranchEntries
}: {
  scopeCommitOid: string | null
  collapsedSections: Set<string>
  sourceControlViewMode: SourceControlPanelViewState['sourceControlViewMode']
  visibleBranchTreeRows: SourceControlFileProjection['visibleBranchTreeRows']
  filteredBranchEntries: SourceControlFileProjection['filteredBranchEntries']
}): Set<string> {
  return useMemo(() => {
    const paths = new Set<string>()
    if (collapsedSections.has(scopeCommitOid ? 'commit' : 'branch')) {
      return paths
    }
    if (sourceControlViewMode === 'tree') {
      for (const node of visibleBranchTreeRows) {
        if (node.type === 'file') {
          paths.add(node.entry.path)
        }
      }
    } else {
      for (const entry of filteredBranchEntries) {
        paths.add(entry.path)
      }
    }
    return paths
  }, [
    scopeCommitOid,
    collapsedSections,
    sourceControlViewMode,
    visibleBranchTreeRows,
    filteredBranchEntries
  ])
}
