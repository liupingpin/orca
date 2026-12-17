import { describe, expect, it } from 'vitest'
import { detachTerminalLayoutLeaf } from '../layout/detach/terminal-layout-leaf-detach'
import { normalizeTerminalLayoutSnapshot } from '../layout/terminal-layout-normalization'
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'

const LEAF_1 = '11111111-1111-4111-8111-111111111111'
const LEAF_2 = '22222222-2222-4222-8222-222222222222'

function split(
  first: string,
  second: string,
  cwds: Record<string, string>
): TerminalLayoutSnapshot {
  return {
    root: {
      type: 'split',
      direction: 'vertical',
      first: { type: 'leaf', leafId: first },
      second: { type: 'leaf', leafId: second }
    },
    activeLeafId: first,
    expandedLeafId: null,
    cwdsByLeafId: cwds
  }
}

describe('cwdsByLeafId through renderer layout transforms', () => {
  it('splits saved cwds between the source tab and a detached pane', () => {
    const detached = detachTerminalLayoutLeaf(
      split(LEAF_1, LEAF_2, { [LEAF_1]: '/repo/app', [LEAF_2]: '/repo/app/src' }),
      LEAF_2
    )

    expect(detached?.sourceLayout.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app' })
    expect(detached?.detachedLayout.cwdsByLeafId).toEqual({ [LEAF_2]: '/repo/app/src' })
  })

  it('re-keys saved cwds when legacy leaf ids are normalized', () => {
    const { snapshot, changed } = normalizeTerminalLayoutSnapshot(
      split('pane:1', 'pane:2', { 'pane:1': '/repo/app', 'pane:2': '/repo/app/src' })
    )

    expect(changed).toBe(true)
    const root = snapshot.root
    if (root?.type !== 'split' || root.first.type !== 'leaf' || root.second.type !== 'leaf') {
      throw new Error('expected a two-leaf split')
    }
    expect(snapshot.cwdsByLeafId).toEqual({
      [root.first.leafId]: '/repo/app',
      [root.second.leafId]: '/repo/app/src'
    })
  })
})
