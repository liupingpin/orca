import { describe, expect, it } from 'vitest'
import { normalizeTerminalLayoutSnapshotForPersistence } from './terminal-layout-normalization'
import type { TerminalLayoutSnapshot } from '../../../shared/workspace-layout/terminal-tab-types'
import { cloneTerminalLayoutSnapshot } from '../../runtime/terminal/surface/mobile-session-layout-projection'

describe('cwdsByLeafId through main-process layout normalization', () => {
  it('re-keys saved cwds when legacy leaf ids are replaced', () => {
    const { snapshot, changed, leafIdByInputLeafId } =
      normalizeTerminalLayoutSnapshotForPersistence({
        root: {
          type: 'split',
          direction: 'vertical',
          first: { type: 'leaf', leafId: 'pane:1' },
          second: { type: 'leaf', leafId: 'pane:2' }
        },
        activeLeafId: 'pane:1',
        expandedLeafId: null,
        cwdsByLeafId: { 'pane:1': '/repo/app/src', 'pane:2': '/repo/app/docs' }
      })

    expect(changed).toBe(true)
    const first = leafIdByInputLeafId.get('pane:1')
    const second = leafIdByInputLeafId.get('pane:2')
    expect(first).toBeDefined()
    expect(second).toBeDefined()
    expect(snapshot.cwdsByLeafId).toEqual({
      [first ?? '']: '/repo/app/src',
      [second ?? '']: '/repo/app/docs'
    })
  })

  it('copies saved cwds into the mobile layout projection', () => {
    const leafId = '11111111-1111-4111-8111-111111111111'
    const source: TerminalLayoutSnapshot = {
      root: { type: 'leaf', leafId },
      activeLeafId: leafId,
      expandedLeafId: null,
      cwdsByLeafId: { [leafId]: '/repo/app/src' }
    }
    const cloned = cloneTerminalLayoutSnapshot(source)

    expect(cloned.cwdsByLeafId).toEqual({ [leafId]: '/repo/app/src' })
    expect(cloned.cwdsByLeafId).not.toBe(source.cwdsByLeafId)
  })
})
