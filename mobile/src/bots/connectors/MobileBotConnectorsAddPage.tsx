// Connectors › Add a connector: what Connectors knows of the bot, as the Add page's options.
import type { ReactNode } from 'react'
import type { useMobileComposio } from '../../session/native-chat/transcript/bot-cards/mobile-composio-store'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { PhoneBot } from '../host-bots-operations'
import type { useBotToolsPage } from '../tools/use-bot-tools-page'
import type { ConnectorPage } from './connector-pages'
import { MobileBotAddConnector } from './MobileBotAddConnector'

export function MobileBotConnectorsAddPage(props: {
  client: RpcClient | null
  bot: PhoneBot
  online: boolean
  banner: ReactNode
  page: Extract<ConnectorPage, { kind: 'add' }>
  setPage: (page: ConnectorPage) => void
  /** The bot's app tools, as Connectors read them. */
  tools: ReturnType<typeof useBotToolsPage>
  composio: ReturnType<typeof useMobileComposio>
  hasWebhooks: boolean
  onAskInChat?: ((draft: string) => void) | null
}) {
  return (
    <MobileBotAddConnector
      botName={props.bot.name}
      disabled={!props.online}
      banner={props.banner}
      onBack={() => props.setPage({ kind: 'list' })}
      onAddByUrl={() => props.setPage({ kind: 'add-tool', from: props.page })}
      // A bot already on GitHub opens its page, whose Change repositories adds more.
      onGitHub={() =>
        props.setPage(
          props.bot.github?.repos ? { kind: 'github' } : { kind: 'github-setup', from: props.page }
        )
      }
    />
  )
}
