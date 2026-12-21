import type { Bot } from '../../shared/bot-types'
import { BotSchema } from '../../shared/bot-types'
import type { BotControllerDependencies } from './bot-controller'
import { type BotStore, persistBotStore, requireBotStore } from './bot-controller-store'
import { join } from 'node:path'
import { botHomeFolder } from './bot-home'
import { linkBotOwnSkills } from './bot-own-skills'
import { botsHomeCreateInput } from './bot-home-allocation'

/** Fields that only mean something on the computer that wrote them. */
const LOCAL_BOT_FIELDS = [
  'folderWorkspaceId',
  'chatSessionId',
  'chatStartedAt',
  'chatAgent',
  'itemsSeen',
  'itemsCleared',
  'shares'
] as const satisfies readonly (keyof Bot)[]

export type SyncedBot = Omit<Bot, (typeof LOCAL_BOT_FIELDS)[number]>

export function syncedBotOf(bot: Bot): SyncedBot {
  const copy: Record<string, unknown> = { ...bot }
  for (const field of LOCAL_BOT_FIELDS) {
    delete copy[field]
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a Bot with LOCAL_BOT_FIELDS removed.
  return copy as SyncedBot
}

/** The record to save for a bot synced from another computer, making its home workspace here when this
 *  computer has none. Returns whether a workspace was made, which the project catalog then announces. */
export async function adoptSyncedBotRecord(
  deps: Pick<BotControllerDependencies, 'botsRoot' | 'filesystem' | 'createFolderWorkspace'>,
  store: BotStore,
  synced: unknown
): Promise<{ bot: Bot; madeWorkspace: boolean }> {
  const existing = store.getBots().find((bot) => bot.id === (synced as { id?: unknown })?.id)
  const local: Partial<Bot> = existing
    ? Object.fromEntries(LOCAL_BOT_FIELDS.map((field) => [field, existing[field]]))
    : { chatSessionId: null }
  const botsRoot = deps.botsRoot()
  const draft = BotSchema.parse({
    ...(synced as object),
    ...local,
    folderWorkspaceId: local.folderWorkspaceId ?? 'pending'
  })
  const homePath = botHomeFolder(draft, botsRoot)
  const workspaces = store.getFolderWorkspaces()
  const workspace =
    workspaces.find((entry) => entry.id === existing?.folderWorkspaceId) ??
    workspaces.find((entry) => !entry.connectionId && entry.folderPath === homePath)
  if (workspace) {
    return { bot: { ...draft, folderWorkspaceId: workspace.id }, madeWorkspace: false }
  }
  // The home's files arrive through sync too; the folder may already be there from them.
  await deps.filesystem.makeDirectory(homePath)
  const made = await deps.createFolderWorkspace(
    botsHomeCreateInput(store, botsRoot, {
      name: draft.name,
      folderPath: homePath,
      agent: draft.agent
    })
  )
  return { bot: { ...draft, folderWorkspaceId: made.id }, madeWorkspace: true }
}

/** Saves a synced bot over this computer's copy, keeping what only means something here, or adds it
 *  with a home workspace made for it. Runs inside the bot controller's queue. */
export async function adoptSyncedBot(
  deps: Pick<
    BotControllerDependencies,
    'botsRoot' | 'filesystem' | 'createFolderWorkspace' | 'notifyBotsWritten' | 'getStore'
  >,
  synced: unknown
): Promise<Bot> {
  const store = requireBotStore(deps.getStore())
  const { bot, madeWorkspace } = await adoptSyncedBotRecord(deps, store, synced)
  store.saveBot(bot)
  await persistBotStore(store)
  // What a new home has but sync does not carry: the empty memory folder and each agent's skills link.
  const home = botHomeFolder(bot, deps.botsRoot())
  await deps.filesystem.makeDirectory(join(home, 'memory'))
  await linkBotOwnSkills(home, { agent: bot.agent }).catch((error: unknown) =>
    console.warn('[webdav-sync] Could not link the synced bot skills', bot.id, error)
  )
  deps.notifyBotsWritten(madeWorkspace)
  return bot
}
