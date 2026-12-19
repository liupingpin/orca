import { describe, expect, it } from 'vitest'
import { isTerminalControlCharacterBinding } from './effective'
import { keybindingMatchesAction } from './matching'
import type { KeybindingInput, KeybindingMatchOptions } from './types'

const terminalFirst: KeybindingMatchOptions = {
  context: 'terminal',
  terminalShortcutPolicy: 'terminal-first'
}
const orcaFirst: KeybindingMatchOptions = {
  context: 'terminal',
  terminalShortcutPolicy: 'orca-first'
}

function chord(key: string, mods: Partial<KeybindingInput> = {}): KeybindingInput {
  return {
    key,
    code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...mods
  }
}

describe('isTerminalControlCharacterBinding', () => {
  it('claims only plain Ctrl with a letter or [ ] \\ _', () => {
    for (const binding of [
      'Ctrl+W',
      'Mod+W',
      'Ctrl+BracketLeft',
      'Ctrl+Backslash',
      'Ctrl+Underscore'
    ]) {
      expect(isTerminalControlCharacterBinding(binding, 'linux'), binding).toBe(true)
    }
    for (const binding of ['Ctrl+Shift+W', 'Ctrl+Alt+W', 'Ctrl+1', 'Ctrl+F5', 'Alt+W']) {
      expect(isTerminalControlCharacterBinding(binding, 'linux'), binding).toBe(false)
    }
  })

  it('leaves macOS Cmd chords alone but still claims a literal Ctrl chord there', () => {
    expect(isTerminalControlCharacterBinding('Mod+W', 'darwin')).toBe(false)
    expect(isTerminalControlCharacterBinding('Ctrl+W', 'darwin')).toBe(true)
  })
})

describe('terminal-first yields per binding', () => {
  it('splits Close Pane on Linux/Windows: Ctrl+W goes to the shell, Ctrl+Shift+W stays', () => {
    for (const platform of ['linux', 'win32'] as const) {
      const ctrlW = chord('w', { ctrlKey: true })
      const ctrlShiftW = chord('W', { ctrlKey: true, shiftKey: true })
      expect(
        keybindingMatchesAction('terminal.closePane', ctrlW, platform, {}, terminalFirst)
      ).toBe(false)
      expect(
        keybindingMatchesAction('terminal.closePane', ctrlShiftW, platform, {}, terminalFirst)
      ).toBe(true)
      expect(keybindingMatchesAction('terminal.closePane', ctrlW, platform, {}, orcaFirst)).toBe(
        true
      )
    }
  })

  it('keeps terminal-scoped Cmd chords on macOS', () => {
    const cmdW = chord('w', { metaKey: true })
    expect(keybindingMatchesAction('terminal.closePane', cmdW, 'darwin', {}, terminalFirst)).toBe(
      true
    )
  })

  it('still yields every chord of an action not allowed in terminals', () => {
    const cmdW = chord('w', { metaKey: true })
    expect(keybindingMatchesAction('tab.close', cmdW, 'darwin', {}, terminalFirst)).toBe(false)
    expect(keybindingMatchesAction('tab.close', cmdW, 'darwin', {}, orcaFirst)).toBe(true)
  })

  it('gates a user override by its own chord', () => {
    const ctrlK = chord('k', { ctrlKey: true })
    const overrides = { 'terminal.clear': ['Ctrl+K'] }
    expect(
      keybindingMatchesAction('terminal.clear', ctrlK, 'linux', overrides, terminalFirst)
    ).toBe(false)
    expect(keybindingMatchesAction('terminal.clear', ctrlK, 'linux', overrides, orcaFirst)).toBe(
      true
    )
  })
})
