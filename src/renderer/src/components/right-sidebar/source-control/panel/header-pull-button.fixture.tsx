import React from 'react'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { DropdownItem } from '../../../../../../shared/source-control/dropdown/source-control-dropdown-item-types'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import {
  resolveSourceControlHeaderPullState,
  SourceControlHeaderPullButton
} from './header-pull-button'

function PullButton({
  item,
  upstream,
  isPulling = false
}: {
  item: DropdownItem
  upstream: GitUpstreamStatus
  isPulling?: boolean
}): React.JSX.Element | null {
  const state = resolveSourceControlHeaderPullState([item], upstream)
  return state ? (
    <SourceControlHeaderPullButton state={state} isPulling={isPulling} onPull={() => {}} />
  ) : null
}

const pull3: DropdownItem = {
  kind: 'pull',
  label: 'Pull',
  title: 'Pull 3 commits',
  disabled: false
}

export const behind = defineFixture({
  width: 120,
  render: () => <PullButton item={pull3} upstream={{ hasUpstream: true, ahead: 0, behind: 3 }} />
})

export const upToDate = defineFixture({
  width: 120,
  render: () => (
    <PullButton
      item={{ ...pull3, title: 'Nothing to pull', idle: true }}
      upstream={{ hasUpstream: true, ahead: 0, behind: 0 }}
    />
  )
})

export const pulling = defineFixture({
  width: 120,
  render: () => (
    <PullButton
      item={{ ...pull3, disabled: true }}
      upstream={{ hasUpstream: true, ahead: 0, behind: 3 }}
      isPulling
    />
  )
})

export const staleUpstream = defineFixture({
  width: 120,
  render: () => (
    <PullButton
      item={pull3}
      upstream={{
        hasUpstream: true,
        ahead: 2,
        behind: 2,
        behindCommitsArePatchEquivalent: true
      }}
    />
  )
})
