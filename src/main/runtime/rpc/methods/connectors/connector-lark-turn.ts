// Fork: `orca bot reply` from a bot's Chat answering a Feishu direct message, straight to its live turn.
import {
  openLocalRegularFile,
  readLocalFileBounded
} from '../../../../filesystem/local-file-io/local-regular-file-read'
import { basename, isAbsolute } from 'node:path'
import { CONNECTOR_REPLY_MAX_FILE_BYTES } from '../../../../../shared/rpc-contract/connectors/connector-params'
import { botReplyRefusal } from '../../../../external-conversations/external-conversation-bots'
import type { ReplyTarget } from '../../../../external-conversations/external-conversation-types'
import { sessionCallerOf } from '../../../orchestration/addressing/orchestration-caller-identity'
import type { RpcContext } from '../../core'

/** Fork: Feishu is the built-in connector. A bot's Chat answers the Feishu direct message that woke
 *  its live turn, and only that chat itself may post or react there, as its bot. */
export function liveLarkTurn(
  sessionId: string | undefined,
  target: ReplyTarget,
  context: RpcContext
) {
  // A bot's Chat answers the direct message that woke its turn; a group thread is the bot's own.
  if (target.bot?.kind !== 'bot-chat') {
    const botRefusal = botReplyRefusal(
      target,
      context.runtime.bots.enabled() ? context.runtime.bots.list() : []
    )
    if (botRefusal) {
      throw new Error(botRefusal)
    }
  }
  if (target.key.source !== 'lark' || !target.bot) {
    throw new Error('not_a_cloud_conversation')
  }
  if (!sessionId || sessionCallerOf(context.orchestrationCaller)?.sessionId !== sessionId) {
    throw new Error('not_this_bots_conversation')
  }
  if (target.turnId === null || !target.answerDeliveryId) {
    throw new Error('no_current_turn')
  }
  const host = context.runtime.larkHost
  if (!host) {
    throw new Error('connector_not_connected')
  }
  return { host, deliveryId: target.answerDeliveryId }
}

export async function readReplyFile(file: { name: string; path: string }) {
  if (!isAbsolute(file.path)) {
    throw new Error('invalid_reply_file')
  }
  try {
    const { handle, stats } = await openLocalRegularFile(file.path)
    try {
      if (stats.size > CONNECTOR_REPLY_MAX_FILE_BYTES) {
        throw new Error('invalid_reply_file')
      }
      const bytes = await readLocalFileBounded(handle, CONNECTOR_REPLY_MAX_FILE_BYTES, stats.size)
      return { name: basename(file.name), bytes }
    } finally {
      await handle.close()
    }
  } catch {
    throw new Error('invalid_reply_file')
  }
}
