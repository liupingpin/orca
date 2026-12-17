import React from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useTranslate } from '@/i18n/use-translate'
import type { ReviewViewScope } from '../../../../../../shared/source-control/review/review-view-settings'

/** Review hides `.reviewignore` matches from the list; All shows every change. */
export function SourceControlReviewViewScopeToggle({
  scope,
  disabled,
  reviewIgnoreActive,
  reviewIgnoredCount,
  onScopeChange
}: {
  scope: ReviewViewScope
  disabled: boolean
  reviewIgnoreActive: boolean
  reviewIgnoredCount: number
  onScopeChange: (scope: ReviewViewScope) => void
}): React.JSX.Element {
  const t = useTranslate()
  const reviewHint =
    scope === 'review' && !reviewIgnoreActive
      ? t(
          'sourceControl.reviewView.noReviewIgnore',
          'Review view: this repository has no .reviewignore, so every change is shown.'
        )
      : t(
          'sourceControl.reviewView.reviewHint',
          'Review view: hides files matched by .reviewignore ({{count}} hidden). Commits still include them.',
          { count: reviewIgnoredCount }
        )

  return (
    <ToggleGroup
      type="single"
      size="xs"
      variant="segmented-pill"
      value={scope}
      disabled={disabled}
      onValueChange={(value) => {
        if (value === 'review' || value === 'full') {
          onScopeChange(value)
        }
      }}
      data-testid="source-control-review-view-scope"
    >
      {/* Why title, not a Tooltip: a TooltipTrigger would overwrite the item's data-state, hiding the selection. */}
      <ToggleGroupItem value="review" title={reviewHint}>
        {t('sourceControl.reviewView.review', 'Review')}
        {scope === 'review' && reviewIgnoredCount > 0 ? (
          <span className="ml-0.5 text-muted-foreground tabular-nums">−{reviewIgnoredCount}</span>
        ) : null}
      </ToggleGroupItem>
      <ToggleGroupItem
        value="full"
        title={t('sourceControl.reviewView.fullHint', 'Full view: shows every change.')}
      >
        {t('sourceControl.reviewView.full', 'All')}
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
