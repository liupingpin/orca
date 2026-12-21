// GitHub rules ride the host's automation tick beside Look around and Google, on desktop and
// `orca serve` alike. Nothing loads until a bot with a GitHub connector has an enabled GitHub rule.
import type { AutomationService } from '../automations/automation-service'
import type { Store } from '../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { GitHubTriggerChecker } from './github-trigger-checker'
import { githubRuleTargets } from './github-trigger-match'
import { isBotHostStandby } from '../webdav-sync/bot-host-standby'

export function bindGitHubTriggersToAutomations(
  service: Pick<AutomationService, 'onTick' | 'stop'>,
  store: Pick<Store, 'listAutomations' | 'getBots'>,
  runtime: Pick<OrcaRuntimeService, 'runAutomationForEvent'>
): void {
  let checker: GitHubTriggerChecker | null = null
  let loading: Promise<GitHubTriggerChecker> | null = null
  let stopped = false
  const loadChecker = (): Promise<GitHubTriggerChecker> => {
    if (checker) {
      return Promise.resolve(checker)
    }
    loading ??= Promise.all([
      import('./github-trigger-checker'),
      import('./github-rest-get'),
      import('./github-trigger-state')
    ])
      .then(
        ([
          { GitHubTriggerChecker },
          { ghRestGet },
          { readGitHubTriggerState, writeGitHubTriggerState }
        ]) => {
          const instance = new GitHubTriggerChecker({
            automations: () => store.listAutomations(),
            bots: () => store.getBots(),
            api: ghRestGet,
            runForEvent: (automationId, event) =>
              runtime.runAutomationForEvent(automationId, event),
            readState: () => readGitHubTriggerState(),
            writeState: (state) => writeGitHubTriggerState(state),
            now: () => Date.now()
          })
          if (stopped) {
            instance.stop()
          }
          checker = instance
          return instance
        }
      )
      .catch((error: unknown) => {
        loading = null
        throw error
      })
    return loading
  }
  const earlier = service.onTick
  service.onTick = () => {
    earlier?.()
    // The bot host polls; its cursors arrive here with its runtime data on a takeover.
    if (stopped || isBotHostStandby()) {
      return
    }
    // The checker drops cursors no rule needs, so once loaded it ticks even with none.
    if (!checker && githubRuleTargets(store.listAutomations(), store.getBots()).length === 0) {
      return
    }
    void loadChecker()
      .then((instance) => (stopped ? undefined : instance.tick()))
      .catch((error: unknown) => console.warn('[github-triggers] could not load', error))
  }
  const stop = service.stop.bind(service)
  service.stop = () => {
    stopped = true
    checker?.stop()
    stop()
  }
}
