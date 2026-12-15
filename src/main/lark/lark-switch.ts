import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/orca-profiles/orca-cloud-team-policy'
import {
  isTeamFeatureBlocked,
  onTeamFeatureBlockChanged
} from '../orca-profiles/cloud-auth/active-team-capabilities'

export function larkConnectorOn(): boolean {
  return !isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.bots)
}

export function onLarkConnectorSwitched(listener: (on: boolean) => void): () => void {
  return onTeamFeatureBlockChanged(ORCA_CLOUD_TEAM_POLICY_FLAGS.bots, (blocked) =>
    listener(!blocked)
  )
}
