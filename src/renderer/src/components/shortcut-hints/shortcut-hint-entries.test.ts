import { describe, expect, it } from 'vitest'
import {
  collectShortcutHintEntries,
  groupShortcutHintEntries,
  SHARED_KEY_GROUP,
  shortcutHintColumnCount
} from './shortcut-hint-entries'
import type { KeybindingDefinition } from '../../../../shared/keybindings/types'

function definition(
  id: string,
  bindings: string[],
  extra: Partial<KeybindingDefinition> = {}
): KeybindingDefinition {
  return {
    id: `plugin:${id}`,
    title: id,
    group: 'Global',
    scope: 'global',
    searchKeywords: [],
    defaultBindings: { darwin: bindings, linux: bindings, win32: bindings },
    ...extra
  }
}

const collect = (
  options: Partial<Parameters<typeof collectShortcutHintEntries>[0]> &
    Pick<Parameters<typeof collectShortcutHintEntries>[0], 'heldModifiers' | 'definitions'>
): ReturnType<typeof collectShortcutHintEntries> =>
  collectShortcutHintEntries({
    platform: 'linux',
    context: 'app',
    ...options
  })

describe('collectShortcutHintEntries', () => {
  it('resolves Mod to the platform modifier before matching held keys', () => {
    const definitions = [definition('a', ['Mod+E'])]
    expect(
      collect({ heldModifiers: ['Cmd'], definitions, platform: 'darwin' }).map((e) => e.pendingKey)
    ).toEqual(['E'])
    expect(
      collect({ heldModifiers: ['Ctrl'], definitions, platform: 'linux' }).map((e) => e.pendingKey)
    ).toEqual(['E'])
    // Cross-platform miss: Cmd is not the Mod key on linux.
    expect(collect({ heldModifiers: ['Cmd'], definitions, platform: 'linux' })).toEqual([])
  })

  it('requires the whole modifier set to match, not a subset', () => {
    const definitions = [definition('a', ['Mod+Shift+E'])]
    expect(collect({ heldModifiers: ['Ctrl'], definitions })).toEqual([])
    expect(collect({ heldModifiers: ['Ctrl', 'Shift'], definitions }).map((e) => e.title)).toEqual([
      'a'
    ])
  })

  it('drops actions the user disabled', () => {
    const definitions = [definition('a', ['Mod+E']), definition('b', ['Mod+R'])]
    const entries = collect({
      heldModifiers: ['Ctrl'],
      definitions,
      overrides: { 'plugin:a': [] }
    })
    expect(entries.map((e) => e.title)).toEqual(['b'])
  })

  it('honours user overrides that move a binding to another prefix', () => {
    const definitions = [definition('a', ['Mod+E'])]
    const overrides = { 'plugin:a': ['Mod+Alt+Z'] }
    expect(collect({ heldModifiers: ['Ctrl'], definitions, overrides })).toEqual([])
    expect(
      collect({ heldModifiers: ['Ctrl', 'Alt'], definitions, overrides }).map((e) => e.pendingKey)
    ).toEqual(['Z'])
  })

  it('narrows per binding under terminal-first', () => {
    const definitions = [
      definition('app-only', ['Mod+Shift+E']),
      // Ctrl+R reaches the shell as a control character; Ctrl+Shift+R stays with the app.
      definition('terminal-ok', ['Mod+R', 'Mod+Shift+R'], { allowInTerminal: true })
    ]
    const terminalFirst = {
      definitions,
      context: 'terminal' as const,
      terminalShortcutPolicy: 'terminal-first' as const
    }
    expect(collect({ heldModifiers: ['Ctrl'], ...terminalFirst })).toEqual([])
    expect(
      collect({ heldModifiers: ['Ctrl', 'Shift'], ...terminalFirst }).map((e) => e.keyLabel)
    ).toEqual(['Ctrl+⇧+R'])
    // orca-first keeps app shortcuts live inside terminals, so nothing is filtered.
    expect(
      collect({
        heldModifiers: ['Ctrl', 'Shift'],
        definitions,
        context: 'terminal',
        terminalShortcutPolicy: 'orca-first'
      })
    ).toHaveLength(2)
  })

  it('skips bindings that cannot be reached by holding modifiers', () => {
    const definitions = [
      definition('double-tap', ['DoubleTap+Mod']),
      definition('bare', ['F1'], { allowBareKeybindings: true })
    ]
    expect(collect({ heldModifiers: ['Ctrl'], definitions })).toEqual([])
  })

  it('renders the chord with the platform separator', () => {
    const definitions = [definition('a', ['Mod+Shift+E'])]
    // mac concatenates glyphs; other platforms separate keys with `+`, as Settings → Shortcuts does.
    expect(
      collect({ heldModifiers: ['Cmd', 'Shift'], definitions, platform: 'darwin' })[0]?.keyLabel
    ).toBe('⌘⇧E')
    expect(
      collect({ heldModifiers: ['Ctrl', 'Shift'], definitions, platform: 'linux' })[0]?.keyLabel
    ).toBe('Ctrl+⇧+E')
    expect(
      collect({ heldModifiers: ['Ctrl'], definitions: [definition('b', ['Mod+P'])] })[0]?.keyLabel
    ).toBe('Ctrl+P')
  })

  it('returns nothing when the three narrowing conditions stack', () => {
    const definitions = [definition('a', ['Mod+Alt+Z'])]
    const entries = collect({
      heldModifiers: ['Ctrl', 'Alt'],
      definitions,
      overrides: { 'plugin:a': [] },
      context: 'terminal',
      terminalShortcutPolicy: 'terminal-first'
    })
    expect(entries).toEqual([])
  })

  it('returns nothing when no modifier is held', () => {
    expect(collect({ heldModifiers: [], definitions: [definition('a', ['Mod+E'])] })).toEqual([])
  })
})

describe('groupShortcutHintEntries', () => {
  it('keeps registry order and merges same-group entries', () => {
    const definitions = [
      definition('a', ['Mod+E'], { group: 'Global' }),
      definition('b', ['Mod+R'], { group: 'Tabs' }),
      definition('c', ['Mod+T'], { group: 'Global' })
    ]
    const grouped = groupShortcutHintEntries(collect({ heldModifiers: ['Ctrl'], definitions }))
    expect(grouped.map((g) => g.group)).toEqual(['Global', 'Tabs'])
    expect(grouped[0]?.rows.map((r) => r.actions[0]?.title)).toEqual(['a', 'c'])
  })

  it('collapses one key bound on several surfaces into a shared row', () => {
    const definitions = [
      definition('find-browser', ['Mod+F'], { group: 'Browser' }),
      definition('find-editor', ['Mod+F'], { group: 'Editors' }),
      definition('find-settings', ['Mod+F'], { group: 'Settings' }),
      definition('save', ['Mod+S'], { group: 'Editors' })
    ]
    const grouped = groupShortcutHintEntries(collect({ heldModifiers: ['Ctrl'], definitions }))
    // Shared keys lead, so the reader sees the ambiguous ones first.
    expect(grouped[0]?.group).toBe(SHARED_KEY_GROUP)
    expect(grouped[0]?.rows).toHaveLength(1)
    expect(grouped[0]?.rows[0]?.actions.map((a) => a.title)).toEqual([
      'find-browser',
      'find-editor',
      'find-settings'
    ])
    // The singly-bound key stays under its own group.
    expect(grouped.slice(1).map((g) => g.group)).toEqual(['Editors'])
  })

  it('counts a collapsed row once for layout', () => {
    const definitions = [
      definition('a', ['Mod+F'], { group: 'Browser' }),
      definition('b', ['Mod+F'], { group: 'Editors' })
    ]
    const grouped = groupShortcutHintEntries(collect({ heldModifiers: ['Ctrl'], definitions }))
    expect(grouped.reduce((n, g) => n + g.rows.length, 0)).toBe(1)
  })
})

describe('shortcutHintColumnCount', () => {
  it('drives layout off the runtime count, not the held prefix', () => {
    expect(shortcutHintColumnCount(0)).toBe(0)
    expect(shortcutHintColumnCount(1)).toBe(1)
    expect(shortcutHintColumnCount(20)).toBe(1)
    expect(shortcutHintColumnCount(21)).toBe(2)
  })
})
