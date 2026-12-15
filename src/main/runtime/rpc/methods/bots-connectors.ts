import type { BotConnectorsView } from '../../../../shared/bots/bot-connectors-view'
import { botLarkApps } from '../../../../shared/bot-types'
import { BotConnectors } from '../../../../shared/rpc-contract/bots-look-around-params'
import { botOfSession } from '../../../bots/bot-session-tabs'
import { defineMethod, InvalidArgumentError } from '../core'

export const BOT_CONNECTORS_METHOD = defineMethod({
  name: 'bots.connectors',
  permission: 'workspace',
  share: 'not-shared',
  params: BotConnectors,
  handler: async ({ callerSessionId }, context): Promise<BotConnectorsView> => {
    const { runtime, pairedDeviceId } = context
    runtime.bots.assertEnabled()
    // A session id names a chat only on its own host.
    const bot = pairedDeviceId === undefined ? botOfSession(runtime.bots, callerSessionId) : null
    if (!bot) {
      throw new InvalidArgumentError("Run this from a bot's chat.")
    }
    const host = runtime.larkHost ?? (await runtime.ensureLarkHost?.())
    const apps = botLarkApps(bot)
    const states = await host?.listAppStates(bot.id)
    const connected = apps.some((app) =>
      states?.some(
        (state) => state.appId === app.appId && state.wsState === 'connected' && state.ownerOpenId
      )
    )
    return {
      bot: bot.name,
      services: [
        {
          source: 'lark',
          tool: 'automatic Feishu replies',
          actsAs: 'bot',
          signedIn: connected,
          wakes: connected && !bot.paused,
          ...(!connected
            ? {
                gap: 'Open Connectors on the bot page in Orca to set up Feishu or check its status.'
              }
            : {})
        }
      ],
      workspaces: apps.map((app) => ({
        ref: app.appId,
        source: 'lark',
        label: app.tenantName ?? app.botName ?? app.appId
      }))
    }
  }
})
