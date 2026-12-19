import { describe, expect, it } from 'vitest'
import { hostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import { inheritWorkspaceExcludedPaths } from './workspace-excluded-paths-inheritance'

const at = (id: string, hostId: 'local' | 'ssh:box' = 'local') => hostWorktreeTarget({ id, hostId })

function harness(rows: Record<string, Pick<WorktreeMeta, 'excludedPaths'>>) {
  return {
    rows,
    store: {
      getWorktreeMetaForHost: (worktreeId: string): WorktreeMeta | undefined => {
        const row = rows[worktreeId]
        return row ? { ...emptyMeta, ...row } : undefined
      },
      setWorktreeMeta: (target: { id: string }, meta: Partial<WorktreeMeta>): WorktreeMeta => {
        rows[target.id] = { ...rows[target.id], ...meta }
        return { ...emptyMeta, ...rows[target.id] }
      }
    }
  }
}

const emptyMeta: WorktreeMeta = {
  displayName: '',
  comment: '',
  linkedIssue: null,
  linkedPR: null,
  linkedLinearIssue: null,
  isArchived: false,
  isUnread: false,
  isPinned: false,
  sortOrder: 0,
  lastActivityAt: 0
}

describe('inheritWorkspaceExcludedPaths', () => {
  it('copies the parent list into a new child, and the copy diverges', () => {
    const { rows, store } = harness({ parent: { excludedPaths: ['box'] }, child: {} })
    expect(inheritWorkspaceExcludedPaths(store, at('child'), at('parent'))).toEqual(['box'])
    rows.child.excludedPaths?.push('more')
    expect(rows.parent.excludedPaths).toEqual(['box'])
  })

  // A retried create or lineage backfill must not resurrect entries the user removed from the child.
  it('never overwrites a child that already has its own list', () => {
    const { rows, store } = harness({
      parent: { excludedPaths: ['box'] },
      child: { excludedPaths: ['own'] }
    })
    expect(inheritWorkspaceExcludedPaths(store, at('child'), at('parent'))).toEqual([])
    expect(rows.child.excludedPaths).toEqual(['own'])
  })

  it('does nothing across hosts or for a self-parent', () => {
    const { store } = harness({ parent: { excludedPaths: ['box'] }, child: {} })
    expect(inheritWorkspaceExcludedPaths(store, at('child', 'ssh:box'), at('parent'))).toEqual([])
    expect(inheritWorkspaceExcludedPaths(store, at('parent'), at('parent'))).toEqual([])
  })
})
