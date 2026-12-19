import { describe, expect, it } from 'vitest'
import { isWorkspaceExcludedRelPath } from '../excluded-paths/workspace-excluded-paths'
import { normalizeCodeWorkspaceFileBinding } from './code-workspace-binding'
import { parseCodeWorkspace } from './code-workspace-file'

describe('parseCodeWorkspace', () => {
  it('reads only true files.exclude / search.exclude keys, tolerating JSONC', () => {
    const content = parseCodeWorkspace(`{
      // comment
      "folders": [{ "path": "../other" }],
      "settings": {
        "files.exclude": { "**/*.meta": true, "[Ll]ibrary": true, "out": false,
          "**/*.js": { "when": "$(basename).ts" } },
        "search.exclude": { "dist": true, "**/*.meta": true },
        "editor.fontSize": 12,
      },
    }`)
    expect(content).toEqual({
      filesExclude: ['**/*.meta', 'Library', 'library'],
      searchExclude: ['dist'],
      malformed: false
    })
    expect(isWorkspaceExcludedRelPath('Assets/x.meta', content.filesExclude)).toBe(true)
  })

  it('keeps what parsed from a malformed file', () => {
    const content = parseCodeWorkspace('{ "settings": { "files.exclude": { "tmp": true } ')
    expect(content.filesExclude).toEqual(['tmp'])
    expect(content.malformed).toBe(true)
    expect(parseCodeWorkspace('[]')).toEqual({
      filesExclude: [],
      searchExclude: [],
      malformed: true
    })
  })
})

describe('normalizeCodeWorkspaceFileBinding', () => {
  it('accepts only .code-workspace files inside the workspace root', () => {
    expect(normalizeCodeWorkspaceFileBinding('./tools\\a.code-workspace')).toBe(
      'tools/a.code-workspace'
    )
    for (const refused of [
      '../a.code-workspace',
      'x/../a.code-workspace',
      '/abs/a.code-workspace',
      'C:/a.code-workspace',
      '.code-workspace',
      'a.json',
      42
    ]) {
      expect(normalizeCodeWorkspaceFileBinding(refused)).toBeUndefined()
    }
  })
})
