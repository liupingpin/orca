import { useState } from 'react'
import { Check, CircleUserRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useOrcaProfileAuthStatusRefresh } from '@/components/orca-profiles/use-orca-profile-auth-status-refresh'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { OrcaProfileSignOutConfirmDialog } from '../../../orca-profiles/OrcaProfileSignOutConfirmDialog'
import { OrcaSignInButton, OrcaSignInWaitNotice } from '../../../orca-profiles/OrcaSignInProgress'

export function accountStatusCopy(
  state: 'local' | 'unconfigured' | 'connected' | 'reconnect-required' | undefined,
  email: string | undefined,
  t: Translate = translate
): string {
  if (state === 'connected') {
    return email || t('bots.lark.service.feishu', 'Feishu')
  }
  if (state === 'reconnect-required') {
    return t('feishu.expired', 'Your session expired. Sign in with Feishu again.')
  }
  if (state === 'unconfigured') {
    return t(
      'auto.components.settings.orcaAccount.unavailable',
      'Orca sign-in is unavailable in this build.'
    )
  }
  if (state === 'local') {
    return t(
      'feishu.setup',
      'Approve sign-in in your browser. On first use, Feishu may ask you to create an app.'
    )
  }
  return t('auto.components.settings.orcaAccount.checking', 'Checking account status…')
}

/** An account's row: who it is, Connected, its status line, then the row's actions. */
export function OrcaAccountHeader({
  name,
  connected,
  line,
  children
}: {
  name: string | undefined
  connected: boolean
  line: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CircleUserRound className="size-5" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">
            {name?.trim() || t('feishu.account', 'Feishu account')}
          </p>
          {connected ? (
            <Badge variant="outline" className="text-[11px] text-muted-foreground">
              <Check />
              {t('auto.components.settings.orcaAccount.connected', 'Connected')}
            </Badge>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground wrap-anywhere">{line}</p>
      </div>
      {children}
    </div>
  )
}

/** This build signs in with Feishu only. */
export function OrcaAccountSettingsPane(): React.JSX.Element {
  const t = useTranslate()
  const authStatus = useAppStore((state) => state.orcaProfileAuthStatus)
  const signOut = useAppStore((state) => state.signOutCurrentOrcaProfile)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const connected = authStatus?.state === 'connected'

  useOrcaProfileAuthStatusRefresh()

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const result = await signOut()
    setSigningOut(false)
    if (result) {
      setSignOutOpen(false)
    }
  }

  return (
    <>
      <OrcaAccountHeader
        name={connected ? authStatus.cloud?.displayName : undefined}
        connected={connected}
        line={
          (!connected && authStatus?.credentialError) ||
          accountStatusCopy(authStatus?.state, authStatus?.cloud?.email, t)
        }
      >
        {connected ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signingOut}
            onClick={() => setSignOutOpen(true)}
          >
            {t('auto.components.settings.orcaAccount.signOut', 'Sign out')}
          </Button>
        ) : (
          <OrcaSignInButton size="sm" disabled={authStatus?.configured !== true}>
            {t('feishu.signIn', 'Sign in with Feishu')}
          </OrcaSignInButton>
        )}
        {connected ? null : <OrcaSignInWaitNotice className="basis-full" />}
      </OrcaAccountHeader>
      <OrcaProfileSignOutConfirmDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        onConfirm={() => void confirmSignOut()}
        signingOut={signingOut}
      />
    </>
  )
}
