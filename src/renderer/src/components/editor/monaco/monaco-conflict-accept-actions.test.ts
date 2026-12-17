import { describe, expect, it } from 'vitest'
import { buildConflictAcceptEdit, chooseConflictBlockLines } from './monaco-conflict-accept-actions'
import { findGitConflictBlocks } from './monaco-conflict-decorations'

const LINES = [
  'before',
  '<<<<<<< HEAD',
  'mine-1',
  'mine-2',
  '=======',
  'theirs-1',
  '>>>>>>> feature',
  'after'
]

const block = findGitConflictBlocks(LINES.join('\n'))[0]

function applyEdit(lines: readonly string[], edit: ReturnType<typeof buildConflictAcceptEdit>) {
  const text = lines.join('\n')
  const offsetOf = (line: number, column: number): number =>
    lines.slice(0, line - 1).reduce((sum, l) => sum + l.length + 1, 0) + column - 1
  const start = offsetOf(edit.range.startLineNumber, edit.range.startColumn)
  const end = offsetOf(edit.range.endLineNumber, edit.range.endColumn)
  return text.slice(0, start) + edit.text + text.slice(end)
}

describe('chooseConflictBlockLines', () => {
  it('keeps the chosen side, current first for both', () => {
    expect(chooseConflictBlockLines(LINES, block, 'current')).toEqual(['mine-1', 'mine-2'])
    expect(chooseConflictBlockLines(LINES, block, 'incoming')).toEqual(['theirs-1'])
    expect(chooseConflictBlockLines(LINES, block, 'both')).toEqual(['mine-1', 'mine-2', 'theirs-1'])
  })

  it('drops the diff3 base section under every choice', () => {
    const diff3 = [
      '<<<<<<< ours',
      'mine',
      '||||||| base',
      'ancestor',
      '=======',
      'theirs',
      '>>>>>>> theirs'
    ]
    const diff3Block = findGitConflictBlocks(diff3.join('\n'))[0]
    expect(chooseConflictBlockLines(diff3, diff3Block, 'current')).toEqual(['mine'])
    expect(chooseConflictBlockLines(diff3, diff3Block, 'incoming')).toEqual(['theirs'])
    expect(chooseConflictBlockLines(diff3, diff3Block, 'both')).toEqual(['mine', 'theirs'])
  })
})

describe('buildConflictAcceptEdit', () => {
  it('replaces only the block mid-file', () => {
    expect(applyEdit(LINES, buildConflictAcceptEdit(LINES, block, 'incoming', '\n'))).toBe(
      'before\ntheirs-1\nafter'
    )
  })

  it('removes the block and its newline when the chosen side is empty', () => {
    const lines = ['a', '<<<<<<< HEAD', '=======', 'x', '>>>>>>> b', 'z']
    const empty = findGitConflictBlocks(lines.join('\n'))[0]
    expect(applyEdit(lines, buildConflictAcceptEdit(lines, empty, 'current', '\n'))).toBe('a\nz')
  })

  it('handles a block on the last line without a trailing newline', () => {
    const lines = ['a', '<<<<<<< HEAD', 'mine', '=======', 'theirs', '>>>>>>> b']
    const last = findGitConflictBlocks(lines.join('\n'))[0]
    expect(applyEdit(lines, buildConflictAcceptEdit(lines, last, 'both', '\n'))).toBe(
      'a\nmine\ntheirs'
    )
  })
})
