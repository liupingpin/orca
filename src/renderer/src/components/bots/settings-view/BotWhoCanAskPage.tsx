import type { Bot } from '../../../../../shared/bot-types'
import { useLarkPeople } from '../lark/BotLarkCard'
import { BotNoConnectors } from '../../settings/bots/BotConnectorsSection'
import { type BotConnectorEntry, useBotConnectorEntries } from '../bot-connector-entries'
import { botConnectorTitleText } from '../bot-connector-titles'
import { ACCOUNT_CONNECTORS } from '../bot-connectors'
import { BotWhoCanAskList } from '../BotWhoCanAskList'
type PeopleEntry = Extract<BotConnectorEntry, { kind: 'lark' }>

function ConnectorPeople({ bot, entry }: { bot: Bot; entry: PeopleEntry }): React.JSX.Element {
  const { people } = useLarkPeople(bot, entry.lark)
  const connector = ACCOUNT_CONNECTORS.find((candidate) => candidate.id === entry.kind)
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
        {connector ? <connector.Icon className="size-3.5 shrink-0" /> : null}
        <span className="min-w-0 truncate">{botConnectorTitleText(entry.title)}</span>
      </h3>
      <div className="rounded-[10px] bg-foreground/[0.035] p-3">
        <BotWhoCanAskList bot={bot} service={people} />
      </div>
    </section>
  )
}

export function BotWhoCanAskPage({ bot }: { bot: Bot }): React.JSX.Element {
  const entries = useBotConnectorEntries(bot).filter(
    (entry): entry is PeopleEntry => entry.kind === 'lark'
  )
  if (entries.length === 0) {
    return <BotNoConnectors bot={bot} />
  }
  return (
    <>
      {entries.map((entry) => (
        <ConnectorPeople key={entry.key} bot={bot} entry={entry} />
      ))}
    </>
  )
}
