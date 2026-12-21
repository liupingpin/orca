// A bot automation's result in its owner's Feishu direct message (`--results-to feishu`).
import type { Bot } from '../../shared/bot-types'
import { botLarkApps } from '../../shared/bot-types'
import type { LarkHostService } from './lark-host-service'
import type { BotRunResults } from '../automations/bot-automation-launch'

/** Sends through the bot's first Feishu app that knows its owner; returns why it could not, or null. */
export async function sendFeishuToBotOwner(
  larkHost: Pick<LarkHostService, 'getRestClient'> | null,
  bot: Bot,
  text: string
): Promise<string | null> {
  const app = botLarkApps(bot).find((entry) => entry.ownerOpenId)
  if (!app?.ownerOpenId) {
    return 'The bot has no Feishu app paired with its owner.'
  }
  const client = larkHost?.getRestClient(app.appId)
  if (!client) {
    return 'The bot’s Feishu app is not connected on this computer.'
  }
  try {
    await client.sendMessage({
      receiveIdType: 'open_id',
      receiveId: app.ownerOpenId,
      msgType: 'text',
      content: { text }
    })
    return null
  } catch (error) {
    console.warn('[lark] Could not send a run result to the owner', error)
    return 'Feishu did not take the message.'
  }
}

/** `--results-to feishu`: the run ends as one with no extra place (its conversation keeps the result),
 *  then the result's text goes to the owner's Feishu DM. */
export function withFeishuOwnerResults(
  results: BotRunResults,
  larkHost: () => Pick<LarkHostService, 'getRestClient'> | null
): BotRunResults {
  return {
    ...results,
    deliver: async (result) => {
      if (result.target.resultsTo !== 'feishu') {
        return results.deliver(result)
      }
      const completion = await results.deliver({
        ...result,
        target: { ...result.target, resultsTo: 'none' }
      })
      const text = completion.outputSnapshot?.content
      if (completion.status !== 'completed' || !text) {
        return completion
      }
      const failed = await sendFeishuToBotOwner(larkHost(), result.bot, text)
      return failed ? { ...completion, error: failed } : completion
    }
  }
}
