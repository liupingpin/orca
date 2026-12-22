import { expect, it, vi } from 'vitest'
import { formatBotConnectors } from '../../../../shared/bots/bot-connectors-view'
import type { RpcContext } from '../core'
import { BOT_CONNECTORS_METHOD } from './bots-connectors'

vi.mock('../../../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({
    deps: { store: { getConversation: () => ({ location: { workspaceId: 'folder:ada' } }) } }
  })
}))

function readConnectors(ownerOpenId?: string, paused = false) {
  const bot = {
    id: 'ada',
    name: 'Ada',
    folderWorkspaceId: 'ada',
    paused,
    slack: { teamId: 'retired' },
    github: {},
    google: true,
    larkApps: [{ appId: 'cli_ada', tenantName: 'Acme', region: 'feishu' }]
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler reads only the bot list and local app state.
  const context = {
    runtime: {
      bots: { assertEnabled: () => {}, list: () => [bot] },
      larkHost: {
        listAppStates: async () => [
          { appId: 'cli_ada', ownerOpenId, wsState: 'connected' },
          { appId: 'cli_other', ownerOpenId: 'other', wsState: 'connected' }
        ]
      }
    }
  } as unknown as RpcContext
  return BOT_CONNECTORS_METHOD.handler({ callerSessionId: 'chat-1' }, context)
}

it('reports only Feishu, and waits for the owner of this bot to pair before accepting messages', async () => {
  const unpaired = await readConnectors()
  expect(unpaired.services).toMatchObject([{ source: 'lark', signedIn: false, wakes: false }])
  expect(unpaired.workspaces).toEqual([
    { source: 'lark', ref: 'lark:cli_ada:workspace', label: 'Acme' }
  ])
  expect(formatBotConnectors(unpaired)).not.toMatch(/Slack|GitHub|Google|retired|cli_other/)
  expect((await readConnectors('owner')).services).toMatchObject([{ signedIn: true, wakes: true }])
  expect((await readConnectors('owner', true)).services).toMatchObject([
    { signedIn: true, wakes: false }
  ])
})
