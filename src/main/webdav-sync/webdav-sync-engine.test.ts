import { describe, expect, it } from 'vitest'
import { WebDavClient } from './webdav-client'
import { emptySyncState, runSync, type SyncSource, type SyncState } from './webdav-sync-engine'
import { SyncPasswordError } from './webdav-sync-crypto'
import { botHomeFilePath } from './webdav-sync-sources'

/** A WebDAV server in memory: enough PROPFIND/GET/PUT/DELETE/MKCOL for the client. */
function fakeServer() {
  const files = new Map<string, { bytes: Buffer; etag: string }>()
  const folders = new Set<string>(['/dav'])
  let version = 0
  const fetcher = (async (input: string | URL, init?: RequestInit) => {
    const path = decodeURIComponent(new URL(String(input)).pathname).replace(/\/+$/, '')
    const method = init?.method ?? 'GET'
    if (method === 'MKCOL') {
      if (folders.has(path)) {
        return new Response(null, { status: 405 })
      }
      folders.add(path)
      return new Response(null, { status: 201 })
    }
    if (method === 'PUT') {
      version += 1
      const etag = `"v${version}"`
      files.set(path, { bytes: Buffer.from(init?.body as Uint8Array), etag })
      return new Response(null, { status: 201, headers: { etag } })
    }
    if (method === 'GET') {
      const file = files.get(path)
      return file
        ? new Response(new Uint8Array(file.bytes), { status: 200, headers: { etag: file.etag } })
        : new Response(null, { status: 404 })
    }
    if (method === 'DELETE') {
      files.delete(path)
      return new Response(null, { status: 204 })
    }
    if (method === 'PROPFIND') {
      if (!folders.has(path)) {
        return new Response(null, { status: 404 })
      }
      const rows = [...files.entries()]
        .filter(([name]) => name.slice(0, name.lastIndexOf('/')) === path)
        .map(
          ([name, file]) =>
            `<D:response><D:href>${encodeURI(name)}</D:href><D:propstat><D:prop><D:resourcetype/><D:getetag>${file.etag}</D:getetag></D:prop></D:propstat></D:response>`
        )
      return new Response(
        `<?xml version="1.0"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>${path}/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response>${rows.join('')}</D:multistatus>`,
        { status: 207 }
      )
    }
    return new Response(null, { status: 400 })
  }) as typeof fetch
  return { files, fetcher }
}

/** One computer: a key-value store standing in for settings, and its saved sync state. */
function device(fetcher: typeof fetch, password = 'correct horse') {
  const values = new Map<string, unknown>()
  let state: SyncState = emptySyncState()
  const source: SyncSource = {
    kind: 'setting',
    snapshot: async () => [...values].map(([key, payload]) => ({ id: `setting/${key}`, payload })),
    apply: async (id, payload) => void values.set(id.slice('setting/'.length), payload),
    remove: async (id) => void values.delete(id.slice('setting/'.length))
  }
  const sync = () =>
    runSync({
      client: new WebDavClient(
        { url: 'https://dav.test/dav', username: 'me', password: 'pw' },
        fetcher
      ),
      password,
      sources: [source],
      loadState: async () => structuredClone(state),
      saveState: async (next) => void (state = structuredClone(next))
    })
  return { values, sync }
}

describe('WebDAV sync between two computers', () => {
  it('merges, propagates edits and deletions, and keeps only ciphertext on the server', async () => {
    const server = fakeServer()
    const a = device(server.fetcher)
    const b = device(server.fetcher)
    a.values.set('theme', 'dark')
    b.values.set('terminalFontSize', 14)

    await a.sync()
    await b.sync()
    await a.sync()
    expect(Object.fromEntries(a.values)).toEqual({ theme: 'dark', terminalFontSize: 14 })
    expect(Object.fromEntries(b.values)).toEqual({ theme: 'dark', terminalFontSize: 14 })

    a.values.set('theme', 'light')
    a.values.delete('terminalFontSize')
    await a.sync()
    const second = await b.sync()
    expect(Object.fromEntries(b.values)).toEqual({ theme: 'light' })
    expect(second.deletedLocally).toBe(1)

    for (const [path, file] of server.files) {
      if (path.endsWith('.bin')) {
        expect(file.bytes.includes(Buffer.from('light'))).toBe(false)
        expect(file.bytes.includes(Buffer.from('theme'))).toBe(false)
      }
    }
  })

  it('lets a computer joining later take the values already synced over its own defaults', async () => {
    const server = fakeServer()
    const a = device(server.fetcher)
    a.values.set('theme', 'dark')
    await a.sync()
    const b = device(server.fetcher)
    b.values.set('theme', 'system')
    b.values.set('terminalFontSize', 13)
    const joined = await b.sync()
    expect(joined.conflicts).toBe(0)
    await a.sync()
    expect(Object.fromEntries(b.values)).toEqual({ theme: 'dark', terminalFontSize: 13 })
    expect(Object.fromEntries(a.values)).toEqual({ theme: 'dark', terminalFontSize: 13 })
  })

  it('keeps the edit made here when both computers changed the same record', async () => {
    const server = fakeServer()
    const a = device(server.fetcher)
    const b = device(server.fetcher)
    a.values.set('theme', 'dark')
    await a.sync()
    await b.sync()
    a.values.set('theme', 'light')
    b.values.set('theme', 'solarized')
    await a.sync()
    const result = await b.sync()
    expect(result.conflicts).toBe(1)
    await a.sync()
    expect(a.values.get('theme')).toBe('solarized')
    expect(b.values.get('theme')).toBe('solarized')
  })

  it('refuses another sync password and a tampered item', async () => {
    const server = fakeServer()
    const a = device(server.fetcher)
    a.values.set('theme', 'dark')
    await a.sync()
    await expect(device(server.fetcher, 'wrong').sync()).rejects.toBeInstanceOf(SyncPasswordError)

    const [path, file] = [...server.files].find(([name]) => name.endsWith('.bin'))!
    const tampered = Buffer.from(file.bytes)
    tampered[tampered.length - 1] ^= 1
    server.files.set(path, { bytes: tampered, etag: '"tampered"' })
    const b = device(server.fetcher)
    const result = await b.sync()
    expect(result.errors).toHaveLength(1)
    expect(b.values.has('theme')).toBe(false)
  })
})

describe('bot home file ids from the server', () => {
  it('stay inside the bot home folder', () => {
    const root = process.platform === 'win32' ? 'C:\\bots' : '/bots'
    expect(botHomeFilePath(root, 'botfile/helper/memory/notes.md')).toMatch(
      /helper[\\/]memory[\\/]notes\.md$/
    )
    for (const id of [
      'botfile/helper/../other/SOUL.md',
      'botfile/../etc/passwd',
      'botfile/helper/..',
      'botfile/helper//x',
      'botfile/helper/C:/Windows/x',
      'botfile/helper/a\\..\\..\\x',
      'botfile/Helper/SOUL.md',
      'botfile/helper/.git/config',
      'botfile/helper/.claude/skills/review/SKILL.md',
      'botfile/helper/.agents/skills',
      'botfile/helper/',
      'setting/helper/x'
    ]) {
      expect(botHomeFilePath(root, id), id).toBeNull()
    }
  })
})
