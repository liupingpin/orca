import { describe, expect, it } from 'vitest'
import {
  resolveTerminalShortcutAction,
  type TerminalShortcutEvent
} from './terminal-shortcut-policy'

function event(overrides: Partial<TerminalShortcutEvent>): TerminalShortcutEvent {
  return {
    key: '',
    code: '',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...overrides
  }
}

describe('resolveTerminalShortcutAction prompt outline', () => {
  it('opens the prompt outline on Mod+Shift+P for every platform', () => {
    expect(
      resolveTerminalShortcutAction(
        event({ key: 'P', code: 'KeyP', metaKey: true, shiftKey: true }),
        true
      )
    ).toEqual({ type: 'togglePromptOutline' })
    expect(
      resolveTerminalShortcutAction(
        event({ key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true }),
        false
      )
    ).toEqual({ type: 'togglePromptOutline' })
  })

  it('leaves Mod+Shift+H to the sidebar project toggle on Windows and Linux', () => {
    expect(
      resolveTerminalShortcutAction(
        event({ key: 'H', code: 'KeyH', ctrlKey: true, shiftKey: true }),
        false
      )
    ).not.toEqual({ type: 'togglePromptOutline' })
  })

  it('does not fire on a held repeat so a stuck chord cannot flicker the overlay', () => {
    expect(
      resolveTerminalShortcutAction(
        event({ key: 'P', code: 'KeyP', ctrlKey: true, shiftKey: true, repeat: true }),
        false
      )
    ).toBeNull()
  })
})
