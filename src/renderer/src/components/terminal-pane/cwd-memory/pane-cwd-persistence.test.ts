import { describe, expect, it } from 'vitest'
import {
  applyPaneCwdsToLayout,
  collectPaneCwdsByLeafId,
  resolveRestoredPaneCwd
} from './pane-cwd-persistence'
import { isLocalCwdWorktree } from './pane-cwd-locality'
import type { PaneCwdMap } from '../layout/split/resolve-split-cwd'
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'

const LEAF_1 = '11111111-1111-4111-8111-111111111111'
const LEAF_2 = '22222222-2222-4222-8222-222222222222'
const LEAF_3 = '33333333-3333-4333-8333-333333333333'
const PANES = [
  { id: 1, leafId: LEAF_1 },
  { id: 2, leafId: LEAF_2 }
]
const everyPaneLocal = (): boolean => true

describe('collectPaneCwdsByLeafId', () => {
  it('keys each split pane cwd by its own layout leaf', () => {
    const paneCwdMap: PaneCwdMap = new Map([
      [1, { cwd: '/repo/app/packages/web', confirmed: true }],
      [2, { cwd: '/repo/app', confirmed: false }]
    ])

    expect(collectPaneCwdsByLeafId(PANES, paneCwdMap, everyPaneLocal)).toEqual({
      [LEAF_1]: '/repo/app/packages/web',
      [LEAF_2]: '/repo/app'
    })
  })

  it('skips panes with no tracked cwd and panes whose shell is not local', () => {
    const paneCwdMap: PaneCwdMap = new Map([
      [1, { cwd: '/home/remote/project', confirmed: true }],
      [2, { cwd: '  ', confirmed: false }]
    ])

    expect(collectPaneCwdsByLeafId(PANES, paneCwdMap, (paneId) => paneId !== 1)).toEqual({})
  })
})

describe('applyPaneCwdsToLayout', () => {
  function layout(): TerminalLayoutSnapshot {
    return { root: null, activeLeafId: null, expandedLeafId: null }
  }

  it('overlays live cwds on saved ones and drops leaves that are gone', () => {
    const target = layout()
    applyPaneCwdsToLayout(target, {
      prior: { [LEAF_1]: '/repo/app/old', [LEAF_2]: '/repo/app/docs', [LEAF_3]: '/repo/app/gone' },
      panes: PANES,
      paneCwdMap: new Map([[1, { cwd: '/repo/app/new', confirmed: false }]]),
      isLocalPane: everyPaneLocal,
      currentLeafIds: new Set([LEAF_1, LEAF_2])
    })

    expect(target.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/new', [LEAF_2]: '/repo/app/docs' })
  })

  it('writes no field when nothing is known', () => {
    const target = layout()
    applyPaneCwdsToLayout(target, {
      prior: undefined,
      panes: PANES,
      paneCwdMap: new Map(),
      isLocalPane: everyPaneLocal,
      currentLeafIds: new Set([LEAF_1, LEAF_2])
    })

    expect(target).not.toHaveProperty('cwdsByLeafId')
  })
})

describe('resolveRestoredPaneCwd', () => {
  const saved = { [LEAF_1]: '/repo/app/packages/web', [LEAF_2]: '   ' }

  it('returns the saved cwd of a cold-restored local leaf', () => {
    expect(
      resolveRestoredPaneCwd({
        cwdsByLeafId: saved,
        leafId: LEAF_1,
        inheritsSplitCwd: false,
        isLocalWorktree: true
      })
    ).toBe('/repo/app/packages/web')
  })

  it('lets split inheritance win, and leaves SSH/runtime worktrees to their host', () => {
    expect(
      resolveRestoredPaneCwd({
        cwdsByLeafId: saved,
        leafId: LEAF_1,
        inheritsSplitCwd: true,
        isLocalWorktree: true
      })
    ).toBeNull()
    expect(
      resolveRestoredPaneCwd({
        cwdsByLeafId: saved,
        leafId: LEAF_1,
        inheritsSplitCwd: false,
        isLocalWorktree: false
      })
    ).toBeNull()
  })

  it('returns null for an unknown leaf, a missing record or a blank entry', () => {
    const args = { inheritsSplitCwd: false, isLocalWorktree: true }
    expect(resolveRestoredPaneCwd({ ...args, cwdsByLeafId: saved, leafId: LEAF_3 })).toBeNull()
    expect(resolveRestoredPaneCwd({ ...args, cwdsByLeafId: undefined, leafId: LEAF_1 })).toBeNull()
    expect(resolveRestoredPaneCwd({ ...args, cwdsByLeafId: saved, leafId: LEAF_2 })).toBeNull()
  })
})

describe('isLocalCwdWorktree', () => {
  it('accepts only local worktrees without an SSH connection', () => {
    expect(isLocalCwdWorktree({ executionHostId: 'local', connectionId: null })).toBe(true)
    expect(isLocalCwdWorktree({ executionHostId: 'local', connectionId: 'ssh-1' })).toBe(false)
    expect(isLocalCwdWorktree({ executionHostId: 'runtime:env-1', connectionId: null })).toBe(false)
  })
})
