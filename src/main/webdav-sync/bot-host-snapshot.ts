// The bot host's runtime data, carried to a computer that takes over. Bot chats and group rooms live in
// databases shared with every other chat, so they stay on the computer that had them.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gunzipSync, gzipSync } from 'node:zlib'
import * as z from 'zod'
import SyncDatabase from '../sqlite/sync-database'

/** Each one, by name, in the profile's user data folder. */
const RUNTIME_FILES: readonly { name: string; sqlite: boolean }[] = [
  { name: 'bot-items.sqlite', sqlite: true },
  { name: 'bot-work.sqlite', sqlite: true },
  { name: 'bot-look-around.json', sqlite: false },
  { name: 'orca-github-triggers.json', sqlite: false },
  { name: 'lark-state.json', sqlite: false }
]
const RUNTIME_FILE_NAMES: ReadonlySet<string> = new Set(RUNTIME_FILES.map((file) => file.name))
const SQLITE_SIDECARS = ['-wal', '-shm', '-journal']

const SnapshotSchema = z.object({
  version: z.literal(1),
  createdAt: z.number(),
  files: z.record(z.string(), z.string())
})

async function sqliteBytes(path: string): Promise<Buffer> {
  const folder = await mkdtemp(join(tmpdir(), 'orca-bot-snapshot-'))
  const copy = join(folder, 'copy.sqlite')
  const source = new SyncDatabase(path, { readonly: true, fileMustExist: true, timeout: 5000 })
  try {
    // A consistent copy while the bots DB worker keeps writing (WAL allows a concurrent reader).
    await source.backup(copy)
  } finally {
    source.close()
  }
  try {
    return await readFile(copy)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

/** Gzipped JSON of the runtime files that exist, ready to seal. */
export async function buildBotHostSnapshot(
  userDataPath: string,
  now = Date.now()
): Promise<Buffer> {
  const files: Record<string, string> = {}
  for (const file of RUNTIME_FILES) {
    const path = join(userDataPath, file.name)
    if (!existsSync(path)) {
      continue
    }
    const bytes = file.sqlite ? await sqliteBytes(path) : await readFile(path)
    files[file.name] = bytes.toString('base64')
  }
  return gzipSync(Buffer.from(JSON.stringify({ version: 1, createdAt: now, files })))
}

function takeoverFolder(userDataPath: string): string {
  return join(userDataPath, 'webdav-sync', 'takeover')
}

/** Writes the snapshot beside the profile; the next start moves it into place before anything opens it. */
export function stageBotHostSnapshot(userDataPath: string, snapshot: Buffer): void {
  const parsed = SnapshotSchema.parse(JSON.parse(gunzipSync(snapshot).toString('utf8')))
  const folder = takeoverFolder(userDataPath)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const names = Object.keys(parsed.files).filter((name) => RUNTIME_FILE_NAMES.has(name))
  for (const name of names) {
    writeFileSync(join(folder, name), Buffer.from(parsed.files[name], 'base64'))
  }
  writeFileSync(
    join(folder, 'pending.json'),
    JSON.stringify({ createdAt: parsed.createdAt, files: names })
  )
}

export function hasStagedBotHostSnapshot(userDataPath: string): boolean {
  return existsSync(join(takeoverFolder(userDataPath), 'pending.json'))
}

/** At startup, before the profile and the bots open anything: swaps the staged files in, keeping
 *  this computer's own copies in webdav-sync/replaced-<time>. Every runtime file the bot host did not
 *  have is set aside too, so nothing from the old host mixes with the new data. */
export function applyStagedBotHostSnapshot(userDataPath: string, now = Date.now()): boolean {
  const folder = takeoverFolder(userDataPath)
  const pending = join(folder, 'pending.json')
  if (!existsSync(pending)) {
    return false
  }
  const { files } = z
    .object({ files: z.array(z.string()) })
    .parse(JSON.parse(readFileSync(pending, 'utf8')))
  const kept = join(userDataPath, 'webdav-sync', `replaced-${now}`)
  mkdirSync(kept, { recursive: true })
  for (const file of RUNTIME_FILES) {
    const target = join(userDataPath, file.name)
    for (const suffix of ['', ...(file.sqlite ? SQLITE_SIDECARS : [])]) {
      if (existsSync(`${target}${suffix}`)) {
        renameSync(`${target}${suffix}`, join(kept, `${file.name}${suffix}`))
      }
    }
    if (files.includes(file.name) && existsSync(join(folder, file.name))) {
      renameSync(join(folder, file.name), target)
    }
  }
  rmSync(folder, { recursive: true, force: true })
  console.info(
    `[webdav-sync] Took over the bot runtime data; this computer's own copies are in ${kept}`
  )
  return true
}

/** For main startup, before the profile opens: a WebDAV bot takeover's staged data swaps in, and a
 *  failure leaves this computer's own data in place rather than stopping Orca. */
export function applyStagedBotHostSnapshotAtStartup(userDataPath: string): void {
  try {
    applyStagedBotHostSnapshot(userDataPath)
  } catch (error) {
    console.error('[webdav-sync] Could not bring in the bot host data', error)
  }
}
