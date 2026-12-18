// gh on the bot's computer, under the GitHub page and its setup: the desktop BotLocalGitHubDialog's line.
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { SettingsNote } from '../../settings/settings-screen-frame'
import { MobileGhSignedOutLine } from './MobileGhSignedOutLine'
import type { PhoneLocalGitHubView } from './use-phone-connector-account'

export function MobileLocalGitHubLine({
  view,
  host
}: {
  view: PhoneLocalGitHubView
  host: string
}): React.JSX.Element {
  const t = useMobileTranslation()
  if (view.status === 'loading') {
    return (
      <SettingsNote>
        {t('bots.github.local.checking', 'Checking gh on {{host}}…', { host })}
      </SettingsNote>
    )
  }
  const gh = view.status === 'ready' ? view.value : null
  if (gh?.gh === 'signed-in') {
    return (
      <SettingsNote>
        {gh.login
          ? t('bots.github.local.signedInAs', 'gh on {{host}} is signed in as {{login}}.', {
              host,
              login: gh.login
            })
          : t('bots.github.local.signedIn', 'gh on {{host}} is signed in.', { host })}
      </SettingsNote>
    )
  }
  if (gh?.gh === 'missing') {
    return (
      <SettingsNote alert>
        {t('bots.github.local.missing', 'Install the GitHub CLI (gh) on {{host}} first.', {
          host
        })}
      </SettingsNote>
    )
  }
  return <MobileGhSignedOutLine host={host} />
}
