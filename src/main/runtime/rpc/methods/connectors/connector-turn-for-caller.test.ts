// Whom a bot's turn acts for, by who asks: a request Orca verified as the chat itself reads the turn;
// one it verified as another chat, or verified as none (a paired client, no evidence), says none; the
// host's own delivery of a run's result reads the turn.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OWNER_ACTS_FOR } from '../../../../../shared/bots/bot-acts-for'

const { reply } = vi.hoisted(() => ({ reply: vi.fn() }))
// The owner's own turn: only a caller Orca trusts may say so.
vi.mock('../orchestration/messaging/bot-recipient', () => ({
  readBotTurn: async () => ({ turn: { askers: [...OWNER_ACTS_FOR] }, conversation: null })
}))

import { botTurnFor } from '../../../../bots/bot-turn-for'
import { needsOrchestrationCallerResolution } from '../../orchestration/callers/orchestration-session-caller'
import { CONNECTOR_METHODS } from './connector'

const CHAT = '55555555-5555-4555-8555-555555555555'
const OTHER_CHAT = '66666666-6666-4666-8666-666666666666'

const postUpdate = vi.fn(async () => {})
const react = vi.fn(async () => {})
const runtime = {
  getOrchestrationDb: () => ({}),
  bots: { enabled: () => true, list: () => [] },
  getExternalConversationSeam: () => ({
    replyTarget: () => ({
      key: { source: 'lark', externalId: 'cli_app:oc_dm' },
      turnId: 2,
      worktreeId: 'folder:home',
      bot: { kind: 'bot-chat', botId: 'bot-1' },
      answerDeliveryId: 'om_ask',
      place: 'Feishu'
    })
  }),
  larkHost: { bridge: { postUpdate, react } },
  getConnectorCloud: () => ({ cloudFeatures: () => new Set<string>(), reply })
}

function context(callerSessionId?: string): unknown {
  return {
    runtime,
    ...(callerSessionId
      ? {
          orchestrationCaller: {
            address: `orca_session_id:${callerSessionId}`,
            terminalHandle: null,
            paneKey: null,
            orcaSessionId: callerSessionId,
            sessionId: callerSessionId,
            workspaceId: 'w'
          }
        }
      : {})
  }
}

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: connector.reply's handler, called with the params and context it reads.
const replyHandler = CONNECTOR_METHODS.find((method) => method.name === 'connector.reply')!
  .handler as (params: unknown, context: unknown) => Promise<unknown>

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: connector.react's handler, called with the params and context it reads.
const reactHandler = CONNECTOR_METHODS.find((method) => method.name === 'connector.react')!
  .handler as (params: unknown, context: unknown) => Promise<unknown>

describe('whom a bot turn acts for, by who asks', () => {
  beforeEach(() => {
    reply.mockReset()
    reply.mockResolvedValue({ ok: true, value: {} })
    postUpdate.mockClear()
    react.mockClear()
  })

  it('posts to Feishu only for the chat Orca verified as the caller', async () => {
    const params = { sessionId: CHAT, replyId: 'r1', text: 'done' }
    await replyHandler(params, context(CHAT))
    await reactHandler({ sessionId: CHAT, emoji: 'DONE' }, context(CHAT))
    expect(postUpdate).toHaveBeenCalledWith('cli_app:oc_dm', 'om_ask', { text: 'done' }, 'r1')
    expect(react).toHaveBeenCalledWith('cli_app:oc_dm', 'om_ask', 'DONE')
    // Another chat, or no verified session (a paired client, no evidence), posts nothing.
    for (const caller of [OTHER_CHAT, undefined]) {
      await expect(replyHandler(params, context(caller))).rejects.toThrow(
        'not_this_bots_conversation'
      )
      await expect(
        reactHandler({ sessionId: CHAT, emoji: 'DONE' }, context(caller))
      ).rejects.toThrow('not_this_bots_conversation')
    }
    expect(postUpdate).toHaveBeenCalledTimes(1)
    expect(react).toHaveBeenCalledTimes(1)
  })

  it('reads the turn for the host’s own delivery of a run’s result', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the turn reader is faked above.
    const host = runtime as unknown as Parameters<typeof botTurnFor>[0]
    expect(await botTurnFor(host, CHAT, 'host')).toBe('owner')
    expect(await botTurnFor(host, CHAT, { verifiedSessionId: undefined })).toBe('none')
  })

  it('verifies the chat a reaction names, as it does an action’s or a reply’s', () => {
    for (const method of ['connector.act', 'connector.reply', 'connector.react']) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: admission reads only the method and its evidence.
      const request = {
        id: 'r1',
        method,
        params: { sessionId: CHAT },
        orchestrationCompatibilityEvidence: { agentSessionId: CHAT }
      } as unknown as Parameters<typeof needsOrchestrationCallerResolution>[0]
      expect(needsOrchestrationCallerResolution(request, undefined)).toBe(true)
    }
  })
})
