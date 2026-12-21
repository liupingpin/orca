import { Pin, X } from 'lucide-react'
import { useTabAgent } from '@/lib/agent-session/tab-identity/use-tab-agent'
import { BrowserFavicon } from '@/components/browser-pane/describe-page/browser-favicon'
import { getEditorDisplayLabel } from '@/components/editor/panel/header/editor-labels'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useStructuredChatTabNaming } from '@/runtime/native-chat/naming/structured-conversation-name'
import { formatSimulatorTabLabel } from '@/lib/simulator/tabs/simulator-tab-label'
import { useTabCustomEditor } from '@/store/plugins/file-editors/plugin-custom-editors'
import {
  useLiveTabLabel,
  useLiveTerminalTabTitle
} from '@/store/keyed-subscriptions/use-keyed-store-hooks'
import { agentTypeToIconAgent } from '../../../../../shared/agent-status/presentation/agent-type-icon-agent'
import { chatPaneAddressTabId } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { isOwnBotHome } from '../../../../../shared/bots/bot-home-of'
import type { TerminalAgent } from '../../../../../shared/agent-status/identity/terminal-agent'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import type { PlainShellDisambiguatedLabel } from '../../../../../shared/workspace-layout/tab-groups/tab-title-resolution'
import { useBotForChatTab } from '../../bots/bot-workspace'
import { BotAvatar } from '../../bots/BotAvatar'
import { BotGroupTabIcon, useBotGroupTabInfo } from '../../bots/BotGroupTabIcon'
import type { EditorFileTabProps } from '../editor-tabs/editor-file-tab-props'
import { useEditorFileTabPlacement } from '../editor-tabs/use-editor-file-tab-placement'
import { getBrowserTabLabel } from '../browser-tabs/browser-tab-label'
import { resolveTerminalItemTab, type TabBarItem } from '../model/tab-bar-item-model'
import { getTabDragLabel } from '../model/tab-bar-item-label'
import { TerminalTabLeadingIcon } from '../terminal-tabs/TerminalTabLeadingIcon'
import { terminalTabDisplayTitle } from '../terminal-tabs/terminal-tab-display-title'
import { useTerminalTabActivity } from '../terminal-tabs/use-terminal-tab-activity'
import { EditorFileTabIcon } from './TabLeadingIcon'
/** `onClose` is absent for a tab the tab bar will not close. */
type RowState = {
  isActive: boolean
  isPinned: boolean
  onSelect: () => void
  onClose?: () => void
}

function OverflowRowCloseButton({
  label,
  onClose
}: {
  label: string
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  // Why stop every pointer event: the menu item selects on pointerup/click, which would activate the tab being closed.
  const stop = (event: React.SyntheticEvent): void => {
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <button
      type="button"
      tabIndex={-1}
      className="flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover/overflow-row:opacity-100 group-data-[highlighted]/overflow-row:opacity-100 hover:bg-muted hover:text-foreground"
      aria-label={t('auto.components.tab.bar.SortableTab.6df69d9388', 'Close tab {{value0}}', {
        value0: label
      })}
      data-testid="tab-strip-overflow-menu-close"
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={(event) => {
        stop(event)
        onClose()
      }}
    >
      <X className="size-3 text-current" />
    </button>
  )
}

function OverflowRow({
  isActive,
  isPinned,
  onSelect,
  onClose,
  icon,
  label,
  title = label
}: RowState & { icon: React.ReactNode; label: string; title?: string }): React.JSX.Element {
  return (
    <DropdownMenuItem
      className="group/overflow-row"
      data-current={isActive ? 'true' : undefined}
      textValue={label}
      title={title}
      onSelect={onSelect}
    >
      {/* Why mr-0: the strip's leading icons carry their own trailing gap; the menu row's gap replaces it. */}
      <span className="flex h-4 min-w-4 shrink-0 items-center justify-center [&>span]:mr-0 [&>svg]:mr-0">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {isPinned ? (
        <Pin className="size-3" aria-hidden />
      ) : onClose ? (
        <OverflowRowCloseButton label={label} onClose={onClose} />
      ) : null}
    </DropdownMenuItem>
  )
}

function TerminalIdentityRow({
  tab,
  statusTabId,
  agent,
  identity,
  ...row
}: RowState & {
  tab: Pick<TerminalTab, 'id' | 'title' | 'customTitle' | 'launchAgent' | 'shellOverride'>
  statusTabId: string
  agent: TerminalAgent | null
  identity?: React.ReactNode
}): React.JSX.Element {
  const { activityStatus, programProgress } = useTerminalTabActivity({
    id: statusTabId,
    title: tab.title,
    launchAgent: tab.launchAgent
  })
  return (
    <OverflowRow
      {...row}
      icon={
        <TerminalTabLeadingIcon
          agent={agent}
          activityStatus={activityStatus}
          shell={tab.shellOverride}
          showUnreadActivity={false}
          isActive
          progress={programProgress}
          identity={identity}
        />
      }
      label={terminalTabDisplayTitle(tab, Boolean(agent))}
    />
  )
}

function TerminalOverflowRow({
  item,
  generatedTabTitlesEnabled,
  disambiguation,
  ...row
}: RowState & {
  item: Extract<TabBarItem, { type: 'terminal' }>
  generatedTabTitlesEnabled: boolean
  disambiguation: PlainShellDisambiguatedLabel | undefined
}): React.JSX.Element {
  const liveTitle = useLiveTerminalTabTitle(item.id, item.data.title)
  const tab = resolveTerminalItemTab(
    { ...item.data, title: liveTitle },
    generatedTabTitlesEnabled,
    disambiguation
  )
  const agent = useTabAgent({ ...tab, title: liveTitle })
  return <TerminalIdentityRow {...row} tab={tab} statusTabId={tab.id} agent={agent} />
}

function AgentSessionOverflowRow({
  item,
  worktreeId,
  generatedTabTitlesEnabled,
  ...row
}: RowState & {
  item: Extract<TabBarItem, { type: 'agent-session' }>
  worktreeId: string
  generatedTabTitlesEnabled: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const liveLabel = useLiveTabLabel(item.unifiedTabId, item.data.label)
  const naming = useStructuredChatTabNaming(item.data)
  const bot = useBotForChatTab(worktreeId, item.data.executionHostId)
  const conversationName = isOwnBotHome(bot, item.data.entityId)
    ? t('bots.tabs.homeTitle', 'Home')
    : naming.name
  const liveItem = { ...item, data: { ...item.data, label: liveLabel } }
  const label = getTabDragLabel(
    liveItem,
    generatedTabTitlesEnabled,
    conversationName,
    t,
    undefined,
    naming.userNamed
  )
  return (
    <TerminalIdentityRow
      {...row}
      tab={{ id: item.id, title: label, customTitle: null }}
      statusTabId={chatPaneAddressTabId(item.data.entityId)}
      agent={agentTypeToIconAgent(item.data.agentSessionAgent)}
      identity={bot ? <BotAvatar bot={bot} className="size-3 rounded-[3px] text-3xs" /> : undefined}
    />
  )
}

function RoomOverflowRow({
  item,
  ...row
}: RowState & { item: Extract<TabBarItem, { type: 'room' }> }): React.JSX.Element {
  const t = useTranslate()
  const liveLabel = useLiveTabLabel(item.unifiedTabId, item.data.label)
  const room = useBotGroupTabInfo(item.data.entityId, liveLabel, t)
  const members = room.members
  const label = item.data.customLabel ?? room.label
  return (
    <OverflowRow
      {...row}
      icon={<BotGroupTabIcon members={members} />}
      label={label}
      title={members.length > 0 ? `${label} — ${members.map((m) => m.name).join(', ')}` : label}
    />
  )
}

function EditorOverflowRow({
  file,
  ...row
}: RowState & { file: EditorFileTabProps['file'] }): React.JSX.Element {
  const t = useTranslate()
  const { repoSuffix } = useEditorFileTabPlacement(file)
  const customEditor = useTabCustomEditor(file)
  return (
    <OverflowRow
      {...row}
      icon={
        <EditorFileTabIcon
          file={file}
          customEditorIconUrl={customEditor?.iconUrl}
          className="size-3.5"
        />
      }
      label={`${getEditorDisplayLabel(file, undefined, t)}${repoSuffix}`}
      title={`${getEditorDisplayLabel(file, 'fullPath', t)}${repoSuffix}`}
    />
  )
}

function SimulatorOverflowRow({
  item,
  ...row
}: RowState & { item: Extract<TabBarItem, { type: 'simulator' }> }): React.JSX.Element {
  const t = useTranslate()
  const liveLabel = useLiveTabLabel(item.unifiedTabId, item.data.label)
  const label = formatSimulatorTabLabel(liveLabel, t)
  return (
    <OverflowRow
      {...row}
      icon={
        <EditorFileTabIcon
          file={{ filePath: label, mode: 'edit', language: 'simulator' }}
          className="size-3.5"
        />
      }
      label={label}
    />
  )
}

export function TabOverflowItemRow({
  item,
  worktreeId,
  generatedTabTitlesEnabled,
  disambiguatedTerminalTitles,
  ...row
}: RowState & {
  item: TabBarItem
  worktreeId: string
  generatedTabTitlesEnabled: boolean
  disambiguatedTerminalTitles: ReadonlyMap<string, PlainShellDisambiguatedLabel> | undefined
}): React.JSX.Element {
  const t = useTranslate()
  switch (item.type) {
    case 'terminal':
      return (
        <TerminalOverflowRow
          {...row}
          item={item}
          generatedTabTitlesEnabled={generatedTabTitlesEnabled}
          disambiguation={disambiguatedTerminalTitles?.get(item.id)}
        />
      )
    case 'agent-session':
      return (
        <AgentSessionOverflowRow
          {...row}
          item={item}
          worktreeId={worktreeId}
          generatedTabTitlesEnabled={generatedTabTitlesEnabled}
        />
      )
    case 'room':
      return <RoomOverflowRow {...row} item={item} />
    case 'editor':
      return <EditorOverflowRow {...row} file={item.data} />
    case 'simulator':
      return <SimulatorOverflowRow {...row} item={item} />
    case 'browser':
      return (
        <OverflowRow
          {...row}
          icon={<BrowserFavicon faviconUrl={item.data.faviconUrl} className="size-3.5" />}
          label={getBrowserTabLabel(item.data, t)}
        />
      )
  }
}
