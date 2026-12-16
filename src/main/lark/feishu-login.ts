import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { larkEndpoints } from '../../shared/connector-bot-lark-contract'
import { mainSessionFetch } from '../network/main-session-fetch'

const { accountsBaseUrl, openApiBaseUrl } = larkEndpoints('feishu')
const registration = '/oauth/v1/app/registration'
const tokenPath = '/oauth/v3/token'
const field = z.string().trim().min(1)
export const feishuApp = z.object({ client_id: field, client_secret: field })
export type FeishuApp = z.infer<typeof feishuApp>
const challenge = z.object({
  device_code: field,
  user_code: field.optional(),
  interval: z.number().int().positive().default(5),
  expires_in: z.number().int().positive().optional(),
  expire_in: z.number().int().positive().optional(),
  verification_uri_complete: field.optional(),
  verification_uri: field.optional()
})

export class FeishuAuthError extends Error {
  constructor(
    readonly reason: 'cancelled' | 'timed-out' | 'reconnect-required' | 'invalid-app' | 'failed'
  ) {
    super(reason)
  }
}

async function form(
  path: string,
  params: Record<string, string>,
  signal: AbortSignal,
  basic?: string
) {
  const response = await mainSessionFetch(accountsBaseUrl + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(basic ? { Authorization: `Basic ${basic}` } : {})
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    redirect: 'error'
  })
  const data = z.record(z.string(), z.unknown()).parse(await response.json())
  if (data.error === 'access_denied') {
    throw new FeishuAuthError('cancelled')
  }
  if (data.error === 'expired_token') {
    throw new FeishuAuthError('timed-out')
  }
  if (data.error === 'invalid_grant') {
    throw new FeishuAuthError('reconnect-required')
  }
  // The login app was deleted or its secret rotated in the Feishu console.
  if (data.error === 'invalid_client' || data.error === 'unauthorized_client') {
    throw new FeishuAuthError('invalid-app')
  }
  if (
    data.error !== 'authorization_pending' &&
    data.error !== 'slow_down' &&
    (!response.ok || data.error)
  ) {
    throw new FeishuAuthError('failed')
  }
  return data
}

export function feishuVerificationUrl(
  data: z.infer<typeof challenge>,
  registering: boolean
): string {
  const raw = registering
    ? `${openApiBaseUrl}/page/cli`
    : (data.verification_uri_complete ?? data.verification_uri)
  if (!raw) {
    throw new FeishuAuthError('failed')
  }
  const url = new URL(raw)
  if (![accountsBaseUrl, openApiBaseUrl].includes(url.origin) || url.username || url.password) {
    throw new FeishuAuthError('failed')
  }
  if (registering || !data.verification_uri_complete) {
    url.searchParams.set('user_code', field.parse(data.user_code))
  }
  return url.href
}

type Browser = (link: string) => Promise<void>

async function authorize(app: FeishuApp | null, open: Browser, signal: AbortSignal) {
  const start = app
    ? await form(
        '/oauth/v1/device_authorization',
        { client_id: app.client_id, scope: 'offline_access' },
        signal,
        Buffer.from(`${app.client_id}:${app.client_secret}`).toString('base64')
      )
    : await form(
        registration,
        {
          action: 'begin',
          archetype: 'PersonalAgent',
          auth_method: 'client_secret',
          request_user_info: 'open_id tenant_brand'
        },
        signal
      )
  const data = challenge.parse(start)
  const timeout = AbortSignal.timeout(
    Math.min(900, data.expires_in ?? data.expire_in ?? 240) * 1000
  )
  const wait = AbortSignal.any([signal, timeout])
  signal.throwIfAborted()
  await open(feishuVerificationUrl(data, !app))
  let seconds = data.interval
  try {
    for (;;) {
      await delay(seconds * 1000, undefined, { signal: wait })
      const result = app
        ? await form(
            tokenPath,
            {
              ...app,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
              device_code: data.device_code
            },
            wait
          )
        : await form(registration, { action: 'poll', device_code: data.device_code }, wait)
      if (result.error === 'slow_down') {
        seconds += 5
      }
      if (result.error || (!app && !result.client_id)) {
        continue
      }
      return result
    }
  } catch (error) {
    if (timeout.aborted) {
      throw new FeishuAuthError('timed-out')
    }
    throw error
  }
}

export async function registerFeishuApp(open: Browser, signal: AbortSignal): Promise<FeishuApp> {
  return feishuApp.parse(await authorize(null, open, signal))
}

export async function verifyFeishuUser(
  app: FeishuApp,
  open: Browser,
  signal: AbortSignal,
  refreshToken?: string
) {
  const result = refreshToken
    ? await form(
        tokenPath,
        { ...app, grant_type: 'refresh_token', refresh_token: refreshToken },
        signal
      )
    : await authorize(app, open, signal)
  const token = z
    .object({
      access_token: field,
      expires_in: z.number().int().positive(),
      refresh_token: z.string().optional()
    })
    .parse(result)
  const response = await mainSessionFetch(`${openApiBaseUrl}/open-apis/authen/v1/user_info`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)])
  })
  if (!response.ok) {
    throw new FeishuAuthError('failed')
  }
  const { data } = z
    .object({
      code: z.literal(0),
      data: z.object({
        open_id: field,
        name: field,
        email: z.string().optional(),
        enterprise_email: z.string().optional()
      })
    })
    .parse(await response.json())
  return {
    userId: `feishu:${app.client_id}:${data.open_id}`,
    displayName: data.name,
    email: data.enterprise_email || data.email || '',
    expiresAt: Date.now() + token.expires_in * 1000,
    refreshToken: token.refresh_token || refreshToken
  }
}
