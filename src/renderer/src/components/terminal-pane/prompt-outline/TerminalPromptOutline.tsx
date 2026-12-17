import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Terminal } from '@xterm/xterm'
import { Fullscreen, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import {
  getTerminalPromptIndex,
  type TerminalPromptEntry
} from '@/lib/pane-manager/terminal-prompts/terminal-prompt-index'
import { jumpTerminalToPromptRow } from '@/lib/pane-manager/terminal-prompts/terminal-prompt-jump'
import { useTerminalBufferType } from './use-terminal-buffer-type'

type TerminalPromptOutlineProps = {
  terminal: Terminal
  onClose: () => void
}

/** Marks the control that toggles the outline; a press on it must not count as a dismissal. */
export const TERMINAL_PROMPT_OUTLINE_TRIGGER_ATTRIBUTE = 'data-terminal-prompt-outline-trigger'

const NO_ENTRIES: readonly TerminalPromptEntry[] = []
const noopSubscribe = (): (() => void) => () => undefined
const emptySnapshot = (): readonly TerminalPromptEntry[] => NO_ENTRIES

const TIME_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }

function entryHint(entry: TerminalPromptEntry): string | null {
  if (entry.unreachable === 'trimmed') {
    return translate(
      'auto.components.terminal.pane.TerminalPromptOutline.trimmed',
      'Scrolled out of history'
    )
  }
  if (entry.unreachable === 'notFound') {
    return translate(
      'auto.components.terminal.pane.TerminalPromptOutline.notFound',
      'Not found in scrollback'
    )
  }
  if (entry.line === null) {
    return translate('auto.components.terminal.pane.TerminalPromptOutline.locating', 'Locating…')
  }
  return entry.submittedAt === null
    ? null
    : uiDateTimeFormat(TIME_FORMAT_OPTIONS).format(entry.submittedAt)
}

const PromptRow = memo(function PromptRow({
  entry,
  position,
  onSelect
}: {
  entry: TerminalPromptEntry
  position: number
  onSelect: (entry: TerminalPromptEntry) => void
}): React.JSX.Element {
  useUiLanguageRevision()
  const hint = entryHint(entry)
  return (
    <CommandItem
      value={entry.id}
      disabled={entry.line === null}
      onSelect={() => onSelect(entry)}
      className="cursor-pointer"
    >
      <span className="w-5 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
        {position}
      </span>
      <span className="min-w-0 flex-1 truncate">{entry.text}</span>
      {hint ? <span className="shrink-0 text-[11px] text-muted-foreground">{hint}</span> : null}
    </CommandItem>
  )
})

/**
 * Floating list of the prompts sent in the active pane; selecting one scrolls
 * the terminal to where the agent printed it. Portaled into the pane's
 * container, sitting where the search bar does, and mounted only while open.
 */
export const TerminalPromptOutline = memo(function TerminalPromptOutline({
  terminal,
  onClose
}: TerminalPromptOutlineProps): React.JSX.Element {
  const t = useTranslate()
  useUiLanguageRevision()
  const index = getTerminalPromptIndex(terminal)
  const entries = useSyncExternalStore(
    index?.subscribe ?? noopSubscribe,
    index?.getSnapshot ?? emptySnapshot,
    emptySnapshot
  )
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Why: rows printed without a hook (other agents, restored sessions) only
    // enter the index through a scan; the index keeps scanning while subscribed.
    index?.scanBuffer()
  }, [index])

  useEffect(() => {
    // Why: focus usually sits in the terminal, not the overlay, so the overlay's
    // own blur never sees the user leave for the sidebar, a modal or another pane.
    const pane = rootRef.current?.parentElement ?? null
    const dismissIfOutside = (event: Event): void => {
      const target = event.target
      if (!(target instanceof Node) || pane?.contains(target)) {
        return
      }
      const element = target instanceof Element ? target : target.parentElement
      if (element?.closest(`[${TERMINAL_PROMPT_OUTLINE_TRIGGER_ATTRIBUTE}]`)) {
        return
      }
      onClose()
    }
    document.addEventListener('focusin', dismissIfOutside)
    document.addEventListener('pointerdown', dismissIfOutside, true)
    return () => {
      document.removeEventListener('focusin', dismissIfOutside)
      document.removeEventListener('pointerdown', dismissIfOutside, true)
    }
  }, [onClose])

  const closeAndRefocus = (): void => {
    onClose()
    terminal.focus()
  }

  const jumpTo = useCallback(
    (entry: TerminalPromptEntry): void => {
      // Why: the snapshot's line can lag a trim by one publish; read the live marker.
      const line = index?.resolveLine(entry.id) ?? null
      if (line !== null) {
        jumpTerminalToPromptRow(terminal, line)
      }
    },
    [index, terminal]
  )

  const alternateScreen = useTerminalBufferType(terminal) === 'alternate'
  const closeLabel = t('auto.components.terminal.pane.TerminalPromptOutline.close', 'Close')
  const needle = query.trim().toLowerCase()
  const visible = needle
    ? entries.filter((entry) => entry.text.toLowerCase().includes(needle))
    : entries

  return (
    <div
      ref={rootRef}
      data-terminal-prompt-outline-root
      className="absolute right-2 z-50 flex max-h-[60%] w-[340px] max-w-[calc(100%-1rem)] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-md"
      // Why: sit under the pane title bar so its buttons (including the one that opens this) stay clickable.
      style={{ top: 'calc(var(--orca-pane-title-height, 0px) + 0.5rem)' }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closeAndRefocus()
        }
      }}
    >
      {alternateScreen ? (
        // Why: tmux and fullscreen TUIs keep the transcript in their own memory, so
        // there is no row to list or scroll to; say so instead of showing an empty list.
        <>
          <div className="flex items-center justify-end px-1 pt-1">
            <Button
              autoFocus
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              className="shrink-0"
              onClick={closeAndRefocus}
              aria-label={closeLabel}
            >
              <X size={14} />
            </Button>
          </div>
          <div className="m-2 mt-0 rounded-md border border-status-warning-border bg-status-warning-background px-4 py-5 text-center">
            <Fullscreen className="mx-auto size-7 text-status-warning" aria-hidden="true" />
            <div className="mt-2 text-sm font-medium text-foreground">
              {t(
                'auto.components.terminal.pane.TerminalPromptOutline.fullscreenTitle',
                "You're in a fullscreen TUI"
              )}
            </div>
            <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t(
                'auto.components.terminal.pane.TerminalPromptOutline.fullscreen',
                "Fullscreen programs (tmux, Codex CLI, \u2026) manage the screen themselves, so the terminal has no buffer to read and the prompt outline can't be shown yet."
              )}
            </div>
          </div>
        </>
      ) : (
        <Command shouldFilter={false} loop>
          <CommandInput
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={t(
              'auto.components.terminal.pane.TerminalPromptOutline.filterPlaceholder',
              'Filter prompts…'
            )}
            className="h-8"
            trailing={
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-xs"
                className="shrink-0"
                onClick={closeAndRefocus}
                aria-label={closeLabel}
              >
                <X size={14} />
              </Button>
            }
          />
          <CommandList className="max-h-[calc(60vh-3rem)]">
            {visible.length === 0 ? (
              <CommandEmpty>
                {t(
                  'auto.components.terminal.pane.TerminalPromptOutline.empty',
                  'No prompts found in this pane yet.'
                )}
              </CommandEmpty>
            ) : (
              visible.map((entry, position) => (
                <PromptRow key={entry.id} entry={entry} position={position + 1} onSelect={jumpTo} />
              ))
            )}
          </CommandList>
        </Command>
      )}
    </div>
  )
})
