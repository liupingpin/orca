import { describe, expect, it } from 'vitest'
import {
  heldModifiersFromEvent,
  initialModifierHoldState,
  isModifierKey,
  reduceModifierHold,
  type ModifierHoldState
} from './modifier-hold-state'

const hold = (...events: Parameters<typeof reduceModifierHold>[1][]): ModifierHoldState =>
  events.reduce(reduceModifierHold, initialModifierHoldState)

describe('reduceModifierHold', () => {
  it('reveals only after the delay elapses', () => {
    const pending = hold({ type: 'modifiers-changed', held: ['Ctrl'] })
    expect(pending).toMatchObject({ revealed: false, pending: true })
    expect(reduceModifierHold(pending, { type: 'delay-elapsed' }).revealed).toBe(true)
  })

  it('does not reveal when a chord is completed before the delay', () => {
    const state = hold(
      { type: 'modifiers-changed', held: ['Ctrl'] },
      { type: 'non-modifier-pressed' },
      { type: 'delay-elapsed' }
    )
    expect(state.revealed).toBe(false)
  })

  it('restarts the wait when the combination changes mid-hold', () => {
    const state = hold(
      { type: 'modifiers-changed', held: ['Ctrl'] },
      { type: 'delay-elapsed' },
      { type: 'modifiers-changed', held: ['Ctrl', 'Shift'] }
    )
    expect(state).toMatchObject({ held: ['Ctrl', 'Shift'], revealed: false, pending: true })
  })

  it('ignores a repeated report of the same combination', () => {
    const first = hold({ type: 'modifiers-changed', held: ['Ctrl'] }, { type: 'delay-elapsed' })
    const second = reduceModifierHold(first, { type: 'modifiers-changed', held: ['Ctrl'] })
    expect(second).toBe(first)
  })

  it('resets when every modifier is released', () => {
    const state = hold(
      { type: 'modifiers-changed', held: ['Ctrl'] },
      { type: 'delay-elapsed' },
      { type: 'modifiers-changed', held: [] }
    )
    expect(state).toEqual(initialModifierHoldState)
  })

  it('resets on dismiss, e.g. window blur', () => {
    const state = hold(
      { type: 'modifiers-changed', held: ['Ctrl'] },
      { type: 'delay-elapsed' },
      { type: 'dismiss' }
    )
    expect(state).toEqual(initialModifierHoldState)
  })

  it('does not reveal a stale pending flag after release', () => {
    const state = hold(
      { type: 'modifiers-changed', held: ['Ctrl'] },
      { type: 'modifiers-changed', held: [] },
      { type: 'delay-elapsed' }
    )
    expect(state.revealed).toBe(false)
  })
})

describe('heldModifiersFromEvent', () => {
  it('reads every held physical modifier', () => {
    expect(
      heldModifiersFromEvent({ metaKey: true, ctrlKey: false, altKey: true, shiftKey: false })
    ).toEqual(['Cmd', 'Alt'])
    expect(
      heldModifiersFromEvent({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })
    ).toEqual([])
  })
})

describe('isModifierKey', () => {
  it('separates modifier keys from typing keys', () => {
    expect(isModifierKey('Meta')).toBe(true)
    expect(isModifierKey('Shift')).toBe(true)
    expect(isModifierKey('e')).toBe(false)
  })
})
