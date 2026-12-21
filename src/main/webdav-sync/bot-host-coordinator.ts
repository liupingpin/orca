// One computer at a time is the bot host: it alone answers Feishu, runs bot automations and sends its
// runtime data. Another computer becomes the host only when a person takes over there.
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import type { WebDavClient } from './webdav-client'
import { openBytes, sealBytes } from './webdav-sync-crypto'
import {
  BotHostLeaseSchema,
  readBotHostState,
  writeBotHostState,
  type BotHostLease
} from './bot-host-standby'
import { buildBotHostSnapshot, stageBotHostSnapshot } from './bot-host-snapshot'

const LEASE_FILE = 'bot-host-lease.bin'
const SNAPSHOT_FILE = 'bot-host-snapshot.bin'
const SNAPSHOT_EVERY_MS = 5 * 60_000

export type OpenSyncFolder = { client: WebDavClient; key: Buffer; deviceId: string }

async function readLease(client: WebDavClient, key: Buffer): Promise<BotHostLease | null> {
  const file = await client.get(LEASE_FILE)
  return file
    ? BotHostLeaseSchema.parse(JSON.parse(openBytes(key, file.bytes, LEASE_FILE).toString('utf8')))
    : null
}

async function writeLease(client: WebDavClient, key: Buffer, lease: BotHostLease): Promise<void> {
  await client.put(LEASE_FILE, sealBytes(key, Buffer.from(JSON.stringify(lease)), LEASE_FILE))
}

export class BotHostCoordinator {
  private lastSnapshotHash: string | null = null
  private lastSnapshotAt = 0

  constructor(
    private readonly userDataPath: string,
    private readonly deviceName: () => string
  ) {}

  /** Each sync: claims an unheld lease, keeps this host's fresh, or stands by for another host. */
  async reconcile({ client, key, deviceId }: OpenSyncFolder, now = Date.now()): Promise<void> {
    const lease = await readLease(client, key)
    if (lease && lease.deviceId !== deviceId) {
      writeBotHostState({ standby: true, lease })
      return
    }
    // The first computer to sync is the one already running its bots.
    const snapshotAt = await this.sendSnapshotIfDue(client, key, now)
    const next: BotHostLease = {
      deviceId,
      deviceName: this.deviceName(),
      since: lease?.since ?? now,
      lastSeenAt: now,
      snapshotAt: snapshotAt ?? lease?.snapshotAt ?? null
    }
    await writeLease(client, key, next)
    writeBotHostState({ standby: false, lease: next })
  }

  private async sendSnapshotIfDue(
    client: WebDavClient,
    key: Buffer,
    now: number
  ): Promise<number | null> {
    if (now - this.lastSnapshotAt < SNAPSHOT_EVERY_MS) {
      return null
    }
    this.lastSnapshotAt = now
    const snapshot = await buildBotHostSnapshot(this.userDataPath, now)
    // The time inside always differs, so compare what the files hold.
    const hash = createHash('sha256').update(contentOf(snapshot)).digest('hex')
    if (hash === this.lastSnapshotHash) {
      return null
    }
    await client.put(SNAPSHOT_FILE, sealBytes(key, snapshot, SNAPSHOT_FILE))
    this.lastSnapshotHash = hash
    return now
  }

  /** Makes this computer the bot host. With runtime data from the old host staged, Orca must restart
   *  to swap it in, so the bots stay on standby here until then. */
  async takeOver(
    { client, key, deviceId }: OpenSyncFolder,
    now = Date.now()
  ): Promise<{ restartNeeded: boolean }> {
    const lease = await readLease(client, key)
    if (lease?.deviceId === deviceId) {
      return { restartNeeded: false }
    }
    const snapshot = await client.get(SNAPSHOT_FILE)
    if (snapshot) {
      stageBotHostSnapshot(this.userDataPath, openBytes(key, snapshot.bytes, SNAPSHOT_FILE))
    }
    const mine: BotHostLease = {
      deviceId,
      deviceName: this.deviceName(),
      since: now,
      lastSeenAt: now,
      snapshotAt: null
    }
    await writeLease(client, key, mine)
    if (snapshot) {
      writeBotHostState({ standby: false, lease: mine }, { applyNow: false })
      return { restartNeeded: true }
    }
    writeBotHostState({ standby: false, lease: mine })
    return { restartNeeded: false }
  }

  current(): ReturnType<typeof readBotHostState> {
    return readBotHostState()
  }
}

function contentOf(snapshot: Buffer): string {
  const parsed: unknown = JSON.parse(gunzipSync(snapshot).toString('utf8'))
  return JSON.stringify(
    parsed && typeof parsed === 'object' && 'files' in parsed ? parsed.files : null
  )
}
