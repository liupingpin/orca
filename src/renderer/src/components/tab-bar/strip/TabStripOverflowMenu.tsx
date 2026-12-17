import { ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { isBlankBrowserUrl } from '@/lib/browser/palette/browser-palette-search'
import { requestBrowserFocus } from '@/components/browser-pane/host-guest/input/browser-focus'
import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { PlainShellDisambiguatedLabel } from '../../../../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { TabBarItem } from '../model/tab-bar-item-model'
import type { TabBarItemActions } from '../model/use-tab-bar-item-actions'
import { isTabBarItemClosable, type HomeBotLookup } from '../model/pinned-home-tab'
import { TabOverflowItemRow } from './TabStripOverflowMenuRows'
function activateItem(item: TabBarItem, actions: TabBarItemActions): void {
  switch (item.type) {
    case 'terminal':
      actions.activateTerminal(item.id)
      return
    case 'editor':
    case 'simulator':
      actions.activateFile(item.id)
      return
    case 'browser':
      actions.activateBrowserTab(item.id)
      return
    case 'room':
    case 'agent-session':
      actions.activateAgentSession(item.id)
  }
}

function closeItem(item: TabBarItem, actions: TabBarItemActions): void {
  switch (item.type) {
    case 'editor':
    case 'simulator':
      actions.closeFile(item.id)
      return
    case 'browser':
      actions.closeBrowserTab(item.id)
      return
    case 'terminal':
    case 'agent-session':
    case 'room':
      actions.close(item.id)
  }
}

/** Hands focus to the picked tab's surface once the menu has closed; editors focus themselves. */
function focusPickedItem(item: TabBarItem): void {
  if (item.type === 'terminal') {
    // Why the leaf: without it the focus lands on the first pane of a split, not the active one.
    const activeLeafId =
      useAppStore.getState().terminalLayoutsByTabId[item.id]?.activeLeafId ?? null
    focusTerminalTabSurface(item.id, activeLeafId)
  } else if (item.type === 'agent-session') {
    requestNativeChatComposerFocus(item.unifiedTabId)
  } else if (item.type === 'browser' && item.data.activePageId) {
    requestBrowserFocus({
      pageId: item.data.activePageId,
      target: isBlankBrowserUrl(item.data.url) ? 'address-bar' : 'webview'
    })
  }
}

/** Every tab in the group, in strip order, for strips too crowded to scan by scrolling. */
export function TabStripOverflowMenu({
  items,
  worktreeId,
  activeVisibleTabId,
  generatedTabTitlesEnabled,
  disambiguatedTerminalTitles,
  actions,
  homeBotFor,
  revealTab
}: {
  items: readonly TabBarItem[]
  worktreeId: string
  activeVisibleTabId: string | null
  generatedTabTitlesEnabled: boolean
  disambiguatedTerminalTitles?: ReadonlyMap<string, PlainShellDisambiguatedLabel>
  actions: TabBarItemActions
  homeBotFor: HomeBotLookup | null
  revealTab: (visibleTabId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const pickedRef = useRef<TabBarItem | null>(null)
  const label = t('tabOverflowMenu.trigger', 'All tabs')
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="mx-0.5 my-auto h-pill w-5 [-webkit-app-region:no-drag]"
              aria-label={label}
              data-testid="tab-strip-overflow-menu"
            >
              <ChevronDown className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        {open ? null : (
          <TooltipContent side="bottom" sideOffset={6}>
            {label}
          </TooltipContent>
        )}
      </Tooltip>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-80 max-w-[calc(100vw-1rem)]"
        onCloseAutoFocus={(event) => {
          const picked = pickedRef.current
          pickedRef.current = null
          if (!picked) {
            return
          }
          // Why: returning focus to the trigger would steal it from the tab just picked.
          event.preventDefault()
          focusPickedItem(picked)
        }}
      >
        {items.map((item) => (
          <TabOverflowItemRow
            key={item.id}
            item={item}
            worktreeId={worktreeId}
            isActive={item.id === activeVisibleTabId}
            isPinned={item.isPinned}
            generatedTabTitlesEnabled={generatedTabTitlesEnabled}
            disambiguatedTerminalTitles={disambiguatedTerminalTitles}
            onSelect={() => {
              pickedRef.current = item
              activateItem(item, actions)
              revealTab(item.id)
            }}
            onClose={
              isTabBarItemClosable(item, homeBotFor) ? () => closeItem(item, actions) : undefined
            }
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
