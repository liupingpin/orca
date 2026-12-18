import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import { buildReviewChangesPrompt } from '../../../../../../shared/source-control/review/source-control-review-prompt'
import type { SourceControlEntryGroups } from '../../../../../../shared/source-control/listing/source-control-section-order'

/** One-click AI review: the dialog's open state and the prompt built from the shown changes. */
export function useSourceControlReviewChangesAi({
  activeWorktreeId,
  worktreePath,
  reviewScopedGrouped,
  reviewScopedBranchEntries,
  compareBaseRef,
  reviewIgnoreActive,
  reviewIgnoredCount
}: {
  activeWorktreeId: string | null | undefined
  worktreePath: string | null
  reviewScopedGrouped: SourceControlEntryGroups
  reviewScopedBranchEntries: readonly GitBranchChangeEntry[]
  compareBaseRef: string | null
  reviewIgnoreActive: boolean
  reviewIgnoredCount: number
}) {
  const [reviewChangesComposerOpen, setReviewChangesComposerOpen] = useState(false)

  const uncommittedEntries = useMemo(
    () => [
      ...reviewScopedGrouped.staged,
      ...reviewScopedGrouped.unstaged,
      ...reviewScopedGrouped.untracked
    ],
    [reviewScopedGrouped]
  )
  const hasReviewableChanges =
    uncommittedEntries.length > 0 || (reviewScopedBranchEntries.length > 0 && !!compareBaseRef)

  const reviewChangesPrompt = useMemo(
    () =>
      buildReviewChangesPrompt({
        worktreePath,
        uncommittedEntries,
        branchEntries: reviewScopedBranchEntries,
        compareBaseRef,
        reviewIgnoreActive,
        reviewIgnoredCount
      }),
    [
      compareBaseRef,
      reviewIgnoreActive,
      reviewIgnoredCount,
      reviewScopedBranchEntries,
      uncommittedEntries,
      worktreePath
    ]
  )

  const handleReviewChangesWithAI = useCallback((): void => {
    if (!activeWorktreeId) {
      return
    }
    if (!hasReviewableChanges) {
      toast.message(translate('sourceControl.aiReview.noChanges', 'No changes to review.'))
      return
    }
    setReviewChangesComposerOpen(true)
  }, [activeWorktreeId, hasReviewableChanges])

  return {
    reviewChangesComposerOpen,
    setReviewChangesComposerOpen,
    reviewChangesPrompt,
    handleReviewChangesWithAI
  }
}
