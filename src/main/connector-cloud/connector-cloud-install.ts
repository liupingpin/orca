import { ConnectorBotPurposes } from './connector-bot-purposes'
import { onTeamSharingSwitched, teamSharingOn } from '../bots/team-share/team-sharing-switch'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { runtimeConversationHost } from '../external-conversations/external-conversation-runtime-host'
import { takesSharePhones } from './connector-share-phones'
import { getOrcaCloudAuthConfig } from '../orca-profiles/cloud-auth/profile-cloud-auth-config'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { RuntimeStore } from '../runtime/construction/runtime-store-contract'
import { ConnectorCloud } from './connector-cloud'
import { resolveConnectorOrigin } from './connector-origin'
import type { ConnectorRuntimeKind } from './connector-machine'
import { connectorBots, displayText, type ConnectorPlacesStore } from './connector-places'
import { connectorAccount, desktopConnectorCredentials } from './connector-token-mint'
import * as shares from '../bots/bot-team-share-deliveries'
import { cancelConnectorConnectsForAccountChange } from './connector-connect'

export type ConnectorCloudStore = ConnectorPlacesStore & Pick<RuntimeStore, 'onSettingsChanged'>

export type ConnectorCloudHost = {
  runtime: OrcaRuntimeService
  store: ConnectorCloudStore
  /** This host's own data folder: its Orca account and install id, never another computer's. */
  userDataPath: string
  kind: ConnectorRuntimeKind
  isFenced: () => boolean
  /** Called right after a PUT /hello succeeds on the cloud. */
  onHelloAnswered?: () => void
}

/** The connector acts as this host's own signed-in Orca account; null without Orca Cloud auth config.
 *  Fork: Feishu is the only built-in bot connector, so Orca Cloud carries only bot shares here:
 *  no Slack, GitHub, Linear, Google, webhook or automation-trigger traffic. */
export function createConnectorCloud({
  runtime,
  store,
  userDataPath,
  kind,
  isFenced,
  onHelloAnswered
}: ConnectorCloudHost): ConnectorCloud | null {
  const auth = getOrcaCloudAuthConfig()
  if (!auth.configured) {
    return null
  }
  const environment = getAppEnvironment()
  const purposes = new ConnectorBotPurposes({ bots: () => store.getBots?.() ?? [] })
  // A share or a bot's edit is a bot write; a SOUL.md edit alone is read on the next one.
  runtime.onBotsWritten(() => void purposes.refresh())
  return new ConnectorCloud({
    userDataPath,
    origin: resolveConnectorOrigin(process.env, environment.isPackaged()),
    isFenced,
    account: () => connectorAccount(userDataPath),
    ...desktopConnectorCredentials(auth.config, userDataPath),
    onStatusChanged: () => runtime.notifyConnectorStatusChanged(),
    onAccountSwitched: cancelConnectorConnectsForAccountChange,
    botItemNumbers: () => runtime.botItems.numbers.known(),
    machine: {
      runtime: kind,
      orcaVersion: environment.getVersion(),
      hostName: () => runtime.readMachineName(),
      ownerName: () => displayText(runtime.getConnectorCloud()?.orcaAccountName() ?? ''),
      seam: () => runtime.getExternalConversationSeam(),
      resetConversations: () => runtime.getExternalConversationSeam()?.resetAccount(),
      conversationHost: () => runtimeConversationHost(runtime),
      // Only share metadata is advertised. Keep older providers' settings on disk.
      sharesOnly: true,
      bots: () =>
        connectorBots(
          {
            getBots: () =>
              (store.getBots?.() ?? []).map((bot) => ({
                ...bot,
                members: [],
                slack: null,
                slackApps: undefined,
                linear: null,
                linearWorkspaces: undefined,
                discordServers: undefined,
                telegramBots: undefined,
                google: undefined,
                github: null
              }))
          },
          runtime.bots.enabled(),
          [],
          null,
          (botId) => purposes.of(botId)
        ),
      beforeFirstHello: async () => {
        await Promise.all([runtime.machineNameReady(), purposes.refresh()])
      },
      triggers: () => [],
      runTrigger: async () => false,
      shareResolved: (delivery) => shares.resolveBotShareInvite(runtime.bots, delivery),
      shareAccept: (delivery) =>
        shares.acceptBotShare(
          {
            bots: runtime.bots,
            mintOffer: async (ask) => {
              if (!runtime.botShareDevices) {
                throw new Error('share_offer_unavailable')
              }
              return await runtime.botShareDevices.mintBotShareOffer(ask)
            },
            revokeDevices: async (botId, accountId) =>
              (await runtime.botShareDevices?.revokeBotShareDevices(botId, accountId)) ?? false,
            putOffer: (...offer) => shares.putBotShareOffer(runtime.getConnectorCloud(), ...offer),
            markAccepted: (answer) => shares.answerBotShare(runtime.bots, answer, Date.now())
          },
          delivery
        ),
      takesSharePhones: () => takesSharePhones(runtime, kind),
      shareDeclined: (delivery) =>
        shares.answerBotShare(runtime.bots, { ...delivery, answer: 'declined' }, Date.now()),
      shareSend: {
        hostKey: () =>
          teamSharingOn() ? (runtime.botShareDevices?.getE2EEPublicKey() ?? null) : null,
        deliver: async (delivery) =>
          runtime.botShareDevices
            ? await runtime.botShareDevices.deliverBotShareHeldMessage(delivery)
            : { outcome: 'refused', reason: 'unknown_device' }
      },
      helloAnswered: () => {
        if (teamSharingOn()) {
          void shares.markReachedBotShares(
            runtime.bots,
            runtime.botShareDevices?.reachedAccounts() ?? new Map(),
            Date.now()
          )
        }
        onHelloAnswered?.()
      },
      wantsConnection: () =>
        teamSharingOn() && (store.getBots?.() ?? []).some((bot) => bot.shares?.length),
      onHelloInputsChanged: (listener) => {
        runtime.onBotsWritten(listener)
        runtime.onBotShareHostKeyReady(listener)
        onTeamSharingSwitched(() => void purposes.refresh().finally(listener))
        store.onSettingsChanged?.(() => listener())
        purposes.onChange(listener)
      }
    }
  })
}
