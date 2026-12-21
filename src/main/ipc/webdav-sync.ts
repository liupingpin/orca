import { BrowserWindow, ipcMain } from 'electron'
import { hostname } from 'node:os'
import { join } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { botsRootFolder } from '../bots/bot-home'
import { defaultLarkCredentialStorePath, LarkCredentialStore } from '../lark/lark-credential-store'
import { restartApp } from '../startup/quit/app-relaunch'
import { WebDavSyncService } from '../webdav-sync/webdav-sync-service'
import {
  botHomeFilesSyncSource,
  botsSyncSource,
  isSyncedSettingKey,
  settingsSyncSource
} from '../webdav-sync/webdav-sync-sources'
import {
  botAutomationsSyncSource,
  larkAppsSyncSource
} from '../webdav-sync/webdav-sync-bot-host-sources'
import { BotHostCoordinator } from '../webdav-sync/bot-host-coordinator'
import { onBotHostStandbyChanged } from '../webdav-sync/bot-host-standby'
import type { WebDavSyncConfigInput } from '../../shared/webdav-sync/webdav-sync-types'

export const WEBDAV_SYNC_STATUS_CHANGED_CHANNEL = 'webdavSync:statusChanged'

let service: WebDavSyncService | null = null

/** Once per process: core handlers register again for every main window, and two services would race
 *  on the same sync state. */
export function registerWebDavSyncHandlers(store: Store, runtime: OrcaRuntimeService): void {
  if (service) {
    return
  }
  const credentials = new LarkCredentialStore(
    defaultLarkCredentialStorePath(getProfileUserDataPath())
  )
  const botHost = new BotHostCoordinator(
    getProfileUserDataPath(),
    () => store.getSettings().machineName?.trim() || hostname()
  )
  // In order: a bot before its automations, credentials and home files.
  const sync = new WebDavSyncService(
    join(getCanonicalUserDataPath(), 'webdav-sync'),
    () => [
      settingsSyncSource(store),
      botsSyncSource(runtime.bots),
      botAutomationsSyncSource(store, () =>
        runtime.notifyAutomationsChanged({ reason: 'definition' })
      ),
      larkAppsSyncSource(
        () => credentials,
        () => runtime.larkHost
      ),
      botHomeFilesSyncSource({ botsRoot: () => botsRootFolder(), bots: () => runtime.bots.list() })
    ],
    botHost
  )
  service = sync

  const broadcast = () => {
    const view = sync.getStatus()
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        try {
          window.webContents.send(WEBDAV_SYNC_STATUS_CHANGED_CHANNEL, view)
        } catch {
          // A renderer can disappear between isDestroyed() and send().
        }
      }
    }
  }
  sync.onStatusChanged(broadcast)
  // Another computer took over, or this one did: Feishu and the bots follow at once.
  onBotHostStandbyChanged((standby) => {
    if (standby) {
      runtime.larkHost?.pauseAll()
    } else if (runtime.bots.enabled()) {
      if (runtime.larkHost) {
        void runtime.larkHost
          .syncSavedApps()
          .catch((error: unknown) => console.warn('[webdav-sync] Could not resume Feishu', error))
      } else {
        void runtime.ensureLarkHost?.()
      }
    }
    runtime.notifyBotsChanged({ kinds: ['settings'] })
    broadcast()
  })
  store.onSettingsChanged((updates) => {
    if (Object.keys(updates).some(isSyncedSettingKey)) {
      sync.noteLocalChange()
    }
  })
  runtime.onBotsWritten(() => sync.noteLocalChange())
  // Automation writes have no listener of their own; every one announces itself through this.
  const notifyAutomationsChanged = runtime.notifyAutomationsChanged.bind(runtime)
  runtime.notifyAutomationsChanged = (payload) => {
    notifyAutomationsChanged(payload)
    if (!payload?.reason || payload.reason === 'definition') {
      sync.noteLocalChange()
    }
  }

  ipcMain.handle('webdavSync:getStatus', () => sync.getStatus())
  ipcMain.handle('webdavSync:configure', async (_event, input: WebDavSyncConfigInput) => {
    await sync.configure(input)
    return sync.getStatus()
  })
  ipcMain.handle('webdavSync:syncNow', async () => {
    await sync.syncNow()
    return sync.getStatus()
  })
  ipcMain.handle('webdavSync:disconnect', () => {
    sync.disconnect()
    return sync.getStatus()
  })
  ipcMain.handle('webdavSync:takeOverBots', async () => {
    const { restartNeeded } = await sync.takeOverBots()
    if (restartNeeded) {
      // After this reply reaches the renderer; the next start swaps the old host's data in.
      setTimeout(() => void restartApp('renderer-request'), 500)
    }
    return { restartNeeded, status: sync.getStatus() }
  })
}
