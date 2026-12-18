import type { ReactNode } from 'react'
import { View } from 'react-native'
import { Plus } from 'lucide-react-native'
import { BOT_CONNECTOR_NAMES } from '../../../../src/shared/bots/bot-templates'
import { LIST_LEADING_INSET, ListRow } from '../../components/list/ListGroup'
import { SheetHeader } from '../../components/nav-bar/SheetHeader'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { SettingsSection } from '../../settings/settings-screen-frame'
import { radii } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { MobileConnectorLogo } from '../MobileConnectorSourceIcon'
import { AppLogo } from './MobileBotComposio'
const ICON = 20
export function AppLogoMark({ slug }: { slug: string }) {
  const styles = useThemedStyles(stylesSheet)
  return (
    <View style={styles.logo}>
      <AppLogo slug={slug} size={ICON} />
    </View>
  )
}

export function MobileBotAddConnector(props: {
  botName: string
  disabled: boolean
  banner: ReactNode
  onBack: () => void
  onAddByUrl: () => void
  onGitHub: () => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  return (
    <>
      <SheetHeader
        title={t('settings.bots.addConnector', 'Add a connector')}
        subtitle={props.botName}
        onBack={{ label: t('bots.connectors.back', 'Back to Connectors'), onPress: props.onBack }}
      />
      {props.banner}
      <SettingsSection first separatorInset={LIST_LEADING_INSET}>
        <ListRow
          leading={<MobileConnectorLogo source="lark" size={ICON} />}
          title={t('bots.lark.service.feishu', 'Feishu')}
          subtitle={t('feishu.manageDesktop', 'Manage in Orca on your computer')}
        />
        <ListRow
          leading={<MobileConnectorLogo source="github" size={ICON} />}
          title={BOT_CONNECTOR_NAMES.github}
          subtitle={t(
            'bots.apps.line.githubLocal',
            'Automations on mentions, reviews and failing checks, through gh'
          )}
          subtitleLines={2}
          disabled={props.disabled}
          navigates
          onPress={props.onGitHub}
        />
        <ListRow
          leading={<Plus size={18} color={colors.textMuted} />}
          title={t('bots.apps.addByUrl', 'Add by URL')}
          disabled={props.disabled}
          navigates
          onPress={props.onAddByUrl}
        />
      </SettingsSection>
    </>
  )
}
const stylesSheet = themedStyleSheet(() => ({
  logo: { borderRadius: radii.mark, overflow: 'hidden' }
}))
