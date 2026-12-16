import React, { useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { LarkIcon } from '../icons/LarkIcon'
import { GitHubIcon } from '../icons/GitHubIcon'
import { CustomAppStep } from './apps/BotAppUrlStep'
import { refreshBotLark, useBotLark } from '@/lib/bot-lark-state'
import type { Bot } from '../../../../shared/bot-types'
import { type BotConnectorId, manageConnectors } from './bot-connector-descriptions'

export {
  connectorDescription,
  manageConnectors,
  type BotConnectorId
} from './bot-connector-descriptions'

export function AddConnectorDialog({
  bot,
  open,
  onOpenChange,
  onAdd
}: {
  bot: Bot
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdd: (connector: BotConnectorId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [custom, setCustom] = useState(false)
  const view = useBotLark(bot.hostId, open)
  const title = t('bots.apps.addAppsTitle', 'Add apps to {{bot}}', { bot: bot.name })
  const close = () => onOpenChange(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        surface="security"
        size="flush"
        showCloseButton={!custom}
        aria-describedby={undefined}
        className="sm:max-w-115"
      >
        <div className={custom ? 'sr-only' : 'px-6 pt-6 pr-12'}>
          <DialogTitle>{title}</DialogTitle>
        </div>
        {custom ? (
          <CustomAppStep
            bot={bot}
            onBack={() => setCustom(false)}
            onClose={close}
            onManage={() => {
              close()
              manageConnectors(bot)
            }}
          />
        ) : (
          <div className="space-y-3 px-6 pb-6">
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
            <Button variant="link" size="sm" onClick={() => setCustom(true)}>
              {t('feishu.customUrl', 'Add a custom MCP server by URL')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
