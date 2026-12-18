// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SourceControlPanelReadyProps } from './panel-props'

const mocks = vi.hoisted(() => ({
  callRuntimeRpc: vi.fn(),
  headerToolbar: vi.fn((_props: { pullControl?: unknown }) => null)
}))

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({ callRuntimeRpc: mocks.callRuntimeRpc }))
vi.mock('./panel-content', () => ({
  SourceControlPanelContent: () => <div>single-repo view</div>
}))
vi.mock('./header-toolbar', () => ({
  SourceControlHeaderToolbar: (props: { pullControl?: unknown }) => mocks.headerToolbar(props)
}))
vi.mock('./panel-dialogs', () => ({ SourceControlPanelDialogs: () => null }))
vi.mock('./ProjectSecretsMissingBanner', () => ({ ProjectSecretsMissingBanner: () => null }))
vi.mock('./TaskFolderPrStatusBadge', () => ({ TaskFolderPrStatusBadge: () => null }))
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

const ROOT = '/home/dev/orca/workspaces/test-work'
const member = (name: string) => ({
  memberId: name,
  displayName: name,
  kind: 'git' as const,
  sourcePath: `/home/dev/src/${name}`,
  checkoutPath: `${ROOT}/${name}`,
  relativePath: name
})
const activeWorktree = {
  id: `app::${ROOT}/app`,
  hostId: 'runtime:wsl-env',
  repoId: 'app',
  path: `${ROOT}/app`,
  taskFolderRoot: ROOT,
  taskFolderMembers: [member('app'), member('api')]
}

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: panel-ready reads only these fields; its children are mocked.
const props = {
  activeRepo: { id: 'app' },
  activeWorktree,
  currentWorktreeId: activeWorktree.id,
  worktreePath: activeWorktree.path,
  model: { selectedKeys: new Set(), filterQuery: '', diffCommentCount: 0, scope: null }
} as unknown as SourceControlPanelReadyProps

describe("a Git-rooted Task Folder's Source Control when the unified read never worked", () => {
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  // Before the unified view, this workspace had working single-repo Source Control on every host.
  it.each([
    ['an older host', Object.assign(new Error('Unknown method'), { code: 'method_not_found' })],
    ['a refused first read', Object.assign(new Error('not available'), { code: 'forbidden' })]
  ])('keeps the single-repo view for %s', async (_case, error) => {
    mocks.callRuntimeRpc.mockRejectedValue(error)
    render(
      <TooltipProvider>
        <SourceControlPanelReady {...props} />
      </TooltipProvider>
    )

    await screen.findByText('single-repo view')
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
    mocks.callRuntimeRpc.mockRejectedValue(
      Object.assign(new Error('Unknown method'), { code: 'method_not_found' })
    )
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
})
