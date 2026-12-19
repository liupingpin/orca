import {
  bindingIsActiveInContext,
  isKeybindingAllowedInTerminal,
  isKeybindingPotentialTerminalConflict
} from '../../../../../shared/keybindings/effective'
import type {
  KeybindingDefinition,
  TerminalShortcutPolicy
} from '../../../../../shared/keybindings/types'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export type ShortcutTerminalStatus = {
  label: string
  description: string
}

export function getShortcutTerminalStatus(
  definition: KeybindingDefinition,
  terminalShortcutPolicy: TerminalShortcutPolicy,
  effectiveBindings: readonly string[],
  platform: NodeJS.Platform,
  t: Translate = translate
): ShortcutTerminalStatus | undefined {
  if (effectiveBindings.length === 0) {
    return undefined
  }
  // Terminal-first yields chord by chord, so an action can keep some bindings and lose others —
  // the badge has to report what the user will actually observe, not the action's scope.
  const activeBindings = effectiveBindings.filter((binding) =>
    bindingIsActiveInContext(definition, binding, platform, {
      context: 'terminal',
      terminalShortcutPolicy
    })
  )
  if (activeBindings.length === 0) {
    return {
      label: t('auto.components.settings.ShortcutsPane.5c65d5db9d', 'Terminal first'),
      description: t(
        'auto.components.settings.ShortcutsPane.f0b35b0b2e',
        'Disabled while a terminal or TUI has keyboard focus.'
      )
    }
  }
  if (activeBindings.length < effectiveBindings.length) {
    return {
      label: t('auto.components.settings.ShortcutsPane.5c65d5db9d', 'Terminal first'),
      description: t(
        'settings.shortcuts.terminalStatus.partiallyYielded',
        'Some of its chords go to the terminal or TUI; the rest still run.'
      )
    }
  }
  if (definition.scope === 'terminal') {
    return {
      label: t('auto.components.settings.ShortcutsPane.cb02e00202', 'Terminal'),
      description: t(
        'auto.components.settings.ShortcutsPane.781cb74d22',
        'Runs from terminal panes.'
      )
    }
  }
  if (isKeybindingAllowedInTerminal(definition)) {
    return {
      label: t('auto.components.settings.ShortcutsPane.25b0004fbf', 'Terminal active'),
      description: t(
        'auto.components.settings.ShortcutsPane.3c0fac059a',
        'Still runs while a terminal has keyboard focus.'
      )
    }
  }
  if (!isKeybindingPotentialTerminalConflict(definition)) {
    return undefined
  }
  return {
    label: t('auto.components.settings.ShortcutsPane.2a0e8aeccf', 'Orca first'),
    description: t(
      'auto.components.settings.ShortcutsPane.dfa8ff612f',
      'Also runs while a terminal or TUI has keyboard focus.'
    )
  }
}
