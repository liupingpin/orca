import { describe, expect, it } from 'vitest'
import {
  shouldAutoTriggerInlineCompletion,
  shouldRequestInlineCompletion
} from './inline-completion-trigger'

const at = (
  lineBeforeCursor: string,
  lineAfterCursor = '',
  previousLine: string | null = 'x = 1'
) => shouldAutoTriggerInlineCompletion({ lineBeforeCursor, lineAfterCursor, previousLine })

describe('shouldAutoTriggerInlineCompletion', () => {
  it('never fires with text after the cursor', () => {
    expect(at('func Add(a, b int) int {', '}')).toBe(false)
    expect(at('return ', ' a')).toBe(false)
  })

  it('fires on a fresh line under code, not under a blank line or at file start', () => {
    expect(at('\t', '', 'func Add(a, b int) int {')).toBe(true)
    expect(at('', '', '')).toBe(false)
    expect(at('', '', null)).toBe(false)
  })

  it('fires after openers and comment starts regardless of length', () => {
    expect(at('{')).toBe(true)
    expect(at('//')).toBe(true)
    expect(at('  # ')).toBe(true)
    expect(at('x =')).toBe(true)
    expect(at('/**')).toBe(true)
  })

  it('waits for a few characters of an ordinary token', () => {
    expect(at('re')).toBe(false)
    expect(at('ret')).toBe(true)
  })
})

describe('shouldRequestInlineCompletion', () => {
  const quietLine = () => ({ lineBeforeCursor: 'r', lineAfterCursor: '', previousLine: null })
  const base = { modelLength: 10, vimCommandMode: false, line: quietLine }

  it('asks nothing when off, even on the shortcut', () => {
    expect(shouldRequestInlineCompletion({ ...base, mode: 'off', explicit: true })).toBe(false)
  })

  it('answers only the shortcut in manual mode, past the typing heuristics', () => {
    expect(shouldRequestInlineCompletion({ ...base, mode: 'manual', explicit: false })).toBe(false)
    expect(shouldRequestInlineCompletion({ ...base, mode: 'manual', explicit: true })).toBe(true)
  })

  it('applies the typing heuristics to automatic requests', () => {
    expect(shouldRequestInlineCompletion({ ...base, mode: 'auto', explicit: false })).toBe(false)
    expect(
      shouldRequestInlineCompletion({
        ...base,
        mode: 'auto',
        explicit: false,
        line: () => ({ lineBeforeCursor: 'ret', lineAfterCursor: '', previousLine: null })
      })
    ).toBe(true)
  })

  it('stays silent in Vim command modes, even on the shortcut', () => {
    expect(
      shouldRequestInlineCompletion({ ...base, mode: 'auto', explicit: true, vimCommandMode: true })
    ).toBe(false)
  })

  it('skips huge models', () => {
    expect(
      shouldRequestInlineCompletion({
        ...base,
        modelLength: 1_000_001,
        mode: 'manual',
        explicit: true
      })
    ).toBe(false)
  })
})
