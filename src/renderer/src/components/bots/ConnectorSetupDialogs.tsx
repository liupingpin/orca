import React, { Suspense, useState } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import type { BotConnectorId } from './AddConnectorDialog'
import type { Bot } from '../../../../shared/bot-types'
const BotLarkSetupDialog = lazy(() =>
  import('./lark/BotLarkSetupDialog').then((module) => ({
    default: module.BotLarkSetupDialog
  }))
)

export function useConnectorSetup(bot: Bot): {
  start: (connector: BotConnectorId, options?: { workspace?: string }) => void
  dialogs: React.JSX.Element
} {
  const [open, setOpen] = useState(false)
  return {
    start: (connector) => {
      if (connector === 'lark') {
        setOpen(true)
      }
    },
    dialogs: (
      <Suspense fallback={null}>
        {open ? <BotLarkSetupDialog bot={bot} open onOpenChange={setOpen} /> : null}
      </Suspense>
    )
  }
}
