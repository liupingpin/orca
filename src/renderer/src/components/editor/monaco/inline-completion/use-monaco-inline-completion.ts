import { useEffect } from 'react'
import type { editor } from 'monaco-editor'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { translate } from '@/i18n/i18n'
import { getInlineCompletionMode } from '../../../../../../shared/editor/inline-completion/inline-completion-types'
import type { MonacoEditorPropsRef } from '../monaco-editor-mount-params'
import { vimBlocksInlineCompletion } from '../vim/vim-editor-mode'
import { registerInlineCompletionModel } from './monaco-inline-completion-provider'

export const INLINE_COMPLETION_TRIGGER_ACTION_ID = 'inlineCompletion.trigger'

/**
 * Opts this editor's model into Claude ghost text and binds the manual trigger (Alt+\).
 * The mode is read per request so switching manual/auto needs no re-registration; off
 * registers nothing, so the shortcut is left to the keyboard.
 */
export function useMonacoInlineCompletion({
  mountedEditor,
  language,
  readOnly,
  propsRef
}: {
  mountedEditor: editor.IStandaloneCodeEditor | null
  language: string
  readOnly: boolean
  propsRef: MonacoEditorPropsRef
}): void {
  const switchedOn = useAppStoreKey(
    'settings',
    (settings) => getInlineCompletionMode(settings) !== 'off'
  )
  // Read-only covers live tails and mirrors; the paired web client has no completion API.
  const enabled =
    switchedOn && !readOnly && typeof window.api?.inlineCompletion?.request === 'function'

  useEffect(() => {
    if (!mountedEditor || !enabled) {
      return
    }
    let unregister: (() => void) | null = null
    const register = (): void => {
      unregister?.()
      const model = mountedEditor.getModel()
      unregister = model
        ? registerInlineCompletionModel(monaco, model, {
            getFilePath: () => propsRef.current.relativePath,
            languageId: language,
            getMode: () => getInlineCompletionMode(useAppStore.getState().settings),
            isVimCommandMode: () => vimBlocksInlineCompletion(mountedEditor)
          })
        : null
    }
    register()
    const modelChange = mountedEditor.onDidChangeModel(register)
    const action = mountedEditor.addAction({
      id: INLINE_COMPLETION_TRIGGER_ACTION_ID,
      label: translate(
        'settings.editorInlineCompletion.triggerAction',
        'Trigger Claude Completion'
      ),
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.Backslash],
      run: (target) => {
        target.trigger(
          INLINE_COMPLETION_TRIGGER_ACTION_ID,
          'editor.action.inlineSuggest.trigger',
          {}
        )
      }
    })
    return () => {
      modelChange.dispose()
      action.dispose()
      unregister?.()
    }
  }, [mountedEditor, enabled, language, propsRef])
}
