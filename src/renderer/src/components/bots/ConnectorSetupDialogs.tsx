import React, { Suspense, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { BotConnectorId } from './AddConnectorDialog'
import type { Bot } from '../../../../shared/bot-types'
const BotLarkSetupDialog = lazy(() =>
  import('./lark/BotLarkSetupDialog').then((module) => ({
    default: module.BotLarkSetupDialog
  }))
)

const BotLocalGitHubDialog = lazy(() =>
  import('./github/BotLocalGitHubDialog').then((module) => ({
    default: module.BotLocalGitHubDialog
  }))
)

export function useConnectorSetup(bot: Bot): {
  start: (connector: BotConnectorId, options?: { workspace?: string }) => void
  dialogs: React.JSX.Element
} {
  const [open, setOpen] = useState(false)
  const [github, setGitHub] = useState(false)
  return {
    start: (connector) => {
      if (connector === 'lark') {
        setOpen(true)
      } else if (connector === 'github') {
        setGitHub(true)
      }
    },
    dialogs: (
      <Suspense fallback={null}>
        {open ? <BotLarkSetupDialog bot={bot} open onOpenChange={setOpen} /> : null}
        {github ? <BotLocalGitHubDialog bot={bot} open onOpenChange={setGitHub} /> : null}
      </Suspense>
    )
  }
}
