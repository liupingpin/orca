import type React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import {
  groupShortcutHintEntries,
  SHARED_KEY_GROUP,
  shortcutHintColumnCount,
  type ShortcutHintEntry
} from './shortcut-hint-entries'

type ShortcutHintOverlayProps = {
  entries: readonly ShortcutHintEntry[]
}

/** Floating list of what the held modifiers can still trigger; renders nothing when empty. */
export function ShortcutHintOverlay({
  entries
}: ShortcutHintOverlayProps): React.JSX.Element | null {
  const t = useTranslate()
  const groups = groupShortcutHintEntries(entries)
  const rowCount = groups.reduce((total, group) => total + group.rows.length, 0)
  const columns = shortcutHintColumnCount(rowCount)
  if (columns === 0) {
    return null
  }
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-6"
      data-testid="shortcut-hint-overlay"
    >
      <div className="scrollbar-sleek max-h-[60vh] overflow-y-auto rounded-md border border-border bg-popover px-4 py-3 text-popover-foreground shadow-floating">
        {/* Columns rather than grid: groups have uneven heights and columns reflow without gaps. */}
        <div className={columns === 2 ? 'columns-2 gap-x-8' : undefined}>
          {groups.map((group) => (
            <div key={group.group} className="mb-2 break-inside-avoid last:mb-0">
              <p className="mb-1 text-xs font-medium text-muted-foreground">
                {group.group === SHARED_KEY_GROUP
                  ? t('settings.shortcuts.hints.sharedGroup', 'Bound in several places')
                  : group.group}
              </p>
              <ul className="space-y-0.5">
                {group.rows.map((row) => (
                  <li key={row.keyLabel} className="flex items-center gap-2 text-sm">
                    <kbd className="shrink-0 rounded border border-border bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
                      {row.keyLabel}
                    </kbd>
                    <span className="truncate text-foreground">
                      {row.actions.map((action) => action.title).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
