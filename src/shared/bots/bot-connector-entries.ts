import type { IMessageCard } from '../connector-imessage-contract'
// A bot's connectors as one list. Fork: Feishu is the only built-in bot connector, so the rows are
// its Feishu apps, the repos its local GitHub connector watches, and the apps it has as tools. The
// desktop and the phone both list these rows, each from what its own reads say of every service.
import {
  botLarkApps,
  botLarkServiceName,
  type Bot,
  type BotDiscordServer,
  type BotLarkApp,
  type BotLinear,
  type BotTelegramLink
} from '../bot-types'
import type { BotOwnTool, BotToolProblem } from '../bot-tools'
import { COMPOSIO_SESSION_MCP_URL, type ComposioConnection } from '../composio/composio-apps'
import type { ConnectorGitHubInstallation } from '../connector-bot-github-contract'
import { BOT_MCP_APPS, type BotMcpApp } from './bot-mcp-apps'
import { botToolSubtitle, botToolTitle, isBotUrlTool } from './bot-tool-labels'
import {
  botConnectorTitles,
  type BotConnectorTitle,
  type BotConnectorTitleParts
} from './bot-connector-titles'

/** One Composio sign-in as each side reads it; an older host's has no id. */
type ComposioSignIn = Pick<ComposioConnection, 'app' | 'label'> & {
  id?: string
  name?: string
  status: string
}

/** A tool as each side reads it; the phone's sign-in carries only its state. */
type AppTool = Pick<BotOwnTool, 'name' | 'detail' | 'remote' | 'keyMissing'> & {
  signIn?: { state: NonNullable<BotOwnTool['signIn']>['state'] }
}

/** One remote tool as an app: `app` when it is one Add to <bot> lists, else added by URL. */
export type BotToolApp<Tool extends AppTool = BotOwnTool> = {
  tool: Tool
  app: BotMcpApp | null
  /** What the host's check says is wrong, for the bot's current agent; undefined: all is well. */
  problem: BotToolProblem | undefined
}

/** key: the owner's Composio key is refused or unreadable; unread: the sign-ins couldn't be read. */
export type ComposioProblem = 'key' | 'unread' | null

type UntitledEntry<Connection, Tool extends AppTool> = { key: string; needsOwner: boolean } & (
  | {
      kind: 'slack'
      /** None: its app was removed, but its Slack people remain. */ teamId?: string
      /** Its app is installed but needs Slack's update, not a sign-in. */ updateNeeded?: true
    }
  | { kind: 'linear'; linear: BotLinear }
  | { kind: 'discord'; discord: BotDiscordServer }
  | { kind: 'imessage'; imessage: IMessageCard }
  | { kind: 'telegram'; telegram: BotTelegramLink }
  | { kind: 'lark'; lark: BotLarkApp }
  | {
      kind: 'github'
      /** None: GitHub as a whole, until it is linked and installed. */ installation?: ConnectorGitHubInstallation
    }
  | { kind: 'google' }
  | { kind: 'webhooks' }
  | { kind: 'composio'; connection: Connection; problem: ComposioProblem }
  /** An app the bot has as a tool: one Add to <bot> lists, or one added by URL. */
  | ({ kind: 'app' } & BotToolApp<Tool>)
  /** Composio is in trouble and no sign-ins are known yet: one row to fix it. */
  | { kind: 'composio-problem'; problem: Exclude<ComposioProblem, null> }
)

/** One row; its title tells it from the bot's other rows of the same service. */
export type BotConnectorEntry<
  Connection extends ComposioSignIn = ComposioConnection,
  Tool extends AppTool = BotOwnTool
> = UntitledEntry<Connection, Tool> & { title: BotConnectorTitle }

/** What each side's reads say of the bot's services, as the list needs it. */
export type BotConnectorFacts<Tool extends AppTool> = {
  larkNeedsOwner?: (app: BotLarkApp) => boolean
  /** Null until read. */
  tools: {
    own: readonly Tool[]
    problems: Readonly<Record<string, BotToolProblem>>
  } | null
  words: { titleSeparator: string }
}

type ConnectorBot = Pick<
  Bot,
  | 'slack'
  | 'slackApps'
  | 'slackPending'
  | 'linear'
  | 'linearWorkspaces'
  | 'discordServers'
  | 'telegramBots'
  | 'larkApps'
  | 'members'
  | 'github'
  | 'google'
>

/** URL servers other than Composio's own, which is drawn as its apps. */
export function isBotAppTool(tool: AppTool): boolean {
  return isBotUrlTool(tool) && !COMPOSIO_SESSION_MCP_URL.test(tool.detail)
}

/** A tool's connector entry key, which follows its name. */
export function botToolAppEntryKey(name: string): string {
  return `app:${name}`
}

/** Saved values go through Orca's relay, so neither Orca nor its agent's CLI signs in. */
export function botToolAppSignsIn({
  tool,
  app
}: Pick<BotToolApp<AppTool>, 'tool' | 'app'>): boolean {
  return app?.signIn !== 'none' && (tool.signIn !== undefined || tool.remote)
}

/** Command tools stay in Tools; the Composio tool is drawn as its own app rows. */
export function botToolAppsOf<Tool extends AppTool>(
  own: readonly Tool[],
  problems: Readonly<Record<string, BotToolProblem>>
): BotToolApp<Tool>[] {
  return own.filter(isBotAppTool).map((tool) => ({
    tool,
    app: BOT_MCP_APPS.find((app) => app.id === tool.name) ?? null,
    problem: problems[tool.name]
  }))
}

/** Signing in again, entering a missing key, or fixing a server that won't start is the owner's to do. */
function botToolAppNeedsOwner({ tool, problem }: BotToolApp<AppTool>): boolean {
  if (tool.signIn) {
    return tool.signIn.state !== 'signed-in'
  }
  if (tool.keyMissing) {
    return true
  }
  return problem?.kind === 'sign-in' || problem?.kind === 'failed'
}

/** The list itself, in the order both sides draw it. */
export function botConnectorEntries<
  Tool extends AppTool,
  Connection extends ComposioSignIn = ComposioConnection
>(bot: ConnectorBot, facts: BotConnectorFacts<Tool>): BotConnectorEntry<Connection, Tool>[] {
  const { words } = facts
  const entries: UntitledEntry<Connection, Tool>[] = []
  const parts: BotConnectorTitleParts[] = []
  const add = (
    entry: UntitledEntry<Connection, Tool>,
    title: Omit<BotConnectorTitleParts, 'key'>
  ) => {
    entries.push(entry)
    parts.push({ key: entry.key, ...title })
  }
  for (const app of botLarkApps(bot)) {
    add(
      {
        kind: 'lark',
        key: `lark:${app.appId}`,
        lark: app,
        needsOwner: facts.larkNeedsOwner?.(app) ?? false
      },
      {
        service: botLarkServiceName(app),
        place: app.tenantName ?? null,
        hints: [app.botName, app.appId]
      }
    )
  }
  if (bot.github?.repos) {
    // Watched here by gh: one row for every repo, named by them.
    add(
      { kind: 'github', key: 'github', needsOwner: false },
      { service: 'GitHub', place: bot.github.repos.join(', ') }
    )
  }
  for (const app of facts.tools ? botToolAppsOf(facts.tools.own, facts.tools.problems) : []) {
    add(
      {
        kind: 'app',
        key: botToolAppEntryKey(app.tool.name),
        ...app,
        needsOwner: botToolAppNeedsOwner(app)
      },
      {
        service: app.app?.name ?? botToolTitle(app.tool.name),
        hints: [botToolSubtitle(app.tool)]
      }
    )
  }
  const titles = botConnectorTitles(parts, words.titleSeparator)
  return entries.map((entry) => ({ ...entry, title: titles.get(entry.key)! }))
}
