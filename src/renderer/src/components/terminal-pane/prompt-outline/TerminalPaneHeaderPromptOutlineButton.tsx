import { ListTree } from 'lucide-react'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { TERMINAL_PROMPT_OUTLINE_TRIGGER_ATTRIBUTE } from './TerminalPromptOutline'
import { useTerminalBufferType } from './use-terminal-buffer-type'

/** The outline toggle stays clickable on the alternate screen: the overlay explains the limitation in place. */
export function TerminalPaneHeaderPromptOutlineButton({
  pane,
  onToggle
}: {
  pane: ManagedPane
  onToggle: (pane: ManagedPane) => void
}): React.JSX.Element {
  const t = useTranslate()
  const unavailable = useTerminalBufferType(pane.terminal) === 'alternate'
  const label = unavailable
    ? t(
        'auto.components.terminal.pane.TerminalContextMenu.promptOutlineUnavailable',
        'Not available in a fullscreen TUI'
      )
    : t('auto.components.terminal.pane.TerminalContextMenu.promptOutline', 'Prompt Outline')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="pane-title"
          size="icon-xs"
          aria-label={label}
          {...(unavailable ? { 'data-prompt-outline-unavailable': '' } : {})}
          {...{ [TERMINAL_PROMPT_OUTLINE_TRIGGER_ATTRIBUTE]: '' }}
          onClick={(event) => {
            event.stopPropagation()
            onToggle(pane)
          }}
        >
          <ListTree className={unavailable ? 'size-3 opacity-60' : 'size-3'} />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
