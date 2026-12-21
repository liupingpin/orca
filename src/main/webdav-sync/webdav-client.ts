export type WebDavCredentials = {
  /** The folder sync writes into, e.g. https://dav.example.com/remote.php/dav/files/me/orca-sync */
  url: string
  username: string
  password: string
}

export type WebDavEntry = {
  /** Name inside the listed folder, decoded. */
  name: string
  isDirectory: boolean
  /** The server's version tag; changes whenever the file does. */
  etag: string | null
}

export class WebDavError extends Error {
  constructor(
    message: string,
    readonly status: number | null
  ) {
    super(message)
    this.name = 'WebDavError'
  }
}

const PROPFIND_BODY =
  '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop>' +
  '<d:resourcetype/><d:getetag/></d:prop></d:propfind>'

function decodeXmlText(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&')
}

/** PUT headers and PROPFIND bodies spell the same tag differently on some servers (quotes, W/). */
export function normalizeEtag(value: string | null | undefined): string | null {
  const tag = value
    ?.trim()
    .replace(/^W\//i, '')
    .replace(/^"(.*)"$/, '$1')
  return tag ? tag : null
}

function tagText(block: string, tag: string): string | null {
  const match = new RegExp(
    `<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`,
    'i'
  ).exec(block)
  return match ? decodeXmlText(match[1].trim()) : null
}

/** The entries of a Depth: 1 PROPFIND reply, without the listed folder itself. */
export function parsePropfind(xml: string, folderUrl: string): WebDavEntry[] {
  const folderPath = decodeURIComponent(new URL(folderUrl).pathname).replace(/\/+$/, '')
  const entries: WebDavEntry[] = []
  const responses = xml.match(/<(?:[\w-]+:)?response\b[\s\S]*?<\/(?:[\w-]+:)?response>/gi) ?? []
  for (const block of responses) {
    const href = tagText(block, 'href')
    if (!href) {
      continue
    }
    const path = decodeURIComponent(new URL(href, folderUrl).pathname).replace(/\/+$/, '')
    if (path === folderPath) {
      continue
    }
    const name = path.slice(path.lastIndexOf('/') + 1)
    if (!name) {
      continue
    }
    const etag = tagText(block, 'getetag')
    entries.push({
      name,
      isDirectory: /<(?:[\w-]+:)?collection\b/i.test(block),
      etag: normalizeEtag(etag)
    })
  }
  return entries
}

export class WebDavClient {
  private readonly base: string
  private readonly authorization: string

  constructor(
    credentials: WebDavCredentials,
    private readonly fetcher: typeof fetch = fetch
  ) {
    const url = new URL(credentials.url)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new WebDavError('The WebDAV address must start with https:// or http://.', null)
    }
    this.base = url.toString().replace(/\/+$/, '')
    this.authorization = `Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`
  }

  urlOf(path: string): string {
    const encoded = path
      .split('/')
      .filter(Boolean)
      .map((part) => encodeURIComponent(part))
      .join('/')
    return encoded ? `${this.base}/${encoded}` : this.base
  }

  private async request(
    method: string,
    path: string,
    init: { body?: Uint8Array | string; headers?: Record<string, string> } = {}
  ): Promise<Response> {
    let response: Response
    try {
      response = await this.fetcher(this.urlOf(path), {
        method,
        headers: { Authorization: this.authorization, ...init.headers },
        // A copy typed on a plain ArrayBuffer, which fetch's BodyInit accepts.
        body: typeof init.body === 'string' || !init.body ? init.body : new Uint8Array(init.body),
        signal: AbortSignal.timeout(60_000)
      })
    } catch (error) {
      throw new WebDavError(
        `Could not reach the WebDAV server: ${error instanceof Error ? error.message : String(error)}`,
        null
      )
    }
    if (response.status === 401 || response.status === 403) {
      throw new WebDavError('The WebDAV server refused the user name or password.', response.status)
    }
    return response
  }

  private static async fail(response: Response, what: string): Promise<never> {
    await response.body?.cancel().catch(() => undefined)
    throw new WebDavError(`${what} failed (HTTP ${response.status}).`, response.status)
  }

  /** Null when the folder does not exist. */
  async list(path: string): Promise<WebDavEntry[] | null> {
    const response = await this.request('PROPFIND', `${path}/`, {
      body: PROPFIND_BODY,
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }
    })
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined)
      return null
    }
    if (response.status !== 207 && !response.ok) {
      return WebDavClient.fail(response, `Listing ${path || '/'}`)
    }
    return parsePropfind(await response.text(), `${this.urlOf(path)}/`)
  }

  /** Null when the file does not exist. */
  async get(path: string): Promise<{ bytes: Buffer; etag: string | null } | null> {
    const response = await this.request('GET', path)
    if (response.status === 404) {
      await response.body?.cancel().catch(() => undefined)
      return null
    }
    if (!response.ok) {
      return WebDavClient.fail(response, `Reading ${path}`)
    }
    return {
      bytes: Buffer.from(await response.arrayBuffer()),
      etag: normalizeEtag(response.headers.get('etag'))
    }
  }

  /** The new etag when the server sends one. */
  async put(
    path: string,
    bytes: Uint8Array,
    contentType = 'application/octet-stream'
  ): Promise<string | null> {
    const response = await this.request('PUT', path, {
      body: bytes,
      headers: { 'Content-Type': contentType }
    })
    if (!response.ok) {
      return WebDavClient.fail(response, `Writing ${path}`)
    }
    await response.body?.cancel().catch(() => undefined)
    return normalizeEtag(response.headers.get('etag'))
  }

  async remove(path: string): Promise<void> {
    const response = await this.request('DELETE', path)
    if (!response.ok && response.status !== 404) {
      return WebDavClient.fail(response, `Deleting ${path}`)
    }
    await response.body?.cancel().catch(() => undefined)
  }

  /** Makes the folder and any missing parent; an existing one is fine. */
  async ensureFolder(path: string): Promise<void> {
    const parts = path.split('/').filter(Boolean)
    // The configured folder itself first, then each level below it.
    for (let i = 0; i <= parts.length; i += 1) {
      const response = await this.request('MKCOL', `${parts.slice(0, i).join('/')}/`)
      await response.body?.cancel().catch(() => undefined)
      // 405: already there. 301: some servers redirect to the trailing-slash form of an existing folder.
      if (!response.ok && response.status !== 405 && response.status !== 301) {
        return WebDavClient.fail(response, `Creating folder ${parts.slice(0, i).join('/')}`)
      }
    }
  }
}
