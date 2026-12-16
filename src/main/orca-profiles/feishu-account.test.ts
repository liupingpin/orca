import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { setSecretStore } from '../../shared/secure-storage/secret-store'
import { FeishuAccount } from './feishu-account'
import { cancelOrcaCloudSignIn } from './cloud-auth/profile-cloud-sign-in-progress'

const store = Symbol.for('orca.host.secretStore')
const original = Object.getOwnPropertyDescriptor(globalThis, store)
const dirs: string[] = []
function account() {
  const dir = mkdtempSync(join(tmpdir(), 'orca-feishu-'))
  dirs.push(dir)
  vi.stubEnv('ORCA_FEISHU_APP_ID', 'cli_test')
  vi.stubEnv('ORCA_FEISHU_APP_SECRET', 'app-secret')
  setSecretStore({
    isEncryptionAvailable: () => true,
    describeSealing: () => ({ kind: 'os-keychain' }),
    describeProtectionGap: () => null,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString()
  })
  return new FeishuAccount(dir, () => {})
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  if (original) {
    Object.defineProperty(globalThis, store, original)
  } else {
    Reflect.deleteProperty(globalThis, store)
  }
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})
const challenge = {
  device_code: 'private-code',
  interval: 1,
  verification_uri_complete: 'https://accounts.feishu.cn/authorize?user_code=public-code'
}

it('only opens Feishu approval pages, even when a response supplies an untrusted URL', async () => {
  const auth = account()
  vi.stubGlobal('fetch', async () =>
    Response.json({
      ...challenge,
      verification_uri_complete: 'https://accounts.feishu.cn.evil.example/'
    })
  )
  const urls: string[] = []
  const result = await auth.connect(async (url) => {
    urls.push(url)
  })
  expect(urls).toEqual([])
  expect(result.status).toBe('failed')
  expect(auth.status().state).toBe('local')
})

it('never exposes tokens to the renderer or restores a session after logout during renewal', async () => {
  const auth = account()
  const renewing = Promise.withResolvers<Response>()
  const started = Promise.withResolvers<void>()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === 'https://accounts.feishu.cn/oauth/v1/device_authorization') {
      return Response.json(challenge)
    }
    if (url === 'https://accounts.feishu.cn/oauth/v3/token') {
      if (String(init.body).includes('grant_type=refresh_token')) {
        started.resolve()
        return renewing.promise
      }
      return Response.json({
        access_token: 'access-secret',
        refresh_token: 'refresh-secret',
        expires_in: 30
      })
    }
    if (url === 'https://open.feishu.cn/open-apis/authen/v1/user_info') {
      return Response.json({ code: 0, data: { open_id: 'ou_test', name: '小林' } })
    }
    throw new Error('Unexpected endpoint')
  })
  const result = await auth.connect(async (link) => {
    expect(link).toBe(challenge.verification_uri_complete)
  })
  expect(result).toMatchObject({
    status: 'connected',
    auth: { provider: 'feishu', cloud: { displayName: '小林', userId: 'feishu:cli_test:ou_test' } }
  })
  expect(JSON.stringify(result)).not.toMatch(/private-code|app-secret|refresh-secret|access-secret/)
  const refresh = auth.refresh()
  await started.promise
  await auth.signOut()
  renewing.resolve(Response.json({ access_token: 'rotated', expires_in: 7200 }))
  await refresh
  expect(auth.status().state).toBe('local')
})

it('cancels device authorization without committing an account', async () => {
  const auth = account()
  vi.stubGlobal('fetch', async () => Response.json(challenge))
  expect(await auth.connect(async () => cancelOrcaCloudSignIn())).toMatchObject({
    status: 'cancelled',
    auth: { state: 'local' }
  })
})

it('re-registers a deleted login app and shares the new one outside the profile', async () => {
  const auth = account()
  vi.stubEnv('ORCA_FEISHU_APP_ID', undefined)
  vi.stubEnv('ORCA_FEISHU_APP_SECRET', undefined)
  let registrations = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const form = new URLSearchParams(String(init.body))
    const basic = new Headers(init.headers).get('Authorization') ?? ''
    switch (new URL(url).pathname) {
      case '/oauth/v1/app/registration':
        if (form.get('action') === 'begin') {
          return Response.json({ ...challenge, user_code: 'setup' })
        }
        registrations++
        return Response.json({ client_id: `cli_${registrations}`, client_secret: 's' })
      case '/oauth/v1/device_authorization':
        return Buffer.from(basic.replace('Basic ', ''), 'base64').toString().startsWith('cli_1:')
          ? Response.json({ error: 'invalid_client' }, { status: 400 })
          : Response.json(challenge)
      case '/oauth/v3/token':
        return Response.json({ access_token: 'a', expires_in: 7200 })
      case '/open-apis/authen/v1/user_info':
        return Response.json({ code: 0, data: { open_id: 'ou_test', name: '小林' } })
      default:
        throw new Error('Unexpected endpoint')
    }
  })
  const result = await auth.connect(async () => {})
  expect(result.status).toBe('connected')
  expect(registrations).toBe(2)
  expect(auth.status().cloud?.userId).toBe('feishu:cli_2:ou_test')
  expect(existsSync(join(dirs[0], 'feishu-login-app.enc'))).toBe(true)
})

it('registers a personal app once and persists a renewed login across restarts', async () => {
  const auth = account()
  vi.stubEnv('ORCA_FEISHU_APP_ID', undefined)
  vi.stubEnv('ORCA_FEISHU_APP_SECRET', undefined)
  const links: string[] = []
  const grants: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const form = new URLSearchParams(String(init.body))
    switch (new URL(url).pathname) {
      case '/oauth/v1/app/registration':
        return Response.json(
          form.get('action') === 'begin'
            ? { ...challenge, user_code: 'setup' }
            : { client_id: 'cli_registered', client_secret: 'registered-secret' }
        )
      case '/oauth/v1/device_authorization':
        return Response.json(challenge)
      case '/oauth/v3/token':
        grants.push(form.get('grant_type') ?? '')
        if (form.get('refresh_token') === 'first-refresh') {
          return Response.json({
            access_token: 'renewed',
            refresh_token: 'second-refresh',
            expires_in: 7200
          })
        }
        return Response.json({
          access_token: 'initial',
          refresh_token: 'first-refresh',
          expires_in: 45
        })
      case '/open-apis/authen/v1/user_info':
        return Response.json({ code: 0, data: { open_id: 'ou_test', name: '小林' } })
      default:
        throw new Error('Unexpected endpoint')
    }
  })
  expect(
    (
      await auth.connect(async (url) => {
        links.push(url)
      })
    ).status
  ).toBe('connected')
  expect(links).toEqual([
    'https://open.feishu.cn/page/cli?user_code=setup',
    challenge.verification_uri_complete
  ])
  const results = await Promise.all([auth.refresh(), auth.refresh()])
  expect(results.map((result) => result.status)).toEqual(['refreshed', 'refreshed'])
  const reopened = new FeishuAccount(dirs[0], () => {})
  expect(reopened.status().cloud?.userId).toBe('feishu:cli_registered:ou_test')
  await reopened.refresh()
  expect(grants).toEqual(['urn:ietf:params:oauth:grant-type:device_code', 'refresh_token'])
  await reopened.signOut()
  expect(new FeishuAccount(dirs[0], () => {}).status().state).toBe('local')
})
