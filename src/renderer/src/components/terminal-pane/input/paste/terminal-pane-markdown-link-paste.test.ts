import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentStatusEntry } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { PaneForegroundAgentEntry } from '@/store/slices/agent-status/pane-authority/pane-foreground-agent'
import { paneClipboardHtmlReader, paneHostsPasteAgent } from './terminal-pane-markdown-link-paste'

const NOW = 1_800_000_000_000
const TAB_ID = 'tab-1'
const AGENT_LEAF = '11111111-1111-4111-8111-111111111111'
const SHELL_LEAF = '22222222-2222-4222-8222-222222222222'
const AGENT_PANE_KEY = `${TAB_ID}:${AGENT_LEAF}`

function agentEntry(overrides: Partial<AgentStatusEntry> = {}): AgentStatusEntry {
  return {
    state: 'waiting',
    prompt: '',
    updatedAt: NOW,
    stateStartedAt: 0,
    stateHistory: [],
    agentType: 'codex',
    paneKey: AGENT_PANE_KEY,
    ...overrides
  }
}

function foregroundEntry(
  overrides: Partial<PaneForegroundAgentEntry> = {}
): PaneForegroundAgentEntry {
  return { agent: null, shellForeground: false, ...overrides }
}

const CODEX_ON_AGENT_LEAF = new Map([[AGENT_PANE_KEY, agentEntry()]])

describe('paneHostsPasteAgent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => vi.useRealTimers())

  const hosts = (args: Partial<Parameters<typeof paneHostsPasteAgent>[0]> = {}): boolean =>
    paneHostsPasteAgent({
      agentStatusByPaneKey: new Map(),
      paneForegroundAgentByPaneKey: {},
      tabId: TAB_ID,
      leafId: AGENT_LEAF,
      ...args
    })

  it('is true only for a live agent identity, never a bare shell or a restored row', () => {
    expect(hosts({ agentStatusByPaneKey: CODEX_ON_AGENT_LEAF })).toBe(true)
    expect(
      hosts({
        paneForegroundAgentByPaneKey: {
          [AGENT_PANE_KEY]: foregroundEntry({ agent: 'claude', agentEvidence: 'process-read' })
        }
      })
    ).toBe(true)
    expect(hosts()).toBe(false)
    expect(hosts({ agentStatusByPaneKey: CODEX_ON_AGENT_LEAF, leafId: SHELL_LEAF })).toBe(false)
    expect(
      hosts({
        agentStatusByPaneKey: new Map([[AGENT_PANE_KEY, agentEntry({ restoredUnconfirmed: true })]])
      })
    ).toBe(false)
    expect(hosts({ agentStatusByPaneKey: CODEX_ON_AGENT_LEAF, tabId: '' })).toBe(false)
  })

  it.each([
    ['back at the shell', { shellForeground: true }],
    ['routing revoked by an exit', { routingRevoked: true }]
  ])('trusts neither identity once the pane is %s', (_name, overrides) => {
    expect(
      hosts({
        agentStatusByPaneKey: CODEX_ON_AGENT_LEAF,
        paneForegroundAgentByPaneKey: {
          [AGENT_PANE_KEY]: foregroundEntry({
            agent: 'claude',
            agentEvidence: 'process-read',
            ...overrides
          })
        }
      })
    ).toBe(false)
  })

  it('does not rewrite on a status row that has gone stale', () => {
    const stale = new Map([[AGENT_PANE_KEY, agentEntry({ updatedAt: 0 })]])
    expect(hosts({ agentStatusByPaneKey: stale })).toBe(false)
  })

  it('does not rewrite on an idle status row alone, which can outlive the agent', () => {
    const idle = new Map([[AGENT_PANE_KEY, agentEntry({ state: 'done' })]])
    expect(hosts({ agentStatusByPaneKey: idle })).toBe(false)
    expect(
      hosts({
        agentStatusByPaneKey: idle,
        paneForegroundAgentByPaneKey: {
          [AGENT_PANE_KEY]: foregroundEntry({ agent: 'codex', agentEvidence: 'process-read' })
        }
      })
    ).toBe(true)
  })

  it.each([['launch-record' as const], [undefined]])(
    'does not take %s evidence alone for a live agent',
    (agentEvidence) => {
      const unconfirmed = {
        [AGENT_PANE_KEY]: foregroundEntry({ agent: 'claude', agentEvidence })
      }
      expect(hosts({ paneForegroundAgentByPaneKey: unconfirmed })).toBe(false)
      expect(
        hosts({
          paneForegroundAgentByPaneKey: unconfirmed,
          agentStatusByPaneKey: CODEX_ON_AGENT_LEAF
        })
      ).toBe(true)
    }
  )

  it('hands out the reader only for an agent pane', () => {
    const readHtml = async (): Promise<string> => '<a></a>'
    const evidence = {
      agentStatusByPaneKey: CODEX_ON_AGENT_LEAF,
      paneForegroundAgentByPaneKey: {},
      tabId: TAB_ID
    }
    expect(paneClipboardHtmlReader({ ...evidence, leafId: AGENT_LEAF }, readHtml)).toBe(readHtml)
    expect(paneClipboardHtmlReader({ ...evidence, leafId: SHELL_LEAF }, readHtml)).toBeUndefined()
  })
})
