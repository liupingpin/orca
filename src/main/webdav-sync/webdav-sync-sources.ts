import { mkdir, readdir, readFile, rm, stat, writeFile, rename } from 'node:fs/promises'
import { dirname, join, posix, sep } from 'node:path'
import type { Bot } from '../../shared/bot-types'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { syncedBotOf } from '../bots/bot-synced-adoption'
import type { SyncSource } from './webdav-sync-engine'

/** Settings that describe this computer (paths, shells, accounts, devices) or record a one-time
 *  migration here; every other setting follows the person to each computer. */
const MACHINE_SETTING_KEYS: ReadonlySet<string> = new Set([
  'workspaceDir',
  'workspaceDirHistory',
  'hostSettingOverrides',
  'terminalWindowsShell',
  'terminalDefaultShell',
  'terminalDefaultShellArgs',
  'terminalWindowsWslDistro',
  'terminalWindowsPowerShellImplementation',
  'localAccountRuntime',
  'localAccountWslDistro',
  'localAgentRuntime',
  'localAgentWslDistro',
  'localWindowsRuntimeDefault',
  'httpProxyUrl',
  'httpProxyBypassRules',
  'electronHttp1CompatibilityMode',
  'floatingTerminalCwd',
  'floatingTerminalTrustedCwds',
  'browserDefaultProfileIdByHostId',
  'browserSshWorkspaceRoutingEnabled',
  'browserSshWorkspaceRoutingDisabledTargetIds',
  'browserSshWorkspaceRoutingProbeSkippedTargetIds',
  'codexManagedAccounts',
  'activeCodexManagedAccountId',
  'activeCodexManagedAccountIdsByRuntime',
  'claudeManagedAccounts',
  'activeClaudeManagedAccountId',
  'activeClaudeManagedAccountIdsByRuntime',
  'providerAccountOrder',
  'automaticAccountSwitching',
  'pausedAccounts',
  'opencodeSessionCookie',
  'opencodeWorkspaceId',
  'terminalScopeHistoryByWorktree',
  'terminalHiddenViewParking',
  'terminalSshViewParking',
  'terminalHiddenWorktreeRetentionBudget',
  'terminalMainSideEffectAuthority',
  'terminalHiddenDeliveryGate',
  'terminalModelQueryAuthority',
  'terminalHiddenOutputTailReplay',
  'codexSessionSourceHome',
  'agentCmdOverrides',
  'agentStateRulesPath',
  'keepComputerAwakeWhileAgentsRun',
  'computerAwakeMode',
  'mobileEmulatorEnabled',
  'mobileEmulatorDefaultDeviceUdid',
  'androidSdkPath',
  'mobilePairingConnectionMode',
  'mobilePairingCustomAddress',
  'mobilePairingCustomAddresses',
  'machineName',
  'activeRuntimeEnvironmentId',
  'experimentalWslHosts',
  'wslHostOfferDismissed',
  'botsEnabled'
])

export function isSyncedSettingKey(key: string): boolean {
  return !MACHINE_SETTING_KEYS.has(key) && !/Defaulted|Migrated|Migration/.test(key)
}

type SettingsStore = {
  getSettings(): GlobalSettings
  updateSettings(updates: Partial<GlobalSettings>, options?: { notifyListeners?: boolean }): unknown
}

export function settingsSyncSource(store: SettingsStore): SyncSource {
  const prefix = 'setting/'
  return {
    kind: 'setting',
    snapshot: async () =>
      Object.entries(store.getSettings())
        .filter(([key, value]) => value !== undefined && isSyncedSettingKey(key))
        .map(([key, value]) => ({ id: `${prefix}${key}`, payload: value })),
    apply: async (id, payload) => {
      const key = id.slice(prefix.length)
      if (!isSyncedSettingKey(key)) {
        return
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the value another Orca saved under this key; updateSettings normalizes it.
      store.updateSettings({ [key]: payload } as Partial<GlobalSettings>, { notifyListeners: true })
    },
    // A setting has no "absent" to go back to; a removal elsewhere leaves this computer's value.
    remove: async () => {}
  }
}

type BotsSide = {
  list(): Bot[]
  adoptSynced(synced: unknown): Promise<Bot>
  delete(params: { botId: string; deleteFolder: boolean }): Promise<unknown>
}

export function botsSyncSource(bots: BotsSide): SyncSource {
  const prefix = 'bot/'
  return {
    kind: 'bot',
    snapshot: async () =>
      bots.list().map((bot) => ({ id: `${prefix}${bot.id}`, payload: syncedBotOf(bot) })),
    apply: async (_id, payload) => {
      await bots.adoptSynced(payload)
    },
    remove: async (id) => {
      const botId = id.slice(prefix.length)
      if (bots.list().some((bot) => bot.id === botId)) {
        // The home folder stays: deleting a bot elsewhere never removes files here.
        await bots.delete({ botId, deleteFolder: false })
      }
    }
  }
}

const MAX_HOME_FILE_BYTES = 4 * 1024 * 1024
const SKIPPED_HOME_DIRECTORIES: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  '.cache',
  'tmp'
])
const FOLDER_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
// Each computer makes these from skills/ itself (links, or copies for Windows Antigravity).
const GENERATED_HOME_PREFIXES = ['.agents/skills/', '.claude/skills/']

/** `botfile/<folder>/<path>` back to a file inside `botsRoot`, or null for anything that could leave it. */
export function botHomeFilePath(botsRoot: string, id: string): string | null {
  const rest = id.startsWith('botfile/') ? id.slice('botfile/'.length) : null
  const slash = rest?.indexOf('/') ?? -1
  if (!rest || slash <= 0) {
    return null
  }
  const folder = rest.slice(0, slash)
  const relative = rest.slice(slash + 1)
  const parts = relative.split('/')
  if (
    !FOLDER_PATTERN.test(folder) ||
    relative.length === 0 ||
    relative.includes('\\') ||
    relative.includes('\0') ||
    posix.isAbsolute(relative) ||
    /^[a-zA-Z]:/.test(relative) ||
    GENERATED_HOME_PREFIXES.some((prefix) => `${relative}/`.startsWith(prefix)) ||
    parts.some(
      (part) => part === '' || part === '.' || part === '..' || SKIPPED_HOME_DIRECTORIES.has(part)
    )
  ) {
    return null
  }
  return join(botsRoot, folder, ...parts)
}

async function walk(root: string, relative: string, out: string[]): Promise<void> {
  const entries = await readdir(join(root, relative), { withFileTypes: true }).catch(() => [])
  for (const entry of entries) {
    const path = relative ? `${relative}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (!SKIPPED_HOME_DIRECTORIES.has(entry.name)) {
        await walk(root, path, out)
      }
    } else if (entry.isFile()) {
      out.push(path)
    }
  }
}

function conflictName(path: string, stamp: string): string {
  const dot = path.lastIndexOf('.')
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf(sep))
  return dot > slash + 1
    ? `${path.slice(0, dot)}.conflict-${stamp}${path.slice(dot)}`
    : `${path}.conflict-${stamp}`
}

async function writeAtomically(path: string, bytes: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.orca-sync-${process.pid}`
  await writeFile(temporary, bytes)
  await rename(temporary, path)
}

export function botHomeFilesSyncSource(deps: {
  botsRoot: () => string
  bots: () => Bot[]
}): SyncSource {
  return {
    kind: 'botfile',
    snapshot: async () => {
      const botsRoot = deps.botsRoot()
      const items: { id: string; payload: unknown }[] = []
      for (const bot of deps.bots()) {
        const files: string[] = []
        await walk(join(botsRoot, bot.folder), '', files)
        for (const file of files) {
          const id = `botfile/${bot.folder}/${file}`
          const path = botHomeFilePath(botsRoot, id)
          const size = path ? (await stat(path).catch(() => null))?.size : undefined
          if (
            !path ||
            size === undefined ||
            size > MAX_HOME_FILE_BYTES ||
            file.includes('.orca-sync-')
          ) {
            continue
          }
          const bytes = await readFile(path).catch(() => null)
          if (bytes) {
            items.push({ id, payload: bytes.toString('base64') })
          }
        }
      }
      return items
    },
    apply: async (id, payload) => {
      const path = botHomeFilePath(deps.botsRoot(), id)
      if (path && typeof payload === 'string') {
        await writeAtomically(path, Buffer.from(payload, 'base64'))
      }
    },
    remove: async (id) => {
      const path = botHomeFilePath(deps.botsRoot(), id)
      if (path) {
        await rm(path, { force: true })
      }
    },
    keepConflictCopy: async (id, payload) => {
      const path = botHomeFilePath(deps.botsRoot(), id)
      if (path && typeof payload === 'string') {
        const stamp = new Date().toISOString().replace(/[:.]/g, '-')
        await writeAtomically(conflictName(path, stamp), Buffer.from(payload, 'base64'))
      }
    }
  }
}
