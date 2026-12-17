import { describe, expect, it } from 'vitest'
import { KEYBINDING_DEFINITIONS } from './definitions'
import { getDefaultBindings } from './effective'
import { findKeybindingConflicts } from './formatting'

const PLATFORMS = ['darwin', 'linux', 'win32'] as const

describe('terminal.promptOutline keybinding invariants', () => {
  it('has no default conflicts on macOS, Linux, or Windows including main-process interception', () => {
    for (const platform of PLATFORMS) {
      expect(
        findKeybindingConflicts(
          platform,
          {},
          { relevantActionIds: ['terminal.promptOutline'], includeMainProcessInterception: true }
        )
      ).toEqual([])
    }
  })

  it('shares its default chord with no other action in any scope', () => {
    for (const platform of PLATFORMS) {
      const outline = KEYBINDING_DEFINITIONS.find((entry) => entry.id === 'terminal.promptOutline')
      const chords = outline ? getDefaultBindings(outline, platform) : []
      expect(chords).toEqual(['Mod+Shift+P'])
      const sharing = KEYBINDING_DEFINITIONS.filter(
        (entry) =>
          entry.id !== 'terminal.promptOutline' &&
          getDefaultBindings(entry, platform).some((chord) => chords.includes(chord))
      ).map((entry) => entry.id)
      expect(sharing).toEqual([])
    }
  })
})
