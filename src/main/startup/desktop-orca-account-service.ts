import { FeishuAccount } from '../orca-profiles/feishu-account'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import { OrcaAccountService } from '../orca-profiles/orca-account-service'
import { redeclarePairedDesktopAccounts } from '../ipc/runtime-environments/connections/runtime-environment-request-connections'
import { broadcastOrcaProfileAuthStatusChanged } from '../ipc/profiles/orca-profile-auth-status-broadcast'
import { demandBotSubsystemsIfSignedIn } from '../core-desktop/bot-subsystems-demand'

/** Every desktop signs in with Feishu; this build has no Orca Cloud sign-in. */
export function createDesktopOrcaAccountService(
  openBrowser: (url: string) => Promise<void>
): OrcaAccountService {
  const changed = (): void => {
    // Loads deferred bot subsystems only for an Orca Cloud account; a no-op for Feishu.
    demandBotSubsystemsIfSignedIn()
    redeclarePairedDesktopAccounts()
    // A runtime RPC sign-out has no renderer caller to take the new status.
    broadcastOrcaProfileAuthStatusChanged()
  }
  return new OrcaAccountService({
    openBrowser,
    feishu: new FeishuAccount(getProfileUserDataPath(), changed),
    hooks: { onAuthMutation: changed, onAfterSignOut: changed }
  })
}
