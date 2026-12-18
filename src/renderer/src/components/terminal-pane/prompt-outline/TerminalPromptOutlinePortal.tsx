import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { TerminalPaneController } from '../controller/use-terminal-pane-controller'
import { TerminalPromptOutline } from './TerminalPromptOutline'

export function TerminalPromptOutlinePortal({
  controller
}: {
  controller: Pick<
    TerminalPaneController,
    | 'activePane'
    | 'promptOutlineOpen'
    | 'closePromptOutline'
    | 'isActive'
    | 'isRendererVisible'
    | 'paneLayoutRevision'
  >
}): React.JSX.Element | null {
  const {
    activePane,
    promptOutlineOpen,
    closePromptOutline,
    isActive,
    isRendererVisible,
    paneLayoutRevision
  } = controller
  // The outline lives in pane DOM that outlives tab switches and sits under modals.
  useEffect(() => {
    closePromptOutline()
  }, [closePromptOutline, isActive, isRendererVisible, paneLayoutRevision])
  return promptOutlineOpen && activePane?.container
    ? createPortal(
        <TerminalPromptOutline terminal={activePane.terminal} onClose={closePromptOutline} />,
        activePane.container
      )
    : null
}
