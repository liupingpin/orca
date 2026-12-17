/** Unset keeps the standard keymap, so no default needs persisting. */
export type EditorKeymapSettings = {
  /** File-editor keymap; `'vim'` enables modal editing via monaco-vim. A union so presets can grow. */
  editorKeybindings?: 'default' | 'vim'
}
