/** connector.* conversation handlers act on this host's seam, regardless of caller. */

import { botReplyRefusal } from '../../../../external-conversations/external-conversation-bots'
import {
  ConnectorReply,
  ConnectorWakeReplyPlace
} from '../../../../../shared/rpc-contract/connectors/connector-params'
import type { ExternalConversationSeam } from '../../../../external-conversations/external-conversation-seam'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import { defineMethod } from '../../core'
import { readBotTurnOrigin } from '../orchestration/messaging/bot-turn-origin'
import { wakeReplyPlace } from '../../../../bots/bot-wake-reply-place'
import { sessionCallerOf } from '../../../orchestration/addressing/orchestration-caller-identity'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { botOfSession } from '../../../../bots/bot-session-tabs'
import { botSessionAgent } from '../../../../bots/bot-preamble'
import { botBackgroundCompletionStartsTurn } from '../../../../bots/bot-background-completion-wakeup'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { requireStructuredHost } from '../../../../bots/bot-chat-session'

export function requireSeam(
  runtime: Pick<OrcaRuntimeService, 'getExternalConversationSeam'>
): ExternalConversationSeam {
  const seam = runtime.getExternalConversationSeam()
  if (!seam) {
    throw new Error('connectors_disabled')
  }
  return seam
}

export const CONNECTOR_METHODS = [
  // Feishu group updates must come from the bot chat handling the original ask.
  defineMethod({
    name: 'connector.reply',
    permission: 'workspace',
    share: 'not-shared',
    params: ConnectorReply,
    handler: async (params, context) => {
      const { replyId, text, review } = params
      const paneKey = 'paneKey' in params ? params.paneKey : chatPaneKey(params.sessionId)
      const target = requireSeam(context.runtime).replyTarget(paneKey)
      if (!target) {
        throw new Error('not_a_cloud_conversation')
      }
      // A bot posts only into the conversation its chat is bound to, as that bot.
      const botRefusal = botReplyRefusal(
        target,
        context.runtime.bots.enabled() ? context.runtime.bots.list() : []
      )
      if (botRefusal) {
        throw new Error(botRefusal)
      }
      if (target.key.source !== 'lark' || target.bot?.kind !== 'bot' || review) {
        throw new Error('not_a_cloud_conversation')
      }
      if (
        !('sessionId' in params) ||
        sessionCallerOf(context.orchestrationCaller)?.sessionId !== params.sessionId
      ) {
        throw new Error('not_this_bots_conversation')
      }
      if (target.turnId === null || !target.answerDeliveryId) {
        throw new Error('no_current_turn')
      }
      const host = context.runtime.larkHost
      if (!host) {
        throw new Error('connector_not_connected')
      }
      await host.bridge.postUpdate(target.key.externalId, target.answerDeliveryId, text, replyId)
      return { status: 'posted' as const, place: target.place }
    }
  }),
  // `orca orchestration worker-start`: the thread a later turn of its own may tell, if it wants to.
  defineMethod({
    name: 'connector.wakeReplyPlace',
    permission: 'workspace',
    share: 'not-shared',
    params: ConnectorWakeReplyPlace,
    handler: async ({ sessionId }, context) => {
      const { runtime } = context
      const bot = runtime.bots.enabled() ? botOfSession(runtime.bots, sessionId) : null
      // Only the chat itself names where its own turn started.
      if (!bot || sessionCallerOf(context.orchestrationCaller)?.sessionId !== sessionId) {
        return { place: null }
      }
      const seam = runtime.getExternalConversationSeam()
      const target = seam?.replyTarget(chatPaneKey(sessionId)) ?? null
      // The note explains a later turn of its own, so an agent not known to start one gets none.
      const provider =
        getStructuredAgentSessionHost()?.deps?.store.getConversation(sessionId)?.provider
      if (!botBackgroundCompletionStartsTurn(botSessionAgent(bot.agent, provider))) {
        return { place: null }
      }
      const answered = (conversation: { source: string; externalId: string }) =>
        runningTurnAnswersConversation(runtime, sessionId, conversation).catch(() => false)
      const placed = await wakeReplyPlace(bot.id, target, answered, () =>
        readBotTurnOrigin(runtime, runtime.getOrchestrationDb(), sessionId).catch(() => null)
      )
      return placed ?? { place: null }
    }
  })
]

/** Whether the chat's running turn answered a message of `conversation`, checked on the journal
 *  reader (opener first, stopping at the first matching steer); false when no turn runs. */
async function runningTurnAnswersConversation(
  runtime: OrcaRuntimeService,
  sessionId: string,
  conversation: { source: string; externalId: string }
): Promise<boolean> {
  const host = await requireStructuredHost(runtime)
  const turn = host.publishedWork(sessionId)?.activeTurn
  if (!turn) {
    return false
  }
  const reads = await host.journalReads(sessionId)
  return reads.turnAnswersConversation(turn.turnId, conversation)
}
