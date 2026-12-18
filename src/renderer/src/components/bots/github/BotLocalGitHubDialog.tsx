import React, { useState } from 'react'
import { toast } from 'sonner'
import { CopyTextButton } from '@/components/clipboard/CopyTextButton'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { updateBot } from '@/lib/bot-catalog'
import { useLocalGitHub } from '@/lib/bot-local-github'
import { parseGitHubRepos } from '../../../../../shared/bots/github-repos'
import type { Bot } from '../../../../../shared/bot-types'
import { BOT_MAX_GITHUB_REPOS } from '../../../../../shared/bots/bot-record-schemas'
import { botErrorMessage } from '../bot-presentation'
import { useBotComputerLabel } from '../use-bot-host-label'

const GH_AUTH_LOGIN = 'gh auth login'

/** The repos the bot's GitHub rules watch with gh on the bot's computer: adds the connector, or edits it. */
export function BotLocalGitHubDialog({
  bot,
  open,
  onOpenChange
}: {
  bot: Bot
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { view, recheck } = useLocalGitHub(bot.hostId, open)
  const host = useBotComputerLabel(bot.hostId) ?? t('bots.host.thisComputer', 'this computer')
  const [text, setText] = useState(() => (bot.github?.repos ?? []).join('\n'))
  const [saving, setSaving] = useState(false)
  const { repos, invalid } = parseGitHubRepos(text)
  const signedIn = view.status === 'ready' && view.github.gh === 'signed-in'

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      await updateBot(bot, { github: { ...bot.github, repos } })
      onOpenChange(false)
    } catch (error: unknown) {
      toast.error(botErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  let ghLine: React.ReactNode
  if (view.status === 'loading') {
    ghLine = t('bots.github.local.checking', 'Checking gh on {{host}}…', { host })
  } else if (signedIn) {
    ghLine = view.github.login
      ? t('bots.github.local.signedInAs', 'gh on {{host}} is signed in as {{login}}.', {
          host,
          login: view.github.login
        })
      : t('bots.github.local.signedIn', 'gh on {{host}} is signed in.', { host })
  } else if (view.status === 'ready' && view.github.gh === 'missing') {
    ghLine = t('bots.github.local.missing', 'Install the GitHub CLI (gh) on {{host}} first.', {
      host
    })
  } else {
    ghLine = (
      <span className="inline-flex items-center gap-1">
        {t('bots.github.local.signedOut', 'Run {{command}} on {{host}} first.', {
          command: GH_AUTH_LOGIN,
          host
        })}
        <CopyTextButton
          text={GH_AUTH_LOGIN}
          label={t('bots.github.ghSignedOut.copy', 'Copy {{text}}', { text: GH_AUTH_LOGIN })}
        />
      </span>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-115">
        <DialogHeader>
          <DialogTitle>
            {t('bots.github.local.title', 'GitHub for {{bot}}', { bot: bot.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'bots.github.local.note',
              "{{bot}} checks these repos about once a minute while Orca runs, with gh as you. Its GitHub automations start on what's new there.",
              { bot: bot.name }
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span role={signedIn || view.status === 'loading' ? undefined : 'alert'}>{ghLine}</span>
            {view.status !== 'loading' && !signedIn ? (
              <Button size="xs" variant="ghost" onClick={recheck}>
                {t('common.retry', 'Retry')}
              </Button>
            ) : null}
          </div>
          <Textarea
            aria-label={t('bots.github.local.reposLabel', 'Repositories')}
            placeholder={'owner/repo\nhttps://github.com/owner/other-repo'}
            value={text}
            rows={5}
            onChange={(event) => setText(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {invalid.length > 0
              ? t('bots.github.local.invalid', 'Not a repository: {{names}}', {
                  names: invalid.join(', ')
                })
              : t('bots.github.local.reposHint', 'One owner/repo per line, up to {{max}}.', {
                  max: BOT_MAX_GITHUB_REPOS
                })}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button
            disabled={saving || repos.length === 0 || invalid.length > 0}
            onClick={() => void save()}
          >
            {t('common.save', 'Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
