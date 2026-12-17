import { useRef, type ReactNode, type RefObject } from 'react'
import { useAppStore } from '@/store/index'

/** Resolves whether this editor runs Vim and renders the status row monaco-vim writes into. */
export function useMonacoVimStatusBar(
  readOnly: boolean,
  autoHeight: boolean
): {
  vimStatusBarRef: RefObject<HTMLDivElement | null>
  vimModeEnabled: boolean
  vimImeSuppressionEnabled: boolean
  statusBar: ReactNode
} {
  const vimStatusBarRef = useRef<HTMLDivElement | null>(null)
  const vimSelected = useAppStore((s) => s.settings?.editorKeybindings === 'vim')
  const imeHeldOff = useAppStore((s) => s.settings?.editorVimDisableImeInCommandMode !== false)
  // Read-only editors have nothing to edit; content-sized editors have no row to give the bar.
  const vimModeEnabled = vimSelected && !readOnly && !autoHeight
  const statusBar = vimModeEnabled ? (
    <div
      ref={vimStatusBarRef}
      className="flex h-5.5 shrink-0 items-center gap-2 overflow-hidden border-t border-border bg-editor-surface px-2 font-mono text-xs text-muted-foreground"
    />
  ) : null
  return {
    vimStatusBarRef,
    vimModeEnabled,
    vimImeSuppressionEnabled: vimModeEnabled && imeHeldOff,
    statusBar
  }
}
