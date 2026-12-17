import type { PhysicalModifierToken } from '../../../../shared/keybindings/types'

/** Delay before held modifiers surface the overlay, long enough not to flash during normal chords. */
export const MODIFIER_HOLD_DELAY_MS = 400

export type ModifierHoldState = {
  /** Modifiers currently held, empty when none. */
  held: PhysicalModifierToken[]
  /** True once the hold has outlasted the delay and the overlay should render. */
  revealed: boolean
  /** Set while a hold is being timed; the caller owns the actual timer. */
  pending: boolean
}

export const initialModifierHoldState: ModifierHoldState = {
  held: [],
  revealed: false,
  pending: false
}

export type ModifierHoldEvent =
  | { type: 'modifiers-changed'; held: PhysicalModifierToken[] }
  | { type: 'non-modifier-pressed' }
  | { type: 'delay-elapsed' }
  | { type: 'dismiss' }

function sameHeld(
  a: readonly PhysicalModifierToken[],
  b: readonly PhysicalModifierToken[]
): boolean {
  return a.length === b.length && a.every((token) => b.includes(token))
}

/**
 * Advances the hold state machine. Kept free of timers and DOM so the ordering rules
 * (a chord must not flash the overlay, releasing one of two modifiers restarts the wait)
 * stay testable.
 */
export function reduceModifierHold(
  state: ModifierHoldState,
  event: ModifierHoldEvent
): ModifierHoldState {
  switch (event.type) {
    case 'modifiers-changed': {
      if (event.held.length === 0) {
        return initialModifierHoldState
      }
      if (sameHeld(state.held, event.held)) {
        return state
      }
      // Changing the combination restarts the wait, so Cmd → Cmd+Shift re-times rather than
      // showing the Cmd list and then swapping it out mid-hold.
      return { held: event.held, revealed: false, pending: true }
    }
    case 'non-modifier-pressed': {
      // The user is typing a chord, not looking for a hint.
      return { held: state.held, revealed: false, pending: false }
    }
    case 'delay-elapsed': {
      if (!state.pending || state.held.length === 0) {
        return state
      }
      return { ...state, revealed: true, pending: false }
    }
    case 'dismiss': {
      return initialModifierHoldState
    }
  }
}

/** Reads the physical modifiers currently held from a keyboard event. */
export function heldModifiersFromEvent(event: {
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}): PhysicalModifierToken[] {
  const held: PhysicalModifierToken[] = []
  if (event.metaKey) {
    held.push('Cmd')
  }
  if (event.ctrlKey) {
    held.push('Ctrl')
  }
  if (event.altKey) {
    held.push('Alt')
  }
  if (event.shiftKey) {
    held.push('Shift')
  }
  return held
}

const MODIFIER_KEY_NAMES = new Set(['Meta', 'Control', 'Alt', 'Shift'])

export function isModifierKey(key: string): boolean {
  return MODIFIER_KEY_NAMES.has(key)
}
