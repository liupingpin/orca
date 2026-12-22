// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SourceControlPanelReadyProps } from './panel-props'

type HeaderToolbarProps = {
  pullControl?: unknown
  showReviewViewScopeToggle?: boolean
  onReviewWithAI?: unknown
}

const mocks = vi.hoisted(() => ({
  headerToolbar: vi.fn((_props: HeaderToolbarProps) => null)
}))

vi.mock('./panel-content', () => ({
  SourceControlPanelContent: () => <div>single-repo view</div>
}))
vi.mock('./header-toolbar', () => ({
  SourceControlHeaderToolbar: (props: HeaderToolbarProps) => mocks.headerToolbar(props)
}))
vi.mock('./panel-dialogs', () => ({ SourceControlPanelDialogs: () => null }))
vi.mock('./ProjectSecretsMissingBanner', () => ({ ProjectSecretsMissingBanner: () => null }))
vi.mock('../sync/git-graph-open-button', () => ({
  GitGraphOpenButton: () => null,
  useGitGraphSupport: () => ({ support: false })
}))
vi.mock('../../../wsl-host-stopped/use-stopped-wsl-host', () => ({
  useWslHostReadOutage: () => null
}))
vi.mock('@/runtime/hosts/display/execution-host-display-label', () => ({
  selectExecutionHostDisplayLabel: () => 'Ubuntu-22.04'
}))
vi.mock('@/store', () => ({
  useAppStore: (selector: (state: unknown) => unknown) => selector({})
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { SourceControlPanelReady } from './panel-ready'

const activeWorktree = { id: 'app::/home/dev/src/app', repoId: 'app', path: '/home/dev/src/app' }

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: panel-ready reads only these fields; its children are mocked.
const props = {
  activeRepo: { id: 'app' },
  activeWorktree,
  currentWorktreeId: activeWorktree.id,
  worktreePath: activeWorktree.path,
  model: { selectedKeys: new Set(), filterQuery: '', diffCommentCount: 0, scope: null }
} as unknown as SourceControlPanelReadyProps

describe('the Source Control header', () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it.each([
    ['no menu items', {}, false],
    [
      'a Pull item and an upstream',
      {
        dropdownItems: [{ kind: 'pull', label: 'Pull', title: 'Pull 2 commits', disabled: false }],
        remoteStatus: { hasUpstream: true, ahead: 0, behind: 2 }
      },
      true
    ]
  ])('offers the header Pull only when the model has %s', async (_case, extra, offered) => {
    render(
      <TooltipProvider>
        <SourceControlPanelReady
          {...props}
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: same partial model, plus the pull inputs.
          model={{ ...props.model, ...extra } as unknown as SourceControlPanelReadyProps['model']}
        />
      </TooltipProvider>
    )

    await screen.findByText('single-repo view')
    expect(Boolean(mocks.headerToolbar.mock.lastCall?.[0].pullControl)).toBe(offered)
  })

  it.each([
    ['no change scope yet', {}, true],
    ['the all-changes scope', { changeScope: { kind: 'all' } }, true],
    ['a single commit', { changeScope: { kind: 'commit', commit: { id: 'c1' } } }, false]
  ])('offers the review view toggle and AI review with %s', async (_case, extra, offered) => {
    const model = {
      ...props.model,
      ...extra,
      sourceControlAiActionsVisible: true,
      handleReviewChangesWithAI: () => {}
    }
    render(
      <TooltipProvider>
        <SourceControlPanelReady
          {...props}
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: same partial model, plus the scope inputs.
          model={model as unknown as SourceControlPanelReadyProps['model']}
        />
      </TooltipProvider>
    )

    await screen.findByText('single-repo view')
    const toolbar = mocks.headerToolbar.mock.lastCall?.[0]
    expect(toolbar?.showReviewViewScopeToggle).toBe(offered)
    expect(Boolean(toolbar?.onReviewWithAI)).toBe(offered)
  })
})
