import { existsSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { writeSecureJsonFile } from '../../shared/secure-storage/secure-file'
import type {
  WebDavSyncConfigInput,
  WebDavSyncResult,
  WebDavSyncStatus,
  WebDavSyncStatusView
} from '../../shared/webdav-sync/webdav-sync-types'
import { WebDavClient } from './webdav-client'
import {
  emptySyncState,
  openSyncFolder,
  runSync,
  SyncStateSchema,
  type SyncSource,
  type SyncState
} from './webdav-sync-engine'
import type { BotHostCoordinator } from './bot-host-coordinator'

const ConfigSchema = z.object({
  url: z.string().url(),
  username: z.string(),
  password: z.string(),
  syncPassword: z.string().min(1),
  intervalMinutes: z.number().int().min(1).max(1440),
  enabled: z.boolean()
})
type Config = z.infer<typeof ConfigSchema>

const DEBOUNCE_MS = 15_000

function addResults(total: WebDavSyncResult | null, next: WebDavSyncResult): WebDavSyncResult {
  return total
    ? {
        downloaded: total.downloaded + next.downloaded,
        uploaded: total.uploaded + next.uploaded,
        deletedLocally: total.deletedLocally + next.deletedLocally,
        conflicts: total.conflicts + next.conflicts,
        errors: [...total.errors, ...next.errors]
      }
    : next
}
const STARTUP_SYNC_DELAY_MS = 20_000

export class WebDavSyncService {
  private config: Config | null
  private status: WebDavSyncStatus
  private running: Promise<void> | null = null
  private again = false
  private timer: ReturnType<typeof setInterval> | null = null
  private debounce: ReturnType<typeof setTimeout> | null = null
  private readonly listeners = new Set<(status: WebDavSyncStatus) => void>()
  /** A takeover staged the old host's data; nothing more happens until Orca restarts. */
  private restartPending = false

  constructor(
    private readonly folder: string,
    private readonly sources: () => readonly SyncSource[],
    private readonly botHost: BotHostCoordinator | null = null
  ) {
    this.config = this.readConfig()
    this.status = {
      state: this.config?.enabled ? 'idle' : 'off',
      lastSyncAt: null,
      lastError: null,
      lastResult: null
    }
    this.schedule()
    // Once startup settles, so edits made on other computers meanwhile arrive without waiting a full interval.
    this.noteLocalChange(STARTUP_SYNC_DELAY_MS)
  }

  private configFile(): string {
    return join(this.folder, 'config.enc')
  }

  private stateFile(): string {
    return join(this.folder, 'state.json')
  }

  private readConfig(): Config | null {
    try {
      if (!existsSync(this.configFile())) {
        return null
      }
      const sealed = z.string().parse(JSON.parse(readFileSync(this.configFile(), 'utf8')))
      return ConfigSchema.parse(
        JSON.parse(getSecretStore().decryptString(Buffer.from(sealed, 'base64')))
      )
    } catch (error) {
      console.warn('[webdav-sync] Could not read the sync settings', error)
      return null
    }
  }

  private writeConfig(config: Config | null): void {
    if (!config) {
      rmSync(this.configFile(), { force: true })
      return
    }
    writeSecureJsonFile(
      this.configFile(),
      getSecretStore().encryptString(JSON.stringify(config)).toString('base64')
    )
  }

  private async loadState(): Promise<SyncState> {
    try {
      return SyncStateSchema.parse(JSON.parse(await readFile(this.stateFile(), 'utf8')))
    } catch {
      return emptySyncState()
    }
  }

  private async saveState(state: SyncState): Promise<void> {
    await mkdir(this.folder, { recursive: true })
    const temporary = `${this.stateFile()}.tmp`
    await writeFile(temporary, JSON.stringify(state))
    await rename(temporary, this.stateFile())
  }

  onStatusChanged(listener: (status: WebDavSyncStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private setStatus(next: Partial<WebDavSyncStatus>): void {
    this.status = { ...this.status, ...next }
    for (const listener of this.listeners) {
      listener(this.status)
    }
  }

  getStatus(): WebDavSyncStatusView {
    const { config } = this
    const host = this.botHost?.current()
    return {
      ...this.status,
      botHost: host
        ? { standby: host.standby, lease: host.lease, restartPending: this.restartPending }
        : null,
      config: config
        ? {
            url: config.url,
            username: config.username,
            intervalMinutes: config.intervalMinutes,
            enabled: config.enabled
          }
        : null
    }
  }

  /** Checks the server and the sync password before saving; a blank password keeps the saved one. */
  async configure(input: WebDavSyncConfigInput): Promise<void> {
    const previous = this.config
    const config = ConfigSchema.parse({
      ...input,
      password: input.password || previous?.password || '',
      syncPassword: input.syncPassword || previous?.syncPassword || ''
    })
    const client = new WebDavClient(config)
    await openSyncFolder(client, config.syncPassword)
    if (previous && (previous.url !== config.url || previous.username !== config.username)) {
      await this.saveState(emptySyncState())
    }
    await mkdir(this.folder, { recursive: true })
    this.config = config
    this.writeConfig(config)
    this.setStatus({ state: config.enabled ? 'idle' : 'off', lastError: null })
    this.schedule()
    if (config.enabled) {
      void this.syncNow()
    }
  }

  disconnect(): void {
    this.config = null
    this.writeConfig(null)
    this.setStatus({ state: 'off', lastError: null, lastResult: null })
    this.schedule()
  }

  private schedule(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    if (this.config?.enabled) {
      this.timer = setInterval(() => void this.syncNow(), this.config.intervalMinutes * 60_000)
      this.timer.unref()
    }
  }

  /** Something synced changed here: sync soon, once the edits settle. */
  noteLocalChange(delayMs = DEBOUNCE_MS): void {
    if (!this.config?.enabled) {
      return
    }
    if (this.debounce) {
      clearTimeout(this.debounce)
    }
    this.debounce = setTimeout(() => void this.syncNow(), delayMs)
    this.debounce.unref()
  }

  async syncNow(): Promise<WebDavSyncStatus> {
    const config = this.config
    if (!config?.enabled) {
      return this.status
    }
    if (this.running) {
      this.again = true
      await this.running
      return this.status
    }
    this.running = (async () => {
      // Runs asked for while one was going fold into it, so their counts add up rather than replace.
      let total: WebDavSyncResult | null = null
      do {
        this.again = false
        this.setStatus({ state: 'syncing' })
        const startedAt = Date.now()
        try {
          const result = await runSync({
            client: new WebDavClient(config),
            password: config.syncPassword,
            sources: this.sources(),
            loadState: () => this.loadState(),
            saveState: (state) => this.saveState(state),
            afterItems: async (folder) => {
              if (this.botHost && !this.restartPending) {
                await this.botHost.reconcile(folder)
              }
            }
          })
          console.info(
            `[webdav-sync] synced in ${Date.now() - startedAt}ms: ${result.downloaded} in, ${result.uploaded} out, ${result.deletedLocally} removed, ${result.conflicts} conflicts, ${result.errors.length} errors`
          )
          this.setStatus({
            state: 'idle',
            lastSyncAt: Date.now(),
            lastResult: (total = addResults(total, result)),
            lastError: result.errors.length > 0 ? result.errors.slice(0, 3).join('\n') : null
          })
        } catch (error) {
          this.setStatus({
            state: 'error',
            lastError: error instanceof Error ? error.message : String(error)
          })
        }
      } while (this.again && this.config?.enabled)
    })()
    try {
      await this.running
    } finally {
      this.running = null
    }
    return this.status
  }

  /** Makes this computer the bot host; true when Orca must restart to bring in the old host's data. */
  async takeOverBots(): Promise<{ restartNeeded: boolean }> {
    const config = this.config
    if (!config || !this.botHost) {
      throw new Error('Set up WebDAV sync first.')
    }
    if (this.running) {
      await this.running
    }
    const client = new WebDavClient(config)
    const { key } = await openSyncFolder(client, config.syncPassword)
    const state = await this.loadState()
    if (state.remoteCreatedAt === null) {
      throw new Error('Sync once before taking over the bots.')
    }
    const result = await this.botHost.takeOver({ client, key, deviceId: state.deviceId })
    this.restartPending = result.restartNeeded
    this.setStatus({})
    return result
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
    }
    if (this.debounce) {
      clearTimeout(this.debounce)
    }
  }
}
