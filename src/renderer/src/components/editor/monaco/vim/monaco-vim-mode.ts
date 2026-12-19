import type { editor } from 'monaco-editor'
import { createVimCommandModeInputBlock } from './vim-command-mode-input-block'
import { forgetVimEditorMode, noteVimEditorMode } from './vim-editor-mode'

// monaco-vim emulates the keymap only: `gd`, `:%s` live preview and macro replay (`@q`) are unsupported.
export type VimModeController = { dispose: () => void }

type VimExApi = {
  defineEx: (name: string, shorthand: string, handler: () => void) => void
}

// Why: Ex commands live on monaco-vim's process-global Vim, so `:w` routes to whichever editor holds focus.
let activeWrite: (() => void) | null = null
let exCommandsRegistered = false

// monaco-vim's typings omit the static `Vim` its adapter carries at runtime.
function isVimExApi(value: unknown): value is VimExApi {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'defineEx') === 'function'
  )
}

function ensureExCommands(vimMode: object): void {
  if (exCommandsRegistered) {
    return
  }
  const vimApi: unknown = Reflect.get(vimMode, 'Vim')
  if (!isVimExApi(vimApi)) {
    return
  }
  exCommandsRegistered = true
  const write = (): void => activeWrite?.()
  // Why: tabs are closed through Orca, so `:wq` and `:x` only save.
  vimApi.defineEx('write', 'w', write)
  vimApi.defineEx('wq', 'wq', write)
  vimApi.defineEx('x', 'x', write)
}

export type MonacoVimModeOptions = {
  /** Mirrors `editorVimDisableImeInCommandMode`; defaults on. */
  suppressImeInCommandModes?: boolean
}

// An allowlist: a mode monaco-vim renames falls through to typable, never to a stuck block.
const COMMAND_MODES = new Set(['normal', 'visual'])

/** Enables Vim keybindings; `onWrite` runs for `:w`/`:wq`/`:x` while this editor holds focus. */
export async function installMonacoVimMode(
  editorInstance: editor.IStandaloneCodeEditor,
  statusBarNode: HTMLElement,
  onWrite: () => void,
  options: MonacoVimModeOptions = {}
): Promise<VimModeController> {
  // Loaded on demand so users on the default keymap never pull in the adapter.
  const { initVimMode, VimMode } = await import('monaco-vim')
  ensureExCommands(VimMode)
  const vim = initVimMode(editorInstance, statusBarNode)
  noteVimEditorMode(editorInstance, 'normal')
  vim.on('vim-mode-change', (event: { mode?: string }) => {
    const mode = event?.mode ?? ''
    noteVimEditorMode(editorInstance, mode)
    // Esc in Insert never reaches Monaco's own dismiss (monaco-vim takes it), so leaving
    // Insert clears any ghost text itself: one Esc both returns to Normal and dismisses.
    if (mode.toLowerCase() !== 'insert') {
      editorInstance.trigger('vim', 'editor.action.inlineSuggest.hide', undefined)
    }
  })
  // Opted out leaves the input surface exactly as before: no block, no IME subscription.
  const inputBlock =
    options.suppressImeInCommandModes === false
      ? null
      : createVimCommandModeInputBlock(editorInstance)
  if (inputBlock) {
    // Vim starts in normal mode.
    inputBlock.setCommandMode(true)
    vim.on('vim-mode-change', (event: { mode?: string }) =>
      inputBlock.setCommandMode(COMMAND_MODES.has((event?.mode ?? '').toLowerCase()))
    )
  }
  // Why: an unfocused split or background tab mounting must not take `:w` from the focused editor.
  if (editorInstance.hasTextFocus()) {
    activeWrite = onWrite
  }
  const focusSub = editorInstance.onDidFocusEditorText(() => {
    activeWrite = onWrite
  })
  let disposed = false
  return {
    dispose: (): void => {
      if (disposed) {
        return
      }
      disposed = true
      focusSub.dispose()
      inputBlock?.dispose()
      forgetVimEditorMode(editorInstance)
      if (activeWrite === onWrite) {
        activeWrite = null
      }
      vim.dispose()
    }
  }
}
