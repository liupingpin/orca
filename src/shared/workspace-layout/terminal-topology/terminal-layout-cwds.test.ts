import { describe, expect, it } from 'vitest'
import type { TerminalLayoutSnapshot } from '../terminal-tab-types'
import { terminalLayoutSnapshotSchema } from './terminal-layout-snapshot-schema'
import { terminalLayoutEqual } from './terminal-layout-equality'
import { normalizeTerminalLayoutPtyOwnership } from './terminal-layout-pty-ownership'
import { retireLeavesFromTerminalLayout } from './terminal-layout-leaf-retirement'

const LEAF_1 = '11111111-1111-4111-8111-111111111111'
const LEAF_2 = '22222222-2222-4222-8222-222222222222'

function split(extra: Partial<TerminalLayoutSnapshot>): TerminalLayoutSnapshot {
  return {
    root: {
      type: 'split',
      direction: 'vertical',
      first: { type: 'leaf', leafId: LEAF_1 },
      second: { type: 'leaf', leafId: LEAF_2 }
    },
    activeLeafId: LEAF_1,
    expandedLeafId: null,
    ...extra
  }
}

describe('cwdsByLeafId in the terminal layout snapshot', () => {
  it('parses saved cwds and salvages a malformed entry instead of dropping the layout', () => {
    const parsed = terminalLayoutSnapshotSchema.parse(
      split({ cwdsByLeafId: { [LEAF_1]: '/repo/app/src' } })
    )
    expect(parsed.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/src' })

    const salvaged = terminalLayoutSnapshotSchema.parse({
      ...split({}),
      cwdsByLeafId: { [LEAF_1]: '/repo/app/src', [LEAF_2]: 42 }
    })
    expect(salvaged.root).not.toBeNull()
    expect(salvaged.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/src' })
  })

  it('treats a cwd change as a layout change so the store persists it', () => {
    const before = split({ cwdsByLeafId: { [LEAF_1]: '/repo/app' } })
    expect(terminalLayoutEqual(before, split({ cwdsByLeafId: { [LEAF_1]: '/repo/app' } }))).toBe(
      true
    )
    expect(
      terminalLayoutEqual(before, split({ cwdsByLeafId: { [LEAF_1]: '/repo/app/src' } }))
    ).toBe(false)
  })

  it('moves a removed duplicate-PTY leaf cwd onto the leaf that keeps the PTY', () => {
    const { snapshot, changed } = normalizeTerminalLayoutPtyOwnership(
      split({
        ptyIdsByLeafId: { [LEAF_1]: 'pty-1', [LEAF_2]: 'pty-1' },
        cwdsByLeafId: { [LEAF_2]: '/repo/app/src' }
      })
    )
    expect(changed).toBe(true)
    expect(snapshot.root).toEqual({ type: 'leaf', leafId: LEAF_1 })
    expect(snapshot.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/src' })
  })

  it('drops the cwd of a retired pane', () => {
    const layout = retireLeavesFromTerminalLayout(
      split({ cwdsByLeafId: { [LEAF_1]: '/repo/app', [LEAF_2]: '/repo/app/src' } }),
      new Set([LEAF_2])
    )
    expect(layout?.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app' })
  })
})
