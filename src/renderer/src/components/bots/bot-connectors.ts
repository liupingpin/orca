import { useBotHostHas } from '@/lib/bot-host-status'
import { BOTS_CONNECTORS_RUNTIME_CAPABILITY } from '../../../../shared/bot-runtime-capabilities'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { ComponentType } from 'react'
import { translate } from '@/i18n/i18n'
import { useBotLark } from '@/lib/bot-lark-state'
import { botLarkApps, type Bot } from '../../../../shared/bot-types'
import { LarkIcon } from '../icons/LarkIcon'
import { GitHubIcon } from '../icons/GitHubIcon'
export type BotConnector = {
  id: 'slack' | 'discord' | 'telegram' | 'lark' | 'google' | 'linear' | 'github' | 'webhooks'
  label: string
  Icon: ComponentType<{ className?: string }>
  /** False shows the connector as "Coming soon"; see useBotConnectorAvailable for Linear and GitHub. */
  available: boolean
  /** link: an account the connector list links. chat: set up by asking the bot in its Chat. */
  add: 'link' | 'chat'
}

/** Where people can reach a bot, in the order every connector list shows them. */
export const BOT_CONNECTORS: readonly BotConnector[] = [
  {
    id: 'lark',
    get label() {
      return translate('bots.lark.service.feishu', 'Feishu')
    },
    Icon: LarkIcon,
    available: true,
    add: 'link'
  },
  {
    id: 'github',
    label: 'GitHub',
    Icon: GitHubIcon,
    available: true,
    add: 'link'
  }
]

/** The connectors that link an account, for lists of linked accounts across bots. */
export const ACCOUNT_CONNECTORS = BOT_CONNECTORS.filter((connector) => connector.add === 'link')

export function useBotConnectorAvailable(
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): (connector: BotConnector) => boolean {
  const lark = useBotLark(hostId)
  return (connector) =>
    connector.id === 'github' || (connector.id === 'lark' && lark.status === 'ready')
}

export function connectorAdded(bot: Bot, id: BotConnector['id']): boolean {
  if (id === 'github') {
    return bot.github?.repos !== undefined
  }
  return id === 'lark' && botLarkApps(bot).length > 0
}

export function useBotConnectorState(bot: Bot) {
  const available = useBotConnectorAvailable(bot.hostId)
  const supported = useBotHostHas(bot.hostId, BOTS_CONNECTORS_RUNTIME_CAPABILITY)
  return {
    catalog: BOT_CONNECTORS,
    available: (connector: BotConnector) => supported && available(connector),
    added: (connector: BotConnector) => connectorAdded(bot, connector.id)
  }
}

/** The action that adds access to a connected account connector, on its chat card and its row: GitHub's
 *  install page adds repositories or organizations, Slack and Linear another workspace. */
export function connectorAddAccessLabel(id: 'slack' | 'linear' | 'github' | 'discord'): string {
  if (id === 'github') {
    return translate('bots.connectors.addGitHubAccess', 'Add repositories or organizations')
  }
  if (id === 'discord') {
    return translate('bots.connectors.addAnotherServer', 'Add another server')
  }
  return translate('bots.connectors.addAnotherWorkspace', 'Add another workspace')
}
