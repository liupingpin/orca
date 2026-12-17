import React from 'react'
import { ArrowDown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { shouldForcePushWithLeaseForUpstream } from '../../../../../../shared/git/remotes/git-upstream-status'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type {
  DropdownEntry,
  DropdownItem
} from '../../../../../../shared/source-control/dropdown/source-control-dropdown-item-types'

export type SourceControlHeaderPullState = {
  item: DropdownItem
  /** Commits to pull; 0 when the upstream holds only patch-equivalent stale history. */
  behind: number
  disabled: boolean
  label: string
}

/** Null without an upstream or a menu Pull item; the commit area's Publish owns that state. */
export function resolveSourceControlHeaderPullState(
  entries: readonly DropdownEntry[] | undefined,
  upstreamStatus: GitUpstreamStatus | undefined
): SourceControlHeaderPullState | null {
  const item = entries?.find((entry): entry is DropdownItem => entry.kind === 'pull') ?? null
  if (!item || !upstreamStatus?.hasUpstream) {
    return null
  }
  // Pulling patch-equivalent upstream commits restores stale history; that state needs a force push.
  const staleUpstream = shouldForcePushWithLeaseForUpstream(upstreamStatus)
  const behind = staleUpstream ? 0 : upstreamStatus.behind
  return {
    item,
    behind,
    disabled: item.disabled || staleUpstream,
    label: behind > 0 || staleUpstream ? item.title : item.label
  }
}

export function SourceControlHeaderPullButton({
  state,
  isPulling,
  onPull
}: {
  state: SourceControlHeaderPullState
  isPulling: boolean
  onPull: () => void
}): React.JSX.Element {
  const { behind, disabled, label } = state
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* The span keeps the tooltip reachable while the button is disabled. */}
        <span className="inline-flex shrink-0 tabular-nums" tabIndex={disabled ? 0 : undefined}>
          <Button
            type="button"
            variant="ghost-muted"
            size="xs"
            data-testid="source-control-header-pull"
            aria-label={label}
            disabled={disabled}
            onClick={onPull}
          >
            {isPulling ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowDown className="size-3.5" aria-hidden="true" />
            )}
            {behind > 0 ? <span>{behind}</span> : null}
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
