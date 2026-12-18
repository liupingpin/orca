import { describe, expect, it } from 'vitest'
import { isIgnoredByGitignoreStyleRules, parseGitignoreStyleRules } from './gitignore-style-rules'

const RULES = parseGitignoreStyleRules(
  [
    '# comment',
    '/Game/[Ll]ibrary/',
    '*.[pP][nN][gG]',
    '**/stub/mock/',
    '*.asset',
    '!/Game/ProjectSettings/*.asset',
    '!/Game/Addressables/**/*.asset',
    'package-lock.json'
  ].join('\n')
)

const ignored = (path: string): boolean => isIgnoredByGitignoreStyleRules(path, RULES, false)

describe('gitignore-style rules', () => {
  it('matches character classes', () => {
    expect(ignored('Game/Library/a.cs')).toBe(true)
    expect(ignored('Game/library/a.cs')).toBe(true)
    expect(ignored('Game/xibrary/a.cs')).toBe(false)
    expect(ignored('Art/icon.PNG')).toBe(true)
    expect(ignored('Art/icon.pngx')).toBe(false)
  })

  it('matches leading ** directories at any depth', () => {
    expect(ignored('server/stub/mock/a.go')).toBe(true)
    expect(ignored('a/b/stub/mock/c/d.go')).toBe(true)
    expect(ignored('a/stub/a.go')).toBe(false)
  })

  it('re-includes negated files, last match wins', () => {
    expect(ignored('Game/Foo/x.asset')).toBe(true)
    expect(ignored('Game/ProjectSettings/Tags.asset')).toBe(false)
    expect(ignored('Game/Addressables/a/b/x.asset')).toBe(false)
  })

  it('matches basename rules at any depth', () => {
    expect(ignored('package-lock.json')).toBe(true)
    expect(ignored('web/package-lock.json')).toBe(true)
    expect(ignored('web/src/app.ts')).toBe(false)
  })

  it('treats an unterminated bracket literally', () => {
    const rules = parseGitignoreStyleRules('a[b')
    expect(isIgnoredByGitignoreStyleRules('a[b', rules, false)).toBe(true)
  })
})
