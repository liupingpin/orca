import type { editor } from 'monaco-editor'
import { StatusBar, VimMode } from 'monaco-vim'
import { createVimCommandModeInputBlock } from './vim/vim-command-mode-input-block'
import { forgetVimEditorMode, noteVimEditorMode } from './vim/vim-editor-mode'

export type AttachVimOptions = {
  /** Fork: mirrors `editorVimDisableImeInCommandMode`; defaults on. */
  suppressImeInCommandModes?: boolean
}

// An allowlist: a mode monaco-vim renames falls through to typable, never to a stuck block.
const COMMAND_MODES = new Set(['normal', 'visual'])

export function attachVim(
  editor: editor.IStandaloneCodeEditor,
  status: HTMLElement,
  save: () => void,
  options: AttachVimOptions = {}
): () => void {
  // The bundled initializer refocuses the editor on disposal, even from another pane.
  const bar = new StatusBar(status, editor)
  const vim = Object.assign(new VimMode(editor), { save })
  // Fork: an input method must not compose command keys (`j` opening a CJK candidate list).
  const inputBlock =
    options.suppressImeInCommandModes === false ? null : createVimCommandModeInputBlock(editor)
  const detach = (): void => {
    inputBlock?.dispose()
    forgetVimEditorMode(editor)
    vim.dispose()
    bar.toggleVisibility(false)
    bar.clear()
  }
  let pending = ''
  const showKeys = (keys: string): void => {
    pending = keys
    bar.setKeyBuffer(keys)
  }
  vim.setStatusBar(bar)
  vim.on('vim-keypress', (key: string) =>
    showKeys([':', '/', '?', '<Esc>'].includes(key) ? '' : pending + key)
  )
  vim.on('vim-command-done', () => showKeys(''))
  vim.on('vim-mode-change', bar.setMode.bind(bar))
  // Fork: inline completions show only in Insert mode, and command modes block the input method.
  noteVimEditorMode(editor, 'normal')
  inputBlock?.setCommandMode(true)
  vim.on('vim-mode-change', (event: { mode?: string }) => {
    const mode = (event?.mode ?? '').toLowerCase()
    noteVimEditorMode(editor, mode)
    inputBlock?.setCommandMode(COMMAND_MODES.has(mode))
    // Esc in Insert never reaches Monaco's own dismiss (monaco-vim takes it), so leaving
    // Insert clears any ghost text itself.
    if (mode !== 'insert') {
      editor.trigger('vim', 'editor.action.inlineSuggest.hide', undefined)
    }
  })
  bar.toggleVisibility(true)
  try {
    vim.attach()
    return detach
  } catch (error) {
    detach()
    throw error
  }
}
