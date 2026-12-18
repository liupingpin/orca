import { useMemo } from 'react'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { GitStatusEntry } from '../../../../../../shared/git/status/git-status-types'
import {
  isIgnoredByGitignoreStyleRules,
  type GitignoreStyleRule
} from '../../../../../../shared/source-control/review/gitignore-style-rules'
import type { SourceControlEntryGroups } from '../../../../../../shared/source-control/listing/source-control-section-order'
import type { SourceControlChangeScope } from '../panel/change-scope'

export type ReviewScopedEntries = {
  /** `grouped` minus `.reviewignore` matches in review view; display and AI review only. */
  reviewScopedGrouped: SourceControlEntryGroups
  reviewScopedBranchEntries: GitBranchChangeEntry[]
  reviewIgnoredCount: number
}

function isReviewIgnored(path: string, rules: readonly GitignoreStyleRule[]): boolean {
  // Why: git paths are case-sensitive on every host; `.reviewignore` spells case with `[Ll]`.
  return isIgnoredByGitignoreStyleRules(path, rules, false)
}

function groupedCount(groups: SourceControlEntryGroups): number {
  return groups.staged.length + groups.unstaged.length + groups.untracked.length
}

/** Hides `.reviewignore` matches from the shown rows; staging and commits still act on `grouped`. */
export function useReviewScopedEntries({
  grouped,
  sortedBranchEntries,
  changeScopeKind,
  reviewIgnoreRules
}: {
  grouped: SourceControlEntryGroups
  sortedBranchEntries: GitBranchChangeEntry[]
  changeScopeKind: SourceControlChangeScope['kind'] | undefined
  /** Null outside review view or when the worktree has no `.reviewignore`. */
  reviewIgnoreRules: readonly GitignoreStyleRule[] | null
}): ReviewScopedEntries {
  const reviewScopedGrouped = useMemo(() => {
    if (!reviewIgnoreRules) {
      return grouped
    }
    const keep = (entry: GitStatusEntry): boolean =>
      // Why: an unresolved conflict blocks the commit, so it is never hidden.
      entry.conflictStatus === 'unresolved' || !isReviewIgnored(entry.path, reviewIgnoreRules)
    return {
      staged: grouped.staged.filter(keep),
      unstaged: grouped.unstaged.filter(keep),
      untracked: grouped.untracked.filter(keep)
    }
  }, [grouped, reviewIgnoreRules])
  const reviewScopedBranchEntries = useMemo(
    () =>
      reviewIgnoreRules && changeScopeKind !== 'commit'
        ? sortedBranchEntries.filter((entry) => !isReviewIgnored(entry.path, reviewIgnoreRules))
        : sortedBranchEntries,
    [changeScopeKind, reviewIgnoreRules, sortedBranchEntries]
  )
  const reviewIgnoredCount =
    changeScopeKind === 'commit'
      ? 0
      : groupedCount(grouped) -
        groupedCount(reviewScopedGrouped) +
        (sortedBranchEntries.length - reviewScopedBranchEntries.length)
  return { reviewScopedGrouped, reviewScopedBranchEntries, reviewIgnoredCount }
}
