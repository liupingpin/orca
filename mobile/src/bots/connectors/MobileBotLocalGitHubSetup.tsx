// Connectors › GitHub's repos: the desktop's BotLocalGitHubDialog. Adds GitHub to the bot, or changes the
// repos gh polls for it on its computer.
import { useState, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { BOT_MAX_GITHUB_REPOS } from '../../../../src/shared/bots/bot-record-schemas'
import { parseGitHubRepos } from '../../../../src/shared/bots/github-repos'
import type { BotUpdateParams } from '../../../../src/shared/rpc-contract/bots-params'
import { TextField } from '../../components/composer-input/TextField'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useBackClaim } from '../../navigation/use-back-claim'
import { SettingsNote } from '../../settings/settings-screen-frame'
import { spacing } from '../../theme/mobile-theme'
import type { PhoneBot } from '../host-bots-operations'
import { MobileLocalGitHubLine } from './MobileLocalGitHubLine'
import type { PhoneLocalGitHubView } from './use-phone-connector-account'

export function MobileBotLocalGitHubSetup(props: {
  bot: PhoneBot
  gh: PhoneLocalGitHubView
  hostName: string
  online: boolean
  banner: ReactNode
  save: (updates: BotUpdateParams['updates']) => Promise<boolean>
  onClose: () => void
  onSaved: () => void
}) {
  const t = useMobileTranslation()
  const { bot } = props
  const [text, setText] = useState(() => (bot.github?.repos ?? []).join('\n'))
  const [saving, setSaving] = useState(false)
  const { repos, invalid } = parseGitHubRepos(text)
  useBackClaim(() => {
    props.onClose()
    return true
  })

  const save = async () => {
    setSaving(true)
    const saved = await props.save({ github: { ...bot.github, repos } })
    setSaving(false)
    if (saved) {
      props.onSaved()
    }
  }
  return (
    <>
      <SheetHeader
        title={t('bots.github.local.title', 'GitHub for {{bot}}', { bot: bot.name })}
        leading={{ label: t('common.cancel', 'Cancel'), onPress: props.onClose }}
        trailing={{
          label: t('common.save', 'Save'),
          busy: saving,
          disabled: !props.online || repos.length === 0 || invalid.length > 0,
          onPress: () => void save()
        }}
      />
      {props.banner}
      <SettingsNote>
        {t(
          'bots.github.local.note',
          "{{bot}} checks these repos about once a minute while Orca runs, with gh as you. Its GitHub automations start on what's new there.",
          { bot: bot.name }
        )}
      </SettingsNote>
      <TextField
        accessibilityLabel={t('bots.github.local.reposLabel', 'Repositories')}
        placeholder={'owner/repo\nhttps://github.com/owner/other-repo'}
        value={text}
        onChangeText={setText}
        multiline
        monospace
        autoCapitalize="none"
        autoCorrect={false}
        editable={!saving}
        style={styles.field}
      />
      <SettingsNote error={invalid.length > 0}>
        {invalid.length > 0
          ? t('bots.github.local.invalid', 'Not a repository: {{names}}', {
              names: invalid.join(', ')
            })
          : t('bots.github.local.reposHint', 'One owner/repo per line, up to {{max}}.', {
              max: BOT_MAX_GITHUB_REPOS
            })}
      </SettingsNote>
      <MobileLocalGitHubLine view={props.gh} host={props.hostName} />
    </>
  )
}

const styles = StyleSheet.create({ field: { marginTop: spacing.sm, minHeight: 120 } })
