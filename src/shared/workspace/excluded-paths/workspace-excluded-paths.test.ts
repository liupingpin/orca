import { describe, expect, it } from 'vitest'

import { expandGlobBraces } from './workspace-exclude-glob-match'
import { vsCodeExcludeKeyToEntries } from './workspace-exclude-vscode-keys'
import {
  buildWorkspaceExcludeGlobs,
  isWorkspaceExcludedRelPath,
  mergeSearchExcludePattern,
  normalizeWorkspaceExcludedPaths,
  takeExcludeEntriesWithinBudget
} from './workspace-excluded-paths'

function excludedByKey(relPath: string, key: string): boolean {
  return isWorkspaceExcludedRelPath(relPath, vsCodeExcludeKeyToEntries(key))
}

describe('normalizeWorkspaceExcludedPaths', () => {
  it('stores typed paths root-relative and rejects anything outside the workspace', () => {
    expect(
      normalizeWorkspaceExcludedPaths(['box', './vendor/x', 'a\\b', 'nested/', '/lead', 'box/'])
    ).toEqual(['a/b', 'box', 'lead', 'nested', 'vendor/x'])
    expect(
      normalizeWorkspaceExcludedPaths(['', '.', '..', '../up', 'a/../b', 'C:/abs', '//unc/share'])
    ).toEqual([])
    expect(normalizeWorkspaceExcludedPaths([1, null, 'box'])).toEqual(['box'])
    expect(normalizeWorkspaceExcludedPaths('box')).toEqual([])
  })

  // The search exclude field rejects the whole search past 8 KB, so the list's globs stay under 4 KB.
  it('stops before the glob text could overflow the search field', () => {
    const many = Array.from({ length: 200 }, (_value, index) => `${'d'.repeat(200)}${index}`)
    const globText = buildWorkspaceExcludeGlobs(normalizeWorkspaceExcludedPaths(many)).join(',')
    expect(globText.length).toBeLessThanOrEqual(4 * 1024)
    expect(takeExcludeEntriesWithinBudget(['a', 'b', 'a', 'c'])).toEqual(['a', 'b', 'c'])
  })
})

describe('isWorkspaceExcludedRelPath', () => {
  it('matches a literal directory and its subtree on segment boundaries', () => {
    expect(isWorkspaceExcludedRelPath('box/archive/a.go', ['box'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('box\\a.go', ['box'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('boxer/a.go', ['box'])).toBe(false)
  })

  it('applies gitignore-style pattern semantics', () => {
    expect(isWorkspaceExcludedRelPath('Assets/A.cs.meta', ['*.meta'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('Editor.meta/inner.txt', ['*.meta'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('axmeta', ['*.meta'])).toBe(false)
    expect(isWorkspaceExcludedRelPath('a/b.meta', ['a*.meta'])).toBe(false)
    expect(isWorkspaceExcludedRelPath('Library/x.tmp', ['Library/*.tmp'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('sub/Library/x.tmp', ['Library/*.tmp'])).toBe(false)
    expect(isWorkspaceExcludedRelPath('Assets/a/b/Temp', ['Assets/**/Temp'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('Assets/Temp', ['Assets/**/Temp'])).toBe(true)
  })

  it('matches classes and brace groups within one segment', () => {
    expect(isWorkspaceExcludedRelPath('a/b1.x', ['a/b[12].*'])).toBe(true)
    expect(isWorkspaceExcludedRelPath('a/b3.x', ['a/b[12].*'])).toBe(false)
    expect(isWorkspaceExcludedRelPath('a/b1', ['a/b[12]'])).toBe(false)
    expect(isWorkspaceExcludedRelPath('a/b/c', ['a[!x]b/c'])).toBe(false)
    const entry = '**/Csv/{[!C]*,C[!o]*}'
    expect(isWorkspaceExcludedRelPath('x/Csv/Cat.lua', [entry])).toBe(true)
    expect(isWorkspaceExcludedRelPath('x/Csv/Const.lua', [entry])).toBe(false)
    expect(expandGlobBraces('a/{b,c}/{d,e}')).toEqual(['a/b/d', 'a/b/e', 'a/c/d', 'a/c/e'])
    expect(expandGlobBraces('{[,]x,y}')).toEqual(['[,]x', 'y'])
  })
})

describe('search globs', () => {
  it('escapes literal names and passes patterns through with braces expanded', () => {
    expect(buildWorkspaceExcludeGlobs(['box[1]'])).toEqual(['box\\[1\\]', 'box\\[1\\]/**'])
    expect(buildWorkspaceExcludeGlobs(['a,b'])).toEqual(['a\\,b', 'a\\,b/**'])
    expect(buildWorkspaceExcludeGlobs(['**/{a,b}*'])).toEqual([
      '**/a*',
      '**/a*/**',
      '**/b*',
      '**/b*/**'
    ])
    expect(buildWorkspaceExcludeGlobs(['/*.log'])).toEqual(['*.log', '*.log/**'])
  })

  it('keeps the typed pattern and drops globs that would overflow the field', () => {
    expect(mergeSearchExcludePattern('*.min.js', ['box'])).toBe('*.min.js,box,box/**')
    expect(mergeSearchExcludePattern('  ', [])).toBe('')
    expect(mergeSearchExcludePattern('typed', ['aaaa', 'bbbb'], { maxBytes: 20 })).toBe(
      'typed,aaaa,aaaa/**'
    )
  })
})

describe('vsCodeExcludeKeyToEntries', () => {
  it('anchors a bare pattern at the folder root, as VS Code does', () => {
    expect(vsCodeExcludeKeyToEntries('*.log')).toEqual(['/*.log'])
    expect(excludedByKey('a.log', '*.log')).toBe(true)
    expect(excludedByKey('sub/a.log', '*.log')).toBe(false)
    expect(excludedByKey('sub/a.log', '**/*.log')).toBe(true)
  })

  it('lists literal keys and short classes out as directories', () => {
    expect(vsCodeExcludeKeyToEntries('{dist,out}/cache')).toEqual(['dist/cache', 'out/cache'])
    expect(vsCodeExcludeKeyToEntries('[Ll]ibrary')).toEqual(['Library', 'library'])
    expect(vsCodeExcludeKeyToEntries('[!L]ibrary')).toEqual(['/[!L]ibrary'])
    expect(excludedByKey('Sub/Library', '[Ll]ibrary')).toBe(false)
    expect(excludedByKey('Kibrary/a', '[!L]ibrary')).toBe(true)
  })

  it('drops keys that are absolute or climb out of the folder', () => {
    expect(vsCodeExcludeKeyToEntries('/abs/*.log')).toEqual([])
    expect(vsCodeExcludeKeyToEntries('C:/x/*.log')).toEqual([])
    expect(vsCodeExcludeKeyToEntries('../x/*.log')).toEqual([])
    expect(vsCodeExcludeKeyToEntries(String.raw`**\Table/`)).toEqual(['**/Table'])
  })
})
