import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { writeSecureJsonFile } from '../../shared/secure-storage/secure-file'
import { feishuApp, type FeishuApp } from '../lark/feishu-login'

// One login app for every profile on this machine, so the Feishu open_id (scoped per app) and
// with it the account id stay the same across profiles and re-sign-ins.
function appFile(root: string): string {
  return join(root, 'feishu-login-app.enc')
}

export function readSharedFeishuApp(root: string): FeishuApp | undefined {
  const file = appFile(root)
  if (!existsSync(file)) {
    return undefined
  }
  try {
    const encrypted = z.string().parse(JSON.parse(readFileSync(file, 'utf8')))
    return feishuApp.parse(
      JSON.parse(getSecretStore().decryptString(Buffer.from(encrypted, 'base64')))
    )
  } catch {
    return undefined
  }
}

/** `undefined` forgets the app, after Feishu said it no longer exists. */
export function writeSharedFeishuApp(root: string, app: FeishuApp | undefined): void {
  const file = appFile(root)
  if (!app) {
    rmSync(file, { force: true })
    return
  }
  writeSecureJsonFile(file, getSecretStore().encryptString(JSON.stringify(app)).toString('base64'))
}
