import { formatBotConnectors, type BotConnectorsView } from '../../shared/bots/bot-connectors-view'
import { readInjectedAgentSessionId } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { callBots } from './bot'

export const BOT_CONNECTORS_HANDLERS: Record<string, CommandHandler> = {
  'bot connectors': async ({ client, json }) => {
    const callerSessionId = readInjectedAgentSessionId()
    if (!callerSessionId) {
      throw new RuntimeClientError('invalid_argument', "Run this from a bot's chat.")
    }
    const view = await callBots<BotConnectorsView>(client, 'bots.connectors', {
      callerSessionId
    })
    printResult(view, json, formatBotConnectors)
  }
}
