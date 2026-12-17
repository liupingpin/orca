import type { editor } from 'monaco-editor'

/**
 * In Vim's command modes a key is a command, but a CJK input method still composes it (`j`
 * opens a candidate list). The block makes the typing surface refuse input instead.
 *
 * Why not Monaco's `IME` switch: disabling it parks focus on a hidden readonly textarea, and
 * Monaco paints the caret only while it thinks the editor is focused, so Vim's block cursor
 * vanished on the next click. Focus is therefore never touched here.
 *
 * Monaco types through an EditContext on a div (detaching it is what Monaco does on dispose)
 * or, on the older path, a textarea that honours `readonly`; one switch drives both.
 */
type EditContextHost = Element & { editContext?: unknown }

export type VimCommandModeInputBlock = {
  /** `true` for Vim's command modes; `false` restores text entry. */
  setCommandMode: (active: boolean) => void
  dispose: () => void
}

type EditorWithDom = Pick<editor.IStandaloneCodeEditor, 'getDomNode'>

export function createVimCommandModeInputBlock(
  editorInstance: EditorWithDom
): VimCommandModeInputBlock {
  // The same object goes back; a surface Monaco replaced meanwhile brings its own.
  let detachedEditContext: unknown = null

  const apply = (blocked: boolean): void => {
    const dom = editorInstance.getDomNode()
    const editContextNode = dom?.querySelector<EditContextHost>('.native-edit-context') ?? null
    const textArea = dom?.querySelector<HTMLTextAreaElement>('textarea.inputarea') ?? null
    if (editContextNode) {
      if (blocked && editContextNode.editContext) {
        detachedEditContext = editContextNode.editContext
        editContextNode.editContext = undefined
      } else if (!blocked && !editContextNode.editContext && detachedEditContext) {
        editContextNode.editContext = detachedEditContext
        detachedEditContext = null
      }
    }
    if (textArea) {
      textArea.readOnly = blocked
    }
  }

  return {
    setCommandMode: apply,
    dispose: (): void => apply(false)
  }
}
