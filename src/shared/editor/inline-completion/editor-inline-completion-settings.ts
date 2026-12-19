/** Unset is off: completions spend the user's own Claude subscription, so they are opt-in. */
export type EditorInlineCompletionSettings = {
  /** `auto` shows ghost text while typing; `manual` only on the trigger shortcut. */
  editorInlineCompletion?: 'off' | 'manual' | 'auto'
}
