// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import { parseGitignoreStyleRules } from '../../../../../../shared/source-control/review/gitignore-style-rules'
import { useSourceControlFileProjection } from './use-file-projection'

const ENTRIES: GitStatusEntry[] = [
  { path: 'src/app.ts', status: 'modified', area: 'unstaged' },
  { path: 'Art/icon.png', status: 'added', area: 'staged' },
  { path: 'gen/api.pb.go', status: 'untracked', area: 'untracked' },
  {
    path: 'gen/conflict.pb.go',
    status: 'modified',
    area: 'unstaged',
    conflictKind: 'both_modified',
    conflictStatus: 'unresolved'
  }
]
const BRANCH_ENTRIES: GitBranchChangeEntry[] = [
  { path: 'src/lib.ts', status: 'modified' },
  { path: 'Art/bg.png', status: 'modified' }
]
const RULES = parseGitignoreStyleRules('*.png\n*.pb.go\n')

function project(reviewIgnoreRules: ReturnType<typeof parseGitignoreStyleRules> | null) {
  return renderHook(() =>
    useSourceControlFileProjection({
      entries: ENTRIES,
      branchEntries: BRANCH_ENTRIES,
      filterQuery: '',
      sourceControlGroupOrder: ['staged', 'unstaged'],
      activeWorktreeId: 'wt',
      worktreePath: '/repo',
      isFolder: false,
      collapsedTreeDirs: new Set(),
      expandedSubmoduleKeys: new Set(),
      submoduleStatusByKey: {},
      sourceControlViewMode: 'list',
      collapsedSections: new Set(),
      reviewIgnoreRules
    })
  ).result.current
}

const paths = (entries: readonly { path: string }[]): string[] => entries.map((e) => e.path)

describe('useSourceControlFileProjection with .reviewignore', () => {
  it('hides matched rows from display but keeps grouped intact for commits', () => {
    const result = project(RULES)
    expect(paths(result.reviewScopedGrouped.staged)).toEqual([])
    expect(paths(result.reviewScopedGrouped.untracked)).toEqual([])
    expect(paths(result.reviewScopedGrouped.unstaged)).toContain('src/app.ts')
    expect(paths(result.filteredBranchEntries)).toEqual(['src/lib.ts'])
    expect(paths(result.grouped.staged)).toEqual(['Art/icon.png'])
    expect(result.reviewIgnoredCount).toBe(3)
  })

  it('never hides an unresolved conflict', () => {
    expect(paths(project(RULES).reviewScopedGrouped.unstaged)).toContain('gen/conflict.pb.go')
  })

  it('shows everything without rules', () => {
    const result = project(null)
    expect(result.reviewIgnoredCount).toBe(0)
    expect(result.reviewScopedGrouped).toBe(result.grouped)
    expect(paths(result.filteredBranchEntries)).toHaveLength(2)
  })
})
