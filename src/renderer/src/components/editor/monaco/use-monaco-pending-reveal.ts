import { useEffect } from 'react'
import type { RefObject } from 'react'
import type { editor } from 'monaco-editor'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import type { MonacoRevealScheduler } from './use-monaco-reveal-scheduler'
import { modelRevealPosition } from './monaco-reveal-range'

/** Applies the reveal target passed in as props, consuming the matching pending store reveal once it lands. */
export function useMonacoPendingReveal({
  editorRef,
  contentRef,
  queueReveal,
  revealLine,
  revealColumn,
  revealMatchLength,
  fileId,
  viewStateId
}: {
  editorRef: RefObject<editor.IStandaloneCodeEditor | null>
  contentRef: RefObject<string>
  queueReveal: MonacoRevealScheduler['queueReveal']
  revealLine?: number
  revealColumn?: number
  revealMatchLength?: number
  fileId: string
  viewStateId?: string
}): void {
  const { setPendingEditorReveal } = appStoreActions
  useEffect(() => {
    if (!revealLine || !editorRef.current) {
      return
    }
    const reveal = useAppStore.getState().pendingEditorReveal
    if (reveal?.viewStateId && (reveal.fileId !== fileId || reveal.viewStateId !== viewStateId)) {
      return
    }
    const target = modelRevealPosition(contentRef.current, {
      line: revealLine,
      column: revealColumn ?? 1,
      lfPosition: reveal?.lfPosition
    })
    queueReveal(
      editorRef.current,
      target.line,
      target.column,
      revealMatchLength ?? 0,
      () => {
        reveal?.onApplied?.()
        // Why: a newer request may arrive during the editor-owned reveal frames.
        if (useAppStore.getState().pendingEditorReveal === reveal) {
          setPendingEditorReveal(null)
        }
      },
      reveal?.canApply
        ? () =>
            useAppStore.getState().pendingEditorReveal === reveal && reveal.canApply?.() !== false
        : undefined
    )
  }, [
    // Refs are stable; listed only so the hook's dependency contract is explicit.
    editorRef,
    contentRef,
    queueReveal,
    revealLine,
    revealColumn,
    revealMatchLength,
    setPendingEditorReveal,
    fileId,
    viewStateId
  ])
}
