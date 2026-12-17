/** `review` hides files matched by the worktree's `.reviewignore` from the change list; display only. */
export type ReviewViewScope = 'review' | 'full'

export type ReviewViewGlobalSettings = {
  /** Source Control review/full view; absent means review. */
  sourceControlReviewViewScope?: ReviewViewScope
}

export function resolveReviewViewScope(value: ReviewViewScope | undefined): ReviewViewScope {
  return value === 'full' ? 'full' : 'review'
}
