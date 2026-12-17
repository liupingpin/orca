import { describe, expect, it } from 'vitest'

import {
  DEFAULT_FILE_NESTING_PATTERNS,
  compileFileNestingPatterns,
  groupNestedFileNames,
  normalizeFileNestingPatterns,
  parseFileNestingPatternEntry
} from './file-nesting-patterns'

function group(names: string[], patterns = DEFAULT_FILE_NESTING_PATTERNS) {
  const groups = groupNestedFileNames(names, compileFileNestingPatterns(patterns))
  return {
    children: Object.fromEntries(groups.childrenByParent),
    parents: Object.fromEntries(groups.parentByChild)
  }
}

describe('groupNestedFileNames', () => {
  it('nests Go test files under their source file', () => {
    expect(group(['foo.go', 'foo_test.go', 'bar.go', 'main_test.go'])).toEqual({
      children: { 'foo.go': ['foo_test.go'] },
      parents: { 'foo_test.go': 'foo.go' }
    })
  })

  it('leaves test files without a source file in place', () => {
    expect(group(['main_test.go', 'export_test.go']).children).toEqual({})
  })

  it('supports wildcards, basename and multiple children', () => {
    expect(
      group(['a.ts', 'a.test.ts', 'a.spec.ts', 'package.json', 'pnpm-lock.yaml', 'b.ts'], {
        '*.ts': '${capture}.test.ts, ${basename}.spec.ts',
        'package.json': '*-lock.yaml'
      }).children
    ).toEqual({
      'a.ts': ['a.test.ts', 'a.spec.ts'],
      'package.json': ['pnpm-lock.yaml']
    })
  })

  it('keeps nesting one level deep and orders children by sibling order', () => {
    expect(group(['a.go', 'a_test.go', 'a_test_test.go']).children).toEqual({
      'a.go': ['a_test.go']
    })
    expect(group(['x.ts', 'x.b.ts', 'x.a.ts'], { '*.ts': '${capture}.*.ts' }).children).toEqual({
      'x.ts': ['x.b.ts', 'x.a.ts']
    })
  })

  it('treats * and $ inside file names literally', () => {
    const hostile = `${'*a'.repeat(12)}*`
    const names = [`${hostile}.go`, `${'a'.repeat(40)}.go`, `${'a'.repeat(40)}_test.go`]
    const started = performance.now()
    expect(group(names).children).toEqual({
      [`${'a'.repeat(40)}.go`]: [`${'a'.repeat(40)}_test.go`]
    })
    expect(performance.now() - started).toBeLessThan(100)
    expect(group(["a$'b.go", "a$'b_test.go", 'a*.go', 'ab_test.go']).children).toEqual({
      "a$'b.go": ["a$'b_test.go"]
    })
  })

  it('does nothing without rules', () => {
    expect(group(['foo.go', 'foo_test.go'], {}).children).toEqual({})
  })
})

describe('normalizeFileNestingPatterns', () => {
  it('falls back to defaults only when the setting is absent or malformed', () => {
    expect(normalizeFileNestingPatterns(undefined)).toEqual(DEFAULT_FILE_NESTING_PATTERNS)
    expect(normalizeFileNestingPatterns(['*.go'])).toEqual(DEFAULT_FILE_NESTING_PATTERNS)
    expect(normalizeFileNestingPatterns({})).toEqual({})
  })

  it('caps wildcards in child patterns', () => {
    expect(normalizeFileNestingPatterns({ '*.go': '*a*b*c' })).toEqual({})
    expect(normalizeFileNestingPatterns({ '*.go': '${capture}*.go' })).toEqual({
      '*.go': '${capture}*.go'
    })
  })

  it('drops invalid entries', () => {
    expect(
      normalizeFileNestingPatterns({
        ' *.go ': ' ${capture}_test.go ,, ',
        '*.*': 'x',
        'a/b': 'c',
        '*.ts': 42,
        '*.md': ' , '
      })
    ).toEqual({ '*.go': '${capture}_test.go' })
  })
})

describe('parseFileNestingPatternEntry', () => {
  it('parses the settings input format', () => {
    expect(parseFileNestingPatternEntry('*.ts => ${capture}.test.ts,${capture}.spec.ts')).toEqual({
      parent: '*.ts',
      children: '${capture}.test.ts, ${capture}.spec.ts'
    })
    expect(parseFileNestingPatternEntry('*.ts')).toBeNull()
    expect(parseFileNestingPatternEntry('*.*.ts => x')).toBeNull()
    expect(parseFileNestingPatternEntry('*.ts => ok.ts, *a*b*c')).toBeNull()
    expect(parseFileNestingPatternEntry(`*.ts => ${'x'.repeat(300)}`)).toBeNull()
  })
})
