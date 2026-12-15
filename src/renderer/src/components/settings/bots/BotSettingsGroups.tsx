import React, { useState } from 'react'
import { ChevronDown, ChevronRight, Laptop, Server } from 'lucide-react'
import {
  ACCOUNT_CONNECTORS,
  connectorAdded,
  useBotConnectorAvailable
} from '@/components/bots/bot-connectors'
import { selectExecutionHostDisplayLabel } from '@/runtime/hosts/display/execution-host-display-label'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useTranslate } from '@/i18n/use-translate'
import { useHostBots } from '@/lib/bot-catalog'
import { useBotHostOrcaAccount } from '@/lib/bot-host-orca-account'
import { useBotHostNeedsBot } from '@/lib/bot-host-page'
import { botHostNeedsBotMessage } from '@/components/bots/bot-host-copy'
import { useAppStore } from '@/store'
import {
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { useSharedBotHosts } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { SettingsSubsectionHeader, SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import type { BotSettingsComputer } from './bot-settings-computers'
import { useServerBotsEnabled } from './use-server-bots-enabled'
import { PairedServerAgentAccessSection } from './PairedServerAgentAccessSwitch'
import { PairedHostServerAccessSwitches } from './PairedHostServerAccessSwitches'
import { usePairedServerAgentAccess } from './use-paired-server-agent-access'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { botAgentLabel } from '@/components/bots/bot-presentation'
import { openBotSettingsPage } from '@/components/bots/bot-settings-open'
import {
  SettingsInsetGroup,
  SettingsInsetRow
} from '@/components/bots/settings-view/BotSettingsRows'

/** One group: an icon, its name, then what it is or why it is closed; open unless it has no body. */
function SettingsGroup({
  icon: Icon,
  title,
  detail,
  children
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  detail: string | null
  children?: React.ReactNode
}): React.JSX.Element {
  const [open, setOpen] = useState(true)
  const header = (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <h3 className="shrink-0 text-sm font-semibold">{title}</h3>
      {detail ? (
        <span className="min-w-0 truncate text-xs font-normal text-muted-foreground">
          · {detail}
        </span>
      ) : null}
    </span>
  )
  return (
    <section className="border-t border-border pt-6 first:border-t-0 first:pt-0">
      {children ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger variant="row">
            {header}
            {open ? (
              <ChevronDown className="size-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" />
            )}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="mt-4 space-y-6">{children}</div>
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className="flex items-center py-2">{header}</div>
      )}
    </section>
  )
}

function ComputerConnectors({ computer }: { computer: BotSettingsComputer }): React.JSX.Element {
  const t = useTranslate()
  const bots = useHostBots(computer.hostId)
  const available = useBotConnectorAvailable(computer.hostId)
  return (
    <section className="space-y-3">
      <SettingsSubsectionHeader
        title={t('settings.bots.connectors', 'Connectors')}
        description={
          computer.local
            ? t('settings.bots.connectorsDescription', 'Where people can reach your bots.')
            : t('settings.bots.connectorsOnHost', 'Where people can reach the bots on {{host}}.', {
                host: computer.name
              })
        }
      />
      <ul className="divide-y divide-border rounded-md border border-border">
        {ACCOUNT_CONNECTORS.map((connector) => (
          <li
            key={connector.id}
            aria-disabled={!available(connector)}
            className="flex items-center gap-3 px-3 py-2.5 text-sm aria-disabled:text-muted-foreground"
          >
            <connector.Icon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">{connector.label}</span>
            <span className="text-xs text-muted-foreground">
              {bots.some((bot) => connectorAdded(bot, connector.id))
                ? t('settings.bots.slackConnected', 'Connected')
                : available(connector)
                  ? t('feishu.noBots', 'No bots on Feishu yet')
                  : t('feishu.hostUnavailable', 'Feishu is unavailable on this host.')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The computer's bots, each opening its settings in place of this list. */
function ComputerBots({ computer }: { computer: BotSettingsComputer }): React.JSX.Element | null {
  const t = useTranslate()
  const bots = useHostBots(computer.hostId)
  if (bots.length === 0) {
    return null
  }
  return (
    <SettingsInsetGroup title={t('settings.bots.title', 'Bots')}>
      {bots.map((bot) => (
        <SettingsInsetRow
          key={bot.id}
          icon={<BotAvatar bot={bot} className="size-6 rounded-md text-xs" />}
          title={bot.name}
          detail={[
            botAgentLabel(bot.agent),
            bot.paused
              ? t('bots.settingsPage.paused', 'Paused')
              : t('bots.settingsPage.active', 'Active')
          ].join(' · ')}
          onOpen={() => openBotSettingsPage(bot.id)}
        />
      ))}
    </SettingsInsetGroup>
  )
}

function ServerEnableRow({
  hostId,
  host
}: {
  hostId: ExecutionHostId
  host: string
}): React.JSX.Element {
  const t = useTranslate()
  const { enabled, blocked, set } = useServerBotsEnabled(hostId, host)
  return (
    <SettingsSwitchRow
      label={t('settings.bots.enableOnHost', 'Enable bots on {{host}}', { host })}
      description={
        blocked
          ? t('settings.bots.teamDisabled', 'Bots are turned off by your team.')
          : t(
              'settings.bots.enableOnHostDescription',
              'Lets {{host}}’s bots take messages and run automations, for every device paired to it. Turning this off hides them everywhere; their folders, memory and chats stay on {{host}}.',
              { host }
            )
      }
      checked={enabled ?? false}
      disabled={enabled === null || blocked}
      onChange={() => void set(!enabled)}
    />
  )
}

/** The account a live server runs as, or why it has none. */
function useServerAccountLine(computer: BotSettingsComputer): string | null {
  const t = useTranslate()
  const account = useBotHostOrcaAccount(computer.hostId)
  if (!account || account.state === 'unconfigured') {
    return null
  }
  if (account.state === 'signed-in') {
    return account.email ?? null
  }
  return account.state === 'signed-out'
    ? t('settings.bots.group.signedOut', 'Signed out of Orca')
    : t('settings.bots.group.signInChanged', 'Orca sign-in changed')
}

function ServerGroup({ computer }: { computer: BotSettingsComputer }): React.JSX.Element {
  const t = useTranslate()
  const host = computer.name
  if (computer.state === 'update-needed') {
    return (
      <SettingsGroup
        icon={Server}
        title={host}
        detail={t(
          'settings.bots.group.updateNeeded',
          'Update Orca on {{host}} to manage its bots here',
          {
            host
          }
        )}
      />
    )
  }
  if (computer.state === 'offline') {
    return (
      <SettingsGroup
        icon={Server}
        title={host}
        detail={t('settings.bots.group.offline', 'Can’t reach {{host}}', { host })}
      />
    )
  }
  return <LiveServerGroup computer={computer} />
}

function LiveServerGroup({ computer }: { computer: BotSettingsComputer }): React.JSX.Element {
  const host = computer.name
  const needsBot = useBotHostNeedsBot(computer.hostId)
  return (
    <SettingsGroup icon={Server} title={host} detail={useServerAccountLine(computer)}>
      {needsBot ? (
        <p role="status" className="text-settings-detail text-muted-foreground">
          {botHostNeedsBotMessage(host)}
        </p>
      ) : null}
      <ServerEnableRow hostId={computer.hostId} host={host} />
      <ComputerBots computer={computer} />
      <PairedHostServerAccessSwitches hostId={computer.hostId} />
      <ComputerConnectors computer={computer} />
    </SettingsGroup>
  )
}

/** The servers this computer is paired to and the hosts of agents shared with it, each with its
 *  switch for messages to bots here. */
function LocalPairedServers(): React.JSX.Element | null {
  const environments = useAppStore((state) => state.runtimeEnvironments)
  const sharedIds = useSharedBotHosts().map((host) => host.environmentId)
  const { servers, setAccess } = usePairedServerAgentAccess([
    ...environments.map((environment) => environment.id),
    ...sharedIds
  ])
  // A shared agent's host reads as the sidebar names it: a rename, else its owner's computer.
  const sharedLabels = useAppStore((state) =>
    sharedIds
      .map((id) => selectExecutionHostDisplayLabel(state, toRuntimeExecutionHostId(id)))
      .join('\n')
  ).split('\n')
  const labelOf = new Map(sharedIds.map((id, index) => [id, sharedLabels[index]]))
  return (
    <PairedServerAgentAccessSection
      servers={[...servers.values()].map((server) =>
        server.sharedAgentName && labelOf.get(server.environmentId)
          ? { ...server, serverName: labelOf.get(server.environmentId)! }
          : server
      )}
      onChange={(server, allowed) => setAccess(server.environmentId, allowed)}
    />
  )
}

function LocalGroup({ computer }: { computer: BotSettingsComputer }): React.JSX.Element {
  const email = useAppStore((state) => state.orcaProfileAuthStatus?.cloud?.email ?? null)
  return (
    <SettingsGroup icon={Laptop} title={computer.name} detail={email}>
      <ComputerBots computer={computer} />
      <LocalPairedServers />
      <ComputerConnectors computer={computer} />
    </SettingsGroup>
  )
}

export function BotComputerGroup({
  computer
}: {
  computer: BotSettingsComputer
}): React.JSX.Element {
  return computer.local ? <LocalGroup computer={computer} /> : <ServerGroup computer={computer} />
}
