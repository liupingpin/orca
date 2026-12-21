import { useEffect, useMemo, useReducer, useRef } from 'react'
import type { KeybindingContext } from '../../../../shared/keybindings/types'
import { isWorkspaceBoardAvailable } from '../../../../shared/settings/workspace-board-availability'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { selectFloatingWorkspaceShortcutsActive } from '@/store/slices/keybindings/floating-workspace-shortcuts-selector'
import { useEditableRunnablePluginCommands } from '@/lib/plugins/commands/plugin-command-board-alias'
import { useTranslate } from '@/i18n/use-translate'
import { getKeybindingContext } from '../terminal/workbench/terminal-workspace-model'
import { buildShortcutDefinitionCatalog } from '../settings/shortcuts/shortcut-definition-catalog'
import { EMPTY_DISABLED_TUI_AGENTS } from '../settings/shortcuts/shortcut-groups'
import { collectShortcutHintEntries, type ShortcutHintEntry } from './shortcut-hint-entries'
import {
  heldModifiersFromEvent,
  initialModifierHoldState,
  isModifierKey,
  MODIFIER_HOLD_DELAY_MS,
  reduceModifierHold
} from './modifier-hold-state'

const SHORTCUT_RECORDER_ACTIVE_SELECTOR = '[data-shortcut-recorder-active]'

// Why: while Settings records a chord, held modifiers are the chord being typed, not a hint request.
function isShortcutRecorderActive(target: EventTarget | null): boolean {
  return (
    (target instanceof Element && target.closest(SHORTCUT_RECORDER_ACTIVE_SELECTOR) !== null) ||
    document.querySelector(SHORTCUT_RECORDER_ACTIVE_SELECTOR) !== null
  )
}

/** Entries to show while modifiers are held; mount only while the setting is on. */
export function useShortcutHintOverlay(platform: NodeJS.Platform): ShortcutHintEntry[] {
  const [hold, dispatch] = useReducer(reduceModifierHold, initialModifierHoldState)
  const contextRef = useRef<KeybindingContext>('app')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const restartTimer = (): void => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        // Recording can start during the wait (click the recorder while still holding a key).
        if (isShortcutRecorderActive(null)) {
          dispatch({ type: 'dismiss' })
          return
        }
        dispatch({ type: 'delay-elapsed' })
      }, MODIFIER_HOLD_DELAY_MS)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isShortcutRecorderActive(event.target)) {
        clearTimeout(timer)
        dispatch({ type: 'dismiss' })
        return
      }
      if (!isModifierKey(event.key)) {
        clearTimeout(timer)
        dispatch({ type: 'non-modifier-pressed' })
        return
      }
      contextRef.current = getKeybindingContext(event.target)
      dispatch({ type: 'modifiers-changed', held: heldModifiersFromEvent(event) })
      restartTimer()
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      const held = heldModifiersFromEvent(event)
      dispatch({ type: 'modifiers-changed', held })
      if (held.length === 0) {
        clearTimeout(timer)
      } else {
        restartTimer()
      }
    }
    const onDismiss = (): void => {
      clearTimeout(timer)
      dispatch({ type: 'dismiss' })
    }
    // Capture phase: a focused terminal or editor swallows bubbling key events.
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', onDismiss)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', onDismiss)
      dispatch({ type: 'dismiss' })
    }
  }, [])

  const definitions = useShortcutHintDefinitions(platform, hold.revealed)
  const overrides = useAppStoreKey('keybindings')
  const terminalShortcutPolicy = useAppStoreKey(
    'settings',
    (settings) => settings?.terminalShortcutPolicy ?? 'orca-first'
  )

  return useMemo(() => {
    if (!hold.revealed || !definitions) {
      return []
    }
    return collectShortcutHintEntries({
      heldModifiers: hold.held,
      platform,
      definitions,
      overrides,
      context: contextRef.current,
      terminalShortcutPolicy
    })
  }, [hold.revealed, hold.held, platform, definitions, overrides, terminalShortcutPolicy])
}

/** Same localized, gated definitions as Settings → Shortcuts; built only while the overlay shows. */
function useShortcutHintDefinitions(platform: NodeJS.Platform, active: boolean) {
  const t = useTranslate()
  const keybindings = useAppStoreKey('keybindings')
  const floatingWorkspaceShortcutsActive = useAppStore(selectFloatingWorkspaceShortcutsActive)
  const workspaceBoardAvailable = useAppStoreKey('settings', isWorkspaceBoardAvailable)
  const disabledTuiAgents = useAppStoreKey(
    'settings',
    (settings) => settings?.disabledTuiAgents ?? EMPTY_DISABLED_TUI_AGENTS
  )
  const pluginCommands = useEditableRunnablePluginCommands()
  return useMemo(
    () =>
      active
        ? buildShortcutDefinitionCatalog(
            {
              disabledTuiAgents,
              pluginCommands,
              keybindings,
              platform,
              missionControlConflictMessage: '',
              floatingWorkspaceShortcutsActive,
              workspaceBoardAvailable
            },
            t
          ).definitions
        : null,
    [
      active,
      disabledTuiAgents,
      floatingWorkspaceShortcutsActive,
      keybindings,
      platform,
      pluginCommands,
      t,
      workspaceBoardAvailable
    ]
  )
}
