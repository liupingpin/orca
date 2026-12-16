import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type {
  ConnectCurrentOrcaProfileResult,
  OrcaProfileAuthStatus,
  RefreshCurrentOrcaProfileAuthResult,
  SignOutCurrentOrcaProfileResult
} from '../../shared/orca-profiles/orca-profiles'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { writeSecureJsonFile } from '../../shared/secure-storage/secure-file'
import {
  feishuApp,
  type FeishuApp,
  FeishuAuthError,
  registerFeishuApp,
  verifyFeishuUser
} from '../lark/feishu-login'
import { readSharedFeishuApp, writeSharedFeishuApp } from './feishu-login-app-store'
import { getOrcaProfileDirectory } from './profile-storage-paths'
import { getOrcaProfileListState } from './profile-index-store'
import { sealedStorageRefusal } from './cloud-session/profile-cloud-session-sealing'
import {
  beginCloudConnectAttempt,
  isNewestCloudConnectAttempt,
  supersedeCloudConnectAttempts
} from './cloud-auth/profile-cloud-connect-attempts'
import {
  cancelOrcaCloudSignIn,
  endOrcaCloudSignInProgress,
  setOrcaCloudSignInLink,
  startOrcaCloudSignInProgress
} from './cloud-auth/profile-cloud-sign-in-progress'

const record = z.object({
  profileId: z.string(),
  app: feishuApp.optional(),
  session: z
    .object({
      userId: z.string().min(1),
      displayName: z.string().min(1),
      email: z.string(),
      expiresAt: z.number(),
      linkedAt: z.number(),
      refreshToken: z.string().optional()
    })
    .optional()
})
type RecordData = z.infer<typeof record>

// Feishu credentials never enter an Orca Cloud session or the public profile index.
export class FeishuAccount {
  private cached?: RecordData
  private pendingRefresh?: Promise<RefreshCurrentOrcaProfileAuthResult>
  private timer?: ReturnType<typeof setTimeout>
  private epoch = 0

  constructor(
    private readonly root: string,
    private readonly changed: () => void
  ) {}

  private file(id: string): string {
    return join(getOrcaProfileDirectory(id, this.root), 'feishu-login.enc')
  }

  private read(): RecordData {
    const id = getOrcaProfileListState(this.root).activeProfileId
    if (this.cached?.profileId === id) {
      return this.cached
    }
    const file = this.file(id)
    if (!existsSync(file)) {
      return { profileId: id }
    }
    const encrypted = z.string().parse(JSON.parse(readFileSync(file, 'utf8')))
    const data = record.parse(
      JSON.parse(getSecretStore().decryptString(Buffer.from(encrypted, 'base64')))
    )
    if (data.profileId !== id) {
      throw new FeishuAuthError('failed')
    }
    this.cached = data
    this.schedule(data)
    return data
  }

  private write(data: RecordData): void {
    if (
      data.profileId !== getOrcaProfileListState(this.root).activeProfileId ||
      sealedStorageRefusal()
    ) {
      throw new FeishuAuthError('failed')
    }
    const encrypted = getSecretStore().encryptString(JSON.stringify(data)).toString('base64')
    writeSecureJsonFile(this.file(data.profileId), encrypted)
    this.cached = data
    this.schedule(data)
  }

  private schedule(data: RecordData): void {
    clearTimeout(this.timer)
    if (!data.session) {
      return
    }
    const ms = data.session.expiresAt - Date.now()
    if (!data.session.refreshToken && ms <= 0) {
      return
    }
    this.timer = setTimeout(
      () => {
        if (data.session?.refreshToken) {
          void this.refresh().then(this.changed, this.changed)
        } else {
          this.changed()
        }
      },
      data.session.refreshToken ? Math.max(1000, ms - 60000) : ms + 1
    )
    this.timer.unref()
  }

  status(): OrcaProfileAuthStatus {
    const base = {
      activeProfileId: getOrcaProfileListState(this.root).activeProfileId,
      provider: 'feishu',
      configured: true,
      persistence: 'none'
    } as const
    try {
      const { session } = this.read()
      if (!session) {
        return { ...base, state: 'local' }
      }
      const { userId, displayName, email, linkedAt } = session
      return {
        ...base,
        state: session.expiresAt > Date.now() ? 'connected' : 'reconnect-required',
        persistence: 'encrypted',
        cloud: { userId, cloudProfileId: userId, displayName, email, linkedAt }
      }
    } catch {
      return {
        ...base,
        state: 'reconnect-required',
        credentialError: 'Unable to read the encrypted Feishu account.'
      }
    }
  }

  async connect(
    openBrowser: (url: string) => Promise<void>,
    outerSignal?: AbortSignal
  ): Promise<ConnectCurrentOrcaProfileResult> {
    cancelOrcaCloudSignIn()
    const attempt = beginCloudConnectAttempt()
    const controller = new AbortController()
    const signal = outerSignal
      ? AbortSignal.any([outerSignal, controller.signal])
      : controller.signal
    const check = () => {
      if (signal.aborted || !isNewestCloudConnectAttempt(attempt)) {
        throw new FeishuAuthError('cancelled')
      }
    }
    startOrcaCloudSignInProgress(attempt, () => controller.abort())
    const open = async (link: string) => {
      check()
      setOrcaCloudSignInLink(attempt, link)
      await openBrowser(link)
    }
    try {
      if (sealedStorageRefusal()) {
        return {
          status: 'failed',
          auth: this.status(),
          error: 'Feishu sign-in requires secure credential storage.'
        }
      }
      const data = this.read()
      const clientId = process.env.ORCA_FEISHU_APP_ID?.trim()
      const secret = process.env.ORCA_FEISHU_APP_SECRET?.trim()
      if (Boolean(clientId) !== Boolean(secret)) {
        return {
          status: 'failed',
          auth: this.status(),
          error: 'Set both ORCA_FEISHU_APP_ID and ORCA_FEISHU_APP_SECRET.'
        }
      }
      const pinned = clientId && secret ? { client_id: clientId, client_secret: secret } : undefined
      const shared = pinned ? undefined : readSharedFeishuApp(this.root)
      let app = pinned ?? shared ?? data.app
      if (!pinned && !shared && app) {
        // Adopt the app a profile registered before the login app was shared.
        writeSharedFeishuApp(this.root, app)
      }
      const register = async (): Promise<FeishuApp> => {
        const created = await registerFeishuApp(open, signal)
        check()
        writeSharedFeishuApp(this.root, created)
        return created
      }
      app ??= await register()
      let user
      try {
        user = await verifyFeishuUser(app, open, signal)
      } catch (error) {
        if (pinned || !(error instanceof FeishuAuthError) || error.reason !== 'invalid-app') {
          throw error
        }
        writeSharedFeishuApp(this.root, undefined)
        app = await register()
        user = await verifyFeishuUser(app, open, signal)
      }
      check()
      this.epoch++
      this.write({ profileId: data.profileId, app, session: { ...user, linkedAt: Date.now() } })
      return { status: 'connected', auth: this.status(), ...getOrcaProfileListState(this.root) }
    } catch (error) {
      const auth = this.status()
      if (signal.aborted || (error instanceof FeishuAuthError && error.reason === 'cancelled')) {
        return { status: 'cancelled', auth }
      }
      if (error instanceof FeishuAuthError && error.reason === 'timed-out') {
        return { status: 'timed-out', auth }
      }
      return {
        status: 'failed',
        auth,
        error: 'Feishu authorization failed. Check your network and app permissions.'
      }
    } finally {
      endOrcaCloudSignInProgress(attempt)
    }
  }

  refresh(): Promise<RefreshCurrentOrcaProfileAuthResult> {
    this.pendingRefresh ??= this.renew().finally(() => {
      this.pendingRefresh = undefined
    })
    return this.pendingRefresh
  }

  private async renew(): Promise<RefreshCurrentOrcaProfileAuthResult> {
    const epoch = this.epoch
    try {
      const data = this.read()
      const { app, session } = data
      if (!session || !app) {
        return { status: 'local', auth: this.status() }
      }
      if (session.expiresAt <= Date.now() + 60000 && session.refreshToken) {
        const user = await verifyFeishuUser(
          app,
          async () => {},
          new AbortController().signal,
          session.refreshToken
        )
        if (epoch !== this.epoch || user.userId !== session.userId) {
          throw new FeishuAuthError('reconnect-required')
        }
        this.write({ ...data, session: { ...user, linkedAt: session.linkedAt } })
      }
      const auth = this.status()
      if (auth.state !== 'connected') {
        return { status: 'reconnect-required', auth }
      }
      return { status: 'refreshed', auth, ...getOrcaProfileListState(this.root) }
    } catch (error) {
      if (
        epoch === this.epoch &&
        this.cached?.session &&
        this.cached.profileId === getOrcaProfileListState(this.root).activeProfileId
      ) {
        const data = this.cached
        if (error instanceof FeishuAuthError && error.reason === 'reconnect-required') {
          this.write({
            ...data,
            session: { ...this.cached.session, expiresAt: 0, refreshToken: undefined }
          })
          return { status: 'reconnect-required', auth: this.status() }
        }
        clearTimeout(this.timer)
        this.timer = setTimeout(() => void this.refresh().then(this.changed, this.changed), 60000)
        this.timer.unref()
      }
      return { status: 'failed', auth: this.status(), error: 'Feishu session refresh failed.' }
    }
  }

  async signOut(): Promise<SignOutCurrentOrcaProfileResult> {
    this.epoch++
    cancelOrcaCloudSignIn()
    supersedeCloudConnectAttempts()
    endOrcaCloudSignInProgress()
    const { profileId, app } = this.read()
    this.write({ profileId, app })
    return { status: 'signed-out', auth: this.status(), ...getOrcaProfileListState(this.root) }
  }
}
