import { BotsDisabledError, isBotsEnabled } from '../../shared/bots-switch'
import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/orca-profiles/orca-cloud-team-policy'
import { isTeamFeatureBlocked } from '../orca-profiles/cloud-auth/active-team-capabilities'
import { isBotHostStandby } from '../webdav-sync/bot-host-standby'

export const BOTS_BLOCKED_BY_TEAM = 'Bots are turned off by your team.'
export const BOTS_ON_ANOTHER_HOST =
  'Bots run on another computer that syncs with this one. Take over in Settings → Sync to run them here.'

export function botsBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.bots)
}

export function areHostBotsEnabled(settings: Parameters<typeof isBotsEnabled>[0]): boolean {
  return isBotsEnabled(settings) && !botsBlockedByTeam() && !isBotHostStandby()
}

export function assertTeamAllowsBots(): void {
  if (botsBlockedByTeam()) {
    throw new BotsDisabledError(BOTS_BLOCKED_BY_TEAM)
  }
}

export function assertHostBotsEnabled(settings: Parameters<typeof isBotsEnabled>[0]): void {
  assertTeamAllowsBots()
  if (isBotHostStandby()) {
    throw new BotsDisabledError(BOTS_ON_ANOTHER_HOST)
  }
  if (!isBotsEnabled(settings)) {
    throw new BotsDisabledError()
  }
}
