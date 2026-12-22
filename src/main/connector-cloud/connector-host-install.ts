// The connector and what moves with it, on any host: the desktop app, Electron `orca serve` and orcad.
// Fork: Feishu is the only built-in bot connector, so Telegram, iMessage, webhooks, Google, Composio,
// GitHub installations and Linear logins are not installed here.
import { teamSharingOn } from '../bots/team-share/team-sharing-switch'
import { BotAvatarSync } from './bot-avatar-sync'
import { createConnectorCloud } from './connector-cloud-install'
import { connectorAccountCloudCall } from './connector-token-mint'
import { getOrcaCloudAuthConfig } from '../orca-profiles/cloud-auth/profile-cloud-auth-config'
import { installLocalThreadMute } from '../local-connectors/admission'
import { localLinkThreadMute } from './connector-thread-mute-saves'
import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/orca-profiles/orca-cloud-team-policy'
import { onTeamFeatureBlockChanged } from '../orca-profiles/cloud-auth/active-team-capabilities'
import type { ConnectorRuntimeKind } from './connector-machine'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { Store } from '../persistence/loading-store/store'
import { runtimeConversationHost } from '../external-conversations/external-conversation-runtime-host'
import { larkConnectorOn } from '../lark/lark-switch'
import { installLarkHost } from '../lark/lark-host-install'
export type ConnectorHostOptions = {
  runtime: OrcaRuntimeService
  store: Store
  /** This host's own data folder, so the connector mints as its own account and install id. */
  userDataPath: string
  /** From the caller: a server never says it is a desktop. */
  kind: ConnectorRuntimeKind
  /** Quitting or relaunching: nothing new starts. */
  isFenced: () => boolean
}

export type ConnectorHost = {
  /** Stops the host work's timers, for a host that stops without exiting. */
  stop: () => void
}

export function installConnectorHost({
  runtime,
  store,
  userDataPath,
  kind,
  isFenced
}: ConnectorHostOptions): ConnectorHost {
  const auth = getOrcaCloudAuthConfig()
  runtime.botCloudAuth = auth.configured
    ? connectorAccountCloudCall(auth.config, userDataPath)
    : null
  const avatars = new BotAvatarSync({
    bots: runtime.bots,
    linked: (bot) => teamSharingOn() && Boolean(bot.shares?.length),
    cloud: () => runtime.getConnectorCloud()
  })
  const cloud = createConnectorCloud({
    runtime,
    store,
    userDataPath,
    kind,
    isFenced,
    onHelloAnswered: () => avatars.changed()
  })
  runtime.setConnectorCloud(cloud)
  const offBack = cloud?.onBack((why) => avatars.retryOwed(why))
  const offPolicy = onTeamFeatureBlockChanged(ORCA_CLOUD_TEAM_POLICY_FLAGS.bots, () => {
    cloud?.helloInputsChanged()
    avatars.changed()
    runtime.notifyBotsChanged({ kinds: ['settings', 'bot'] })
  })
  runtime.onBotsWritten(() => avatars.changed())
  avatars.changed()
  const unwatch = store.onSettingsChanged((updates) => {
    if (updates.botsEnabled !== undefined) {
      avatars.changed()
      if (runtime.bots.enabled()) {
        if (runtime.larkHost) {
          void runtime.larkHost
            .syncSavedApps()
            .catch((error) => console.warn('[lark] Could not resume Feishu', error))
        } else {
          void runtime.ensureLarkHost?.()
        }
      } else {
        runtime.larkHost?.pauseAll()
      }
      runtime.notifyBotsChanged({ kinds: ['settings'] })
    }
  })
  installLocalThreadMute('lark', localLinkThreadMute(store, 'lark'))
  const larkInstall = installLarkHost({
    isEnabled: () => runtime.bots.enabled() && !isFenced() && larkConnectorOn(),
    deps: {
      userDataPath,
      getBots: () => (runtime.bots.enabled() && !isFenced() ? store.getBots() : []),
      seam: () => runtime.getExternalConversationSeam(),
      host: () => runtimeConversationHost(runtime),
      onStateChanged: () => runtime.notifyBotsChanged({ kinds: ['settings'] }),
      onOwnerPaired: async (botId, appId, ownerOpenId, metadata) => {
        await runtime.bots
          .update(botId, (saved) => ({
            larkApps: (saved.larkApps ?? []).map((entry) =>
              entry.appId === appId
                ? {
                    ...entry,
                    ownerOpenId,
                    ...(metadata?.botName ? { botName: metadata.botName } : {})
                  }
                : entry
            )
          }))
          .catch(() => undefined)
      }
    },
    onInstance: (service) => {
      runtime.larkHost = service
    }
  })
  runtime.larkHostLifecycle = larkInstall
  // Fork: bots turned on starts Feishu at once, so a bot's app connects without waiting for setup.
  runtime.ensureLarkHost = () =>
    larkInstall.ensureStarted().then((result) => (result.status === 'ready' ? result.host : null))
  return {
    stop: () => {
      runtime.larkHostLifecycle = null
      runtime.ensureLarkHost = null
      offBack?.()
      offPolicy()
      unwatch()
      larkInstall.stop()
      installLocalThreadMute('lark', null)
    }
  }
}
