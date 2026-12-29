// The Feishu bridge with `orca bot reply` from a bot's Chat (fork), apart so lark-bridge.ts stays as upstream has it.
import { LarkBridge } from './lark-bridge'
import { larkEmojiType, liveLarkTurn, postLarkUpdate, type LarkUpdate } from './lark-bridge-reply'
import { toActiveLarkTurnUi } from './lark-status-cards'

export class LarkReplyBridge extends LarkBridge {
  /** Words and files go straight to the live turn. */
  async postUpdate(
    externalId: string,
    deliveryId: string,
    update: LarkUpdate,
    uuid: string
  ): Promise<void> {
    const { turn, client } = this.liveTurn(externalId, deliveryId)
    const { replyInThreadDisabled } = this
    await postLarkUpdate(client, turn, update, { replyInThreadDisabled, uuid })
  }

  /** Only the live turn reacts, before its final answer. */
  async react(externalId: string, deliveryId: string, emoji: string): Promise<void> {
    const { client } = this.liveTurn(externalId, deliveryId)
    await client.addReaction(deliveryId, larkEmojiType(emoji))
  }

  private liveTurn(externalId: string, deliveryId: string) {
    const slot = this.turnUi.turns.get(externalId)?.[0]
    const turns = new Map(slot ? [[externalId, [toActiveLarkTurnUi(slot)]]] : [])
    return liveLarkTurn(turns, this.deps.getClient, externalId, deliveryId)
  }
}
