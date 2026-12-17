// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest'
import type { editor } from 'monaco-editor'

type ExHandler = () => void

// Fresh module and mock per test: the adapter keeps module-level `:w` routing state.
async function loadModule() {
  vi.resetModules()
  const defineEx = vi.fn<(name: string, shorthand: string, handler: ExHandler) => void>()
  const vimDispose = vi.fn()
  vi.doMock('monaco-vim', () => ({
    initVimMode: vi.fn(() => ({ dispose: vimDispose, on: vi.fn() })),
    VimMode: { Vim: { defineEx } }
  }))
  const { installMonacoVimMode } = await import('./monaco-vim-mode')
  return {
    install: (ed: editor.IStandaloneCodeEditor, onWrite: () => void) =>
      installMonacoVimMode(ed, document.createElement('div'), onWrite),
    defineEx,
    vimDispose,
    runEx: (name: string) => {
      const handler = defineEx.mock.calls.find((args) => args[1] === name)?.[2]
      expect(handler).toBeTypeOf('function')
      handler?.()
    }
  }
}

function fakeEditor(hasFocus: boolean): editor.IStandaloneCodeEditor & { focus_: () => void } {
  const focusHandlers: (() => void)[] = []
  const fake = {
    hasTextFocus: () => hasFocus,
    getDomNode: () => null,
    onDidFocusEditorText: (callback: () => void) => {
      focusHandlers.push(callback)
      return { dispose: vi.fn() }
    },
    focus_: () => focusHandlers.forEach((handler) => handler())
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: monaco-vim is mocked, and installMonacoVimMode reads only the members this fake supplies.
  return fake as unknown as editor.IStandaloneCodeEditor & { focus_: () => void }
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
})
