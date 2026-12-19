// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import type { editor } from 'monaco-editor'
import type { MonacoVimModeOptions } from './monaco-vim-mode'

type ExHandler = () => void
type ModeHandler = (event: { mode?: string }) => void
type EditContextHost = Element & { editContext?: unknown }
type FakeEditor = editor.IStandaloneCodeEditor & {
  focus_: () => void
  surface_: EditContextHost
  triggered_: string[]
}

// Fresh module and mock per test: the adapter keeps module-level `:w` routing state.
async function loadModule() {
  vi.resetModules()
  const defineEx = vi.fn<(name: string, shorthand: string, handler: ExHandler) => void>()
  const vimDispose = vi.fn()
  const modeHandlers: ModeHandler[] = []
  vi.doMock('monaco-vim', () => ({
    initVimMode: vi.fn(() => ({
      dispose: vimDispose,
      on: (event: string, handler: ModeHandler) => {
        if (event === 'vim-mode-change') {
          modeHandlers.push(handler)
        }
      }
    })),
    VimMode: { Vim: { defineEx } }
  }))
  const { installMonacoVimMode } = await import('./monaco-vim-mode')
  const { vimBlocksInlineCompletion } = await import('./vim-editor-mode')
  return {
    vimBlocksInlineCompletion,
    install: (ed: FakeEditor, onWrite: () => void, options?: MonacoVimModeOptions) =>
      installMonacoVimMode(ed, document.createElement('div'), onWrite, options),
    defineEx,
    vimDispose,
    runEx: (name: string) => {
      const handler = defineEx.mock.calls.find((args) => args[1] === name)?.[2]
      expect(handler).toBeTypeOf('function')
      handler?.()
    },
    changeMode: (mode: string) => modeHandlers.forEach((handler) => handler({ mode }))
  }
}

function fakeEditor(hasFocus: boolean): FakeEditor {
  const focusHandlers: (() => void)[] = []
  const dom = document.createElement('div')
  const surface: EditContextHost = document.createElement('div')
  surface.className = 'native-edit-context'
  surface.editContext = { id: 'ctx' }
  dom.appendChild(surface)
  const triggered: string[] = []
  const fake = {
    hasTextFocus: () => hasFocus,
    getDomNode: () => dom,
    onDidFocusEditorText: (callback: () => void) => {
      focusHandlers.push(callback)
      return { dispose: vi.fn() }
    },
    trigger: (_source: string, handlerId: string) => triggered.push(handlerId),
    focus_: () => focusHandlers.forEach((handler) => handler()),
    surface_: surface,
    triggered_: triggered
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: monaco-vim is mocked, and installMonacoVimMode reads only the members this fake supplies.
  return fake as unknown as FakeEditor
}

describe('installMonacoVimMode', () => {
  it('routes :w, :wq and :x to the editor focused at mount, as saves', async () => {
    const { install, runEx } = await loadModule()
    const onWrite = vi.fn()
    await install(fakeEditor(true), onWrite)

    runEx('w')
    runEx('wq')
    runEx('x')

    expect(onWrite).toHaveBeenCalledTimes(3)
  })

  it('does not let an unfocused editor claim :w from the focused one', async () => {
    const { install, runEx } = await loadModule()
    const focusedWrite = vi.fn()
    const backgroundWrite = vi.fn()

    await install(fakeEditor(true), focusedWrite)
    await install(fakeEditor(false), backgroundWrite)
    runEx('w')

    expect(focusedWrite).toHaveBeenCalledTimes(1)
    expect(backgroundWrite).not.toHaveBeenCalled()
  })

  it('hands :w over when a background editor gains focus', async () => {
    const { install, runEx } = await loadModule()
    const focusedWrite = vi.fn()
    const backgroundWrite = vi.fn()
    const background = fakeEditor(false)

    await install(fakeEditor(true), focusedWrite)
    await install(background, backgroundWrite)
    background.focus_()
    runEx('w')

    expect(backgroundWrite).toHaveBeenCalledTimes(1)
    expect(focusedWrite).not.toHaveBeenCalled()
  })

  it('releases :w and disposes the adapter once, however often it is disposed', async () => {
    const { install, runEx, vimDispose } = await loadModule()
    const onWrite = vi.fn()
    const controller = await install(fakeEditor(true), onWrite)

    controller.dispose()
    controller.dispose()
    runEx('w')

    expect(vimDispose).toHaveBeenCalledTimes(1)
    expect(onWrite).not.toHaveBeenCalled()
  })

  it('registers the Ex commands once across editors', async () => {
    const { install, defineEx } = await loadModule()

    await install(fakeEditor(true), vi.fn())
    await install(fakeEditor(false), vi.fn())

    expect(defineEx.mock.calls.map((call) => call[1])).toEqual(['w', 'wq', 'x'])
  })

  it('blocks text entry in normal and visual modes and restores it for insert', async () => {
    const { install, changeMode } = await loadModule()
    const ed = fakeEditor(true)
    await install(ed, vi.fn())
    // Vim opens in normal mode.
    expect(ed.surface_.editContext).toBeUndefined()

    changeMode('insert')
    expect(ed.surface_.editContext).toBeDefined()

    changeMode('visual')
    expect(ed.surface_.editContext).toBeUndefined()
  })

  it('leaves an unrecognized mode typable rather than guessing', async () => {
    const { install, changeMode } = await loadModule()
    const ed = fakeEditor(true)
    await install(ed, vi.fn())

    changeMode('some-future-mode')

    expect(ed.surface_.editContext).toBeDefined()
  })

  it('restores text entry when the adapter is disposed in a command mode', async () => {
    const { install } = await loadModule()
    const ed = fakeEditor(true)
    const controller = await install(ed, vi.fn())

    controller.dispose()

    expect(ed.surface_.editContext).toBeDefined()
  })

  it('never touches the surface when opted out, in any mode', async () => {
    const { install, changeMode } = await loadModule()
    const ed = fakeEditor(true)

    await install(ed, vi.fn(), { suppressImeInCommandModes: false })
    changeMode('normal')

    expect(ed.surface_.editContext).toBeDefined()
  })

  it('allows inline completions only in insert mode and hides them on leaving it', async () => {
    const { install, changeMode, vimBlocksInlineCompletion } = await loadModule()
    const ed = fakeEditor(true)
    const controller = await install(ed, vi.fn())
    expect(vimBlocksInlineCompletion(ed)).toBe(true)

    changeMode('insert')
    expect(vimBlocksInlineCompletion(ed)).toBe(false)
    expect(ed.triggered_).toEqual([])

    // Esc out of insert: monaco-vim keeps the key, so the adapter dismisses the ghost text.
    changeMode('normal')
    expect(vimBlocksInlineCompletion(ed)).toBe(true)
    expect(ed.triggered_).toEqual(['editor.action.inlineSuggest.hide'])

    // Without Vim the editor is unconstrained again.
    controller.dispose()
    expect(vimBlocksInlineCompletion(ed)).toBe(false)
  })
})
