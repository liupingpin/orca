/**
 * The Vim mode each editor is in, for features outside the adapter that must not act on
 * command-mode keystrokes. An editor without Vim has no entry.
 */
const modes = new WeakMap<object, string>()

export function noteVimEditorMode(editorInstance: object, mode: string): void {
  modes.set(editorInstance, mode.toLowerCase())
}

export function forgetVimEditorMode(editorInstance: object): void {
  modes.delete(editorInstance)
}

/** Inline completions are text for typing, so only Insert mode may show them; an unknown mode stays silent. */
export function vimBlocksInlineCompletion(editorInstance: object): boolean {
  const mode = modes.get(editorInstance)
  return mode !== undefined && mode !== 'insert'
}
