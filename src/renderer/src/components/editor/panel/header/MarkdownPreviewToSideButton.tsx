import { Columns2 } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

/** Opens the rendered preview in the pane beside this editor; pressed while it is open there. */
export function MarkdownPreviewToSideButton({
  isOpen,
  onClick
}: {
  isOpen: boolean
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t(
    'files.changedFile.openMarkdownPreviewToSide',
    'Open Markdown Preview to the Side'
  )
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={`p-1 rounded hover:bg-accent hover:text-foreground transition-colors flex-shrink-0 ${
              isOpen ? 'bg-accent text-foreground' : 'text-muted-foreground'
            }`}
            onClick={onClick}
            aria-label={label}
            aria-pressed={isOpen}
          >
            <Columns2 size={14} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
