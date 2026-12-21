import { ipcRenderer } from 'electron'
import type {
  WebDavSyncConfigInput,
  WebDavSyncStatusView
} from '../../../shared/webdav-sync/webdav-sync-types'

export type WebDavSyncApi = {
  getStatus: () => Promise<WebDavSyncStatusView>
  configure: (input: WebDavSyncConfigInput) => Promise<WebDavSyncStatusView>
  syncNow: () => Promise<WebDavSyncStatusView>
  disconnect: () => Promise<WebDavSyncStatusView>
  /** Orca restarts on its own when `restartNeeded`. */
  takeOverBots: () => Promise<{ restartNeeded: boolean; status: WebDavSyncStatusView }>
  onStatusChanged: (callback: (status: WebDavSyncStatusView) => void) => () => void
}

export const webdavSyncApi: WebDavSyncApi = {
  getStatus: () => ipcRenderer.invoke('webdavSync:getStatus'),
  configure: (input) => ipcRenderer.invoke('webdavSync:configure', input),
  syncNow: () => ipcRenderer.invoke('webdavSync:syncNow'),
  disconnect: () => ipcRenderer.invoke('webdavSync:disconnect'),
  takeOverBots: () => ipcRenderer.invoke('webdavSync:takeOverBots'),
  onStatusChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: WebDavSyncStatusView) =>
      callback(status)
    ipcRenderer.on('webdavSync:statusChanged', listener)
    return () => ipcRenderer.removeListener('webdavSync:statusChanged', listener)
  }
}
