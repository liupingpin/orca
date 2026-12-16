// The bot's GitHub row: the repos gh watches for its GitHub automations, on the bot's own computer.
import React, { useState } from 'react'
import { toast } from 'sonner'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useTranslate } from '@/i18n/use-translate'
import { updateBot } from '@/lib/bot-catalog'
import { useLocalGitHub } from '@/lib/bot-local-github'
import type { Bot } from '../../../../../shared/bot-types'
import { BotAppBrandLogo } from '../apps/BotAppBrandLogo'
import { BotConnectorDetails, BotConnectorRowFrame } from '../BotConnectorRow'
import type { BotConnectorTitle } from '../bot-connector-titles'
import { botErrorMessage } from '../bot-presentation'
import { GitHubIcon } from '../../icons/GitHubIcon'
import { useBotComputerLabel } from '../use-bot-host-label'
import { BotLocalGitHubDialog } from './BotLocalGitHubDialog'

const GITHUB = { id: 'github', Icon: GitHubIcon } as const

export function BotLocalGitHubCard({
  bot,
  title
}: {
  bot: Bot
  title?: BotConnectorTitle
}): React.JSX.Element {
  const t = useTranslate()
  const confirm = useConfirmationDialog()
  const [editing, setEditing] = useState(false)
  const { view } = useLocalGitHub(bot.hostId, true)
  const host = useBotComputerLabel(bot.hostId) ?? t('bots.host.thisComputer', 'this computer')
  const repos = bot.github?.repos ?? []
  const gh = view.status === 'ready' ? view.github.gh : null

  const remove = async (): Promise<void> => {
    const ok = await confirm({
      title: t('bots.github.local.removeTitle', 'Remove GitHub from {{bot}}?', { bot: bot.name }),
      description: t(
        'bots.github.local.removeNote',
        'Its GitHub automations stop starting. gh stays signed in on {{host}}.',
        { host }
      ),
      confirmLabel: t('bots.lark.connection.removeConfirm', 'Remove'),
      confirmVariant: 'destructive'
    })
    if (!ok) {
      return
    }
    try {
      const { repos: _removed, ...rest } = bot.github ?? {}
      await updateBot(bot, { github: Object.keys(rest).length > 0 ? rest : null })
    } catch (error: unknown) {
      toast.error(botErrorMessage(error))
    }
  }

  return (
    <BotConnectorRowFrame
      icon={null}
      logo={<BotAppBrandLogo app={GITHUB} />}
      name={title ?? 'GitHub'}
      description={t(
        'bots.github.local.how',
        'Checked about once a minute with gh on {{host}}, while Orca runs.',
        { host }
      )}
      status={
        gh === 'missing'
          ? {
              label: t('bots.github.local.missingStatus', 'No gh on {{host}}', { host }),
              tone: 'warning'
            }
          : gh !== null && gh !== 'signed-in'
            ? {
                label: t('bots.github.ghSignedOut.status', 'gh signed out on {{host}}', { host }),
                tone: 'warning'
              }
            : null
      }
      checking={view.status === 'loading'}
      actions={{
        update: {
          label: t('bots.github.local.editRepos', 'Change repositories…'),
          onClick: () => setEditing(true)
        },
        remove: {
          label: t('bots.github.local.remove', 'Remove GitHub…'),
          onSelect: () => void remove()
        }
      }}
    >
      <BotConnectorDetails
        rows={[
          {
            label: t('bots.github.local.reposLabel', 'Repositories'),
            value: (
              <span className="font-mono break-all whitespace-pre-line">{repos.join('\n')}</span>
            )
          }
        ]}
      />
      {editing ? <BotLocalGitHubDialog bot={bot} open onOpenChange={setEditing} /> : null}
    </BotConnectorRowFrame>
  )
}
