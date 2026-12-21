import type { ConnectorCloud } from '../../connector-cloud/connector-cloud'
import { botsCloudClient } from '../../connector-cloud/bots-cloud-client'
import type { ConnectorCloudFeature } from '../../../shared/connectors/connector-cloud-contract'
import { cloudTriggerPeopleSearch } from '../../automations/bot-trigger-people'
import { LOCAL_TRIGGERS, localGitHubPeople } from '../../github-triggers/github-trigger-people'
import type { RuntimeAutomationController } from '../integrations/automations/runtime-automation-controller'

/** Points automations at the connector cloud; without one, triggers fall back to local GitHub. */
export function wireConnectorCloudAutomation(
  automation: RuntimeAutomationController,
  cloud: ConnectorCloud | null
): void {
  automation.takesThreadReplies = () => cloud?.takesThreadReplies() ?? false
  automation.placeRefs = () => cloud?.refResolver() ?? null
  automation.triggerPeople = (bot) =>
    cloud?.cloudFeatures()?.has('triggers.people' satisfies ConnectorCloudFeature)
      ? cloudTriggerPeopleSearch(botsCloudClient(cloud), bot)
      : localGitHubPeople
  if (!cloud) {
    automation.cloudTriggers = () => LOCAL_TRIGGERS
    return
  }
  const takes = (feature: ConnectorCloudFeature) => cloud.cloudFeatures()?.has(feature) ?? false
  automation.cloudTriggers = () => ({
    own: takes('triggers.own'),
    github2: takes('triggers.github2'),
    workflows: takes('triggers.workflows'),
    ciFinished: takes('triggers.ci_finished'),
    except: takes('triggers.except'),
    project: takes('triggers.project')
  })
}
