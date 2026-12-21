export type WebDavSyncConfigInput = {
  url: string
  username: string
  /** Blank keeps the saved one. */
  password: string
  /** Encrypts everything on the server; blank keeps the saved one. */
  syncPassword: string
  intervalMinutes: number
  enabled: boolean
}

export type WebDavSyncResult = {
  downloaded: number
  uploaded: number
  deletedLocally: number
  conflicts: number
  errors: string[]
}

export type WebDavSyncStatus = {
  state: 'off' | 'idle' | 'syncing' | 'error'
  lastSyncAt: number | null
  lastError: string | null
  lastResult: WebDavSyncResult | null
}

export type WebDavBotHostLease = {
  deviceId: string
  deviceName: string
  since: number
  lastSeenAt: number
  snapshotAt: number | null
}

export type WebDavSyncStatusView = WebDavSyncStatus & {
  config: Omit<WebDavSyncConfigInput, 'password' | 'syncPassword'> | null
  /** Which computer runs the bots; null before the first sync decides. */
  botHost: { standby: boolean; lease: WebDavBotHostLease | null; restartPending: boolean } | null
}
