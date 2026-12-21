import { createHash, randomUUID } from 'node:crypto'
import * as z from 'zod'
import {
  createSyncKey,
  openBytes,
  sealBytes,
  SyncKeyInfoSchema,
  unlockSyncKey,
  type SyncKeyInfo
} from './webdav-sync-crypto'
import type { WebDavClient } from './webdav-client'

/** One kind of data sync carries (settings, bots, bot home files...). Ids are global: `<kind>/<key>`. */
export type SyncSource = {
  kind: string
  /** Everything of this kind as it is on this computer now. */
  snapshot(): Promise<{ id: string; payload: unknown }[]>
  apply(id: string, payload: unknown): Promise<void>
  remove(id: string): Promise<void>
  /** Both sides changed: when present the remote side wins and the local one is kept through this. */
  keepConflictCopy?(id: string, payload: unknown): Promise<void>
}

const RemoteItemSchema = z.object({
  id: z.string().min(1),
  kind: z.string().min(1),
  deleted: z.boolean(),
  updatedAt: z.number(),
  deviceId: z.string(),
  payload: z.unknown()
})
type RemoteItem = z.infer<typeof RemoteItemSchema>

export const SyncStateSchema = z.object({
  deviceId: z.string(),
  /** info.json's createdAt the items below were synced against; another value means a new remote. */
  remoteCreatedAt: z.number().nullable(),
  items: z.record(
    z.string(),
    z.object({ hash: z.string(), etag: z.string().nullable(), file: z.string() })
  )
})
export type SyncState = z.infer<typeof SyncStateSchema>

export function emptySyncState(): SyncState {
  return { deviceId: randomUUID(), remoteCreatedAt: null, items: {} }
}

export type SyncResult = {
  downloaded: number
  uploaded: number
  deletedLocally: number
  conflicts: number
  errors: string[]
}

const DELETED = 'deleted'
const ITEMS = 'items'
const INFO = 'info.json'

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical)
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonical(entry)])
    )
  }
  return value
}

export function payloadHash(payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonical(payload)) ?? 'undefined')
    .digest('hex')
}

/** Hashed so the server does not learn item names. */
export function remoteFileOf(id: string): string {
  return `${createHash('sha256').update(id).digest('hex')}.bin`
}

export type SyncEngineDeps = {
  client: WebDavClient
  password: string
  sources: readonly SyncSource[]
  loadState(): Promise<SyncState>
  saveState(state: SyncState): Promise<void>
  now?: () => number
  /** After the items, with the folder open: the bot host lease and its runtime data. */
  afterItems?(folder: { client: WebDavClient; key: Buffer; deviceId: string }): Promise<void>
}

async function readInfo(client: WebDavClient): Promise<SyncKeyInfo | null> {
  const file = await client.get(INFO)
  if (!file) {
    return null
  }
  const parsed = SyncKeyInfoSchema.safeParse(JSON.parse(file.bytes.toString('utf8')))
  if (!parsed.success) {
    throw new Error('info.json in the WebDAV folder is not an Orca sync folder.')
  }
  return parsed.data
}

/** The folder's key, setting the folder up with `password` the first time. */
export async function openSyncFolder(
  client: WebDavClient,
  password: string
): Promise<{ key: Buffer; info: SyncKeyInfo }> {
  await client.ensureFolder('')
  const existing = await readInfo(client)
  if (existing) {
    return { key: await unlockSyncKey(password, existing), info: existing }
  }
  const created = await createSyncKey(password)
  await client.put(INFO, Buffer.from(JSON.stringify(created.info, null, 2)), 'application/json')
  // Another device may have set it up at the same moment: theirs wins if it landed last.
  const landed = await readInfo(client)
  if (landed && landed.createdAt !== created.info.createdAt) {
    return { key: await unlockSyncKey(password, landed), info: landed }
  }
  await client.ensureFolder(ITEMS)
  return created
}

export async function runSync(deps: SyncEngineDeps): Promise<SyncResult> {
  const now = deps.now ?? Date.now
  const result: SyncResult = {
    downloaded: 0,
    uploaded: 0,
    deletedLocally: 0,
    conflicts: 0,
    errors: []
  }
  const { client } = deps
  const { key, info } = await openSyncFolder(client, deps.password)
  let state = await deps.loadState()
  if (state.remoteCreatedAt !== info.createdAt) {
    // A new or reset remote: nothing on it was seen before, so both sides merge from scratch.
    state = { ...state, remoteCreatedAt: info.createdAt, items: {} }
  }
  await client.ensureFolder(ITEMS)
  const remoteFiles = new Map(
    ((await client.list(ITEMS)) ?? [])
      .filter((entry) => !entry.isDirectory && entry.name.endsWith('.bin'))
      .map((entry) => [entry.name, entry.etag])
  )

  const sourceOf = new Map(deps.sources.map((source) => [source.kind, source]))
  const local = new Map<string, { kind: string; payload: unknown; hash: string }>()
  for (const source of deps.sources) {
    for (const item of await source.snapshot()) {
      local.set(item.id, {
        kind: source.kind,
        payload: item.payload,
        hash: payloadHash(item.payload)
      })
    }
  }

  const knownByFile = new Map(Object.entries(state.items).map(([id, entry]) => [entry.file, id]))
  const changedRemote = new Map<string, { item: RemoteItem; etag: string | null; file: string }>()
  for (const [file, etag] of remoteFiles) {
    const knownId = knownByFile.get(file)
    if (knownId && etag !== null && state.items[knownId]?.etag === etag) {
      continue
    }
    try {
      const fetched = await client.get(`${ITEMS}/${file}`)
      if (!fetched) {
        continue
      }
      const item = RemoteItemSchema.parse(
        JSON.parse(openBytes(key, fetched.bytes, file).toString('utf8'))
      )
      if (remoteFileOf(item.id) !== file) {
        throw new Error('item stored under the wrong name')
      }
      const knownHash = state.items[item.id]?.hash
      const remoteHash = item.deleted ? DELETED : payloadHash(item.payload)
      if (knownHash === remoteHash) {
        state.items[item.id] = { hash: remoteHash, etag: fetched.etag ?? etag, file }
        continue
      }
      changedRemote.set(item.id, { item, etag: fetched.etag ?? etag, file })
    } catch (error) {
      result.errors.push(`${file}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const upload = async (id: string, kind: string, payload: unknown, deleted: boolean) => {
    const file = remoteFileOf(id)
    const item: RemoteItem = {
      id,
      kind,
      deleted,
      updatedAt: now(),
      deviceId: state.deviceId,
      payload: deleted ? null : payload
    }
    const etag = await client.put(
      `${ITEMS}/${file}`,
      sealBytes(key, Buffer.from(JSON.stringify(item)), file)
    )
    state.items[id] = { hash: deleted ? DELETED : payloadHash(payload), etag, file }
    result.uploaded += 1
  }

  // In source order, so a bot is saved before the files of its home.
  const rank = (id: string) => {
    const index = deps.sources.findIndex((source) => id.startsWith(`${source.kind}/`))
    return index === -1 ? deps.sources.length : index
  }
  const ids = [
    ...new Set([...local.keys(), ...Object.keys(state.items), ...changedRemote.keys()])
  ].sort((a, b) => rank(a) - rank(b))
  for (const id of ids) {
    const mine = local.get(id)
    const base = state.items[id]?.hash ?? null
    const localHash = mine ? mine.hash : DELETED
    const localChanged = base === null ? Boolean(mine) : localHash !== base
    const remote = changedRemote.get(id)
    try {
      if (remote) {
        const source = sourceOf.get(remote.item.kind)
        const remoteHash = remote.item.deleted ? DELETED : payloadHash(remote.item.payload)
        const record = () => {
          state.items[id] = { hash: remoteHash, etag: remote.etag, file: remote.file }
        }
        if (!source) {
          // A kind this version does not carry: remember it so it is not fetched every time.
          record()
          continue
        }
        if (localHash === remoteHash) {
          record()
        } else if (!localChanged) {
          await applyRemote(source, id, remote.item, Boolean(mine), result)
          record()
        } else if (base === null && !remote.item.deleted) {
          // A computer joining: what the others already agreed on wins over its own defaults.
          if (source.keepConflictCopy && mine) {
            await source.keepConflictCopy(id, mine.payload)
          }
          await applyRemote(source, id, remote.item, true, result)
          record()
        } else if (source.keepConflictCopy && mine && !remote.item.deleted) {
          await source.keepConflictCopy(id, mine.payload)
          await applyRemote(source, id, remote.item, true, result)
          record()
          result.conflicts += 1
        } else {
          // Records: the edit made here, after the last sync, wins.
          await upload(id, mine?.kind ?? remote.item.kind, mine?.payload, !mine)
          result.conflicts += 1
        }
        continue
      }
      const known = state.items[id]
      const missingRemotely = known ? !remoteFiles.has(known.file) : false
      if (mine && (localChanged || missingRemotely)) {
        await upload(id, mine.kind, mine.payload, false)
      } else if (!mine && known && known.hash !== DELETED) {
        await upload(id, id.slice(0, id.indexOf('/')), null, true)
      }
    } catch (error) {
      result.errors.push(`${id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // Some servers answer PUT without an etag: read them back so the next run skips unchanged files.
  if (Object.values(state.items).some((entry) => entry.etag === null)) {
    const listed = new Map(
      ((await client.list(ITEMS)) ?? []).map((entry) => [entry.name, entry.etag])
    )
    for (const entry of Object.values(state.items)) {
      if (entry.etag === null) {
        entry.etag = listed.get(entry.file) ?? null
      }
    }
  }
  if (deps.afterItems) {
    try {
      await deps.afterItems({ client, key, deviceId: state.deviceId })
    } catch (error) {
      result.errors.push(`bot host: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  await deps.saveState(state)
  return result
}

async function applyRemote(
  source: SyncSource,
  id: string,
  item: RemoteItem,
  existsLocally: boolean,
  result: SyncResult
): Promise<void> {
  if (item.deleted) {
    if (existsLocally) {
      await source.remove(id)
      result.deletedLocally += 1
    }
    return
  }
  await source.apply(id, item.payload)
  result.downloaded += 1
}
