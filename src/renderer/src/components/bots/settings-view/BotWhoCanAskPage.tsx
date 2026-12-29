// Who can ask the bot, every connector at once: each Feishu/Lark app's own whole list.
import type { Bot, BotLarkApp } from '../../../../../shared/bot-types'
import { BotNoConnectors } from '../../settings/bots/BotConnectorsSection'
import { type BotConnectorEntry, useBotConnectorEntries } from '../bot-connector-entries'
import { botConnectorTitleText } from '../bot-connector-titles'
import { ACCOUNT_CONNECTORS } from '../bot-connectors'
import { BotWhoCanAskList, type BotWhoCanAskService } from '../BotWhoCanAskList'
import { LarkHearAppsNote } from '../lark/LarkHearAppsNote'
import { useLarkWhoCanAsk } from '../lark/use-lark-who-can-ask'

type PeopleEntry = Extract<BotConnectorEntry, { kind: 'lark' }>

function ConnectorPeople({
  bot,
  entry,
  people,
  note
}: {
  bot: Bot
  entry: PeopleEntry
  people: BotWhoCanAskService
  note?: React.ReactNode
}): React.JSX.Element {
  const connector = ACCOUNT_CONNECTORS.find((candidate) => candidate.id === entry.kind)
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {connector ? <connector.Icon className="size-3.5 shrink-0" /> : null}
        <span className="min-w-0 truncate">{botConnectorTitleText(entry.title)}</span>
      </h3>
      <div className="rounded-[10px] bg-foreground/[0.035] p-3">
        <BotWhoCanAskList bot={bot} service={people} />
        {note}
      </div>
    </section>
  )
}

function LarkPeople({
  bot,
  entry,
  app
}: {
  bot: Bot
  entry: PeopleEntry
  app: BotLarkApp
}): React.JSX.Element {
  return (
    <ConnectorPeople
      bot={bot}
      entry={entry}
      people={useLarkWhoCanAsk(bot, app)}
      note={<LarkHearAppsNote bot={bot} app={app} className="mt-2 text-xs text-muted-foreground" />}
    />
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
        <LarkPeople key={entry.key} bot={bot} entry={entry} app={entry.lark} />
      ))}
    </>
  )
}
