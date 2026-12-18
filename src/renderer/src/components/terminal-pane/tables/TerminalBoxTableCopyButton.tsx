import React, { useCallback, useMemo } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { BoxTableExtraction } from '../../../../../shared/terminal/tables/terminal-box-table-extraction'
import { serializeBoxTableToHtml } from '../../../../../shared/terminal/tables/box-table-html-serialization'
import { serializeBoxTableToMarkdown } from '../../../../../shared/terminal/tables/box-table-markdown-serialization'
import { useClipboardTextCopyFeedback } from '@/hooks/clipboard/use-clipboard-text-copy-feedback'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

export function TerminalBoxTableCopyButton({
  extraction
}: {
  extraction: BoxTableExtraction
}): React.JSX.Element {
  const t = useTranslate()
  const markdown = useMemo(() => serializeBoxTableToMarkdown(extraction.table), [extraction])
  const html = useMemo(() => serializeBoxTableToHtml(extraction.table), [extraction])
  // Why: one write carries both flavours so plain-text targets receive
  // Markdown while rich-text editors paste a real table.
  const writeText = useCallback(
    (text: string): Promise<void> => window.api.ui.writeRichClipboardText({ text, html }),
    [html]
  )
  const { canCopy, copyText, status } = useClipboardTextCopyFeedback(markdown, { writeText })
  const label =
    status === 'copied'
      ? t('auto.components.terminal.pane.TerminalBoxTableCopyButton.copied', 'Copied')
      : status === 'failed'
        ? t('auto.components.terminal.pane.TerminalBoxTableCopyButton.failed', "Couldn't copy")
        : t('auto.components.terminal.pane.TerminalBoxTableCopyButton.copy', 'Copy table')

  const handleClick = useCallback(async (): Promise<void> => {
    // Why: a success toast on an unverified write is the silent lie the paired
    // error exists to remove (see terminal-pane-menu-copy-actions).
    if (await copyText()) {
      toast.success(
        translate(
          'auto.components.terminal.pane.TerminalBoxTableCopyButton.tableCopied',
          'Table copied'
        )
      )
      return
    }
    toast.error(
      translate(
        'auto.components.terminal.pane.TerminalBoxTableCopyButton.copyFailed',
        'Unable to copy table'
      )
    )
  }, [copyText])

  return (
    // Why: the tracker's host element is pointer-events:none so hover keeps
    // reaching xterm; this wrapper opts the control itself back in.
    <div className="pointer-events-auto absolute top-0 right-0 inline-flex rounded-md border border-border bg-popover/90 shadow-xs backdrop-blur-sm">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={label}
            disabled={!canCopy}
            data-terminal-box-table-copy-button
            onClick={() => void handleClick()}
          >
            {/* The tint sits on the icon: the pointer stays over the button after a click. */}
            {status === 'copied' ? (
              <Check className="text-status-success" />
            ) : (
              <Copy className={cn(status === 'failed' && 'text-destructive')} />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
