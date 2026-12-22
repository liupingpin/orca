// `orca bot connectors`. Fork: Feishu is the only built-in bot connector, so nothing asks Orca Cloud.
import type { BotConnectorsView } from '../../../../shared/bots/bot-connectors-view'
import { formatCapabilityDetail } from '../../../../shared/bots/bot-connectors-chat'
import { botLarkApps } from '../../../../shared/bot-types'
import { BotConnectors } from '../../../../shared/rpc-contract/bots-look-around-params'
import { botOfSession } from '../../../bots/bot-session-tabs'
import { formatLarkWorkspaceRef } from '../../../lark/lark-action-refs'
import { getLocalChatActions } from '../../../local-connectors/chat-actions'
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
    const can = connected
      ? await getLocalChatActions('lark')
          ?.capabilities(bot, runtime)
          .catch(() => null)
      : null
    const detail = formatCapabilityDetail(can?.verbs, can?.restrictions)
    return {
      bot: bot.name,
      services: [
        {
          source: 'lark',
          tool: 'orca lark',
          actsAs: 'bot',
          signedIn: connected,
          wakes: connected && !bot.paused,
          ...(detail ? { detail } : {}),
          ...(!connected
            ? {
                gap: 'Open Connectors on the bot page in Orca to set up Feishu or check its status.'
              }
            : {})
        }
      ],
      workspaces: apps.map((app) => ({
        ref: formatLarkWorkspaceRef(app.appId),
        source: 'lark',
        label: app.tenantName ?? app.botName ?? app.appId
      })),
      workspacesNote:
        'None. An automation reaches your owner on Feishu with `--results-to owner`, once they have paired.'
    }
  }
})
