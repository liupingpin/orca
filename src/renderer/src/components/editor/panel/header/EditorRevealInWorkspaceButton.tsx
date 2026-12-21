import { appStoreActions } from '@/store/actions'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { RevealInWorkspaceIcon } from '@/components/icons/RevealInWorkspaceIcon'
import { useTranslate } from '@/i18n/use-translate'
import { canRevealEditorFileInWorkspace } from './editor-header-workspace-reveal'

export function EditorRevealInWorkspaceButton({
  activeFile
}: {
  activeFile: OpenFile
}): React.JSX.Element | null {
  const t = useTranslate()
  const revealInExplorer = appStoreActions.revealInExplorer
  if (!canRevealEditorFileInWorkspace(activeFile)) {
    return null
  }
  const label = t('components.editor.EditorPanelHeader.revealInWorkspace', 'Reveal in Workspace')
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
            onClick={() => revealInExplorer(activeFile.worktreeId, activeFile.filePath)}
            aria-label={label}
          >
            <RevealInWorkspaceIcon className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
