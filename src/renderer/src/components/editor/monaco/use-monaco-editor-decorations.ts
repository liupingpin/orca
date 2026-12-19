import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type MutableRefObject,
  type RefObject
} from 'react'
import type { editor } from 'monaco-editor'
import { monaco } from '@/lib/editor/monaco/monaco-setup'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import type { MarkdownDocument } from '../../../../../shared/file-listing/file-document'
import {
  clearMarkdownDocCompletionDocuments,
  setMarkdownDocCompletionDocuments
} from '../markdown-source-tools/monaco/monaco-markdown-doc-completions'
import type { MarkdownDocLinkDecorationController } from '../markdown-source-tools/monaco/monaco-markdown-doc-link-decorations'
import { buildGitConflictDecorations, findGitConflictBlocks } from './monaco-conflict-decorations'
import { registerConflictAcceptCodeLenses } from './monaco-conflict-accept-actions'
import { installMonacoVimMode, type VimModeController } from './vim/monaco-vim-mode'
import { useMonacoInlineCompletion } from './inline-completion/use-monaco-inline-completion'
import type { MonacoEditorPropsRef } from './monaco-editor-mount-params'
import { useEditorGitGutter } from '../git-gutter/useEditorGitGutter'
import { useMonacoMarkdownScrollSync } from './use-monaco-markdown-scroll-sync'

export type MonacoEditorDecorations = {
  markdownDocLinkDecorationsRef: MutableRefObject<MarkdownDocLinkDecorationController | null>
  conflictDecorationsRef: MutableRefObject<editor.IEditorDecorationsCollection | null>
  conflictBlockCount: number
  updateMarkdownCompletionDocuments: () => void
}

// Keep model-owned decorations together so swaps and unmounts release their resources.
export function useMonacoEditorDecorations(params: {
  editorRef: MutableRefObject<editor.IStandaloneCodeEditor | null>
  fileId: string
  mountedEditor: editor.IStandaloneCodeEditor | null
  content: string
  language: string
  markdownDocuments: MarkdownDocument[] | undefined
  conflictDecorationsEnabled: boolean
  readOnly: boolean
  propsRef: MonacoEditorPropsRef
  vim: {
    vimStatusBarRef: RefObject<HTMLDivElement | null>
    vimModeEnabled: boolean
    vimImeSuppressionEnabled: boolean
  }
}): MonacoEditorDecorations {
  const {
    editorRef,
    fileId,
    mountedEditor,
    content,
    language,
    markdownDocuments,
    conflictDecorationsEnabled,
    readOnly,
    propsRef
  } = params
  const { vimStatusBarRef, vimModeEnabled, vimImeSuppressionEnabled } = params.vim
  const uiLanguageRevision = useUiLanguageRevision()
  useMonacoInlineCompletion({ mountedEditor, language, readOnly, propsRef })
  useEditorGitGutter({ editorInstance: mountedEditor, fileId, content })
  useMonacoMarkdownScrollSync(mountedEditor, fileId, language)

  const completionOwnerRef = useRef(Symbol('markdown-completion'))
  const completionModelRef = useRef<editor.ITextModel | null>(null)
  const markdownDocLinkDecorationsRef = useRef<MarkdownDocLinkDecorationController | null>(null)
  const conflictDecorationsRef = useRef<editor.IEditorDecorationsCollection | null>(null)

  const updateMarkdownCompletionDocuments = useCallback((): void => {
    const model = editorRef.current?.getModel() ?? null
    if (completionModelRef.current && completionModelRef.current !== model) {
      clearMarkdownDocCompletionDocuments(completionModelRef.current, completionOwnerRef.current)
    }
    completionModelRef.current = model
    if (!model) {
      return
    }
    if (language === 'markdown' && markdownDocuments) {
      setMarkdownDocCompletionDocuments(model, markdownDocuments, completionOwnerRef.current)
    } else {
      clearMarkdownDocCompletionDocuments(model, completionOwnerRef.current)
    }
  }, [editorRef, language, markdownDocuments])

  // Reinstalled per editor and setting flip; the import is async, so an unmount before it settles disposes on arrival.
  useEffect(() => {
    const ed = mountedEditor
    const statusNode = vimStatusBarRef.current
    if (!ed || !vimModeEnabled || !statusNode) {
      return
    }
    let cancelled = false
    let controller: VimModeController | null = null
    installMonacoVimMode(ed, statusNode, () => propsRef.current.onSave(ed.getValue()), {
      suppressImeInCommandModes: vimImeSuppressionEnabled
    })
      .then((installed) => {
        if (cancelled) {
          installed.dispose()
        } else {
          controller = installed
        }
      })
      .catch((error) => {
        console.error('Failed to enable Vim keybindings', error)
      })
    return () => {
      cancelled = true
      controller?.dispose()
    }
  }, [mountedEditor, vimModeEnabled, vimImeSuppressionEnabled, vimStatusBarRef, propsRef])

  // The controller observes content edits; only language swaps lack that event and need this explicit refresh.
  useEffect(() => {
    markdownDocLinkDecorationsRef.current?.refresh()
  }, [language])

  useEffect(() => {
    const ed = mountedEditor
    if (!ed) {
      return
    }

    if (!conflictDecorationsEnabled) {
      conflictDecorationsRef.current?.clear()
      return
    }

    // Why: conflict markers are ordinary file text, so Monaco needs explicit decorations to keep unresolved blocks visible.
    const decorations = buildGitConflictDecorations(content)
    if (decorations.length === 0) {
      conflictDecorationsRef.current?.clear()
      return
    }
    if (!conflictDecorationsRef.current) {
      conflictDecorationsRef.current = ed.createDecorationsCollection(decorations)
      return
    }
    conflictDecorationsRef.current.set(decorations)
  }, [conflictDecorationsEnabled, content, mountedEditor])

  // Same gate as the decorations, so ordinary files that merely contain marker text never grow action links.
  useEffect(() => {
    if (!conflictDecorationsEnabled || !mountedEditor || readOnly) {
      return
    }
    const lenses = registerConflictAcceptCodeLenses(monaco, mountedEditor)
    return () => lenses.dispose()
    // uiLanguageRevision re-registers so lens titles follow the UI language.
  }, [conflictDecorationsEnabled, mountedEditor, readOnly, uiLanguageRevision])

  const conflictBlockCount = useMemo(
    () => (conflictDecorationsEnabled ? findGitConflictBlocks(content).length : 0),
    [conflictDecorationsEnabled, content]
  )

  useEffect(() => {
    updateMarkdownCompletionDocuments()
  }, [updateMarkdownCompletionDocuments])

  useEffect(() => {
    const completionOwner = completionOwnerRef.current
    return () => {
      if (completionModelRef.current) {
        clearMarkdownDocCompletionDocuments(completionModelRef.current, completionOwner)
      }
      markdownDocLinkDecorationsRef.current?.dispose()
      markdownDocLinkDecorationsRef.current = null
      conflictDecorationsRef.current?.clear()
      conflictDecorationsRef.current = null
    }
  }, [])

  return {
    markdownDocLinkDecorationsRef,
    conflictDecorationsRef,
    conflictBlockCount,
    updateMarkdownCompletionDocuments
  }
}
