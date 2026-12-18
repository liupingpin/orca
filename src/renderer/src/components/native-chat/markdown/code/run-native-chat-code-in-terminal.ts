import { useAppStore } from '@/store/index'
import { persistAgentLaunchTabOrder } from '@/lib/agent-session/launch/pane/launch-agent-tab-order'
import type { NativeChatFileLinkContext } from '../../links/actions/native-chat-file-link-context'

/** Runs a chat code block's command in a new terminal tab beside the chat, in the chat's folder. */
export function runNativeChatCodeInTerminal(
  context: NativeChatFileLinkContext,
  command: string
): void {
  const { worktreeId, sourceTabId, pathBase } = context
  const store = useAppStore.getState()
  const groupId =
    (sourceTabId &&
      store.unifiedTabsByWorktree[worktreeId]?.find(
        (tab) => tab.id === sourceTabId || tab.entityId === sourceTabId
      )?.groupId) ||
    store.activeGroupIdByWorktree[worktreeId] ||
    undefined
  const tab = store.createTab(worktreeId, groupId, undefined, {
    pendingStartup: { command },
    ...(pathBase ? { initialCwd: pathBase } : {})
  })
  // Like a quick command: an editor in front would otherwise hide the new tab.
  store.setActiveTabType('terminal', worktreeId)
  persistAgentLaunchTabOrder(worktreeId, tab.id)
}
