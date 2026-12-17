import { SerializeAddon } from '@xterm/addon-serialize'
import { Terminal } from '@xterm/headless'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { captureTerminalShutdownLayout } from '../snapshots/terminal-shutdown-layout-capture'
import type { TerminalLayoutSnapshot } from '../../../../../shared/workspace-layout/terminal-tab-types'

vi.mock('@/lib/pane-manager/terminal-output/pane-terminal-output-scheduler', () => ({
  flushTerminalOutput: () => {}
}))

const LEAF_1 = '11111111-1111-4111-8111-111111111111'
const LEAF_2 = '22222222-2222-4222-8222-222222222222'

const terminals: Terminal[] = []

afterEach(() => {
  for (const terminal of terminals.splice(0)) {
    terminal.dispose()
  }
})

function pane(id: number, leafId: string) {
  const terminal = new Terminal({ cols: 80, rows: 24, allowProposedApi: true })
  terminals.push(terminal)
  const serializeAddon = new SerializeAddon()
  terminal.loadAddon(serializeAddon)
  return { id, leafId, terminal, serializeAddon }
}

function splitLayout(extra: Partial<TerminalLayoutSnapshot> = {}): TerminalLayoutSnapshot {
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

function capture(args: {
  existingLayout: TerminalLayoutSnapshot
  cwds?: Map<number, { cwd: string; confirmed: boolean }>
  remotePaneId?: number
}): TerminalLayoutSnapshot {
  const panes = [pane(1, LEAF_1), pane(2, LEAF_2)]
  return captureTerminalShutdownLayout({
    manager: { getPanes: () => panes },
    paneTransports: new Map(
      panes.map((p) => [
        p.id,
        {
          getPtyId: () => `pty-${p.id}`,
          getConnectionId: () => (p.id === args.remotePaneId ? 'ssh-target' : null)
        }
      ])
    ),
    existingLayout: args.existingLayout,
    captureBuffers: false,
    ...(args.cwds ? { paneCwdByPaneId: args.cwds } : {})
  })
}

describe('captureTerminalShutdownLayout pane cwds', () => {
  it('records each split pane cwd so both reopen in place after restart', () => {
    const layout = capture({
      existingLayout: splitLayout(),
      cwds: new Map([
        [1, { cwd: '/repo/app/packages/web', confirmed: false }],
        [2, { cwd: '/repo/app/docs', confirmed: true }]
      ])
    })

    expect(layout.cwdsByLeafId).toEqual({
      [LEAF_1]: '/repo/app/packages/web',
      [LEAF_2]: '/repo/app/docs'
    })
  })

  it('keeps the saved cwd of a pane with no tracked cwd at shutdown', () => {
    const layout = capture({
      existingLayout: splitLayout({ cwdsByLeafId: { [LEAF_2]: '/repo/app/docs' } }),
      cwds: new Map([[1, { cwd: '/repo/app/src', confirmed: false }]])
    })

    expect(layout.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/src', [LEAF_2]: '/repo/app/docs' })
  })

  it('does not record an SSH pane cwd', () => {
    const layout = capture({
      existingLayout: splitLayout(),
      cwds: new Map([
        [1, { cwd: '/home/remote/project', confirmed: true }],
        [2, { cwd: '/repo/app', confirmed: false }]
      ]),
      remotePaneId: 1
    })

    expect(layout.cwdsByLeafId).toEqual({ [LEAF_2]: '/repo/app' })
  })

  it('carries saved cwds through untouched when the caller tracks none', () => {
    const layout = capture({
      existingLayout: splitLayout({ cwdsByLeafId: { [LEAF_1]: '/repo/app/src' } })
    })

    expect(layout.cwdsByLeafId).toEqual({ [LEAF_1]: '/repo/app/src' })
  })
})
