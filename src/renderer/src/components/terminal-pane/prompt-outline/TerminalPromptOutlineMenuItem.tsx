import { ListTree } from 'lucide-react'
import { DropdownMenuItem, DropdownMenuShortcut } from '@/components/ui/dropdown-menu'
import { formatPrimaryShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import type { KeybindingOverrides } from '../../../../../shared/keybindings/types'
import { useTranslate } from '@/i18n/use-translate'

/** Context-menu entry for the prompt outline; on the alternate screen it says why the list is empty. */
export function TerminalPromptOutlineMenuItem({
  onSelect,
  unavailable,
  keybindings
}: {
  onSelect: () => void
  unavailable: boolean
  keybindings: KeybindingOverrides
}): React.JSX.Element {
  const t = useTranslate()
  const shortcut = formatPrimaryShortcutLabel('terminal.promptOutline', keybindings)
  return (
    <DropdownMenuItem onSelect={onSelect}>
      <ListTree />
      {t('auto.components.terminal.pane.TerminalContextMenu.promptOutline', 'Prompt Outline')}
      {unavailable ? (
        <span className="ml-auto text-xs text-muted-foreground">
          {t(
            'auto.components.terminal.pane.TerminalContextMenu.promptOutlineUnavailable',
            'Not available in a fullscreen TUI'
          )}
        </span>
      ) : shortcut !== 'Unassigned' ? (
        <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
      ) : null}
    </DropdownMenuItem>
  )
}
