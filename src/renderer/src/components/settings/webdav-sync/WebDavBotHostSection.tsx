import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { getIntlLocale } from '@/i18n/i18n'
import type { WebDavSyncStatusView } from '../../../../../shared/webdav-sync/webdav-sync-types'

const when = (time: number | null | undefined): string | null =>
  time ? new Date(time).toLocaleString(getIntlLocale()) : null

/** Which computer runs the bots, and taking them over here. */
export function WebDavBotHostSection({
  status,
  onStatus
}: {
  status: WebDavSyncStatusView
  onStatus: (status: WebDavSyncStatusView) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const host = status.botHost
  const lease = host?.lease ?? null

  const takeOver = async () => {
    setBusy(true)
    setError(null)
    try {
      const { status: next } = await window.api.webdavSync.takeOverBots()
      onStatus(next)
      setConfirming(false)
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
          : String(failure)
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2" data-testid="webdav-bot-host">
      <h4 className="text-sm font-medium">{t('webdavSync.botHost.title', 'Bot host')}</h4>
      <div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
        {host?.restartPending ? (
          <p className="text-foreground">
            {t('webdavSync.botHost.restarting', 'Restarting Orca to finish taking over the bots…')}
          </p>
        ) : !lease ? (
          <p>
            {t(
              'webdavSync.botHost.unknown',
              'Which computer runs the bots is decided at the next sync.'
            )}
          </p>
        ) : !host?.standby ? (
          <p>
            {t(
              'webdavSync.botHost.thisComputer',
              'This computer runs the bots, Feishu and bot automations. Runtime data last sent: {{snapshot}}.',
              { snapshot: when(lease.snapshotAt) ?? t('webdavSync.botHost.notYet', 'not yet') }
            )}
          </p>
        ) : (
          <>
            <p>
              {t(
                'webdavSync.botHost.otherComputer',
                'The bots run on “{{name}}” (last synced {{seen}}; runtime data from {{snapshot}}). Here they, Feishu and bot automations wait.',
                {
                  name: lease.deviceName,
                  seen: when(lease.lastSeenAt) ?? '—',
                  snapshot: when(lease.snapshotAt) ?? t('webdavSync.botHost.notYet', 'not yet')
                }
              )}
            </p>
            {confirming ? (
              <div className="space-y-2">
                <p className="text-foreground">
                  {t(
                    'webdavSync.botHost.confirm',
                    'Orca restarts to take over. Bot items, work records, Look around, GitHub trigger progress and Feishu state come along; bot chat history stays on “{{name}}”. Let it sync once first, or quit Orca there, so nothing it did since is lost.',
                    { name: lease.deviceName }
                  )}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void takeOver()}>
                    {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                    {t('webdavSync.botHost.confirmButton', 'Take over and restart')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                  >
                    {t('common.cancel', 'Cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
                {t('webdavSync.botHost.takeOver', 'Run the bots on this computer')}
              </Button>
            )}
          </>
        )}
        {error ? (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  )
}
