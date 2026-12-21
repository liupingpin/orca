// Which computer runs the bots when settings sync over WebDAV. Read synchronously and cached, so the
// bots, Feishu and the scheduler see it before WebDAV sync itself starts.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import * as z from 'zod'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'

export const BotHostLeaseSchema = z.object({
  deviceId: z.string().min(1),
  deviceName: z.string(),
  since: z.number(),
  /** The bot host's last sync; another computer shows it before taking over. */
  lastSeenAt: z.number(),
  /** When the bot host last sent its runtime data, null before the first. */
  snapshotAt: z.number().nullable()
})
export type BotHostLease = z.infer<typeof BotHostLeaseSchema>

const CacheSchema = z.object({ standby: z.boolean(), lease: BotHostLeaseSchema.nullable() })
type BotHostState = z.infer<typeof CacheSchema>

let cached: BotHostState | null = null
const listeners = new Set<(standby: boolean) => void>()

export function botHostStateFile(userDataPath = getCanonicalUserDataPath()): string {
  return join(userDataPath, 'webdav-sync', 'bot-host.json')
}

function read(): BotHostState {
  if (cached) {
    return cached
  }
  try {
    const file = botHostStateFile()
    cached = existsSync(file)
      ? CacheSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
      : { standby: false, lease: null }
  } catch {
    // No app environment (unit tests) or an unreadable file: run bots as before sync existed.
    cached = { standby: false, lease: null }
  }
  return cached
}

/** True while another computer is the bot host: bots, Feishu and bot automations stay quiet here. */
export function isBotHostStandby(): boolean {
  return read().standby
}

export function readBotHostState(): BotHostState {
  return read()
}

/** `applyNow: false` saves it for the next start only, as a takeover that restarts Orca does. */
export function writeBotHostState(next: BotHostState, options: { applyNow?: boolean } = {}): void {
  const file = botHostStateFile()
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(`${file}.tmp`, JSON.stringify(next))
  renameSync(`${file}.tmp`, file)
  if (options.applyNow === false) {
    return
  }
  const was = read().standby
  cached = next
  if (was !== next.standby) {
    for (const listener of listeners) {
      listener(next.standby)
    }
  }
}

export function onBotHostStandbyChanged(listener: (standby: boolean) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
