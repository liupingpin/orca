import {
  bindingIsActiveInContext,
  getEffectiveKeybindingsForDefinition
} from '../../../../shared/keybindings/effective'
import { formatKeybindingList } from '../../../../shared/keybindings/formatting'
import { parseKeybinding } from '../../../../shared/keybindings/parser'
import type {
  KeybindingContext,
  KeybindingDefinition,
  KeybindingOverrides,
  ParsedKeybinding,
  PhysicalModifierToken,
  TerminalShortcutPolicy
} from '../../../../shared/keybindings/types'

/** One row in the hint overlay: the remaining key to press, plus what it does. */
export type ShortcutHintEntry = {
  actionId: string
  /** Display title; the caller passes localized definitions. */
  title: string
  group: string
  /** The full chord as shown to the user: `⌘P` on mac, `Ctrl+P` elsewhere. */
  keyLabel: string
  /** The single key left to press while the modifiers stay held. */
  pendingKey: string
}

export type CollectShortcutHintEntriesOptions = {
  heldModifiers: readonly PhysicalModifierToken[]
  platform: NodeJS.Platform
  definitions: readonly KeybindingDefinition[]
  overrides?: KeybindingOverrides
  context: KeybindingContext
  terminalShortcutPolicy?: TerminalShortcutPolicy
}

// `Mod` resolves to a different physical key per platform, so compare physical modifiers only.
function physicalModifiers(
  parsed: ParsedKeybinding,
  platform: NodeJS.Platform
): PhysicalModifierToken[] {
  const modifiers = new Set<PhysicalModifierToken>()
  if (parsed.mod) {
    modifiers.add(platform === 'darwin' ? 'Cmd' : 'Ctrl')
  }
  if (parsed.meta) {
    modifiers.add('Cmd')
  }
  if (parsed.control) {
    modifiers.add('Ctrl')
  }
  if (parsed.alt) {
    modifiers.add('Alt')
  }
  if (parsed.shift) {
    modifiers.add('Shift')
  }
  return [...modifiers]
}

function sameModifierSet(
  a: readonly PhysicalModifierToken[],
  b: readonly PhysicalModifierToken[]
): boolean {
  return a.length === b.length && a.every((token) => b.includes(token))
}

/**
 * Rows to show while `heldModifiers` are held down.
 * Filters by prefix and context only; whether an action can fire right now is left to its handler,
 * since probing that would run the action.
 */
export function collectShortcutHintEntries(
  options: CollectShortcutHintEntriesOptions
): ShortcutHintEntry[] {
  const { heldModifiers, platform, definitions, overrides, context, terminalShortcutPolicy } =
    options
  if (heldModifiers.length === 0) {
    return []
  }
  const entries: ShortcutHintEntry[] = []
  for (const definition of definitions) {
    // Disabled actions come back as an empty list, which is also how unbound ones read.
    for (const binding of getEffectiveKeybindingsForDefinition(definition, platform, overrides)) {
      // Terminal-first yields chord by chord (Ctrl+W goes to the shell, Ctrl+Shift+W stays).
      if (
        !bindingIsActiveInContext(definition, binding, platform, {
          context,
          terminalShortcutPolicy
        })
      ) {
        continue
      }
      const parsed = parseKeybinding(binding)
      // A double-tap gesture has no held-modifier state to hang a hint off.
      if (!parsed || parsed.doubleTapModifier || !parsed.key) {
        continue
      }
      const modifiers = physicalModifiers(parsed, platform)
      if (modifiers.length === 0 || !sameModifierSet(modifiers, heldModifiers)) {
        continue
      }
      entries.push({
        actionId: definition.id,
        title: definition.title,
        group: definition.group,
        keyLabel: formatKeybindingList([binding], platform),
        pendingKey: parsed.key
      })
    }
  }
  return entries
}

/** Bucket for keys bound in more than one place, rendered above the per-surface groups. */
export const SHARED_KEY_GROUP = '__shared__'

/** One rendered row: a key, and everything it could trigger. */
export type ShortcutHintRow = {
  keyLabel: string
  pendingKey: string
  actions: { actionId: string; title: string }[]
}

/**
 * Groups rows for rendering in registry group order. A key bound on several surfaces collapses
 * into one row under SHARED_KEY_GROUP instead of reading as unrelated shortcuts in each group.
 */
export function groupShortcutHintEntries(
  entries: readonly ShortcutHintEntry[]
): { group: string; rows: ShortcutHintRow[] }[] {
  const byKey = new Map<string, ShortcutHintEntry[]>()
  for (const entry of entries) {
    const existing = byKey.get(entry.keyLabel)
    if (existing) {
      existing.push(entry)
    } else {
      byKey.set(entry.keyLabel, [entry])
    }
  }
  const byGroup = new Map<string, ShortcutHintRow[]>()
  for (const sameKey of byKey.values()) {
    const first = sameKey[0]
    if (!first) {
      continue
    }
    const row: ShortcutHintRow = {
      keyLabel: first.keyLabel,
      pendingKey: first.pendingKey,
      actions: sameKey.map((entry) => ({ actionId: entry.actionId, title: entry.title }))
    }
    const group = sameKey.length > 1 ? SHARED_KEY_GROUP : first.group
    const existing = byGroup.get(group)
    if (existing) {
      existing.push(row)
    } else {
      byGroup.set(group, [row])
    }
  }
  const shared = byGroup.get(SHARED_KEY_GROUP)
  byGroup.delete(SHARED_KEY_GROUP)
  const rest = [...byGroup].map(([group, rows]) => ({ group, rows }))
  return shared ? [{ group: SHARED_KEY_GROUP, rows: shared }, ...rest] : rest
}

/** Above this many rows a single column no longer fits a 60vh overlay. */
export const SHORTCUT_HINT_SINGLE_COLUMN_LIMIT = 20

/** Column count from the runtime row count: filtering and overrides change density per prefix. */
export function shortcutHintColumnCount(entryCount: number): number {
  if (entryCount === 0) {
    return 0
  }
  return entryCount > SHORTCUT_HINT_SINGLE_COLUMN_LIMIT ? 2 : 1
}
