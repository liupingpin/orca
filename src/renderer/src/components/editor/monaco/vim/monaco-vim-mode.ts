import type { editor } from 'monaco-editor'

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

/** Enables Vim keybindings; `onWrite` runs for `:w`/`:wq`/`:x` while this editor holds focus. */
export async function installMonacoVimMode(
  editorInstance: editor.IStandaloneCodeEditor,
  statusBarNode: HTMLElement,
  onWrite: () => void
): Promise<VimModeController> {
  // Loaded on demand so users on the default keymap never pull in the adapter.
  const { initVimMode, VimMode } = await import('monaco-vim')
  ensureExCommands(VimMode)
  const vim = initVimMode(editorInstance, statusBarNode)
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
      if (activeWrite === onWrite) {
        activeWrite = null
      }
      vim.dispose()
    }
  }
}
