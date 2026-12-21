import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import {
  applyStagedBotHostSnapshot,
  hasStagedBotHostSnapshot,
  stageBotHostSnapshot
} from './bot-host-snapshot'

const folders: string[] = []
afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true })
  }
})

function profile(): string {
  const folder = mkdtempSync(join(tmpdir(), 'orca-bot-host-'))
  folders.push(folder)
  return folder
}

function snapshot(files: Record<string, string>): Buffer {
  const encoded = Object.fromEntries(
    Object.entries(files).map(([name, text]) => [name, Buffer.from(text).toString('base64')])
  )
  return gzipSync(Buffer.from(JSON.stringify({ version: 1, createdAt: 1, files: encoded })))
}

describe('taking over the bot host runtime data', () => {
  it('swaps the old host files in at start and keeps this computer copies aside', () => {
    const userData = profile()
    writeFileSync(join(userData, 'bot-items.sqlite'), 'mine')
    writeFileSync(join(userData, 'bot-items.sqlite-wal'), 'mine-wal')
    writeFileSync(join(userData, 'bot-look-around.json'), 'mine-look')
    writeFileSync(join(userData, 'orca-data.json'), 'profile')

    stageBotHostSnapshot(
      userData,
      snapshot({ 'bot-items.sqlite': 'theirs', 'lark-state.json': 'theirs-lark', '../escape': 'x' })
    )
    expect(hasStagedBotHostSnapshot(userData)).toBe(true)
    expect(applyStagedBotHostSnapshot(userData, 42)).toBe(true)

    expect(readFileSync(join(userData, 'bot-items.sqlite'), 'utf8')).toBe('theirs')
    expect(readFileSync(join(userData, 'lark-state.json'), 'utf8')).toBe('theirs-lark')
    // No stale WAL from this computer may replay into the old host's database.
    expect(existsSync(join(userData, 'bot-items.sqlite-wal'))).toBe(false)
    // A file the old host did not have is set aside, not mixed in.
    expect(existsSync(join(userData, 'bot-look-around.json'))).toBe(false)
    expect(readFileSync(join(userData, 'orca-data.json'), 'utf8')).toBe('profile')
    expect(existsSync(join(userData, '..', 'escape'))).toBe(false)

    const kept = join(userData, 'webdav-sync', 'replaced-42')
    expect(readdirSync(kept).sort()).toEqual([
      'bot-items.sqlite',
      'bot-items.sqlite-wal',
      'bot-look-around.json'
    ])
    expect(hasStagedBotHostSnapshot(userData)).toBe(false)
    expect(applyStagedBotHostSnapshot(userData)).toBe(false)
  })
})
