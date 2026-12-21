import { useEffect, useState } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { getIntlLocale } from '@/i18n/i18n'
import { WebDavBotHostSection } from './WebDavBotHostSection'
import type { WebDavSyncStatusView } from '../../../../../shared/webdav-sync/webdav-sync-types'

type Form = {
  url: string
  username: string
  password: string
  syncPassword: string
  intervalMinutes: string
  enabled: boolean
}

const EMPTY_FORM: Form = {
  url: '',
  username: '',
  password: '',
  syncPassword: '',
  intervalMinutes: '10',
  enabled: true
}

function formOf(status: WebDavSyncStatusView | null): Form {
  const config = status?.config
  return config
    ? {
        ...EMPTY_FORM,
        url: config.url,
        username: config.username,
        intervalMinutes: String(config.intervalMinutes),
        enabled: config.enabled
      }
    : EMPTY_FORM
}

export function WebDavSyncPane(): React.JSX.Element {
  const t = useTranslate()
  const [status, setStatus] = useState<WebDavSyncStatusView | null>(null)
  const [form, setForm] = useState<Form>(EMPTY_FORM)
  const [busy, setBusy] = useState<'save' | 'sync' | 'disconnect' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const api = window.api.webdavSync
    let live = true
    void api.getStatus().then((next) => {
      if (live) {
        setStatus(next)
        setForm(formOf(next))
      }
    })
    const off = api.onStatusChanged((next) => setStatus(next))
    return () => {
      live = false
      off()
    }
  }, [])

  const configured = status?.config != null
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const run = async (
    kind: 'save' | 'sync' | 'disconnect',
    work: () => Promise<WebDavSyncStatusView>
  ) => {
    setBusy(kind)
    setError(null)
    try {
      const next = await work()
      setStatus(next)
      if (kind !== 'sync') {
        setForm(formOf(next))
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
          : String(failure)
      )
    } finally {
      setBusy(null)
    }
  }

  const save = () =>
    run('save', () =>
      window.api.webdavSync.configure({
        url: form.url.trim(),
        username: form.username.trim(),
        password: form.password,
        syncPassword: form.syncPassword,
        intervalMinutes: Math.min(
          1440,
          Math.max(1, Number.parseInt(form.intervalMinutes, 10) || 10)
        ),
        enabled: form.enabled
      })
    )

  const canSave =
    form.url.trim().length > 0 && (configured || form.syncPassword.length > 0) && busy === null

  const lastSync = status?.lastSyncAt
    ? new Date(status.lastSyncAt).toLocaleString(getIntlLocale())
    : null
  const result = status?.lastResult

  return (
    <div className="space-y-6 py-2" data-testid="webdav-sync-pane">
      <p className="text-xs text-muted-foreground">
        {t(
          'webdavSync.overview',
          'Settings, bots, their homes, automations and Feishu apps sync through a WebDAV folder you choose (Nextcloud, Synology, Jianguoyun…). Everything is encrypted on this computer with your sync password before it leaves; the server only stores ciphertext.'
        )}
      </p>

      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="webdav-sync-url">{t('webdavSync.url', 'WebDAV folder address')}</Label>
          <Input
            id="webdav-sync-url"
            placeholder="https://dav.example.com/remote.php/dav/files/me/orca-sync"
            value={form.url}
            onChange={(event) => set('url', event.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="webdav-sync-user">{t('webdavSync.username', 'User name')}</Label>
            <Input
              id="webdav-sync-user"
              autoComplete="off"
              value={form.username}
              onChange={(event) => set('username', event.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="webdav-sync-password">{t('webdavSync.password', 'Password')}</Label>
            <Input
              id="webdav-sync-password"
              type="password"
              autoComplete="new-password"
              placeholder={
                configured ? t('webdavSync.keepSaved', 'Leave blank to keep the saved one') : ''
              }
              value={form.password}
              onChange={(event) => set('password', event.target.value)}
            />
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="webdav-sync-key">{t('webdavSync.syncPassword', 'Sync password')}</Label>
          <Input
            id="webdav-sync-key"
            type="password"
            autoComplete="new-password"
            placeholder={
              configured ? t('webdavSync.keepSaved', 'Leave blank to keep the saved one') : ''
            }
            value={form.syncPassword}
            onChange={(event) => set('syncPassword', event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {t(
              'webdavSync.syncPasswordHint',
              'Use the same sync password on every computer. If it is lost, the data on the server cannot be read again.'
            )}
          </p>
        </div>
        <div className="flex items-end gap-6">
          <div className="grid gap-1.5">
            <Label htmlFor="webdav-sync-interval">
              {t('webdavSync.interval', 'Sync every (minutes)')}
            </Label>
            <Input
              id="webdav-sync-interval"
              className="w-24"
              inputMode="numeric"
              value={form.intervalMinutes}
              onChange={(event) => set('intervalMinutes', event.target.value)}
            />
          </div>
          <div className="flex items-center gap-2 pb-2">
            <Switch
              id="webdav-sync-enabled"
              checked={form.enabled}
              onCheckedChange={(checked) => set('enabled', checked)}
            />
            <Label htmlFor="webdav-sync-enabled">
              {t('webdavSync.enabled', 'Sync automatically')}
            </Label>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!canSave} onClick={() => void save()}>
          {busy === 'save' ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {configured ? t('webdavSync.save', 'Save') : t('webdavSync.connect', 'Connect')}
        </Button>
        {configured ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null || status?.state === 'syncing' || !status?.config?.enabled}
              onClick={() => void run('sync', () => window.api.webdavSync.syncNow())}
            >
              {busy === 'sync' || status?.state === 'syncing' ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5" />
              )}
              {t('webdavSync.syncNow', 'Sync now')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => void run('disconnect', () => window.api.webdavSync.disconnect())}
            >
              {t('webdavSync.disconnect', 'Disconnect')}
            </Button>
          </>
        ) : null}
      </div>

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {configured ? (
        <div className="space-y-1 rounded-md border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
          <p>
            {status?.state === 'syncing'
              ? t('webdavSync.syncing', 'Syncing…')
              : status?.state === 'off'
                ? t('webdavSync.off', 'Automatic sync is off.')
                : lastSync
                  ? t('webdavSync.lastSync', 'Last synced {{time}}', { time: lastSync })
                  : t('webdavSync.never', 'Not synced yet.')}
          </p>
          {result ? (
            <p>
              {t(
                'webdavSync.result',
                'Received {{downloaded}}, sent {{uploaded}}, removed {{deleted}}, conflicts {{conflicts}}.',
                {
                  downloaded: result.downloaded,
                  uploaded: result.uploaded,
                  deleted: result.deletedLocally,
                  conflicts: result.conflicts
                }
              )}
            </p>
          ) : null}
          {status?.lastError ? (
            <p className="whitespace-pre-wrap text-destructive">{status.lastError}</p>
          ) : null}
        </div>
      ) : null}

      {configured && status ? <WebDavBotHostSection status={status} onStatus={setStatus} /> : null}
    </div>
  )
}
