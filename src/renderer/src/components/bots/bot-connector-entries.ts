// The desktop's reads of a bot's connectors, as the shared list (src/shared/bots/bot-connector-entries):
// its Feishu apps, its local GitHub repos and the apps it has as tools. Settings and the bot page's
// Connectors tab list these rows; Needs you and the tab count the ones that need the owner.
import { useMemo } from 'react'
import { ownBotHost } from '@/lib/bot-hosts'
import { readBotLark, useBotLark, type BotLarkView } from '@/lib/bot-lark-state'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import type { Bot } from '../../../../shared/bot-types'
import {
  botConnectorEntries as sharedBotConnectorEntries,
  type BotConnectorEntry
} from '../../../../shared/bots/bot-connector-entries'
import {
  readFinishedTools,
  useBotTools,
  type BotToolsCheck,
  type BotToolsView
} from './bot-tool-checks'
import { larkCardFace } from './lark/bot-lark-card-face'

export type {
  BotConnectorEntry,
  ComposioProblem
} from '../../../../shared/bots/bot-connector-entries'

/** What the list is built from: the stores each connector's row reads. */
export type BotConnectorSources = {
  lark?: BotLarkView
  tools: BotToolsView
}

type BotConnectorInventory = {
  entries: BotConnectorEntry[]
  /** Absent rows from these services may still be configured on the host. */
  unresolved: string[]
  /** The apps' first read has not answered yet, so no rows does not mean none. */
  loading: boolean
}

const EMPTY_INVENTORY: BotConnectorInventory = { entries: [], unresolved: [], loading: false }

/**
 * The bot's connector rows in list order; null (no bot shown) reads nothing. Only a shown list
 * checks its apps' sign-ins (`apps`); counts and badges take a check it already ran (`finished`).
 */
export function useBotConnectorEntries(
  bot: Bot | null,
  appsCheck: Extract<BotToolsCheck, 'apps' | 'finished'> = 'finished'
): BotConnectorEntry[] {
  return useBotConnectorInventory(bot, appsCheck).entries
}

export function useBotConnectorInventory(
  bot: Bot | null,
  appsCheck: Extract<BotToolsCheck, 'apps' | 'finished'>
): BotConnectorInventory {
  const lark = useBotLark(bot?.hostId ?? ownBotHost().hostId, bot !== null)
  const { view: tools } = useBotTools(bot, appsCheck)
  // Changes with the UI language, so the translated titles follow a switch.
  const t = useTranslate()
  // The panel header, tab and toggle all read it, so one list per change of its sources.
  return useMemo(() => {
    if (!bot) {
      return EMPTY_INVENTORY
    }
    return {
      entries: botConnectorEntries(bot, { lark, tools }, t),
      unresolved: tools.status === 'ready' ? [] : ['app'],
      loading: tools.status === 'loading'
    }
  }, [bot, lark, tools, t])
}

/** The list itself, from the bot and its sources. */
export function botConnectorEntries(
  bot: Bot,
  { lark = { status: 'off' }, tools }: BotConnectorSources,
  t: Translate = translate
): BotConnectorEntry[] {
  return sharedBotConnectorEntries(bot, {
    larkNeedsOwner: (app) => larkCardFace(app, lark).status?.tone === 'attention',
    tools:
      tools.status === 'ready' && 'own' in tools.tools
        ? { own: tools.tools.own, problems: tools.problems }
        : null,
    words: { titleSeparator: t('bots.connector.titleSeparator', ' · ') }
  })
}

/** The rows that need the owner, from what the stores last read, outside React. */
export function readBotConnectorsNeedingOwner(bot: Bot): BotConnectorEntry[] {
  return botConnectorEntries(bot, {
    lark: readBotLark(bot.hostId),
    tools: readFinishedTools(bot)
  }).filter((entry) => entry.needsOwner)
}
