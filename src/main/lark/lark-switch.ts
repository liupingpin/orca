// Feishu/Lark is on by default, signed in or not. It goes off when the team policy blocks bots
// (fork) or when Orca Cloud sends the Lark connector flag as false for the account (upstream), so
// the connector can be switched off without a release.
import { ORCA_CLOUD_LARK_CONNECTOR_FLAG } from '../../shared/orca-profiles/orca-cloud-capabilities'
import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/orca-profiles/orca-cloud-team-policy'
import {
  isActiveCloudFlagOff,
  isTeamFeatureBlocked,
  onTeamCapabilitiesInvalidated
} from '../orca-profiles/cloud-auth/active-team-capabilities'

export function larkConnectorOn(): boolean {
  return (
    !isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.bots) &&
    !isActiveCloudFlagOff(ORCA_CLOUD_LARK_CONNECTOR_FLAG)
  )
}

export function onLarkConnectorSwitched(listener: (on: boolean) => void): () => void {
  // Both the team policy and the cloud flag arrive with the team's capabilities.
  let on = larkConnectorOn()
  return onTeamCapabilitiesInvalidated(() => {
    const next = larkConnectorOn()
    if (next !== on) {
      on = next
      listener(on)
    }
  })
}
