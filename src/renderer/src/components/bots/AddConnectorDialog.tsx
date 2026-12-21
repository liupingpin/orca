// Add apps to <bot>: Feishu and the local GitHub connector (through this computer's gh) are the
// built-in connectors; any other app is added as a custom MCP server by URL. Add opens the
// connector's setup dialog. The dialog frame itself is LazyAddConnectorDialog's.
import React, { useLayoutEffect } from 'react'
import { X } from 'lucide-react'
import { DialogTitle } from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { LarkIcon } from '../icons/LarkIcon'
import { GitHubIcon } from '../icons/GitHubIcon'
import type { BotAppsStep } from './apps/BotAppsCatalog'
import { CustomAppStep } from './apps/BotAppUrlStep'
import { refreshBotLark, useBotLark } from '@/lib/bot-lark-state'
import type { Bot } from '../../../../shared/bot-types'
import { type BotConnectorId, manageConnectors } from './bot-connector-descriptions'

export {
  connectorDescription,
  manageConnectors,
  type BotConnectorId
} from './bot-connector-descriptions'

export function AddConnectorDialogBody({
  step,
  setStep,
  googleStep,
  setGoogleStep,
  bot,
  open,
  onOpenChange,
  onAdd
}: {
  step: BotAppsStep | null
  setStep: (step: BotAppsStep | null) => void
  googleStep: boolean
  setGoogleStep: (value: boolean) => void
  bot: Bot
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (connector: BotConnectorId) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const view = useBotLark(bot.hostId, open)
  const custom = step?.kind === 'custom'
  const title = t('bots.apps.addAppsTitle', 'Add apps to {{bot}}', { bot: bot.name })
  const close = (): void => {
    onOpenChange(false)
    setStep(null)
  }
  // The shell sizes the dialog compact only while a step is open (`step` or `googleStep`). There is
  // no Google step here, and this short list wants the compact size too, so it always asks for it.
  useLayoutEffect(() => {
    if (!googleStep) {
      setGoogleStep(true)
    }
  }, [googleStep, setGoogleStep])
  if (!open) {
    return null
  }
  if (custom) {
    return (
      <>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <CustomAppStep
          bot={bot}
          onBack={() => setStep(null)}
          onClose={close}
          onManage={() => {
            close()
            manageConnectors(bot)
          }}
        />
      </>
    )
  }
  return (
    <>
      <div className="flex items-start gap-2 px-6 pt-6 pr-4">
        <DialogTitle className="flex-1">{title}</DialogTitle>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('bots.apps.close', 'Close')}
          onClick={close}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="space-y-3 px-6 pt-4 pb-6">
        <div className="flex items-center gap-3">
          <LarkIcon className="size-5" />
          <div className="flex-1">
            <p className="text-sm font-medium">{t('bots.lark.service.feishu', 'Feishu')}</p>
            <p className="text-xs text-muted-foreground">
              {t('bots.apps.line.lark', 'Groups, threads, and direct messages')}
            </p>
          </div>
          {view.status === 'ready' ? (
            <Button size="sm" onClick={() => onAdd('lark')}>
              {t('bots.connectors.add', 'Add')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={view.status === 'loading'}
              onClick={() => void refreshBotLark(bot.hostId)}
            >
              {view.status === 'loading'
                ? t('common.loading', 'Loading…')
                : t('common.retry', 'Retry')}
            </Button>
          )}
        </div>
        <div className="flex items-center gap-3">
          <GitHubIcon className="size-5" />
          <div className="flex-1">
            <p className="text-sm font-medium">GitHub</p>
            <p className="text-xs text-muted-foreground">
              {t(
                'bots.apps.line.githubLocal',
                'Automations on mentions, reviews and failing checks, through gh'
              )}
            </p>
          </div>
          <Button size="sm" onClick={() => onAdd('github')}>
            {bot.github?.repos
              ? t('bots.github.local.edit', 'Edit')
              : t('bots.connectors.add', 'Add')}
          </Button>
        </div>
        {view.status === 'off' || view.status === 'failed' ? (
          <p role="alert" className="text-xs text-destructive">
            {t('feishu.hostUnavailable', 'Feishu is unavailable on this host.')}
          </p>
        ) : null}
        <Button variant="link" size="sm" onClick={() => setStep({ kind: 'custom' })}>
          {t('feishu.customUrl', 'Add a custom MCP server by URL')}
        </Button>
      </div>
    </>
  )
}
