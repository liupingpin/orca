import { useMemo } from 'react'
import { ownBotHost } from '@/lib/bot-hosts'
import { useBotLark } from '@/lib/bot-lark-state'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import {
  botConnectorEntries,
  type BotConnectorEntry
} from '../../../../shared/bots/bot-connector-entries'
import { useBotTools, type BotToolsCheck } from './bot-tool-checks'
import { larkCardFace } from './lark/bot-lark-card-face'
export type {
  BotConnectorEntry,
  ComposioProblem
} from '../../../../shared/bots/bot-connector-entries'

type BotConnectorInventory = {
  entries: BotConnectorEntry[]
  /** Absent rows from these services may still be configured on the host. */
  unresolved: string[]
}

const EMPTY_INVENTORY: BotConnectorInventory = { entries: [], unresolved: [] }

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
  const t = useTranslate()
  return useMemo(() => {
    if (!bot) {
      return EMPTY_INVENTORY
    }
    return {
      unresolved: tools.status === 'ready' ? [] : ['app'],
      entries: botConnectorEntries(bot, {
        larkNeedsOwner: (app) => {
          const tone = larkCardFace(app, lark).status?.tone
          return tone === 'attention' || tone === 'warning'
        },
        tools:
          tools.status === 'ready' && 'own' in tools.tools
            ? { own: tools.tools.own, problems: tools.problems }
            : null,
        words: { titleSeparator: t('bots.connector.titleSeparator', ' · ') }
      })
    }
  }, [bot, lark, tools, t])
}
