// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import type { Terminal } from '@xterm/xterm'
import { registerLivePaneManager, unregisterLivePaneManager } from '../pane-manager-registry'
import { getTerminalPromptIndex, installTerminalPromptIndex } from './terminal-prompt-index'
import { createFakePromptTerminal } from './terminal-prompt-index-test-harness'
import { recordAgentPromptForPane } from './terminal-prompt-feed'

const LEAF_ID = '6f1c2a3e-1111-4222-8333-444455556666'
const PANE_KEY = `tab-1:${LEAF_ID}`

const unhost: (() => void)[] = []

afterEach(() => {
  for (const release of unhost.splice(0)) {
    release()
  }
})

/** Register a pane manager hosting one pane with this terminal, the way a mounted tab does. */
function hostPane(terminal: Terminal, leafId = LEAF_ID): void {
  const manager = {
    resetWebglTextureAtlases: () => undefined,
    getPanes: () => [{ id: 1, leafId, terminal }]
  }
  registerLivePaneManager(manager)
  unhost.push(() => unregisterLivePaneManager(manager))
}

function texts(terminal: Terminal): string[] {
  return (getTerminalPromptIndex(terminal)?.getSnapshot() ?? []).map((entry) => entry.text)
}

describe('recordAgentPromptForPane', () => {
  it('forwards a prompt to the index of the pane a live manager hosts under that leaf', () => {
    const fake = createFakePromptTerminal(['> '])
    installTerminalPromptIndex(fake.terminal)
    hostPane(fake.terminal)

    recordAgentPromptForPane({ paneKey: PANE_KEY, prompt: '第一问', at: 1_000 })

    expect(texts(fake.terminal)).toEqual(['第一问'])
  })

  it('ignores prompts for panes no manager hosts', () => {
    const fake = createFakePromptTerminal(['> '])
    installTerminalPromptIndex(fake.terminal)
    hostPane(fake.terminal, '00000000-0000-4000-8000-000000000000')

    recordAgentPromptForPane({ paneKey: PANE_KEY, prompt: '无人认领', at: 1_000 })
    recordAgentPromptForPane({ paneKey: 'not-a-pane-key', prompt: '坏键', at: 1_000 })

    expect(texts(fake.terminal)).toEqual([])
  })

  it('stops forwarding once the pane manager unregisters', () => {
    const fake = createFakePromptTerminal(['> '])
    installTerminalPromptIndex(fake.terminal)
    hostPane(fake.terminal)

    for (const release of unhost.splice(0)) {
      release()
    }
    recordAgentPromptForPane({ paneKey: PANE_KEY, prompt: '迟到', at: 1_000 })

    expect(texts(fake.terminal)).toEqual([])
  })
})
