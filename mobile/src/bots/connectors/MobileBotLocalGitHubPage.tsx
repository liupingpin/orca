// Connectors › GitHub: the desktop's BotLocalGitHubCard. The repos gh polls on the bot's computer for its
// GitHub automations, with Change repositories and Remove GitHub.
import { useState, type ReactNode } from 'react'
import { BookMarked, Pencil } from 'lucide-react-native'
import { BOT_CONNECTOR_NAMES } from '../../../../src/shared/bots/bot-templates'
import type { BotUpdateParams } from '../../../../src/shared/rpc-contract/bots-params'
import { ListRow, LIST_LEADING_INSET } from '../../components/list/ListGroup'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { ConfirmContent } from '../../components/sheets/ConfirmModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useBackClaim } from '../../navigation/use-back-claim'
import { SettingsNote, SettingsSection } from '../../settings/settings-screen-frame'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import type { PhoneBot } from '../host-bots-operations'
import { MobileLocalGitHubLine } from './MobileLocalGitHubLine'
import type { PhoneLocalGitHubView } from './use-phone-connector-account'

export function MobileBotLocalGitHubPage(props: {
  bot: PhoneBot
  gh: PhoneLocalGitHubView
  hostName: string
  online: boolean
  banner: ReactNode
  save: (updates: BotUpdateParams['updates']) => Promise<boolean>
  onBack: () => void
  onEdit: () => void
}) {
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const { bot, hostName } = props
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState(false)
  useBackClaim(() => {
    if (confirmRemove) {
      setConfirmRemove(false)
    } else {
      props.onBack()
    }
    return true
  })
  const repos = bot.github?.repos ?? []

  if (confirmRemove) {
    return (
      <ConfirmContent
        title={t('bots.github.local.removeTitle', 'Remove GitHub from {{bot}}?', {
          bot: bot.name
        })}
        message={t(
          'bots.github.local.removeNote',
          'Its GitHub automations stop starting. gh stays signed in on {{host}}.',
          { host: hostName }
        )}
        confirmLabel={t('bots.lark.connection.removeConfirm', 'Remove')}
        destructive
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false)
          setBusy(true)
          const { repos: _removed, ...rest } = bot.github ?? {}
          void props.save({ github: Object.keys(rest).length > 0 ? rest : null }).then((saved) => {
            setBusy(false)
            if (saved) {
              props.onBack()
            }
          })
        }}
      />
    )
  }
  return (
    <>
      <SheetHeader
        title={BOT_CONNECTOR_NAMES.github}
        subtitle={bot.name}
        onBack={{ label: t('bots.connectors.back', 'Back to Connectors'), onPress: props.onBack }}
      />
      {props.banner}
      <SettingsNote>
        {t(
          'bots.github.local.note',
          "{{bot}} checks these repos about once a minute while Orca runs, with gh as you. Its GitHub automations start on what's new there.",
          { bot: bot.name }
        )}
      </SettingsNote>
      <SettingsSection
        title={t('bots.github.local.reposLabel', 'Repositories')}
        separatorInset={LIST_LEADING_INSET}
      >
        {repos.map((repo) => (
          <ListRow
            key={repo}
            leading={<BookMarked size={18} color={colors.textSecondary} />}
            title={repo}
          />
        ))}
        <ListRow
          leading={<Pencil size={18} color={colors.accentBlue} />}
          accent
          title={t('bots.github.local.editRepos', 'Change repositories…')}
          disabled={!props.online}
          onPress={props.onEdit}
        />
      </SettingsSection>
      <MobileLocalGitHubLine view={props.gh} host={hostName} />
      <SettingsSection>
        <ListRow
          title={t('bots.github.local.remove', 'Remove GitHub…')}
          destructive
          disabled={!props.online || busy}
          accessibilityRole="button"
          onPress={() => setConfirmRemove(true)}
        />
      </SettingsSection>
    </>
  )
}
