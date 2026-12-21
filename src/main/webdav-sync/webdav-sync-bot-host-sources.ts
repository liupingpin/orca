// Bot automations and Feishu app credentials. Every computer keeps a copy; only the bot host acts on them.
import type {
  Automation,
  AutomationCreateInput,
  AutomationUpdateInput
} from '../../shared/automations/automation-definition'
import type { SyncSource } from './webdav-sync-engine'
import type { LarkAppCredential, LarkCredentialStore } from '../lark/lark-credential-store'
import { isBotHostStandby } from './bot-host-standby'

/** What a bot automation means on every computer; the rest is this computer's scheduling and places. */
const PORTABLE_AUTOMATION_FIELDS = [
  'name',
  'prompt',
  'precheck',
  'agentId',
  'extraAgentArgs',
  'bot',
  'on',
  'once',
  'workspaceMode',
  'baseBranch',
  'reuseSession',
  'timezone',
  'timezoneExplicit',
  'rrule',
  'dtstart',
  'enabled',
  'missedRunGraceMinutes',
  'createdBy'
] as const satisfies readonly (keyof Automation & keyof AutomationUpdateInput)[]

type PortableAutomation = Pick<Automation, (typeof PORTABLE_AUTOMATION_FIELDS)[number]>

function portableAutomation(automation: Automation): PortableAutomation {
  const picked: Record<string, unknown> = {}
  for (const field of PORTABLE_AUTOMATION_FIELDS) {
    picked[field] = automation[field]
  }
  // The chat a run continues is a session on the computer that made it.
  if (automation.bot) {
    const { chat: _chat, ...bot } = automation.bot
    picked.bot = bot
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: built from PORTABLE_AUTOMATION_FIELDS of an Automation.
  return picked as PortableAutomation
}

type AutomationsStore = {
  listAutomations(): Automation[]
  getBots(): { id: string }[]
  createAutomation(input: AutomationCreateInput, options?: { id?: string }): Automation
  updateAutomation(id: string, updates: AutomationUpdateInput): Automation
  deleteAutomation(id: string): void
}

export function botAutomationsSyncSource(
  store: AutomationsStore,
  notifyChanged: () => void
): SyncSource {
  const prefix = 'automation/'
  const ownBotAutomation = (id: string) =>
    store.listAutomations().find((automation) => automation.id === id && automation.bot)
  return {
    kind: 'automation',
    snapshot: async () =>
      store
        .listAutomations()
        .filter((automation) => automation.bot?.botId)
        .map((automation) => ({
          id: `${prefix}${automation.id}`,
          payload: portableAutomation(automation)
        })),
    apply: async (id, payload) => {
      const automationId = id.slice(prefix.length)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a PortableAutomation another Orca sent; the store validates on write.
      const synced = payload as PortableAutomation
      if (!synced?.bot?.botId || !store.getBots().some((bot) => bot.id === synced.bot?.botId)) {
        return
      }
      const existing = ownBotAutomation(automationId)
      if (existing) {
        const chat = existing.bot?.chat
        store.updateAutomation(automationId, {
          ...synced,
          bot: chat ? { ...synced.bot, chat } : synced.bot
        })
      } else {
        store.createAutomation({ ...synced, projectId: '' }, { id: automationId })
      }
      notifyChanged()
    },
    remove: async (id) => {
      const automationId = id.slice(prefix.length)
      if (ownBotAutomation(automationId)) {
        store.deleteAutomation(automationId)
        notifyChanged()
      }
    }
  }
}

type LarkHostSide = {
  syncSavedApps(): Promise<void>
  disconnectApp(appId: string): Promise<void>
}

export function larkAppsSyncSource(
  credentials: () => LarkCredentialStore,
  larkHost: () => LarkHostSide | null
): SyncSource {
  const prefix = 'larkapp/'
  return {
    kind: 'larkapp',
    snapshot: async () =>
      (await credentials().listApps()).map(({ updatedAt: _updatedAt, ...app }) => ({
        id: `${prefix}${app.appId}`,
        payload: app
      })),
    apply: async (_id, payload) => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a credential another Orca sent; saveApp parses it.
      await credentials().saveApp(payload as Omit<LarkAppCredential, 'updatedAt'>)
      if (!isBotHostStandby()) {
        await larkHost()?.syncSavedApps()
      }
    },
    remove: async (id) => {
      const appId = id.slice(prefix.length)
      await larkHost()?.disconnectApp(appId)
      await credentials().deleteApp(appId)
    }
  }
}
